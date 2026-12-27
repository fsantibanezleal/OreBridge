import itertools

import numpy as np
import pytest

from pipeline.stages import joint_fault_patterns as joint


def test_adversarial_joint_marginals_match_full_enumeration():
    prior = np.array([.2, .3, .4])
    labels = np.array([[0, 0, 0], [0, 0, 0], [1, 1, 0], [1, 0, 1]], bool)
    model = joint.fit([labels], prior)
    p = np.array([[.8, .7, .2], [.01, .9, np.nan], [.5, .5, .5]])
    valid = np.isfinite(p)
    actual = joint.marginal(model, p, valid)
    patterns = np.array(list(itertools.product([0, 1], repeat=3)))
    for t in range(len(p)):
        independent = np.prod(np.where(patterns, prior, 1-prior), axis=1)
        empirical = np.array([sum(w for x, w in zip(model["patterns"], model["weights"])
                                  if np.array_equal(x, pattern)) for pattern in patterns])
        odds = np.ones(3)
        odds[valid[t]] = ((p[t, valid[t]] / (1-p[t, valid[t]])) /
                          (prior[valid[t]] / (1-prior[valid[t]]))) ** joint.TEMPERATURE
        mass = (joint.MIX * empirical + (1-joint.MIX) * independent) * np.prod(odds ** patterns, axis=1)
        expected = mass @ patterns / mass.sum()
        np.testing.assert_allclose(actual[t, valid[t]], expected[valid[t]], atol=1e-12)
    assert np.isnan(actual[1, 2])


def test_adversarial_joint_refuses_bad_inputs_and_preserves_causality():
    model = joint.fit([np.array([[0, 0], [1, 1]], bool)], [.5, .5])
    p = np.array([[.1, .9], [.3, .8], [.6, .2]])
    valid = np.ones_like(p, bool)
    changed = p.copy()
    changed[2] = [.99, .99]
    np.testing.assert_allclose(joint.marginal(model, p, valid)[:2], joint.marginal(model, changed, valid)[:2])
    with pytest.raises(ValueError):
        joint.marginal({**model, "weights": [1, 1]}, p, valid)
    with pytest.raises(ValueError):
        joint.marginal(model, p * 10, valid)
