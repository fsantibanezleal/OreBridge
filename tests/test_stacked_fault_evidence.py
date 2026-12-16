import numpy as np
import pytest

from pipeline.stages.stacked_fault_evidence import features, score


def test_features_are_causal_and_reset_after_gap():
    c = np.array([[.2], [.6], [np.nan], [.8]])
    i = np.array([[.3], [.7], [np.nan], [.9]])
    valid = np.isfinite(c)
    x = features(c, i, valid)
    changed = c.copy()
    changed[-1] = .1
    np.testing.assert_allclose(features(changed, i, valid)[:-1], x[:-1])
    assert x[0, 0, 2] == x[3, 0, 2] == 0
    result = score([1, 0, 0, 0], 0, c, i, valid)
    assert result[0, 0] == pytest.approx(.2) and np.isnan(result[2, 0])


def test_rejects_invalid_admitted_scores():
    with pytest.raises(ValueError):
        features([[1.1]], [[.2]], [[True]])
    with pytest.raises(ValueError):
        features([[.1]], [[.2, .3]], [[True]])
