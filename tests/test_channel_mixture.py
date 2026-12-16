"""Causality, missingness and density checks for the offline mixture."""
import numpy as np
from scipy.special import logsumexp
from scipy.stats import multivariate_normal

from pipeline.stages import channel_mixture as cm
from pipeline.model.scenarios import generate


def test_seed_blocks_and_causal_features():
    assert not set(cm.FIT_SEEDS) & set(cm.CALIBRATION_SEEDS)
    assert not set(cm.FIT_SEEDS) & set(cm.TEST_SEEDS)
    assert not set(cm.CALIBRATION_SEEDS) & set(cm.TEST_SEEDS)
    case = generate(family="healthy", seed=111000)
    center, scale = np.zeros(16), np.ones(16)
    x, valid = cm.features(case.observed, case.valid, center, scale)
    modified = case.observed.copy()
    modified[80:] += 100
    y, mask = cm.features(modified, case.valid, center, scale)
    np.testing.assert_allclose(x[:80], y[:80])
    np.testing.assert_array_equal(valid, mask)
    missing = case.valid.copy()
    missing[40, 0] = False
    _, admitted = cm.features(case.observed, missing, center, scale)
    assert not admitted[40:45, 0].any()
    assert not admitted[:cm.WARMUP].any()


def test_density_matches_independent_scipy_evaluation():
    rng = np.random.default_rng(212)
    case = generate(family="healthy", seed=111001)
    means = rng.normal(size=(16, 2, 2, 6))
    precision = np.broadcast_to(np.eye(6), (16, 2, 2, 6, 6)).copy()
    constant = np.full((16, 2, 2), np.log(.5) - 3 * np.log(2 * np.pi))
    bundle = {"center": np.zeros(16), "scale": np.ones(16), "means": means,
              "precision": precision, "constant": constant, "supported": [True] * 16}
    scores = cm.score(bundle, case)
    features, valid = cm.features(case.observed, case.valid, bundle["center"], bundle["scale"])
    for t, c in zip(*np.where(valid), strict=True):
        expected = []
        for label in range(2):
            expected.append(logsumexp([np.log(.5) + multivariate_normal.logpdf(
                features[t, c], mean=means[c, label, k], cov=np.eye(6)) for k in range(2)]))
        assert np.isclose(scores[t, c], expected[1] - expected[0])
        break
    assert np.isnan(scores[~valid]).all()
