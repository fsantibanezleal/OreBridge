"""Adversarial numerical and data-boundary checks for BS-4."""

import numpy as np
import pytest

from pipeline.stages.dspr_experiment import (
    calibrate_threshold,
    fit_model,
    score_innovations,
)


def _normal_samples(seed=41, scenarios=4, steps=80):
    rng = np.random.default_rng(seed)
    return [rng.normal(size=(steps, 16)) for _ in range(scenarios)]


def test_ledoit_wolf_fit_is_finite_spd_and_scores_with_precision_formula():
    samples = _normal_samples()
    model = fit_model(samples)
    assert model["mode"] == "ledoit-wolf"
    assert 0.0 <= model["shrinkage"] <= 1.0
    assert model["condition_number"] <= 1e12
    assert np.linalg.eigvalsh(model["covariance"]).min() > 0
    innovations = np.full((20, 16), np.nan)
    innovations[14:] = 0.25
    actual = score_innovations(model, innovations)
    expected = np.abs((innovations[14:] - model["location"]) @ model["precision"].T /
                      model["precision_scale"])
    assert np.isnan(actual[:14]).all()
    assert np.allclose(actual[14:], expected)


def test_dense_score_uses_no_future_rows():
    model = fit_model(_normal_samples())
    values = np.zeros((30, 16), dtype=float)
    values[14:, 0] = np.linspace(0.1, 1.6, 16)
    original = score_innovations(model, values)
    changed = values.copy()
    changed[25:] = 1e9
    updated = score_innovations(model, changed)
    assert np.allclose(original[:25], updated[:25], equal_nan=True)


@pytest.mark.parametrize("bad", [np.nan, np.inf, -np.inf])
def test_dense_score_refuses_invalid_post_warmup_innovations(bad):
    model = fit_model(_normal_samples())
    values = np.zeros((20, 16), dtype=float)
    values[2, 0] = np.nan  # warm-up slots are intentionally unscored
    assert np.isnan(score_innovations(model, values)[:14]).all()
    values[18, 3] = bad
    with pytest.raises(ValueError, match="finite post-warm-up"):
        score_innovations(model, values)


def test_calibration_threshold_is_channelwise_higher_quantile():
    fit = _normal_samples(42)
    model = fit_model(fit)
    calibration = _normal_samples(43)
    actual = calibrate_threshold(model, calibration)
    scores = np.concatenate([score_innovations(model, sample)[14:] for sample in calibration])
    expected = np.quantile(scores, 0.995, axis=0, method="higher")
    assert actual.shape == (16,)
    assert np.allclose(actual, expected)
    with pytest.raises(ValueError, match="empty"):
        calibrate_threshold(model, [])


def test_covariance_refuses_bad_shapes_and_nonfinite_fit_values():
    with pytest.raises(ValueError, match="invalid shape"):
        fit_model([np.zeros((20, 15))])
    values = np.zeros((20, 16))
    values[17, 2] = np.nan
    with pytest.raises(ValueError, match="finite"):
        fit_model([values])


def test_ablation_models_are_distinct_and_permutation_preserves_eigenvalues():
    rng = np.random.default_rng(44)
    samples = []
    for _ in range(4):
        common = rng.normal(size=(80, 1))
        samples.append(common @ np.linspace(0.3, 1.8, 16)[None, :] + rng.normal(scale=0.4, size=(80, 16)))
    full = fit_model(samples)
    diagonal = fit_model(samples, mode="diagonal")
    permuted = fit_model(samples, mode="permuted")
    assert np.count_nonzero(diagonal["covariance"] - np.diag(np.diag(diagonal["covariance"]))) == 0
    assert not np.array_equal(full["precision"], permuted["precision"])
    assert np.allclose(np.linalg.eigvalsh(full["precision"]), np.linalg.eigvalsh(permuted["precision"]))
