import numpy as np
import pytest
from scipy.special import logsumexp

from pipeline.model.scenarios import generate
from pipeline.stages import bayesian_change as bc


def test_evidence_matches_scalar_gaussian_integral():
    z = np.linspace(-1, 2, bc.WIDTH)
    terms, weights = [], []
    for age in range(1, bc.WIDTH + 1):
        for shape in (np.ones(age), np.arange(1, age + 1) / age):
            x = z[-age:]
            covariance = np.eye(age) + bc.PRIOR_VARIANCE * np.outer(shape, shape)
            sign, logdet = np.linalg.slogdet(covariance)
            assert sign > 0
            terms.append(-0.5 * logdet - 0.5 * x @ np.linalg.solve(covariance, x) + 0.5 * x @ x)
            weights.append(bc.HAZARD * (1 - bc.HAZARD) ** (age - 1) / 2)
    expected = logsumexp(np.array(terms) + np.log(np.array(weights) / sum(weights)))
    assert bc.log_evidence(z) == pytest.approx(expected)
    assert bc.log_evidence(-z) == pytest.approx(expected)


def test_invalid_windows_and_disjoint_seeds():
    for value in (0, np.zeros(2), np.full(bc.WIDTH, np.nan)):
        with pytest.raises(ValueError):
            bc.log_evidence(value)
    assert len(set(bc.FIT_SEEDS + bc.CALIBRATION_SEEDS + bc.TEST_SEEDS)) == 80


def test_scoring_is_causal_and_gaps_invalidate_windows():
    case = generate("bias", seed=141777)
    bundle = {"center": np.zeros(16), "scale": np.ones(16), "supported": np.ones(16, bool), "shift": 0}
    before = bc.score(bundle, case)
    case.observed[100:] += 10000
    after = bc.score(bundle, case)
    np.testing.assert_equal(before[:100], after[:100])
    case.valid[60, :] = False
    gaps = bc.score(bundle, case)
    assert np.isnan(gaps[60:60 + bc.WIDTH]).all()
