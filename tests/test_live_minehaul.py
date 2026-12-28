"""Real pinned MineHaul scenario and read-only admission checks."""
from datetime import UTC, datetime, timedelta
import asyncio
import json
from pathlib import Path

from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator, FormatChecker
import pytest

from app.gateway import GatewayConfig
from app.main import create_app
from app.services import live_minehaul as model

TOKEN = "test-token-at-least-24-characters"


def records(now):
    return [{"tag_id": tag, "asset_id": "TRK", "unit": unit, "value": value,
             "source_time": now, "server_time": now, "receipt_time": now,
             "freshness_basis": "server", "sequence": 1, "quality": "good"}
            for tag, unit, value in (("TRK.payload", "t", 130), ("TRK.cycle", "s", 1200))]


def scenario():
    import minehaulsim
    spec = json.loads(minehaulsim.generate_open_pit(seed=7).to_json())
    for key in ("trucks", "loaders", "dumps"):
        spec[key] = spec[key][:1]
    spec.pop("topo", None)
    return {"spec": spec, "same_truck_route_confirmed": True}


def test_admission_rejects_unsafe_snapshots():
    now = datetime.now(UTC)
    rows = records(now.isoformat())
    assert model.admit(rows, now.isoformat()) == rows
    for bad in (rows[:1], rows + rows[:1], [{**rows[0], "quality": "bad"}, rows[1]],
                [{**rows[0], "unit": "kg"}, rows[1]], [{**rows[0], "sequence": 2}, rows[1]],
                [{**rows[0], "server_time": (now-timedelta(seconds=6)).isoformat()}, rows[1]],
                [rows[0], {**rows[1], "value": 0}]):
        with pytest.raises(ValueError):
            model.admit(bad, now.isoformat())
    with pytest.raises(ValueError):
        model.config_value({"spec": {}, "same_truck_route_confirmed": False})


def test_adversarial_real_engine_and_authenticated_route(tmp_path):
    from minehaulsim.equipment.catalog import TRUCKS
    settings = scenario()
    nominal = TRUCKS[settings["spec"]["trucks"][0]["unit_name"]].payload_mean_t
    path = tmp_path / "scenario.json"
    path.write_text(json.dumps(settings), encoding="utf-8")

    class Reader:
        async def read(self):
            rows = records(datetime.now(UTC).isoformat())
            rows[0]["value"] = nominal
            return rows

    bindings = tuple({"tag_id": tag, "asset_id": "TRK", "unit": unit, "node_id": tag,
                      "freshness_basis": "server"} for tag, unit in model.TAGS)
    config = GatewayConfig(endpoint="opc.tcp://127.0.0.1:12345", token=TOKEN, bindings=bindings,
                           allow_local_test=True, minehaul_config_path=str(path))
    client = TestClient(create_app(config, Reader()))
    assert client.get("/api/models/minehaul/trk").status_code == 401
    headers = {"Authorization": f"Bearer {TOKEN}"}
    response = client.get("/api/models/minehaul/trk", headers=headers)
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["engine"]["version"] == model.VERSION
    assert result["metrics"]["cycles"] > 0
    assert result["metrics"]["observed_equivalent_tph"] == pytest.approx(3*nominal)
    assert result["input_sha256"] == model.digest(result["inputs"])
    schema = Path(__file__).resolve().parents[1] / "docs/contracts/schemas/live-minehaul.schema.json"
    Draft202012Validator(json.loads(schema.read_text(encoding="utf-8")), format_checker=FormatChecker()).validate(result)
    from app.services.commissioning_models import check_models
    checks = asyncio.run(check_models(config, Reader(), ['minehaul_trk']))
    assert checks['minehaul_trk']['state'] == 'passed', checks
    assert checks['minehaul_trk']['evidence'][0]['engine_id'] == 'minehaulsim'
    assert len(checks['minehaul_trk']['evidence'][0]['input_sha256']) == 64
    path.write_text("{}", encoding="utf-8")
    assert client.get("/api/models/minehaul/trk", headers=headers).status_code == 503


def test_payload_must_match_catalog_class(monkeypatch):
    async def worker(_):
        return {"nominal_payload_t": 300}
    monkeypatch.setattr(model, "run_model", worker)
    with pytest.raises(ValueError, match="payload_class_mismatch"):
        asyncio.run(model.execute(records(datetime.now(UTC).isoformat()), scenario()))
