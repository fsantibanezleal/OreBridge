"""Adversarial contract tests for the mode-conditioned residual candidate."""

import numpy as np
import pytest
from sklearn.cluster import KMeans

from pipeline.stages.mcre_experiment import (
    CALIBRATION_SEEDS,
    FIT_SEEDS,
    TEST_SEEDS,
    assign_regimes,
    calibrate_limits,
    fit_regimes,
    _lag_features,
)


def _scenario(seed, shift=0.0, steps=80):
    rng = np.random.default_rng(seed)
    values = rng.normal(loc=shift, scale=1.0, size=(steps, 16))
    valid = np.ones((steps, 16), dtype=bool)
    fault = np.zeros((steps, 16), dtype=bool)
    return type("Scenario", (), {"observed": values, "valid": valid, "fault": fault, "family": "healthy",
                                 "seed": seed, "severity": 1.0})()


def test_candidate_seed_groups_are_disjoint_and_avoid_original_test_range():
    assert not set(FIT_SEEDS) & set(CALIBRATION_SEEDS)
    assert not set(FIT_SEEDS) & set(TEST_SEEDS)
    assert not set(CALIBRATION_SEEDS) & set(TEST_SEEDS)
    assert not set(CALIBRATION_SEEDS) & set(range(1000, 1016))


def test_fit_regimes_are_deterministic_and_use_expected_geometry():
    bundle = {"scale": np.ones(16)}
    scenarios = [_scenario(seed) for seed in range(4)]
    first = fit_regimes(bundle, scenarios)
    second = fit_regimes(bundle, scenarios)
    assert isinstance(first, KMeans)
    assert first.cluster_centers_.shape == (8, 64)
    assert np.array_equal(first.cluster_centers_, second.cluster_centers_)


def test_regime_assignment_refuses_bad_shapes_and_nonfinite_values():
    model = KMeans(n_clusters=8, random_state=1, n_init=1).fit(np.random.default_rng(5).normal(size=(40, 64)))
    with pytest.raises(ValueError, match="causal lag vectors"):
        assign_regimes(model, np.zeros((3, 63)))
    invalid = np.zeros((1, 64))
    invalid[0, 0] = np.nan
    with pytest.raises(ValueError, match="causal lag vectors"):
        assign_regimes(model, invalid)


def test_lag_state_for_a_target_does_not_read_that_target_or_future():
    bundle = {"scale": np.ones(16)}
    original = _scenario(23, steps=80)
    changed = _scenario(23, steps=80)
    changed.observed[25:] += 1e6
    before = _lag_features(bundle, original)
    after = _lag_features(bundle, changed)
    # LAGS=4: features for targets through sample 24 end at sample 23.
    assert np.array_equal(before[:21], after[:21])


def test_calibration_fails_closed_on_low_mode_support():
    bundle = {"scale": np.ones(16)}
    regime_model = KMeans(n_clusters=8, random_state=1, n_init=1).fit(
        np.random.default_rng(7).normal(size=(200, 64))
    )
    scenario = _scenario(15, steps=80)
    innovations = [np.random.default_rng(15).normal(size=(80, 16))]
    innovations[0][:4] = np.nan
    with pytest.raises(ValueError, match="support .* < 1000"):
        calibrate_limits(bundle, regime_model, [scenario], innovations)

