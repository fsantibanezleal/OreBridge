import asyncio
from datetime import UTC, datetime, timedelta
import json
import math
import os
from pathlib import Path
import socket
import sys
from dataclasses import replace

from app.gateway import GatewayConfig, OPCReader

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from commission_readonly_gateway import collect  # noqa: E402
from app.services import commissioning  # noqa: E402
from app.services import commissioning_models  # noqa: E402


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


def test_adversarial_model_checks_refuse_invalid_provenance_and_redact_errors(monkeypatch):
    async def fail(model, config, reader):
        if model == 'bedblend_rom':
            raise OSError('private endpoint')
        raise asyncio.TimeoutError('private path')
    monkeypatch.setattr(commissioning_models, '_execute', fail)
    result = asyncio.run(commissioning_models.check_models(CONFIG, None, ['bedblend_rom', 'milldem_sag']))
    assert result['bedblend_rom']['state'] == 'refused'
    assert result['milldem_sag']['state'] == 'timeout'
    assert 'private' not in json.dumps(result)
    import pytest
    with pytest.raises(ValueError):
        commissioning_models._provenance({'engine': {'id': 'bedblend', 'version': 'wrong'}}, 'bedblend', '0.7.3')
    with pytest.raises(ValueError):
        asyncio.run(commissioning_models.check_models(CONFIG, None, ['unknown']))


def test_commissioning_executes_flotation_on_real_loopback():
    async def run():
        from asyncua import Server, ua
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        server = Server()
        await server.init()
        server.set_endpoint(f'opc.tcp://127.0.0.1:{port}')
        ns = await server.register_namespace('urn:orebridge:commission-model-test')
        bindings = []
        for asset in ('FL1', 'FL2'):
            for name, value in zip(('feed', 'concentrate', 'tailings'), (720., 20., 700.), strict=True):
                node = await server.nodes.objects.add_variable(ua.NodeId(f'{asset}.{name}', ns), name, value)
                stamp = ua.DataValue(ua.Variant(value, ua.VariantType.Double))
                stamp.SourceTimestamp = datetime.now(UTC)
                await node.write_value(stamp)
                bindings.append({'tag_id': f'{asset}.{name}', 'asset_id': asset, 'unit': 't/h',
                                 'node_id': node.nodeid.to_string(), 'freshness_basis': 'source'})
        config = replace(CONFIG, endpoint=f'opc.tcp://127.0.0.1:{port}', bindings=tuple(bindings))
        async with server:
            return await collect(config, OPCReader(config), 1, .2,
                                 ('flotation_rougher', 'flotation_cleaner', 'bedblend_rom'))
    report = asyncio.run(run())
    assert report['state'] == 'passed'
    for model in ('flotation_rougher', 'flotation_cleaner'):
        assert report['model_checks'][model]['state'] == 'passed'
        assert len(report['model_checks'][model]['engines']) == 2
        evidence = report['model_checks'][model]['evidence']
        assert len(evidence) == 2
        assert all(set(row) == {'engine_id', 'input_sha256', 'result_sha256'} for row in evidence)
        assert all(len(row['input_sha256']) == len(row['result_sha256']) == 64 for row in evidence)
    assert report['model_checks']['bedblend_rom']['state'] == 'refused'
    assert '720.0' not in json.dumps(report['model_checks'])


def test_adversarial_real_opc_server_time_only_executes_flotation():
    async def run():
        from asyncua import Server, ua
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        server = Server()
        await server.init()
        server.set_endpoint(f'opc.tcp://127.0.0.1:{port}')
        ns = await server.register_namespace('urn:orebridge:server-time-only-test')
        bindings = []
        for name, value in zip(('feed', 'concentrate', 'tailings'), (720., 20., 700.), strict=True):
            node = await server.nodes.objects.add_variable(ua.NodeId(f'FL1.{name}', ns), name, value)
            server.set_attribute_value_callback(node.nodeid, lambda _node, _attr, v=value: ua.DataValue(
                Value=ua.Variant(v, ua.VariantType.Double), ServerTimestamp=datetime.now(UTC)))
            bindings.append({'tag_id': f'FL1.{name}', 'asset_id': 'FL1', 'unit': 't/h',
                             'node_id': node.nodeid.to_string(), 'freshness_basis': 'server'})
        config = replace(CONFIG, endpoint=f'opc.tcp://127.0.0.1:{port}', bindings=tuple(bindings))
        async with server:
            reader = OPCReader(config)
            try:
                rows = await reader.read()
                assert all(row['source_time'] is None and row['quality'] == 'good' for row in rows)
                checks = await commissioning_models.check_models(config, reader, ['flotation_rougher'])
                assert checks['flotation_rougher']['state'] == 'passed'
            finally:
                await reader.close()
    asyncio.run(run())


def test_adversarial_optional_pinned_models_execute_when_requested(tmp_path):
    import pytest
    if os.environ.get('OREBRIDGE_TEST_COMMISSION_PINNED') != '1':
        pytest.skip('opt-in pinned model execution')
    geometry = dict(diameter_m=3, ball_diameter_m=.3, length_m=6, n_lifters=8,
                    lifter_height_m=.06, rho_ball=7800)
    geometry_path, blend_path = tmp_path / 'geometry.json', tmp_path / 'blend.json'
    geometry_path.write_text(json.dumps(geometry), encoding='utf-8')
    blend_path.write_text(json.dumps({'parcel_tonnes': 40, 'same_mass_and_assay_confirmed': True}), encoding='utf-8')
    config = replace(CONFIG, milldem_config_path=str(geometry_path), bedblend_config_path=str(blend_path))

    class ModelReader:
        async def read(self):
            now = datetime.now(UTC).isoformat()
            return [{'tag_id': tag, 'asset_id': 'SAG', 'unit': unit, 'value': value,
                     'source_time': now, 'server_time': now, 'receipt_time': now,
                     'freshness_basis': 'source', 'sequence': 1, 'quality': 'good'}
                    for tag, unit, value in (('SAG.speed', 'rpm', .75 * 42.3 / math.sqrt(2.7)),
                                             ('SAG.fill', '%', 30))]

        async def read_history(self, tag, start, end, limit, *, strict=False):
            return {'schema': 'orebridge.history/v1', 'source': 'site-opc-ua', 'tag_id': tag,
                    'asset_id': 'ROM', 'unit': '%', 'freshness_basis': 'source',
                    'start': start.isoformat(), 'end': end.isoformat(), 'truncated': False,
                    'samples': [{'time': (end - timedelta(minutes=12-i)).isoformat(),
                                 'value': 1 + (i % 3) * (.2 if tag == 'ROM.stack_grade' else .1),
                                 'quality': 'good'} for i in range(10)]}

    result = asyncio.run(commissioning_models.check_models(config, ModelReader(), ['bedblend_rom', 'milldem_sag']))
    assert all(row['state'] == 'passed' for row in result.values()), result
    assert result['bedblend_rom']['engines'][0]['version'] == '0.7.3'
    assert result['milldem_sag']['engines'][0]['version'] == '0.3.1'
    assert all(len(row['evidence']) == 1 for row in result.values())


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


def test_adversarial_binding_baseline_detects_source_and_mapping_drift():
    from scripts.commission_readonly_gateway import binding_fingerprint, compare_binding_baseline

    rows = CONFIG.validate()
    original = binding_fingerprint(CONFIG, rows)
    assert original == binding_fingerprint(CONFIG, reversed(rows))
    assert original != binding_fingerprint(replace(CONFIG, endpoint="opc.tcp://localhost:4841"), rows)
    assert original != binding_fingerprint(replace(CONFIG, max_age_s=5), rows)
    for field, value in (("node_id", "private-other-node"), ("freshness_basis", "source"),
                         ("minimum", 1), ("source_unit", "kg/s")):
        changed = [{**rows[0], field: value}, *rows[1:]]
        assert original != binding_fingerprint(CONFIG, changed)
    report = asyncio.run(collect(CONFIG, Reader("good"), 1, 0.2))
    assert report["binding_manifest_sha256"] == original
    assert compare_binding_baseline(report, report) == "matching_configuration"
    assert compare_binding_baseline(report, {**report, "binding_manifest_sha256": "0" * 64}) == "bindings_changed"
    assert compare_binding_baseline(report, {**report, "plant_graph_sha256": "0" * 64}) == "graph_changed"
    assert compare_binding_baseline(report, {**report, "binding_manifest_sha256": None}) == "invalid_baseline"
    assert compare_binding_baseline(report, []) == "invalid_baseline"
    assert CONFIG.endpoint not in json.dumps(report)
    assert "private-node" not in json.dumps(report)


def test_adversarial_commissioning_cli_refuses_changed_binding_baseline(tmp_path, monkeypatch):
    from scripts import commission_readonly_gateway as command

    report = asyncio.run(collect(CONFIG, Reader("good"), 1, 0.2))
    baseline = tmp_path / "baseline.json"
    baseline.write_text(json.dumps({**report, "binding_manifest_sha256": "0" * 64}), encoding="utf-8")
    output = tmp_path / "result.json"
    monkeypatch.setattr(command.GatewayConfig, "from_env", lambda: CONFIG)
    monkeypatch.setattr(command, "OPCReader", lambda config: Reader("good"))
    monkeypatch.setattr(command.sys, "argv", ["commission", "--output", str(output),
                                              "--samples", "1", "--binding-baseline", str(baseline)])
    assert command.main() == 1
    result = json.loads(output.read_text(encoding="utf-8"))
    assert result["state"] == "passed"
    assert result["requested_checks_state"] == "incomplete"
    assert result["binding_baseline_state"] == "bindings_changed"


def test_adversarial_requested_site_checks_cannot_pass_without_configuration():
    reader = Reader('good')
    report = asyncio.run(collect(CONFIG, reader, 1, 0.2, site_checks=('layout', 'alarms')))
    assert report['state'] == 'passed'
    assert report['requested_checks_state'] == 'incomplete'
    assert report['site_checks'] == {'layout': {'state': 'not_configured'}, 'alarms': {'state': 'not_configured'}}
    assert reader.closed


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
