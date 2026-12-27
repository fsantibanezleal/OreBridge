"""Read-only live MillDEM admission, API and pinned worker checks."""
import asyncio
from datetime import UTC, datetime, timedelta
import json
import math
import os
from pathlib import Path

from fastapi.testclient import TestClient
import pytest

from app.gateway import GatewayConfig
from app.main import create_app
from app.services import live_milldem as model

GEOMETRY = dict(diameter_m=3, ball_diameter_m=.3, length_m=6, n_lifters=8,
                lifter_height_m=.06, rho_ball=7800)
TOKEN = "test-token-at-least-24-characters"


def test_live_milldem_contract_example():
    from jsonschema import Draft202012Validator, FormatChecker

    root = Path(__file__).resolve().parents[1] / "docs/contracts"
    example = json.loads((root / "examples/live-milldem.json").read_text(encoding="utf-8"))
    schema = json.loads((root / "schemas/live-milldem.schema.json").read_text(encoding="utf-8"))
    Draft202012Validator(schema, format_checker=FormatChecker()).validate(example)
    assert model.digest(example["inputs"]) == example["input_sha256"]


def records(now):
    return [{"tag_id": tag, "asset_id": "SAG", "unit": unit, "value": value,
             "source_time": now, "server_time": now, "receipt_time": now,
             "freshness_basis": "server", "sequence": 1, "quality": "good"}
            for tag, unit, value in (("SAG.speed", "rpm", .75 * 42.3 / math.sqrt(2.7)),
                                     ("SAG.fill", "%", 30))]


def test_adversarial_milldem_admission_rejects_invalid_and_unaligned_inputs():
    now = datetime.now(UTC)
    rows = records(now.isoformat())
    inputs, chosen = model.admit(rows, GEOMETRY, now.isoformat())
    assert inputs["phi_c"] == pytest.approx(.75) and inputs["fill"] == .3 and chosen == rows
    for altered in (rows[:1], rows + rows[:1], [{**rows[0], "quality": "bad"}, rows[1]],
                    [{**rows[0], "sequence": 2}, rows[1]],
                    [{**rows[0], "server_time": (now - timedelta(seconds=6)).isoformat()}, rows[1]],
                    [rows[0], {**rows[1], "value": 101}], [rows[0], {**rows[1], "value": 50}],
                    [{**rows[0], "unit": "Hz"}, rows[1]]):
        with pytest.raises(ValueError):
            model.admit(altered, GEOMETRY, now.isoformat())
    with pytest.raises(ValueError, match="particle_budget"):
        large = [{**rows[0], "value": .75 * 42.3 / math.sqrt(14.8)}, rows[1]]
        model.admit(large, {**GEOMETRY, "diameter_m": 15, "ball_diameter_m": .2}, now.isoformat())
    for geometry in ({}, {**GEOMETRY, "rho_ball": float("nan")}, {**GEOMETRY, "n_lifters": True},
                     {**GEOMETRY, "extra": 1}):
        with pytest.raises(ValueError):
            model.geometry_config(geometry)


def test_adversarial_model_endpoint_authentication_configuration_and_snapshot(tmp_path, monkeypatch):
    path = tmp_path / "geometry.json"
    path.write_text(json.dumps(GEOMETRY), encoding="utf-8")
    bindings = tuple({"tag_id": t, "asset_id": "SAG", "unit": u, "node_id": t,
                      "freshness_basis": "server"} for t, u in (("SAG.speed", "rpm"), ("SAG.fill", "%")))
    config = GatewayConfig(endpoint="opc.tcp://127.0.0.1:12345", token=TOKEN, bindings=bindings,
                           allow_local_test=True, milldem_config_path=str(path))

    class Reader:
        async def read(self):
            return records(datetime.now(UTC).isoformat())

    async def fake_worker(inputs):
        assert inputs["fill"] == .3
        return {"engine": {"id": "milldem", "version": "0.3.1", "source_sha256": "a" * 64,
                           "seed": 7, "sim_time_s": .75}, "metrics": {}}

    monkeypatch.setattr(model, "run_model", fake_worker)
    client = TestClient(create_app(config, Reader()))
    assert client.get("/api/models/milldem/sag").status_code == 401
    headers = {"Authorization": f"Bearer {TOKEN}"}
    response = client.get("/api/models/milldem/sag", headers=headers)
    assert response.status_code == 200
    result = response.json()
    assert result["graph_revision"] == "2.6.0" and result["input_sha256"] == model.digest(result["inputs"])
    assert result["interpretation"] == "uncalibrated_reduced_2d_simulation"
    path.write_text("invalid", encoding="utf-8")
    assert client.get("/api/models/milldem/sag", headers=headers).json()["detail"] == "model_configuration_invalid"


def test_adversarial_model_execution_does_not_block_observation_reads(monkeypatch):
    import httpx

    bindings = tuple({"tag_id": t, "asset_id": "SAG", "unit": u, "node_id": t,
                      "freshness_basis": "server"} for t, u in (("SAG.speed", "rpm"), ("SAG.fill", "%")))
    config = GatewayConfig(endpoint="opc.tcp://127.0.0.1:12345", token=TOKEN, bindings=bindings,
                           allow_local_test=True, milldem_config_path="test-geometry")
    monkeypatch.setattr(model, "load_geometry", lambda _: GEOMETRY)

    async def run():
        started, release = asyncio.Event(), asyncio.Event()

        class Reader:
            calls = 0

            async def read(self):
                self.calls += 1
                return records(datetime.now(UTC).isoformat())

        async def slow_model(snapshot, geometry):
            assert len(snapshot) == 2 and geometry == GEOMETRY
            started.set()
            await release.wait()
            return {"state": "available"}

        monkeypatch.setattr(model, "execute", slow_model)
        reader = Reader()
        app = create_app(config, reader)
        headers = {"Authorization": f"Bearer {TOKEN}"}
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            simulation = asyncio.create_task(client.get("/api/models/milldem/sag", headers=headers))
            try:
                await asyncio.wait_for(started.wait(), 2)
                observation = await asyncio.wait_for(client.get("/api/observations", headers=headers), 1)
                assert observation.status_code == 200 and len(observation.json()["records"]) == 2
                busy = await asyncio.wait_for(client.get("/api/models/milldem/sag", headers=headers), 1)
                assert busy.status_code == 409 and busy.json()["detail"] == "model_busy"
            finally:
                release.set()
                result = await asyncio.wait_for(simulation, 2)
            assert result.status_code == 200 and reader.calls == 2

    asyncio.run(run())


@pytest.mark.skipif(os.environ.get("OREBRIDGE_TEST_REAL_MILLDEM") != "1", reason="opt-in pinned simulation")
def test_real_opc_to_pinned_milldem_worker(tmp_path):
    import socket
    import httpx
    from jsonschema import Draft202012Validator, FormatChecker
    from asyncua import Server, ua

    async def run():
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        server = Server()
        await server.init()
        endpoint = f"opc.tcp://127.0.0.1:{port}"
        server.set_endpoint(endpoint)
        ns = await server.register_namespace("urn:orebridge:milldem-test")
        bindings = []
        for row in records(datetime.now(UTC).isoformat()):
            value = float(row["value"])
            node = await server.nodes.objects.add_variable(ua.NodeId(row["tag_id"], ns), row["tag_id"], value)
            dv = ua.DataValue(ua.Variant(value, ua.VariantType.Double))
            dv.SourceTimestamp = datetime.now(UTC)
            await node.write_value(dv)
            bindings.append({"tag_id": row["tag_id"], "asset_id": "SAG", "unit": row["unit"],
                             "node_id": node.nodeid.to_string(), "freshness_basis": "source"})
        path = tmp_path / "geometry.json"
        path.write_text(json.dumps(GEOMETRY), encoding="utf-8")
        config = GatewayConfig(endpoint=endpoint, token=TOKEN, bindings=tuple(bindings),
                               allow_local_test=True, milldem_config_path=str(path))
        async with server:
            app = create_app(config)
            async with app.router.lifespan_context(app):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
                    response = await client.get("/api/models/milldem/sag", headers={"Authorization": f"Bearer {TOKEN}"})
                    assert response.status_code == 200, response.text
                    return response.json()

    result = asyncio.run(run())
    schema = json.loads((Path(__file__).resolve().parents[1] / "docs/contracts/schemas/live-milldem.schema.json")
                        .read_text(encoding="utf-8"))
    Draft202012Validator(schema, format_checker=FormatChecker()).validate(result)
    assert result["engine"]["version"] == "0.3.1"
    assert result["metrics"]["n_particles"] > 0 and result["metrics"]["steps"] > 0
