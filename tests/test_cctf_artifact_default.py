"""The default verification command must select the tracked frozen evidence."""
import sys

from scripts import verify_cctf_artifact as verifier


def test_default_artifact_is_present(monkeypatch):
    selected = []
    monkeypatch.setattr(sys, "argv", ["verify_cctf_artifact.py"])
    monkeypatch.setattr(verifier, "verify", selected.append)
    verifier.main()
    assert len(selected) == 1
    assert selected[0].name == "orebridge-cctf-20261215.json"
    assert selected[0].is_file()
