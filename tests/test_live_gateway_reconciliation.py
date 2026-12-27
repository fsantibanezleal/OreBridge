import asyncio
from datetime import UTC, datetime, timedelta
import socket

from fastapi.testclient import TestClient

from app.main import create_app
from app.gateway import GatewayConfig
from app.services.live_reconciliation import TAGS, flotation_huber, flotation_wls, parse_sigma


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


def test_adversarial_reconciliation_validates_the_same_clock_used_for_alignment():
    now = datetime.now(UTC)
    stamp = now.isoformat()
    old = (now - timedelta(seconds=30)).isoformat()
    for asset in ("FL1", "FL2"):
        base = [{**r, "tag_id": r["tag_id"].replace("FL1", asset), "asset_id": asset}
                for r in records(stamp)]
        for solve in (flotation_wls, flotation_huber):
            server_stale = [{**r, "freshness_basis": "server", "server_time": old} for r in base]
            assert solve(server_stale, now=stamp, asset=asset)["reason"] == "invalid"
            server_fresh = [{**r, "freshness_basis": "server", "source_time": old} for r in base]
            assert solve(server_fresh, now=stamp, asset=asset)["state"] == "available"
            missing_basis = [{k: v for k, v in r.items() if k != "freshness_basis"} for r in base]
            assert solve(missing_basis, now=stamp, asset=asset)["reason"] == "invalid"
            unknown_basis = [{**r, "freshness_basis": "unknown"} for r in base]
            assert solve(unknown_basis, now=stamp, asset=asset)["reason"] == "invalid"


def test_adversarial_flotation_analysis_does_not_block_other_observations(monkeypatch):
    import httpx
    import threading
    from app.services import live_reconciliation

    token = "test-token-123456789012345678"
    binding = {"tag_id": "FL1.feed", "asset_id": "FL1", "unit": "t/h",
               "node_id": "ns=2;s=feed", "freshness_basis": "source"}
    config = GatewayConfig(endpoint="opc.tcp://127.0.0.1:12345", token=token,
                           bindings=(binding,), allow_local_test=True)
    started, release = threading.Event(), threading.Event()
    original = live_reconciliation.flotation_wls

    def slow_wls(rows, **kwargs):
        if not kwargs:
            started.set()
            if not release.wait(5):
                raise RuntimeError("test timed out")
        return original(rows, **kwargs)

    monkeypatch.setattr(live_reconciliation, "flotation_wls", slow_wls)

    class Reader:
        async def read(self):
            return records(datetime.now(UTC).isoformat())

    async def run():
        headers = {"Authorization": f"Bearer {token}"}
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=create_app(config, Reader())),
                                     base_url="http://test") as client:
            analysis = asyncio.create_task(client.get("/api/observations?analysis=flotation", headers=headers))
            try:
                assert await asyncio.to_thread(started.wait, 2)
                response = await asyncio.wait_for(client.get("/api/observations", headers=headers), 1)
                assert response.status_code == 200
            finally:
                release.set()
                result = await asyncio.wait_for(analysis, 3)
            assert result.status_code == 200
            assert result.json()["analysis"]["state"] == "available"

    asyncio.run(run())


def test_solver_failure_keeps_observations_available(monkeypatch):
    from pipeline.model import reconciliation

    def fail(*args, **kwargs):
        raise ValueError("solver failure")

    monkeypatch.setattr(reconciliation, "weighted_reconcile", fail)
    now = datetime.now(UTC).isoformat()
    assert flotation_wls(records(now), now)["reason"] == "solver-unavailable"


def test_huber_uncertainty_and_refusal(monkeypatch):
    import pytest
    from pipeline.model import reconciliation

    for value in ('', '1,2', '1,2,nan', '1,2,0', '1,2,inf', '1,2,1000001'):
        with pytest.raises(ValueError, match='invalid_uncertainty'):
            parse_sigma(value)
    assert parse_sigma('10,2,10') == (10, 2, 10)
    now = datetime.now(UTC).isoformat()
    rows = records(now)
    rows[0]['value'] = 740
    result = flotation_huber(rows, (10, 2, 10), now)
    assert result['state'] == 'available' and result['sequence'] == 42
    assert result['converged'] and 1 <= result['iterations'] <= 30
    assert abs(result['estimates'][0] - sum(result['estimates'][1:])) < 1e-8
    assert result['scores'][0] > 0
    saturated = [{**row, 'value': value} for row, value in zip(rows, (800, 20, 700), strict=True)]
    robust = flotation_huber(saturated, (10, 2, 3), now)
    assert all(abs(a - b) < 1e-7 for a, b in zip(robust['estimates'], (721.95, 20.6, 701.35), strict=True))
    assert robust['converged'] and robust['iterations'] == 7
    assert flotation_huber(rows[:2], now=now)['reason'] == 'missing'

    def fail(*args, **kwargs):
        raise ValueError('solver failure')

    monkeypatch.setattr(reconciliation, 'robust_reconcile', fail)
    assert flotation_huber(rows, now=now)['reason'] == 'solver-unavailable'


def test_huber_refuses_unconverged_solution(monkeypatch):
    from pipeline.model import reconciliation

    original = reconciliation.robust_reconcile

    def unconverged(*args, **kwargs):
        return {**original(*args, **kwargs), 'converged': False}

    monkeypatch.setattr(reconciliation, 'robust_reconcile', unconverged)
    now = datetime.now(UTC).isoformat()
    result = flotation_huber(records(now), now=now)
    assert result['state'] == 'unavailable' and result['reason'] == 'solver-unavailable'
    assert result['estimates'] == [] and result['sequence'] is None



def test_adversarial_cleaner_reconciliation_is_separate_and_snapshot_bound():
    now = datetime.now(UTC).isoformat()
    rougher = records(now)
    cleaner = [{**row, "tag_id": row["tag_id"].replace("FL1", "FL2"), "asset_id": "FL2"}
               for row in rougher]
    cleaner[0]["value"] = 800
    mixed = rougher + cleaner
    wls = flotation_wls(mixed, now, asset="FL2")
    huber = flotation_huber(mixed, (10, 2, 3), now, asset="FL2")
    assert wls["tag_ids"] == ["FL2.feed", "FL2.concentrate", "FL2.tailings"]
    assert wls["sequence"] == huber["sequence"] == 42
    assert abs(sum(wls["estimates"][1:]) - wls["estimates"][0]) < 1e-8
    assert all(abs(a - b) < 1e-7 for a, b in zip(huber["estimates"], (721.95, 20.6, 701.35), strict=True))
    assert flotation_wls(rougher, now, asset="FL2")["reason"] == "missing"
    assert flotation_huber([*cleaner, cleaner[0]], now=now, asset="FL2")["reason"] == "invalid"
    stale = [{**cleaner[0], "source_time": (datetime.now(UTC) - timedelta(seconds=30)).isoformat()}, *cleaner[1:]]
    assert flotation_wls(stale, now, asset="FL2")["reason"] == "invalid"
    assert flotation_wls([{**cleaner[0], "sequence": 41}, *cleaner[1:]], now, asset="FL2")["reason"] == "invalid"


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
    assert result['huber']['state'] == 'available'
    assert result['huber']['sequence'] == result['analysis']['sequence']
    custom = client.get('/api/observations?analysis=flotation&sigma=4,3,2', headers=headers).json()
    assert custom['huber']['sigma'] == [4, 3, 2] and reader.calls == 3
    assert custom['cleaner_analysis']['reason'] == 'missing'
    cleaner = [{**row, "tag_id": row["tag_id"].replace("FL1", "FL2"), "asset_id": "FL2"} for row in rows]
    rows.extend(cleaner)
    both = client.get('/api/observations?analysis=flotation&sigma=4,3,2&cleaner_sigma=8,4,6', headers=headers).json()
    assert both['analysis']['state'] == both['cleaner_analysis']['state'] == 'available'
    assert both['cleaner_huber']['sigma'] == [8, 4, 6]
    assert both['huber']['sigma'] == [4, 3, 2]
    assert client.get('/api/observations?analysis=flotation&cleaner_sigma=0,1,2', headers=headers).status_code == 422
    assert client.get('/api/observations?cleaner_sigma=1,2,3', headers=headers).status_code == 422
    assert client.get('/api/observations?analysis=flotation&sigma=0,2,10', headers=headers).status_code == 422
    assert client.get('/api/observations?sigma=1,2,3', headers=headers).status_code == 422
    assert client.get("/api/observations?analysis=unknown", headers=headers).status_code == 422


def test_real_opc_snapshot_executes_wls_and_refuses_stale_source():
    from asyncua import Server, ua

    async def run():
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        server = Server()
        await server.init()
        endpoint = f"opc.tcp://127.0.0.1:{port}"
        server.set_endpoint(endpoint)
        ns = await server.register_namespace("urn:orebridge:wls-test")
        nodes, bindings = [], []
        for tag, value in zip(TAGS, (723.0, 20.0, 700.0), strict=True):
            node = await server.nodes.objects.add_variable(ua.NodeId(tag, ns), tag, value)
            nodes.append(node)
            bindings.append({"tag_id": tag, "asset_id": "FL1", "unit": "t/h",
                             "node_id": node.nodeid.to_string(), "freshness_basis": "source"})
        token = "test-token-123456789012345678"
        config = GatewayConfig(endpoint=endpoint, token=token, bindings=tuple(bindings), allow_local_test=True)

        def request_snapshot():
            with TestClient(create_app(config)) as client:
                headers = {"Authorization": f"Bearer {token}"}
                return client.get("/api/observations?analysis=flotation", headers=headers).json()

        async with server:
            first = await asyncio.to_thread(request_snapshot)
            assert all(row["quality"] == "good" for row in first["records"])
            assert first["analysis"]["state"] == "available"
            assert first["analysis"]["sequence"] == first["records"][0]["sequence"]
            assert first['huber']['state'] == 'available'
            assert first['huber']['sequence'] == first['analysis']['sequence']
            assert all(abs(a - b) < 1e-8 for a, b in zip(first["analysis"]["estimates"], (722, 21, 701), strict=True))
            dv = ua.DataValue(ua.Variant(723.0, ua.VariantType.Double))
            dv.SourceTimestamp = datetime.now(UTC) - timedelta(minutes=2)
            await nodes[0].write_value(dv)
            second = await asyncio.to_thread(request_snapshot)
            assert second["records"][0]["quality"] == "bad"
            assert second["analysis"]["state"] == "unavailable"
            assert second['huber']['state'] == 'unavailable'

    asyncio.run(run())
