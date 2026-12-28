"""Gateway security and an actual OPC UA server/client round trip."""

import asyncio
import socket
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app.gateway import GatewayConfig, OPCReader
from app.main import create_app

TOKEN = "test-local-gateway-token-32-characters"
BINDING = {
    "tag_id": "ROM.feed",
    "asset_id": "ROM",
    "unit": "t/h",
    "node_id": "ns=2;s=feed",
    "minimum": 0,
    "freshness_basis": "server",
}


def config(**kwargs):
    return GatewayConfig(
        endpoint="opc.tcp://127.0.0.1:4840", token=TOKEN, bindings=(BINDING,), allow_local_test=True, **kwargs
    )


def test_adversarial_token_and_allowlist():
    class Reader:
        async def read(self):
            return []

    client = TestClient(create_app(config(), Reader()))
    assert client.get("/api/observations").status_code == 401
    assert client.get("/api/observations", headers={"Authorization": "Bearer wrong"}).status_code == 401
    r = client.get("/api/observations?node_id=ns=2;s=unlisted", headers={"Authorization": f"Bearer {TOKEN}"})
    assert r.status_code == 200 and r.json()["records"] == []
    assert (
        client.options(
            "/api/observations",
            headers={"Origin": "https://evil.invalid", "Access-Control-Request-Method": "GET"},
        ).status_code
        == 400
    )


def test_adversarial_remote_security():
    with pytest.raises(ValueError, match="signed_encrypted"):
        GatewayConfig(endpoint="opc.tcp://plant.invalid:4840", token=TOKEN, bindings=(BINDING,)).validate()
    with pytest.raises(ValueError, match="wildcard"):
        config(origins=("*",)).validate()


@pytest.mark.parametrize("case,reason", [
    ("missing", "timestamp_missing"), ("quality", "source_quality"),
    ("stale", "stale"), ("bounds", "engineering_domain"),
    ("invalid", "invalid_observation"),
])
def test_gateway_reports_bounded_refusal_reason(monkeypatch, case, reason):
    from types import SimpleNamespace

    async def run():
        now = datetime.now(UTC)
        dv = SimpleNamespace(
            SourceTimestamp=None if case == "missing" else now,
            ServerTimestamp=None if case == "missing" else now - timedelta(minutes=2) if case == "stale" else now,
            StatusCode=None if case == "quality" else SimpleNamespace(is_good=lambda: True),
            Value=SimpleNamespace(Value=-1.0 if case == "bounds" else float("nan") if case == "invalid" else 1.0),
        )
        class Client:
            async def connect(self, *, auto_reconnect): pass
            def get_node(self, node): return node
            async def read_attributes(self, nodes): return [dv]
            async def disconnect(self): pass

        reader = OPCReader(config())
        monkeypatch.setattr(reader, "_new_client", Client)
        result = (await reader.read())[0]
        assert result["value"] is None and result["quality"] == "bad"
        assert result["rejection_reason"] == reason
        await reader.close()

    asyncio.run(run())


def test_adversarial_no_writes_or_traversal():
    client = TestClient(create_app())
    assert client.post("/api/observations", json={"value": 9}).status_code == 405
    assert client.get("/api/artifacts/%2e%2e/%2e%2e/product.json").status_code != 200
    assert client.get("/health").json()["read_only"] is True


def test_adversarial_gateway_preserves_missing_source_with_server_confirmation(monkeypatch):
    from dataclasses import replace
    from types import SimpleNamespace

    async def run():
        now = datetime.now(UTC)
        value = SimpleNamespace(SourceTimestamp=None, ServerTimestamp=now,
            StatusCode=SimpleNamespace(is_good=lambda: True), Value=SimpleNamespace(Value=720.0))

        class Client:
            async def connect(self, *, auto_reconnect): pass
            def get_node(self, node): return node
            async def read_attributes(self, nodes): return [value]
            async def disconnect(self): pass

        reader = OPCReader(config())
        monkeypatch.setattr(reader, "_new_client", Client)
        first, second = (await reader.read())[0], (await reader.read())[0]
        assert first["source_time"] is None and first["quality"] == "good" and first["value"] == 720
        assert second["sequence"] > first["sequence"] and second["quality"] == "good"
        value.ServerTimestamp = now - timedelta(minutes=1)
        assert (await reader.read())[0]["rejection_reason"] == "out_of_order"
        value.ServerTimestamp = None
        assert (await reader.read())[0]["rejection_reason"] == "timestamp_missing"
        await reader.close()

        source_reader = OPCReader(replace(config(), bindings=({**BINDING, "freshness_basis": "source"},)))
        value.ServerTimestamp = now
        monkeypatch.setattr(source_reader, "_new_client", Client)
        assert (await source_reader.read())[0]["rejection_reason"] == "timestamp_missing"
        await source_reader.close()

    asyncio.run(run())


@pytest.mark.parametrize("bindings", [(dict(BINDING, tag_id="unknown"),), ({"node_id": "private-node"},)])
def test_adversarial_invalid_configuration_is_not_reported_as_ready(bindings):
    cfg = GatewayConfig(endpoint="opc.tcp://127.0.0.1:4840", token=TOKEN,
                        bindings=bindings, allow_local_test=True)
    client = TestClient(create_app(cfg))
    health = client.get("/health").json()
    assert health["source_configured"] is False
    assert health["source_configuration"] == "invalid"
    response = client.get("/api/observations", headers={"Authorization": f"Bearer {TOKEN}"})
    assert response.status_code == 503
    assert "private-node" not in response.text and cfg.endpoint not in response.text


def test_configuration_health_does_not_claim_connectivity():
    assert TestClient(create_app(GatewayConfig())).get("/health").json()["source_configuration"] == "absent"
    health = TestClient(create_app(config())).get("/health").json()
    assert health["source_configured"] is True
    assert health["source_configuration"] == "configured"
    assert "connected" not in health


def test_adversarial_real_opc_stale():
    async def run():
        from asyncua import Server, ua

        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        server = Server()
        await server.init()
        server.set_endpoint(f"opc.tcp://127.0.0.1:{port}")
        ns = await server.register_namespace("urn:orebridge:local-test")
        node = await server.nodes.objects.add_variable(ua.NodeId("feed", ns), "feed", 720.0)
        await server.nodes.objects.add_variable(ua.NodeId("unlisted", ns), "unlisted", 999.0)
        cfg = GatewayConfig(
            endpoint=f"opc.tcp://127.0.0.1:{port}",
            token=TOKEN,
            bindings=(
                {**BINDING, "node_id": node.nodeid.to_string()},
                {**BINDING, "tag_id": "CR1.product", "asset_id": "CR1", "node_id": f"ns={ns};s=missing"},
            ),
            allow_local_test=True,
        )
        async with server:
            reader = OPCReader(cfg)
            records, timings = await reader.read_profiled()
            assert set(timings) == {"connect", "read", "validate", "total"}
            assert all(value >= 0 for value in timings.values())
            assert timings["total"] >= timings["connect"] + timings["read"]
            good = records[0]
            assert (
                records[1]["value"] is None
                and records[1]["quality"] == "bad"
                and records[1]["source_time"] is None
            )
            assert good["value"] == 720 and good["quality"] == "good"
            dv = ua.DataValue(ua.Variant(730.0, ua.VariantType.Double))
            dv.SourceTimestamp = datetime.now(UTC) - timedelta(minutes=3)
            dv.ServerTimestamp = datetime.now(UTC)
            await node.write_value(dv)
            # A source timestamp regression is rejected on a continuing session.
            assert (await reader.read())[0]["quality"] == "bad"
            await reader.close()
            reader = OPCReader(cfg)
            constant = (await reader.read())[0]
            assert constant["value"] == 730 and constant["quality"] == "good"
            # The real server confirms the constant value on read. A source-time
            # sampling policy instead refuses its old change timestamp.
            from dataclasses import replace

            await reader.close()
            reader = OPCReader(
                replace(cfg, bindings=tuple({**b, "freshness_basis": "source"} for b in cfg.bindings))
            )
            stale = (await reader.read())[0]
            assert stale["value"] is None and stale["quality"] == "bad"
            assert len(await reader.read()) == 2
            await reader.close()

    asyncio.run(run())

def test_session_reuse_failure_reconnect_and_shutdown(monkeypatch):
    from types import SimpleNamespace

    async def run():
        clients = []
        events = []
        active = 0

        class Client:
            def __init__(self):
                self.fail = False
                clients.append(self)

            async def set_security_string(self, value):
                events.append(("security", value))

            async def connect(self, *, auto_reconnect):
                assert auto_reconnect is False
                events.append(("connect", self))

            def get_node(self, node_id):
                return node_id

            async def read_attributes(self, nodes):
                nonlocal active
                assert active == 0
                active += 1
                try:
                    await asyncio.sleep(0)
                    if self.fail:
                        raise OSError("transport lost")
                    now = datetime.now(UTC)
                    return [SimpleNamespace(SourceTimestamp=now, ServerTimestamp=now,
                        Value=SimpleNamespace(Value=720.0),
                        StatusCode=SimpleNamespace(is_good=lambda: True)) for _ in nodes]
                finally:
                    active -= 1

            async def disconnect(self):
                events.append(("disconnect", self))

        reader = OPCReader(config())
        monkeypatch.setattr(reader, "_new_client", Client)
        a, b = await asyncio.gather(reader.read(), reader.read())
        assert a[0]["quality"] == b[0]["quality"] == "good"
        assert len(clients) == 1
        assert a[0]["sequence"] != b[0]["sequence"]
        clients[0].fail = True
        with pytest.raises(OSError, match="transport lost"):
            await reader.read()
        assert ("disconnect", clients[0]) in events
        assert (await reader.read())[0]["quality"] == "good"
        assert len(clients) == 2
        await reader.close()
        await reader.close()
        assert events.count(("disconnect", clients[1])) == 1

    asyncio.run(run())


def test_failed_connect_is_disposed_and_next_read_retries(monkeypatch):
    async def run():
        events = []

        class Client:
            async def set_security_string(self, value):
                events.append("security")

            async def connect(self, *, auto_reconnect):
                events.append("connect")
                raise OSError("unavailable")

            async def disconnect(self):
                events.append("disconnect")

        security = "Basic256Sha256,SignAndEncrypt,client.der,key.pem,server.der"
        reader = OPCReader(config(security_string=security))
        monkeypatch.setattr(reader, "_new_client", Client)
        for _ in range(2):
            with pytest.raises(OSError):
                await reader.read()
        assert events == ["security", "connect", "disconnect"] * 2
        await reader.close()

    asyncio.run(run())


@pytest.mark.parametrize("security", [
    "Basic256Sha256,SignAndEncrypt,client.der,key.pem",
    "Basic256Sha256,SignAndEncrypt,client.der,key.pem,",
    "Basic256Sha256,SignAndEncrypt,,key.pem,server.der",
    "Basic256Sha256,Sign,client.der,key.pem,server.der",
    "Basic256Sha256,SignAndEncrypt,client.der,key.pem,server.der,extra",
])
def test_remote_requires_explicit_server_certificate(security):
    with pytest.raises(ValueError, match="explicit_server_certificate_required"):
        GatewayConfig(endpoint="opc.tcp://plant.invalid:4840", token=TOKEN,
                      bindings=(BINDING,), security_string=security).validate()


def test_sequence_survives_normal_restart_and_local_clock_rollback(monkeypatch):
    import app.gateway as gateway

    ticks = iter([1_800_000_000_000_000_000, 1_799_999_999_000_000_000,
                  1_800_000_001_000_000_000])
    monkeypatch.setattr(gateway.time, "time_ns", lambda: next(ticks))
    first = OPCReader(config())
    first._next_sequence()
    initial = first.sequence
    first._next_sequence()
    assert first.sequence == initial + 1
    restarted = OPCReader(config())
    restarted._next_sequence()
    assert restarted.sequence > first.sequence
    assert restarted.sequence < 2**53
