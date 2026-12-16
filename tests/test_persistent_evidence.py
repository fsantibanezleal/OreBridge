import numpy as np
import pytest

from pipeline.stages.persistent_evidence import persistent_scores


def test_causal_median_and_gap_refusal():
    p = np.array([[.1], [.9], [.2], [.8], [.7], [.6], [.5]])
    valid = np.ones_like(p, dtype=bool)
    valid[3] = False
    result = persistent_scores(p, valid)[:, 0]
    np.testing.assert_allclose(result, [np.nan, np.nan, .2, np.nan, np.nan, np.nan, .6], equal_nan=True)
    changed = p.copy()
    changed[5:] = .01
    np.testing.assert_allclose(persistent_scores(changed, valid)[:5, 0], result[:5], equal_nan=True)


def test_invalid_probabilities_are_refused():
    with pytest.raises(ValueError):
        persistent_scores([[float('nan')]], [[True]])
    with pytest.raises(ValueError):
        persistent_scores([[1.1]], [[True]])
    with pytest.raises(ValueError):
        persistent_scores([[.1]], [[True, False]])
