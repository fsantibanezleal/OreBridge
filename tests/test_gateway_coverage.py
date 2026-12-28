from dataclasses import replace
import json

from fastapi.testclient import TestClient

from app.gateway import GatewayConfig
from app.main import create_app


def test_adversarial_coverage_is_authenticated_redacted_and_never_reads_source():
    config = GatewayConfig(endpoint='opc.tcp://127.0.0.1:4840', token='private-test-token-123456789',
        allow_local_test=True, bindings=({'tag_id': 'FL1.feed', 'asset_id': 'FL1', 'unit': 't/h',
        'node_id': 'ns=2;s=private-node', 'freshness_basis': 'source'},),
        milldem_config_path='private-missing-geometry')

    class NoReads:
        async def read(self):
            raise AssertionError('coverage must not read the plant')

    with TestClient(create_app(config, NoReads())) as client:
        assert client.get('/api/commissioning/coverage').status_code == 401
        assert client.get('/api/commissioning/coverage', headers={'Authorization': 'Bearer wrong'}).status_code == 401
        response = client.get('/api/commissioning/coverage', headers={'Authorization': f'Bearer {config.token}'})
        assert response.status_code == 200
        body = response.json()
        assert body['schema'] == 'orebridge.gateway-coverage/v1'
        assert body['scope'] == 'declared_configuration_only'
        assert body['models']['flotation_rougher']['missing_tags'] == ['FL1.concentrate', 'FL1.tailings']
        assert body['models']['milldem_sag']['configuration'] == 'invalid'
        assert not body['models']['flotation_rougher']['declared_inputs_complete']
        assert 'private-' not in json.dumps(body)
        assert 'ns=2' not in json.dumps(body)

    invalid = replace(config, bindings=())
    with TestClient(create_app(invalid, NoReads())) as client:
        assert client.get('/api/commissioning/coverage', headers={'Authorization': f'Bearer {config.token}'}).status_code == 503
