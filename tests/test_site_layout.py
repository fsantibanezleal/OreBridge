"""Site layout is optional, authenticated and bound to the canonical graph."""

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator

from app.gateway import GatewayConfig
from app.main import create_app
from app.site_layout import load_site_layout

GRAPH = json.loads((Path(__file__).resolve().parents[1] / "data/derived/plant.json").read_text(encoding="utf-8"))
TOKEN = "test-local-gateway-token-32-characters"
ROOT = Path(__file__).resolve().parents[1]


def test_example_matches_published_schema_and_graph():
    schema = json.loads((ROOT / "docs/contracts/schemas/site-layout.schema.json").read_text(encoding="utf-8"))
    example = json.loads((ROOT / "docs/contracts/examples/site-layout.json").read_text(encoding="utf-8"))
    Draft202012Validator(schema).validate(example)
    assert example["graph_id"] == GRAPH["id"] and example["graph_revision"] == GRAPH["revision"]
    assert {a["id"] for a in example["assets"]} == {a["id"] for a in GRAPH["assets"]}


def layout():
    return {"schema": "orebridge.site-layout/v1", "graph_id": GRAPH["id"],
            "graph_revision": GRAPH["revision"], "site_label": "Commissioning test",
            "provenance": "operator_supplied_unverified",
            "assets": [{key: asset[key] for key in ("id", "position", "size")} for asset in GRAPH["assets"]]}


def config(path=None):
    binding = {"tag_id": "ROM.feed", "asset_id": "ROM", "unit": "t/h",
               "node_id": "ns=2;s=feed", "freshness_basis": "server"}
    return GatewayConfig(endpoint="opc.tcp://127.0.0.1:4840", token=TOKEN, bindings=(binding,),
                         allow_local_test=True, site_layout_path=str(path) if path else None)


def test_layout_endpoint_requires_auth_and_freezes_validated_document(tmp_path):
    path = tmp_path / "layout.json"
    document = layout()
    path.write_text(json.dumps(document), encoding="utf-8")
    client = TestClient(create_app(config(path)))
    path.write_text("{}", encoding="utf-8")
    assert client.get("/api/site-layout").status_code == 401
    response = client.get("/api/site-layout", headers={"Authorization": f"Bearer {TOKEN}"})
    assert response.status_code == 200 and response.json() == document
    assert TestClient(create_app(config())).get(
        "/api/site-layout", headers={"Authorization": f"Bearer {TOKEN}"}).status_code == 404


@pytest.mark.parametrize("defect", ["revision", "missing", "duplicate", "unknown", "nan", "size", "provenance"])
def test_adversarial_invalid_layout_fails_closed(tmp_path, defect):
    document = layout()
    if defect == "revision":
        document["graph_revision"] = "other"
    elif defect == "missing":
        document["assets"].pop()
    elif defect == "duplicate":
        document["assets"][0] = document["assets"][1]
    elif defect == "unknown":
        document["assets"][0]["id"] = "unknown"
    elif defect == "nan":
        document["assets"][0]["position"] = [0, float("nan"), 0]
    elif defect == "size":
        document["assets"][0]["size"] = [1, 0, 1]
    else:
        document["provenance"] = "surveyed"
    path = tmp_path / "layout.json"
    path.write_text(json.dumps(document), encoding="utf-8")
    with pytest.raises(ValueError):
        load_site_layout(str(path), GRAPH)
    client = TestClient(create_app(config(path)))
    assert client.get("/health").json()["source_configuration"] == "invalid"
    assert client.get("/api/site-layout", headers={"Authorization": f"Bearer {TOKEN}"}).status_code == 503
