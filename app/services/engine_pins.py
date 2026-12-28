"""Verify live engine source against the published wheel fingerprints."""
import hashlib
import importlib.metadata
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PINS = json.loads((ROOT / "data/sources/live-engine-pins.json").read_text(encoding="utf-8"))


def tree_digest(root):
    root = Path(root)
    files = sorted(root.rglob("*.py"), key=lambda p: p.relative_to(root).parts)
    if not files:
        raise ValueError("engine_unavailable")
    digest = hashlib.sha256()
    for path in files:
        digest.update(path.relative_to(root).as_posix().encode() + b"\0")
        digest.update(path.read_bytes() + b"\0")
    return digest.hexdigest()


def verify_package(name):
    pin = PINS[name]
    if importlib.metadata.version(name) != pin["version"]:
        raise ValueError("incompatible_package")
    spec = importlib.util.find_spec(name)
    if not spec or not spec.origin or not spec.submodule_search_locations:
        raise ValueError("engine_unavailable")
    digest = tree_digest(Path(spec.origin).resolve().parent)
    if digest != pin["tree_sha256"]:
        raise ValueError("engine_source_mismatch")
    return digest
