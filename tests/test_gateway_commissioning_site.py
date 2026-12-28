import asyncio
from dataclasses import replace
import json
from pathlib import Path
import socket

from app.gateway import GatewayConfig, OPCReader
from app.services import commissioning_site

ROOT = Path(__file__).resolve().parents[1]
GRAPH = json.loads((ROOT / 'data/derived/plant.json').read_text(encoding='utf-8'))
CONFIG = GatewayConfig(endpoint='opc.tcp://127.0.0.1:4840', token='private-test-token-123456789',
    allow_local_test=True, bindings=({'tag_id': 'ROM.feed', 'asset_id': 'ROM', 'unit': 't/h',
                                    'node_id': 'ns=2;s=private', 'freshness_basis': 'server'},))


def test_adversarial_layout_check_preserves_unverified_provenance_and_redacts(tmp_path):
    path = tmp_path / 'private-layout.json'
    config = replace(CONFIG, site_layout_path=str(path))
    assert commissioning_site.check_layout(CONFIG, GRAPH)['state'] == 'not_configured'
    assert commissioning_site.check_layout(config, GRAPH)['state'] == 'invalid'
    layout = {'schema': 'orebridge.site-layout/v1', 'graph_id': GRAPH['id'],
              'graph_revision': GRAPH['revision'], 'site_label': 'private-site',
              'provenance': 'operator_supplied_unverified',
              'assets': [{k: asset[k] for k in ('id', 'position', 'size')} for asset in GRAPH['assets']]}
    path.write_text(json.dumps(layout), encoding='utf-8')
    result = commissioning_site.check_layout(config, GRAPH)
    assert result['state'] == 'validated_unverified' and result['asset_count'] == len(GRAPH['assets'])
    assert len(result['geometry_sha256']) == 64
    assert 'private' not in json.dumps(result)
    layout['graph_revision'] = 'wrong'
    path.write_text(json.dumps(layout), encoding='utf-8')
    assert commissioning_site.check_layout(config, GRAPH) == {'state': 'invalid'}


def test_adversarial_alarm_check_refuses_incomplete_and_redacts(monkeypatch):
    config = replace(CONFIG, alarm_sources=({'node_id': 'private-node', 'asset_id': 'SAG'},))

    class Reader:
        def __init__(self, snapshots):
            self.snapshots = iter(snapshots)

        async def read_alarms(self):
            return next(self.snapshots)

    async def run():
        assert await commissioning_site.check_alarms(CONFIG, None) == {'state': 'not_configured'}
        monkeypatch.setattr(commissioning_site, 'ALARM_POLL_SECONDS', 0)
        result = await commissioning_site.check_alarms(config, Reader([
            {'state': 'observing', 'refresh': 'pending', 'incomplete': True},
            {'state': 'observing', 'refresh': 'complete', 'incomplete': False, 'events': [{'message': 'private'}]},
        ]))
        assert result == {'state': 'passed', 'configured_sources': 1, 'retained_conditions': 1}
        assert await commissioning_site.check_alarms(config, Reader([
            {'state': 'degraded', 'refresh': 'unavailable', 'events': []}
        ])) == {'state': 'incomplete'}
        assert await commissioning_site.check_alarms(config, Reader([])) == {'state': 'unavailable'}

        class Stuck:
            async def read_alarms(self):
                await asyncio.sleep(10)
        monkeypatch.setattr(commissioning_site, 'ALARM_CHECK_TIMEOUT', 0.01)
        assert await commissioning_site.check_alarms(config, Stuck()) == {'state': 'timeout'}
    asyncio.run(run())


def test_adversarial_real_opc_alarm_refresh_is_commissioned():
    async def run():
        from asyncua import Server, ua
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        server = Server()
        server.iserver.bind_condition_methods = True
        await server.init()
        endpoint = f'opc.tcp://127.0.0.1:{port}'
        server.set_endpoint(endpoint)
        ns = await server.register_namespace('urn:orebridge:commission-alarm-test')
        source = await server.nodes.objects.add_object(ua.NodeId('mill', ns), 'Mill')
        generator = await server.get_event_generator(ua.ObjectIds.AlarmConditionType)
        generator.event.SourceNode = source.nodeid
        generator.event.NodeId = ua.NodeId('condition', ns)
        generator.event.BranchId = ua.NodeId()
        generator.event.Retain = True
        generator.event.Severity = 800
        generator.event.Quality = ua.StatusCode()
        setattr(generator.event, 'ActiveState/Id', True)
        config = replace(CONFIG, endpoint=endpoint,
                         alarm_sources=({'node_id': source.nodeid.to_string(), 'asset_id': 'SAG'},))
        async with server:
            await generator.trigger(message='private alarm message')
            reader = OPCReader(config)
            try:
                result = await commissioning_site.check_alarms(config, reader)
                assert result == {'state': 'passed', 'configured_sources': 1, 'retained_conditions': 1}
                assert 'private' not in json.dumps(result)
            finally:
                await reader.close()
    asyncio.run(run())
