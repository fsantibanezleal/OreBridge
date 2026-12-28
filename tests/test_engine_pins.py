"""Adversarial checks for live engine source identity."""
from types import SimpleNamespace

import pytest

from app.services import engine_pins


def test_adversarial_rejects_changed_source_with_same_version(tmp_path, monkeypatch):
    package = tmp_path / "engine"
    package.mkdir()
    init = package / "__init__.py"
    init.write_bytes(b"original = True\n")
    expected = engine_pins.tree_digest(package)
    monkeypatch.setitem(engine_pins.PINS, "test_engine", {"version": "1", "tree_sha256": expected})
    monkeypatch.setattr(engine_pins.importlib.metadata, "version", lambda _: "1")
    monkeypatch.setattr(engine_pins.importlib.util, "find_spec", lambda _: SimpleNamespace(origin=str(init), submodule_search_locations=[str(package)]))
    assert engine_pins.verify_package("test_engine") == expected
    init.write_bytes(b"original = False\n")
    with pytest.raises(ValueError, match="engine_source_mismatch"):
        engine_pins.verify_package("test_engine")
    init.write_bytes(b"original = True\n")
    (package / "extra.py").write_bytes(b"extra = True\n")
    with pytest.raises(ValueError, match="engine_source_mismatch"):
        engine_pins.verify_package("test_engine")
    monkeypatch.setattr(engine_pins.importlib.metadata, "version", lambda _: "2")
    with pytest.raises(ValueError, match="incompatible_package"):
        engine_pins.verify_package("test_engine")
