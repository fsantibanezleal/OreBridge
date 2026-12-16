import asyncio
from datetime import UTC, datetime
from types import SimpleNamespace

import pytest

from app.gateway import GatewayConfig, OPCReader

BASE = {"tag_id": "ROM.feed", "asset_id": "ROM", "unit": "t/h",
        "node_id": "ns=2;s=feed", "freshness_basis": "source"}
OTHER = {"tag_id": "CR1.product", "asset_id": "CR1", "unit": "t/h",
         "node_id": "ns=2;s=product", "freshness_basis": "source"}


def config(*bindings):
    return GatewayConfig(endpoint="opc.tcp://127.0.0.1:4840", token="test-token-123456789012345678",
                         bindings=bindings, allow_local_test=True)


def test_duplicate_source_nodes_are_refused():
    with pytest.raises(ValueError, match="duplicate_node_binding"):
        config(BASE, {**OTHER, "node_id": BASE["node_id"]}).validate()


@pytest.mark.parametrize("node", [None, "", " ns=2;s=feed", 123])
def test_invalid_source_node_is_refused(node):
    with pytest.raises(ValueError, match="invalid_node_binding"):
        config({**BASE, "node_id": node}).validate()


@pytest.mark.parametrize("bounds", [{"minimum": 10, "maximum": 9}, {"minimum": -1},
                                    {"maximum": float("inf")}, {"minimum": True}, {"maximum": "10"}])
def test_invalid_bounds_are_refused(bounds):
    with pytest.raises(ValueError, match="engineering_bound|plant_domain"):
        config({**BASE, **bounds}).validate()


def test_canonical_bounds_apply_after_unit_conversion(monkeypatch):
    async def run():
        stamp = datetime.now(UTC)
        dv = SimpleNamespace(SourceTimestamp=stamp, ServerTimestamp=stamp,
                             StatusCode=SimpleNamespace(is_good=lambda: True), Value=SimpleNamespace(Value=10.0))

        class Client:
            async def connect(self, *, auto_reconnect): pass
            def get_node(self, node): return node
            async def read_attributes(self, nodes): return [dv]
            async def disconnect(self): pass

        reader = OPCReader(config({**BASE, "source_unit": "kg/s", "minimum": 5, "maximum": 20}))
        monkeypatch.setattr(reader, "_new_client", Client)
        record = (await reader.read())[0]
        assert record["value"] is None and record["rejection_reason"] == "engineering_domain"
        await reader.close()

    asyncio.run(run())
