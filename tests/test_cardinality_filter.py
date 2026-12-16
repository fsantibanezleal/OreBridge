from itertools import product

import numpy as np
import pytest

from pipeline.stages import cardinality_filter as cf


def test_joint_marginals_match_enumeration_with_missing_channels():
    p = np.array([[.1, .8, .3, .6], [.9, .1, .4, .2]])
    valid = np.array([[True, True, True, True], [True, False, True, True]])
    model = {'count_weights': {15: np.array([.5, 2., .3, 4., 1.]), 13: np.array([1., 3., .1, 2., 1.])}}
    result = cf.correct(p, valid, model)
    for row in range(2):
        channels = np.flatnonzero(valid[row])
        weights = model['count_weights'][sum(1 << int(c) for c in channels)]
        mass, marginal = 0., np.zeros(4)
        for bits in product((0, 1), repeat=len(channels)):
            prob = weights[sum(bits)] * np.prod([p[row, c] if b else 1-p[row, c] for c, b in zip(channels, bits)])
            mass += prob
            marginal[channels] += prob * np.array(bits)
        assert np.allclose(result[row, channels], marginal[channels] / mass)
        assert np.isnan(result[row, ~valid[row]]).all()


def test_neutral_unseen_masks_and_invalid_inputs():
    p = np.array([[0., 1., .4]])
    assert np.allclose(cf.correct(p, np.ones_like(p, bool), {'count_weights': {}}), p)
    with pytest.raises(ValueError):
        cf.correct(np.array([[np.nan]]), np.ones((1, 1), bool), {'count_weights': {}})
    counts = cf.Counts(3)
    counts.add(p, np.ones_like(p, bool), np.array([[False, True, True]]))
    assert np.isfinite(counts.model()['count_weights'][7]).all()
