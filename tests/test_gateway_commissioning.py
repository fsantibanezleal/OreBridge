import asyncio
from datetime import UTC, datetime, timedelta
import json
from pathlib import Path
import socket
import sys
from dataclasses import replace

from app.gateway import GatewayConfig, OPCReader

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from commission_readonly_gateway import collect  # noqa: E402
from app.services import commissioning  # noqa: E402


CONFIG = GatewayConfig(endpoint="opc.tcp://127.0.0.1:4840", token="private-test-token-123456789",
    allow_local_test=True, bindings=({"tag_id": "ROM.feed", "asset_id": "ROM", "unit": "t/h",
    "node_id": "ns=2;s=private-node", "freshness_basis": "server"},))


def test_adversarial_engine_coverage_distinguishes_partial_mixed_and_unconfigured(monkeypatch):
    bindings = [{'tag_id': tag, 'freshness_basis': basis} for tag, basis in (
        ('FL1.feed', 'source'), ('FL1.concentrate', 'server'), ('FL1.tailings', 'source'),
        ('SAG.speed', 'server'), ('SAG.fill', 'server'),
        ('ROM.stack_grade', 'server'), ('ROM.reclaim_grade', 'source'))]
    config = replace(CONFIG, milldem_config_path='private-geometry', bedblend_config_path='private-assays')
    monkeypatch.setattr(commissioning.live_milldem, 'load_geometry', lambda _: {})
    def invalid(_):
        raise ValueError('private-assays')
    monkeypatch.setattr(commissioning.live_bedblend, 'load_config', invalid)
    result = commissioning.engine_input_coverage(config, bindings)
    assert result['flotation_rougher']['mixed_basis']
    assert not result['flotation_rougher']['declared_inputs_complete']
    assert len(result['flotation_cleaner']['missing_tags']) == 3
    assert result['milldem_sag']['declared_inputs_complete']
    assert result['bedblend_rom']['incompatible_basis_tags'] == ['ROM.stack_grade']
    assert result['bedblend_rom']['configuration'] == 'invalid'
    assert 'private-' not in json.dumps(result)
    assert commissioning.engine_input_coverage(CONFIG, [])['milldem_sag']['configuration'] == 'not_configured'


class Reader:
    def __init__(self, mode):
        self.mode, self.closed, self.count = mode, False, 0

    async def read_profiled(self):
        self.count += 1
        if self.mode == "failure":
            raise OSError("private endpoint and node")
        now = datetime.now(UTC).isoformat()
        old = (datetime.now(UTC) - timedelta(minutes=1)).isoformat()
        rows = [{"tag_id": "ROM.feed", "asset_id": "ROM", "unit": "t/h", "value": 12345,
                 "freshness_basis": "server", "receipt_time": now,
                 "quality": "bad" if self.mode == "bad" else "good",
                 "rejection_reason": "stale" if self.mode == "bad" else None,
                 "sequence": 1 if self.mode == "repeat" else self.count,
                 "source_time": old if self.mode == "stale" else now, "server_time": old if self.mode == "stale" else now}]
        if self.mode == "wrong-unit":
            rows[0]["unit"] = "m3/h"
        if self.mode == "wrong-basis":
            rows[0]["freshness_basis"] = "source"
        return ([] if self.mode == "missing" else rows), {"total": 1.0}

    async def close(self):
        self.closed = True


def test_commissioning_reports_coverage_and_redacts_site_details():
    for mode, state in (("good", "passed"), ("bad", "observations_rejected"),
                        ("missing", "observations_rejected"), ("repeat", "observations_rejected"),
                        ("stale", "observations_rejected"), ("wrong-unit", "observations_rejected"),
                        ("wrong-basis", "observations_rejected"), ("failure", "source_unavailable")):
        reader = Reader(mode)
        report = asyncio.run(collect(CONFIG, reader, 2, 0.2))
        assert report["state"] == state and reader.closed
        payload = json.dumps(report)
        for secret in (CONFIG.token, CONFIG.endpoint, "private-node", "12345"):
            assert secret not in payload
        assert len(report["samples"]) == (0 if mode == "failure" else 2)


def test_commissioning_reads_real_loopback_and_refuses_missing_node():
    async def run():
        from asyncua import Server, ua
        from datetime import UTC, datetime

        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        server = Server()
        await server.init()
        server.set_endpoint(f"opc.tcp://127.0.0.1:{port}")
        ns = await server.register_namespace("urn:orebridge:commissioning-test")
        node = await server.nodes.objects.add_variable(ua.NodeId("feed", ns), "feed", 720.0)
        stamp = ua.DataValue(ua.Variant(720.0, ua.VariantType.Double))
        stamp.SourceTimestamp = datetime.now(UTC)
        await node.write_value(stamp)
        binding = {**CONFIG.bindings[0], "node_id": node.nodeid.to_string(), "freshness_basis": "source"}
        missing = {**binding, "tag_id": "CR1.product", "asset_id": "CR1", "node_id": f"ns={ns};s=missing"}
        config = replace(CONFIG, endpoint=f"opc.tcp://127.0.0.1:{port}", bindings=(binding, missing))
        async with server:
            report = await collect(config, OPCReader(config), 2, 0.2)
        assert report["state"] == "observations_rejected"
        assert all(s["complete"] and not s["valid"] for s in report["samples"])
        assert [r["quality"] for r in report["samples"][0]["tags"]] == ["good", "bad"]

    asyncio.run(run())
