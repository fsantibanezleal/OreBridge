"""Bounded, authenticated historical reads against a real local OPC UA historian."""

import asyncio
import socket
from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from app.gateway import GatewayConfig, OPCReader
from app.main import create_app

TOKEN = "test-local-gateway-token-32-characters"
BINDING = {"tag_id": "ROM.feed", "asset_id": "ROM", "unit": "t/h", "node_id": "ns=2;s=feed",
           "minimum": 0, "freshness_basis": "source"}


def test_adversarial_history_does_not_block_live_http_observations():
    import httpx

    async def run():
        entered, release = asyncio.Event(), asyncio.Event()

        class Reader:
            async def read_history(self, *_args):
                entered.set()
                await release.wait()
                return {"samples": []}

            async def read(self):
                return [{"tag_id": "ROM.feed"}]

        config = GatewayConfig(endpoint="opc.tcp://127.0.0.1:4840", token=TOKEN,
                               bindings=(BINDING,), allow_local_test=True)
        app = create_app(config, Reader())
        end = datetime.now(UTC) - timedelta(seconds=1)
        params = {"start": (end - timedelta(minutes=1)).isoformat(), "end": end.isoformat()}
        headers = {"Authorization": f"Bearer {TOKEN}"}
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            history = asyncio.create_task(client.get("/api/history/ROM.feed", params=params, headers=headers))
            try:
                await asyncio.wait_for(entered.wait(), 3)
                live = await asyncio.wait_for(client.get("/api/observations", headers=headers), 3)
                assert live.status_code == 200 and live.json()["records"][0]["tag_id"] == "ROM.feed"
                busy = await client.get("/api/history/ROM.feed", params=params, headers=headers)
                assert busy.status_code == 409 and busy.json()["detail"] == "history_busy"
            finally:
                release.set()
                result = await history
            assert result.status_code == 200

    asyncio.run(run())


def test_adversarial_real_opc_history_uses_independent_session(monkeypatch):
    from asyncua import Server, ua
    from asyncua.common.node import Node

    async def run():
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        server = Server()
        await server.init()
        endpoint = f"opc.tcp://127.0.0.1:{port}"
        server.set_endpoint(endpoint)
        ns = await server.register_namespace("urn:orebridge:isolated-history-test")
        node = await server.nodes.objects.add_variable(ua.NodeId("feed", ns), "feed", 720.0)
        await server.historize_node_data_change(node, period=timedelta(hours=1))
        config = GatewayConfig(endpoint=endpoint, token=TOKEN,
                               bindings=({**BINDING, "node_id": node.nodeid.to_string()},), allow_local_test=True)
        entered, release = asyncio.Event(), asyncio.Event()
        original = Node.history_read

        async def delayed(self, details):
            entered.set()
            await release.wait()
            return await original(self, details)

        monkeypatch.setattr(Node, "history_read", delayed)
        async with server:
            reader = OPCReader(config)
            end = datetime.now(UTC)
            history = asyncio.create_task(reader.read_history("ROM.feed", end - timedelta(minutes=1), end, 10))
            try:
                await asyncio.wait_for(entered.wait(), 5)
                records = await asyncio.wait_for(reader.read(), 5)
                assert records[0]["value"] == 720
                assert reader._client is not reader._history_client
                history.cancel()
                try:
                    await history
                except asyncio.CancelledError:
                    pass
                assert reader._history_client is None and reader._client is not None
                assert (await reader.read())[0]["value"] == 720
            finally:
                release.set()
                if not history.done():
                    history.cancel()
                    await asyncio.gather(history, return_exceptions=True)
                await reader.close()

    asyncio.run(run())


def test_history_api_refuses_unbound_and_invalid_requests():
    config = GatewayConfig(endpoint="opc.tcp://127.0.0.1:4840", token=TOKEN, bindings=(BINDING,), allow_local_test=True)

    class Reader:
        async def read_history(self, tag, start, end, limit):
            assert tag == "ROM.feed" and limit == 2
            return {"schema": "orebridge.history/v1", "source": "site-opc-ua", "samples": []}

    client = TestClient(create_app(config, Reader()))
    end = datetime.now(UTC) - timedelta(seconds=1)
    params = {"start": (end - timedelta(minutes=5)).isoformat(), "end": end.isoformat(), "limit": 2}
    headers = {"Authorization": f"Bearer {TOKEN}"}
    assert client.get("/api/history/ROM.feed", params=params).status_code == 401
    assert client.get("/api/history/unlisted", params=params, headers=headers).status_code == 404
    assert client.get("/api/history/ROM.feed", params={**params, "limit": 501}, headers=headers).status_code == 422
    assert client.get("/api/history/ROM.feed", params={**params, "start": "2020-01-01T00:00:00"}, headers=headers).status_code == 422
    assert client.get("/api/history/ROM.feed", params={**params, "start": "2020-01-01T00:00:00Z"}, headers=headers).status_code == 422
    assert client.get("/api/history/ROM.feed", params=params, headers=headers).json()["graph_revision"]


def test_adversarial_real_opc_historian_values_and_truncation():
    async def run():
        from asyncua import Server, ua

        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        server = Server()
        await server.init()
        endpoint = f"opc.tcp://127.0.0.1:{port}"
        server.set_endpoint(endpoint)
        ns = await server.register_namespace("urn:orebridge:history-test")
        node = await server.nodes.objects.add_variable(ua.NodeId("feed", ns), "feed", 720.0)
        await server.historize_node_data_change(node, period=timedelta(hours=1))
        config = GatewayConfig(endpoint=endpoint, token=TOKEN, bindings=({**BINDING, "node_id": node.nodeid.to_string()},), allow_local_test=True)
        async with server:
            for value in (721.0, 722.0, 723.0):
                await node.write_value(value)
                await asyncio.sleep(0.15)
            reader = OPCReader(config)
            try:
                end = datetime.now(UTC)
                start = end - timedelta(minutes=1)
                result = await reader.read_history("ROM.feed", start, end, 500)
                assert result["source"] == "site-opc-ua" and not result["truncated"]
                assert [sample["value"] for sample in result["samples"]][-3:] == [721, 722, 723]
                assert all(sample["quality"] == "good" for sample in result["samples"])
                limited = await reader.read_history("ROM.feed", start, end, 1)
                assert limited["truncated"] and len(limited["samples"]) == 1
            finally:
                await reader.close()

    asyncio.run(run())
