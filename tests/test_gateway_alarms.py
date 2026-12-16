"""Adversarial read-only OPC alarm subscription acceptance."""

import asyncio
import socket
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.alarms import AlarmMonitor
from app.gateway import GatewayConfig, OPCReader
from app.main import create_app

TOKEN = "test-local-gateway-token-32-characters"
BINDING = {"tag_id": "ROM.feed", "asset_id": "ROM", "unit": "t/h", "node_id": "ns=2;s=feed",
           "minimum": 0, "freshness_basis": "source"}


def test_adversarial_alarm_source_quality_and_order():
    from asyncua import ua

    monitor = AlarmMonitor([{"node_id": "ns=2;s=mill", "asset_id": "SAG"}])
    event = SimpleNamespace(SourceNode=ua.NodeId("mill", 2), NodeId=ua.NodeId("condition", 2), BranchId=None,
                            Time=datetime.now(UTC), Severity=800, Message=ua.LocalizedText("High load"), Quality=ua.StatusCode())
    setattr(event, "ActiveState/Id", True)
    monitor.event_notification(event)
    event.Time -= timedelta(seconds=1)
    setattr(event, "ActiveState/Id", False)
    monitor.event_notification(event)
    assert monitor.snapshot()["events"][0]["active"] is True
    event.SourceNode = ua.NodeId("unlisted", 2)
    monitor.event_notification(event)
    assert len(monitor.snapshot()["events"]) == 1 and monitor.snapshot()["incomplete"]
    monitor.status_change_notification(None)
    assert monitor.snapshot()["state"] == "degraded"


def test_adversarial_refresh_interleaving_and_required():
    from asyncua import ua

    monitor = AlarmMonitor([{"node_id": "ns=2;s=mill", "asset_id": "SAG"}])
    now = datetime.now(UTC)
    def condition(name, stamp, active):
        event = SimpleNamespace(SourceNode=ua.NodeId("mill", 2), NodeId=ua.NodeId(name, 2), BranchId=ua.NodeId(),
                                Time=stamp, Severity=500, Message=ua.LocalizedText("condition"), Quality=ua.StatusCode())
        setattr(event, "ActiveState/Id", active)
        return event
    def marker(kind):
        monitor.event_notification(SimpleNamespace(EventType=ua.NodeId(kind)))

    monitor.event_notification(condition("old", now, True))
    marker(ua.ObjectIds.RefreshStartEventType)
    monitor.event_notification(condition("live", now, True))
    monitor.event_notification(condition("live", now - timedelta(seconds=1), False))
    marker(ua.ObjectIds.RefreshEndEventType)
    snapshot = monitor.snapshot()
    assert not snapshot["incomplete"] and len(snapshot["events"]) == 1 and snapshot["events"][0]["active"]
    marker(ua.ObjectIds.RefreshRequiredEventType)
    assert monitor.snapshot()["incomplete"] and monitor.snapshot()["state"] == "degraded"
    marker(ua.ObjectIds.RefreshEndEventType)
    assert monitor.snapshot()["incomplete"]


def test_adversarial_real_opc_alarm_subscription():
    async def run():
        from asyncua import Server, ua

        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        server = Server()
        server.iserver.bind_condition_methods = True
        await server.init()
        endpoint = f"opc.tcp://127.0.0.1:{port}"
        server.set_endpoint(endpoint)
        ns = await server.register_namespace("urn:orebridge:alarm-test")
        asset = await server.nodes.objects.add_object(ua.NodeId("mill", ns), "Mill")
        generator = await server.get_event_generator(ua.ObjectIds.AlarmConditionType)
        generator.event.SourceNode = asset.nodeid
        generator.event.NodeId = ua.NodeId("condition", ns)
        generator.event.BranchId = ua.NodeId()
        generator.event.Severity = 800
        generator.event.Quality = ua.StatusCode()
        setattr(generator.event, "ActiveState/Id", True)
        config = GatewayConfig(endpoint=endpoint, token=TOKEN, bindings=(BINDING,), allow_local_test=True,
                               alarm_sources=({"node_id": asset.nodeid.to_string(), "asset_id": "SAG"},))
        async with server:
            reader = OPCReader(config)
            try:
                assert (await reader.read_alarms())["events"] == []
                await generator.trigger(message="High load")
                for _ in range(30):
                    snapshot = await reader.read_alarms()
                    if snapshot["events"]:
                        break
                    await asyncio.sleep(0.1)
                assert snapshot["state"] == "observing"
                assert snapshot["events"][0]["asset_id"] == "SAG"
                assert snapshot["events"][0]["active"] and snapshot["events"][0]["severity"] == 800
                setattr(generator.event, "ActiveState/Id", False)
                await generator.trigger(message="Normal load")
                for _ in range(30):
                    snapshot = await reader.read_alarms()
                    if snapshot["events"] and not snapshot["events"][0]["active"]:
                        break
                    await asyncio.sleep(0.1)
                assert snapshot["events"][0]["active"] is False
            finally:
                await reader.close()

            # A retained condition already active before subscription must be recovered.
            generator.event.Retain = True
            setattr(generator.event, "ActiveState/Id", True)
            await generator.trigger(message="Retained load")
            second = OPCReader(config)
            try:
                for _ in range(40):
                    snapshot = await second.read_alarms()
                    if not snapshot["incomplete"]:
                        break
                    await asyncio.sleep(0.1)
                assert snapshot["refresh"] == "complete" and not snapshot["incomplete"]
                assert snapshot["events"][0]["active"]
            finally:
                await second.close()

    asyncio.run(run())


def test_adversarial_alarm_authentication():
    client = TestClient(create_app(GatewayConfig(endpoint="opc.tcp://127.0.0.1:4840", token=TOKEN,
                                                 bindings=(BINDING,), allow_local_test=True)))
    assert client.get("/api/alarms").status_code == 401
    result = client.get("/api/alarms", headers={"Authorization": f"Bearer {TOKEN}"})
    assert result.status_code == 200 and result.json()["state"] == "unconfigured"
    assert client.post("/api/alarms").status_code == 405
