import numpy as np
import pytest

from pipeline.stages import source_likelihood as source


def test_adversarial_source_alignment_missing_and_causality():
    n = 40
    load = np.linspace(.8, 1.2, n)
    observed = np.column_stack([np.roll(load, int(d)) * v for d, v in zip(source.DELAYS, source.NOMINAL)])
    valid = np.ones_like(observed, bool)
    raw = source.residuals(observed, valid)
    assert np.isnan(raw[:, 0]).all() and np.isnan(raw[:, 12:]).all()
    assert np.nanmax(np.abs(raw[15:, 1:12])) < 1e-12
    valid[10, 0] = False
    for j in range(1, 12):
        assert np.isnan(source.residuals(observed, valid)[10 + source.DELAYS[j], j])
    model = {"center": np.zeros(16), "scale": np.ones(16)}
    altered = observed.copy()
    altered[25:] *= 2
    np.testing.assert_allclose(source.evidence(model, altered, valid)[:25], source.evidence(model, observed, valid)[:25])
    # A silently biased source corrupts the downstream residual. This is a limitation.
    altered = observed.copy()
    altered[:, 0] += .1 * source.NOMINAL[0]
    assert np.nanmean(source.residuals(altered, valid)[15:, 1:12]) == pytest.approx(-.1)
    with pytest.raises(ValueError):
        source.residuals(observed[:, :-1], valid[:, :-1])


def test_adversarial_source_likelihood_matches_gaussian_covariance():
    rng = np.random.default_rng(11)
    observed = np.broadcast_to(source.NOMINAL, (30, 16)).copy()
    observed[:, 1] *= 1 + rng.normal(0, .02, 30)
    valid = np.ones_like(observed, bool)
    model = {"center": np.zeros(16), "scale": np.ones(16) * .02}
    raw = source.residuals(observed, valid) / .02
    values = source.evidence(model, observed, valid)
    t, j = 15, 1
    expected = [[], []]
    for width in source.WINDOWS:
        z = raw[t-width+1:t+1, j]
        for k, g in enumerate((np.ones(width), np.arange(1, width+1) / width)):
            covariance = np.eye(width) + np.outer(g, g)
            _, logdet = np.linalg.slogdet(covariance)
            logbf = -.5 * logdet + .5 * (z @ z - z @ np.linalg.solve(covariance, z))
            expected[k].append(np.logaddexp(0, logbf))
    np.testing.assert_allclose(values[t, j, :2], [max(x) for x in expected], atol=1e-10)
