import pytest
from fastapi.testclient import TestClient

from app.gateway import GatewayConfig
from app.main import create_app


@pytest.mark.parametrize("variable", ["OREBRIDGE_TAG_MAP", "OREBRIDGE_ALARM_MAP"])
@pytest.mark.parametrize("content", [None, "{invalid", "{}", '[null]', "x" * (4 * 1024 * 1024 + 1)],
                         ids=["missing", "syntax", "object", "entry", "oversized"])
def test_adversarial_bad_map_keeps_health_and_refuses_reads(tmp_path, monkeypatch, variable, content):
    token = "test-local-gateway-token-32-characters"
    monkeypatch.delenv("OREBRIDGE_TAG_MAP", raising=False)
    monkeypatch.delenv("OREBRIDGE_ALARM_MAP", raising=False)
    monkeypatch.setenv("OREBRIDGE_GATEWAY_TOKEN", token)
    path = tmp_path / "private-site-map.json"
    if content is not None:
        path.write_text(content, encoding="utf-8")
    monkeypatch.setenv(variable, str(path))
    config = GatewayConfig.from_env()
    client = TestClient(create_app(config))
    health = client.get("/health")
    assert health.json()["source_configuration"] == "invalid"
    response = client.get("/api/observations", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 503
    assert str(path) not in health.text + response.text
    assert client.get("/api/observations").status_code == 401
