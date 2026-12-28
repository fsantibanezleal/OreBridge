"""Operator graph admission and read-only source identity."""
import asyncio
from copy import deepcopy
from datetime import UTC, datetime
import json
from pathlib import Path
import socket

import httpx
import pytest
from fastapi.testclient import TestClient

from app.gateway import GatewayConfig, OPCReader
from app.main import create_app
from app.site_graph import load_site_graph, reference_graph, validate_site_graph

ROOT = Path(__file__).resolve().parents[1]
EXAMPLE = ROOT / "docs/contracts/examples/site-plant-graph.json"
TOKEN = "test-local-gateway-token-32-characters"


def graph():
    return json.loads(EXAMPLE.read_text(encoding="utf-8"))


def config(path, endpoint="opc.tcp://127.0.0.1:4840"):
    return GatewayConfig(endpoint=endpoint, token=TOKEN, allow_local_test=True, site_graph_path=str(path),
                         bindings=({"tag_id": "MILL_A.discharge", "asset_id": "MILL_A", "unit": "t/h",
                                    "node_id": "ns=2;s=discharge", "freshness_basis": "source"},))


@pytest.mark.parametrize("defect", ["duplicate", "dangling", "wrong-tag", "wrong-unit", "bad-size",
                                    "nonfinite", "canonical-kind", "wrong-provenance", "unknown-stage"])
def test_adversarial_site_graph_refuses_invalid_identity_and_geometry(defect):
    g = graph()
    if defect == "duplicate":
        g["assets"][1]["id"] = g["assets"][0]["id"]
    elif defect == "dangling":
        g["streams"][0]["target"] = "ABSENT"
    elif defect == "wrong-tag":
        g["streams"][0]["observation_tag"] = "CELL_A.missing"
    elif defect == "wrong-unit":
        g["streams"][0]["unit"] = "m3/h"
    elif defect == "bad-size":
        g["assets"][0]["size"][1] = 0
    elif defect == "nonfinite":
        g["streams"][0]["nominal"] = float("nan")
    elif defect == "canonical-kind":
        g["assets"][0]["id"] = "FL1"
    elif defect == "wrong-provenance":
        g["provenance"] = "authored_synthetic"
    else:
        g["assets"][0]["stage"] = "unknown"
    with pytest.raises(ValueError):
        validate_site_graph(g)


def test_site_graph_is_frozen_and_authenticated(tmp_path):
    path = tmp_path / "site.json"
    original = graph()
    path.write_text(json.dumps(original), encoding="utf-8")

    class Reader:
        async def read(self):
            return []

    client = TestClient(create_app(config(path), Reader()))
    path.write_text("{}", encoding="utf-8")
    headers = {"Authorization": f"Bearer {TOKEN}"}
    assert client.get("/api/site-graph").status_code == 401
    assert client.get("/api/site-graph", headers=headers).json() == original
    assert client.get("/api/observations", headers=headers).json()["graph_revision"] == original["revision"]
    assert client.get("/api/plant").json()["provenance"] == "authored_synthetic"
    assert TestClient(create_app(config(path), Reader())).get("/api/site-graph", headers=headers).status_code == 503
    with pytest.raises(ValueError):
        load_site_graph(path)


def test_adversarial_site_binding_cannot_use_reference_or_wrong_asset(tmp_path):
    path = tmp_path / "site.json"
    path.write_text(json.dumps(graph()), encoding="utf-8")
    cfg = config(path)
    assert cfg.validate()[0]["tag_id"] == "MILL_A.discharge"
    from dataclasses import replace
    for patch in ({"asset_id": "CELL_A"}, {"unit": "m3/h"}, {"tag_id": "ROM.feed"}):
        binding = {**cfg.bindings[0], **patch}
        with pytest.raises(ValueError):
            replace(cfg, bindings=(binding,)).validate()


def test_site_graph_preserves_canonical_engine_binding_and_refuses_absent_inputs(tmp_path):
    from app.services.live_reconciliation import TAGS

    reference = reference_graph()
    g = {**reference, "id": "operator-flotation-test", "revision": "site-1",
         "provenance": "operator_supplied_unverified",
         "assets": [a for a in reference["assets"] if a["id"] == "FL1"],
         "streams": [], "tags": [t for t in reference["tags"] if t["tag_id"] in TAGS]}
    path = tmp_path / "site.json"
    path.write_text(json.dumps(g), encoding="utf-8")
    validate_site_graph(g)
    stamp = datetime.now(UTC).isoformat()
    rows = [{"tag_id": tag, "asset_id": "FL1", "unit": "t/h", "value": value,
             "source_time": stamp, "server_time": stamp, "receipt_time": stamp,
             "freshness_basis": "source", "sequence": 1, "quality": "good"}
            for tag, value in zip(TAGS, (720, 20, 700), strict=True)]

    class Reader:
        async def read(self):
            return rows

    bindings = tuple({"tag_id": t["tag_id"], "asset_id": t["asset_id"], "unit": t["unit"],
                      "node_id": f"ns=2;s={i}", "freshness_basis": "source"} for i, t in enumerate(g["tags"]))
    cfg = GatewayConfig(endpoint="opc.tcp://127.0.0.1:4840", token=TOKEN, bindings=bindings,
                        allow_local_test=True, site_graph_path=str(path))
    client = TestClient(create_app(cfg, Reader()))
    response = client.get("/api/observations?analysis=flotation", headers={"Authorization": f"Bearer {TOKEN}"}).json()
    assert response["graph_revision"] == "site-1"
    assert response["analysis"]["state"] == "available"
    assert response["cleaner_analysis"]["state"] == "unavailable"
    changed = json.loads(json.dumps(g))
    changed["tags"][0]["unit"] = "kg/s"
    with pytest.raises(ValueError, match="canonical_tag_identity_conflict"):
        validate_site_graph(changed)


def test_real_opc_site_graph_identity_and_measurement(tmp_path):
    async def run():
        from asyncua import Server, ua

        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        endpoint = f"opc.tcp://127.0.0.1:{port}"
        server = Server()
        await server.init()
        server.set_endpoint(endpoint)
        ns = await server.register_namespace("urn:orebridge:site-graph-test")
        node = await server.nodes.objects.add_variable(ua.NodeId("discharge", ns), "discharge", 720.0)
        stamp = ua.DataValue(ua.Variant(720.0, ua.VariantType.Double))
        stamp.SourceTimestamp = datetime.now(UTC)
        await node.write_value(stamp)
        path = tmp_path / "site.json"
        path.write_text(json.dumps(graph()), encoding="utf-8")
        from dataclasses import replace
        cfg = config(path, endpoint)
        cfg = replace(cfg, bindings=({**cfg.bindings[0], "node_id": node.nodeid.to_string()},)).snapshot_graph()
        reader = OPCReader(cfg)
        async with server:
            try:
                app = create_app(cfg, reader)
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
                    headers = {"Authorization": f"Bearer {TOKEN}"}
                    site = (await client.get("/api/site-graph", headers=headers)).json()
                    snapshot = (await client.get("/api/observations", headers=headers)).json()
                    assert snapshot["graph_revision"] == site["revision"] == "test-1"
                    assert snapshot["records"][0]["tag_id"] == "MILL_A.discharge"
                    assert snapshot["records"][0]["value"] == 720
                    assert snapshot["records"][0]["quality"] == "good"
            finally:
                await reader.close()

    asyncio.run(run())
