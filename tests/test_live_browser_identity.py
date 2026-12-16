"""Preview identity must be verified before a capacity screen starts."""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from measure_live_browser import require_preview_identity  # noqa: E402


def test_exact_preview_identity_is_accepted():
    sha = "a" * 40
    assert require_preview_identity({"sha": sha}, sha) == sha


@pytest.mark.parametrize("build", [None, {}, {"sha": "a" * 12}, {"sha": "b" * 40}])
def test_missing_or_different_preview_is_refused(build):
    with pytest.raises(ValueError, match="Preview build mismatch"):
        require_preview_identity(build, "a" * 40)


@pytest.mark.parametrize("expected", ["", "a" * 12, "A" * 40, "z" * 40])
def test_invalid_expected_identity_is_refused(expected):
    with pytest.raises(ValueError, match="full lowercase Git SHA"):
        require_preview_identity({"sha": expected}, expected)
