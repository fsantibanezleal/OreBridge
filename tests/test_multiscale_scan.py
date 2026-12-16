import sys
from pathlib import Path
import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "data-pipeline"))
from pipeline.stages.multiscale_scan import scan, signed_branches, window_score, WARMUP


def graph():
    return {"neighbors": [np.array([1]), np.array([0])],
            "models": [(0., np.array([.5])), (0., np.array([.5]))],
            "residual_scale": np.array([1., 1.])}


def test_window_sign_and_missing():
    x = np.array([[1., 2.], [-1., 3.], [np.nan, 4.], [2., 5.]])
    out = window_score(x, 2)
    assert out[1, 0] == 0
    assert out[1, 1] == pytest.approx(5 / np.sqrt(2))
    assert np.isnan(out[2:, 0]).all()
    with pytest.raises(ValueError):
        window_score(x, 0)


def test_graph_validity_and_causality():
    x = np.ones((60, 2))
    valid = np.ones_like(x, dtype=bool)
    valid[32, 1] = False
    marginal, conditional = signed_branches(graph(), x, valid)
    assert marginal[32, 0] == 1
    assert np.isnan(conditional[32]).all()
    original = scan(graph(), x, valid)
    x[45:] = 100
    changed = scan(graph(), x, valid)
    np.testing.assert_allclose(original[:45], changed[:45], equal_nan=True)
    assert np.isnan(original[:WARMUP]).all()
    assert np.isfinite(original[32, 0])
    assert np.isnan(original[32, 1])
