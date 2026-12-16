from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from app.main import create_app
from app.gateway import GatewayConfig
from app.services.live_reconciliation import TAGS, flotation_wls


def records(now):
    return [{"tag_id": tag, "asset_id": "FL1", "unit": "t/h", "value": value,
             "source_time": now, "server_time": now, "receipt_time": now,
             "freshness_basis": "source", "sequence": 42, "quality": "good"}
            for tag, value in zip(TAGS, (720, 20, 700), strict=True)]


def test_solver_uses_one_snapshot_and_refuses_invalid_inputs():
    now = datetime.now(UTC)
    rows = records(now.isoformat())
    result = flotation_wls(rows, now.isoformat())
    assert result["state"] == "available" and result["sequence"] == 42
    assert result["estimates"] == [720, 20, 700]
    assert flotation_wls(rows[:2], now.isoformat())["reason"] == "missing"
    assert flotation_wls(rows + [rows[0]], now.isoformat())["reason"] == "invalid"
    assert flotation_wls([{**rows[0], "quality": "bad"}, *rows[1:]], now.isoformat())["reason"] == "invalid"
    assert flotation_wls([{**rows[0], "sequence": 41}, *rows[1:]], now.isoformat())["reason"] == "invalid"
    skewed = [{**rows[0], "source_time": (now - timedelta(seconds=6)).isoformat()}, *rows[1:]]
    assert flotation_wls(skewed, now.isoformat())["reason"] == "skew"
    stale = [{**rows[0], "source_time": (now - timedelta(seconds=20)).isoformat()}, *rows[1:]]
    assert flotation_wls(stale, now.isoformat())["reason"] == "invalid"
    negative = [{**row, "value": value} for row, value in zip(rows, (0, 1, 0), strict=True)]
    assert flotation_wls(negative, now.isoformat())["reason"] == "outside-domain"


def test_solver_failure_keeps_observations_available(monkeypatch):
    from pipeline.model import reconciliation

    def fail(*args, **kwargs):
        raise ValueError("solver failure")

    monkeypatch.setattr(reconciliation, "weighted_reconcile", fail)
    now = datetime.now(UTC).isoformat()
    assert flotation_wls(records(now), now)["reason"] == "solver-unavailable"


def test_authenticated_opt_in_uses_the_same_read():
    rows = records(datetime.now(UTC).isoformat())

    class Reader:
        calls = 0

        async def read(self):
            self.calls += 1
            return rows

    reader = Reader()
    binding = {"tag_id": "FL1.feed", "asset_id": "FL1", "unit": "t/h",
               "node_id": "ns=2;s=feed", "freshness_basis": "source"}
    token = "test-token-123456789012345678"
    config = GatewayConfig(endpoint="opc.tcp://127.0.0.1:4840", token=token,
                           bindings=(binding,), allow_local_test=True)
    client = TestClient(create_app(config, reader))
    assert client.get("/api/observations?analysis=flotation").status_code == 401
    headers = {"Authorization": f"Bearer {token}"}
    plain = client.get("/api/observations", headers=headers).json()
    assert "analysis" not in plain
    result = client.get("/api/observations?analysis=flotation", headers=headers).json()
    assert reader.calls == 2 and result["records"] == rows
    assert result["analysis"]["state"] == "available"
    assert result["analysis"]["engine"]["id"] == "orebridge.reference.weighted_reconcile"
    assert client.get("/api/observations?analysis=unknown", headers=headers).status_code == 422
