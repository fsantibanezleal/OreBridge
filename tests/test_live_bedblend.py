"""Independent population moments, admission and real historian integration."""
import asyncio
from datetime import UTC, datetime, timedelta
import json
from pathlib import Path
import socket

from fastapi.testclient import TestClient
import pytest

from app.gateway import GatewayConfig, OPCReader
from app.main import create_app
from app.services import live_bedblend as model

TOKEN = "test-local-gateway-token-32-characters"
BINDINGS = tuple({"tag_id": tag, "asset_id": "ROM", "unit": "%", "node_id": f"ns=2;s={tag}",
                  "freshness_basis": "source"} for tag in model.TAGS)
CONFIG = {"parcel_tonnes": 40, "same_mass_and_assay_confirmed": True}


def histories(start, end):
    return [{"schema": "orebridge.history/v1", "source": "site-opc-ua", "tag_id": tag, "asset_id": "ROM",
             "unit": "%", "freshness_basis": "source", "start": start.isoformat(), "end": end.isoformat(),
             "truncated": False, "samples": [{"time": (end-timedelta(minutes=10-i)).isoformat(),
             "value": (1+i*.1 if n == 0 else 1+i*.05), "quality": "good"} for i in range(10)]}
            for n, tag in enumerate(model.TAGS)]


def test_moments_and_contract():
    from jsonschema import Draft202012Validator, FormatChecker
    end = datetime.now(UTC)
    start = end-timedelta(hours=1)
    rows = histories(start, end)
    result = {**model.compare(rows, CONFIG, start, end), "graph_revision": "2.6.0"}
    for n, stat in enumerate(result["stats"]):
        values = [s["value"] for s in rows[n]["samples"]]
        mean = sum(values)/len(values)
        variance = sum((v-mean)**2 for v in values)/len(values)
        assert stat == pytest.approx({"mean_percent": mean, "variance_percent2": variance, "count": len(values)})
    assert result["variance_ratio"] == pytest.approx(.25)
    assert result["mixing_effect"] == pytest.approx(2)
    root = Path(__file__).resolve().parents[1] / "docs/contracts"
    schema = json.loads((root/"schemas/live-bedblend.schema.json").read_text())
    Draft202012Validator(schema, format_checker=FormatChecker()).validate(result)
    for sample in rows[1]["samples"]:
        sample["value"] = 2
    assert model.compare(rows, CONFIG, start, end)["mixing_effect"] is None
    for sample in rows[0]["samples"]:
        sample["value"] = 2
    with pytest.raises(ValueError, match="zero_input_variance"):
        model.compare(rows, CONFIG, start, end)


def test_adversarial_history_and_configuration(tmp_path):
    end = datetime.now(UTC)
    start = end-timedelta(hours=1)
    for mutation in (
        lambda h: h[0].update(truncated=True),
        lambda h: h[0].update(freshness_basis="server"),
        lambda h: h[0].update(tag_id=model.TAGS[1]),
        lambda h: h[0].update(samples=h[0]["samples"][:7]),
        lambda h: h[0]["samples"][0].update(quality="bad"),
        lambda h: h[0]["samples"][0].update(value=float("nan")),
        lambda h: h[0]["samples"][0].update(time="2026-01-01T00:00:00"),
        lambda h: h[0]["samples"][0].update(time=h[0]["samples"][1]["time"]),
        lambda h: h[0]["samples"][-1].update(time=(end-timedelta(minutes=16)).isoformat()),
    ):
        rows = histories(start, end)
        mutation(rows)
        with pytest.raises(ValueError):
            model.compare(rows, CONFIG, start, end)
    path = tmp_path/"config.json"
    for config in ({}, {**CONFIG, "parcel_tonnes": True}, {**CONFIG, "parcel_tonnes": 0},
                   {**CONFIG, "same_mass_and_assay_confirmed": False}):
        path.write_text(json.dumps(config))
        with pytest.raises(ValueError):
            model.load_config(path)
    path.write_text(json.dumps(CONFIG))
    assert model.load_config(path) == CONFIG


def test_endpoint_authentication_and_refusal(tmp_path):
    path = tmp_path/"config.json"
    path.write_text(json.dumps(CONFIG))
    cfg = GatewayConfig(endpoint="opc.tcp://127.0.0.1:12345", token=TOKEN, bindings=BINDINGS,
                        allow_local_test=True, bedblend_config_path=str(path))

    class Reader:
        async def read_history(self, tag, start, end, limit, *, strict=False):
            assert limit == 120 and strict
            return histories(start, end)[model.TAGS.index(tag)]

    client = TestClient(create_app(cfg, Reader()))
    assert client.get("/api/models/bedblend/rom").status_code == 401
    response = client.get("/api/models/bedblend/rom", headers={"Authorization": f"Bearer {TOKEN}"})
    assert response.status_code == 200 and response.json()["variance_ratio"] == pytest.approx(.25)
    path.write_text("{}")
    assert client.get("/api/models/bedblend/rom", headers={"Authorization": f"Bearer {TOKEN}"}).status_code == 503


def test_adversarial_bedblend_comparison_does_not_block_observations(monkeypatch):
    import httpx
    import threading

    cfg = GatewayConfig(endpoint="opc.tcp://127.0.0.1:12345", token=TOKEN, bindings=BINDINGS,
                        allow_local_test=True, bedblend_config_path="test-config")
    monkeypatch.setattr(model, "load_config", lambda _: CONFIG)
    started, release = threading.Event(), threading.Event()
    original = model.compare

    def slow_compare(*args):
        started.set()
        if not release.wait(5):
            raise RuntimeError("test timed out")
        return original(*args)

    monkeypatch.setattr(model, "compare", slow_compare)

    class Reader:
        async def read_history(self, tag, start, end, limit, *, strict=False):
            return histories(start, end)[model.TAGS.index(tag)]

        async def read(self):
            return []

    async def run():
        headers = {"Authorization": f"Bearer {TOKEN}"}
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=create_app(cfg, Reader())),
                                     base_url="http://test") as client:
            comparison = asyncio.create_task(client.get("/api/models/bedblend/rom", headers=headers))
            try:
                assert await asyncio.to_thread(started.wait, 2)
                response = await asyncio.wait_for(client.get("/api/observations", headers=headers), 1)
                assert response.status_code == 200
            finally:
                release.set()
                result = await asyncio.wait_for(comparison, 3)
            assert result.status_code == 200

    asyncio.run(run())


def test_adversarial_real_opc_history_to_bedblend():
    async def run():
        from asyncua import Server, ua
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        server = Server()
        await server.init()
        endpoint = f"opc.tcp://127.0.0.1:{port}"
        server.set_endpoint(endpoint)
        ns = await server.register_namespace("urn:orebridge:bedblend-test")
        nodes = []
        for tag in model.TAGS:
            node = await server.nodes.objects.add_variable(ua.NodeId(tag, ns), tag, 1.0)
            await server.historize_node_data_change(node, period=timedelta(hours=1))
            nodes.append(node)
        bindings = tuple({**b, "node_id": node.nodeid.to_string()} for b, node in zip(BINDINGS, nodes, strict=True))
        cfg = GatewayConfig(endpoint=endpoint, token=TOKEN, bindings=bindings, allow_local_test=True)
        async with server:
            for i in range(10):
                for n, node in enumerate(nodes):
                    dv = ua.DataValue(ua.Variant(1+i*(.1 if n == 0 else .05), ua.VariantType.Double))
                    dv.SourceTimestamp = datetime.now(UTC)-timedelta(minutes=10-i)
                    await node.write_value(dv)
                await asyncio.sleep(.1)
            reader = OPCReader(cfg)
            try:
                result = await model.execute(reader, CONFIG)
                assert result["variance_ratio"] == pytest.approx(.25)
                assert result["engine"]["version"] == "0.7.3"
            finally:
                await reader.close()
    asyncio.run(run())
