import numpy as np
import pytest

from pipeline.stages import runlength_evidence as run


def test_adversarial_prefix_gap_and_probability_bounds():
    rng = np.random.default_rng(7)
    p = rng.uniform(size=(80, 3))
    valid = np.ones_like(p, dtype=bool)
    prior = run.fit_prior([(p, valid)])
    full = run.run_evidence(prior, p, valid)
    np.testing.assert_allclose(full[:40], run.run_evidence(prior, p[:40], valid[:40]))
    assert np.all((full[..., :2] >= 0) & (full[..., :2] <= 1 + 1e-12))
    valid[20, 1] = False
    gap = run.run_evidence(prior, p, valid)
    assert np.all(gap[20, 1] == 0)
    restarted = run.run_evidence(prior[1:2], p[21:, 1:2], valid[21:, 1:2])
    np.testing.assert_allclose(gap[21:, 1], restarted[:, 0], rtol=1e-12, atol=1e-12)


def test_adversarial_missing_and_invalid_inputs():
    p = np.full((10, 2), .5)
    valid = np.ones_like(p, dtype=bool)
    prior = run.fit_prior([(p, valid)])
    with pytest.raises(ValueError):
        run.run_evidence(prior * 0, p, valid)
    p[1, 0] = np.nan
    with pytest.raises(ValueError):
        run.run_evidence(prior, p, valid)
    valid[1, 0] = False
    assert np.isfinite(run.run_evidence(prior, p, valid)).all()
