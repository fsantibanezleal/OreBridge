"""Site bindings are optional semantics, independent of the synthetic replay."""
import asyncio
from dataclasses import replace
from datetime import UTC, datetime
import json
from pathlib import Path
import socket

import pytest

from app.gateway import GatewayConfig, OPCReader
from pipeline.model.observations import canonical
from pipeline.model.plant import reference_plant, validate_graph
from pipeline.model.tags import CHANNELS


def test_site_catalog_covers_every_asset_without_creating_replay_channels():
    graph = reference_plant()
    assert json.loads(json.dumps(graph)) == json.loads((Path(__file__).resolve().parents[1] / "data/derived/plant.json").read_text(encoding="utf-8"))
    assert {t["asset_id"] for t in graph["tags"]} == {a["id"] for a in graph["assets"]}
    assert len({t["tag_id"] for t in graph["tags"]}) == len(graph["tags"])
    assert len(CHANNELS) == 16
    tags = {t["tag_id"]: t for t in graph["tags"]}
    assert tags["FL1.feed_grade"]["maximum"] == 100
    assert tags["MON.displacement"]["minimum"] < 0
    assert canonical(2, "bar", "kPa") == 200
    assert canonical(1.5, "kA", "A") == 1500
    assert canonical(1500, "kg/m3", "t/m3") == 1.5
    with pytest.raises(ValueError):
        canonical(1, "pH", "%")


def test_adversarial_catalog_rejects_inverted_bounds():
    graph = reference_plant()
    graph["tags"][-1]["maximum"] = -1
    with pytest.raises(ValueError, match="semantic tag"):
        validate_graph(graph)


def test_adversarial_real_opc_extended_bindings_and_limits():
    async def run():
        from asyncua import Server, ua
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        server = Server()
        await server.init()
        endpoint = f"opc.tcp://127.0.0.1:{port}"
        server.set_endpoint(endpoint)
        ns = await server.register_namespace("urn:orebridge:site-tags-test")
        specs = [("FL1.feed_grade", "FL1", "%", "fraction", .025),
                 ("PU1.pressure", "PU1", "kPa", "bar", 2.0),
                 ("MON.displacement", "MON", "mm", "mm", -4.0),
                 ("EW1.current", "EW1", "A", "kA", 1.5)]
        nodes, bindings = [], []
        for tag, asset, unit, source_unit, value in specs:
            node = await server.nodes.objects.add_variable(ua.NodeId(tag, ns), tag, value)
            nodes.append(node)
            bindings.append({"tag_id": tag, "asset_id": asset, "unit": unit, "source_unit": source_unit,
                             "node_id": node.nodeid.to_string(), "freshness_basis": "source"})
            dv = ua.DataValue(ua.Variant(value, ua.VariantType.Double))
            dv.SourceTimestamp = datetime.now(UTC)
            await node.write_value(dv)
        config = GatewayConfig(endpoint=endpoint, token="test-token-at-least-24-characters",
                               bindings=tuple(bindings), allow_local_test=True)
        async with server:
            reader = OPCReader(config)
            try:
                rows = await reader.read()
                assert [r["value"] for r in rows] == pytest.approx([2.5, 200, -4, 1500])
                dv = ua.DataValue(ua.Variant(1.2, ua.VariantType.Double))
                dv.SourceTimestamp = datetime.now(UTC)
                await nodes[0].write_value(dv)
                rows = await reader.read()
                assert rows[0]["value"] is None and rows[0]["rejection_reason"] == "engineering_domain"
            finally:
                await reader.close()
        with pytest.raises(ValueError, match="bound_outside_plant_domain"):
            replace(config, bindings=({**bindings[0], "maximum": 101},)).validate()

    asyncio.run(run())
