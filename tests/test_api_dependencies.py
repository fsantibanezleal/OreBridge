"""The documented clean gateway install must include every live model runtime."""
import ast
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def pinned_requirements(path):
    return dict(line.strip().split('==', 1) for line in path.read_text(encoding='utf-8').splitlines()
                if line.strip() and not line.lstrip().startswith('#'))


def adapter_version(name):
    module = ast.parse((ROOT / f'app/services/live_{name}.py').read_text(encoding='utf-8'))
    return next(node.value.value for node in module.body if isinstance(node, ast.Assign)
                and any(isinstance(target, ast.Name) and target.id == 'VERSION' for target in node.targets)
                and isinstance(node.value, ast.Constant))


def test_gateway_installs_exact_live_engine_versions():
    gateway = pinned_requirements(ROOT / 'requirements-api.txt')
    pipeline = pinned_requirements(ROOT / 'data-pipeline/requirements.txt')
    for engine in ('bedblend', 'milldem'):
        assert gateway.get(engine) == adapter_version(engine) == pipeline.get(engine)
        assert gateway.get(engine) is not None
