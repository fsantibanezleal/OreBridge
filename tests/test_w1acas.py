"""Adversarial equation and boundary tests for the W1-ACAS benchmark adapter."""

import numpy as np
import pytest

from pipeline.model.w1acas import (
    adaptive_pvalues,
    project_box_lower_mass,
    wasserstein1_uniform,
    weighted_pvalue,
    w1_loss_gradient,
)
from pipeline.stages.w1acas_experiment import CALIBRATION_SEEDS, TEST_SEEDS, WINDOW_SIZE


def test_weighted_pvalue_matches_reference_tail_and_finite_sample_correction():
    history = np.array([0.1, 0.2, 0.4, 0.8])
    weights = np.array([1.0, 0.5, 1.0, 0.25])
    expected = weights[history > 0.3].sum() / (weights.sum() + 1.0)
    assert weighted_pvalue(0.3, history, weights) == pytest.approx(expected)


def test_w1_uniform_zero_for_uniform_grid_and_maximum_at_endpoint_mass():
    # A finite empirical grid is not a continuous uniform distribution; its W1 gap is 1/(4n).
    assert wasserstein1_uniform(np.array([0.125, 0.375, 0.625, 0.875])) == pytest.approx(0.0625)
    assert wasserstein1_uniform(np.array([0.0, 0.0, 0.0, 0.0])) == pytest.approx(0.5)


def test_w1_weight_gradient_matches_finite_difference_away_from_rank_ties():
    scores = np.array([0.31, 0.47, 0.73, 0.92])
    contexts = np.array(
        [[0.1, 0.2, 0.8], [0.2, 0.6, 0.9], [0.3, 0.5, 0.7], [0.1, 0.4, 0.6]],
        dtype=float,
    )
    weights = np.array([0.41, 0.72, 0.93])
    loss, gradient = w1_loss_gradient(scores, contexts, weights)
    eps = 1e-6
    numeric = np.empty_like(weights)
    for i in range(len(weights)):
        plus, minus = weights.copy(), weights.copy()
        plus[i] += eps
        minus[i] -= eps
        lp = w1_loss_gradient(scores, contexts, plus)[0]
        lm = w1_loss_gradient(scores, contexts, minus)[0]
        numeric[i] = (lp - lm) / (2 * eps)
    assert np.isfinite(loss)
    assert gradient == pytest.approx(numeric, abs=2e-6)


def test_projection_satisfies_box_and_minimum_mass_without_changing_feasible_vector():
    original = np.array([0.2, 0.4, 0.6, 0.8])
    assert np.array_equal(project_box_lower_mass(original, 1.5), original)
    projected = project_box_lower_mass(np.array([-2.0, 0.0, 0.1, 0.2]), 2.0)
    assert np.all((projected >= 0) & (projected <= 1))
    assert projected.sum() == pytest.approx(2.0, abs=1e-10)


def test_active_set_projection_matches_64_step_bisection_reference():
    rng = np.random.default_rng(227)
    for length, minimum in ((128, 99), (256, 99), (512, 137)):
        for _ in range(20):
            raw = rng.normal(loc=-0.2, scale=0.55, size=length)
            lo, hi = -float(np.max(raw)) - 1.0, 1.0 - float(np.min(raw)) + 1.0
            for _ in range(64):
                mid = (lo + hi) / 2.0
                if np.clip(raw + mid, 0.0, 1.0).sum() < minimum:
                    lo = mid
                else:
                    hi = mid
            reference = np.clip(raw + hi, 0.0, 1.0)
            actual = project_box_lower_mass(raw, minimum)
            assert actual == pytest.approx(reference, abs=1e-11)


@pytest.mark.parametrize(
    "history,weights",
    [([1.0], [0.0]), ([1.0, 2.0], [-0.1, 1.0]), ([1.0, np.nan], [1.0, 1.0])],
)
def test_weighted_pvalue_refuses_invalid_calibration_state(history, weights):
    with pytest.raises(ValueError):
        weighted_pvalue(0.5, np.asarray(history), np.asarray(weights))


def test_projection_refuses_impossible_or_nonfinite_minimum_mass():
    with pytest.raises(ValueError):
        project_box_lower_mass(np.ones(3), 4)
    with pytest.raises(ValueError):
        project_box_lower_mass(np.ones(3), np.nan)


def test_w1_protocol_uses_disjoint_new_seed_blocks_and_supported_window():
    assert CALIBRATION_SEEDS == (50000,)
    assert TEST_SEEDS == tuple(range(60000, 60016))
    assert not set(CALIBRATION_SEEDS) & set(TEST_SEEDS)
    assert WINDOW_SIZE >= 100


def test_stream_pvalues_are_causal_and_training_update_uses_only_available_batches():
    calibration = np.linspace(0.0, 3.0, 120)
    stream = np.linspace(0.2, 2.0, 24)
    changed_future = stream.copy()
    changed_future[12:] += 100.0
    p1, d1 = adaptive_pvalues(calibration, stream, window_size=128, update_batch=4)
    p2, d2 = adaptive_pvalues(calibration, changed_future, window_size=128, update_batch=4)
    assert np.array_equal(p1[:12], p2[:12])
    assert d1["updates"] == d2["updates"] == 6
    assert d1["final_weight_mass"] >= 99
    assert 0 <= d1["final_weights_min"] <= d1["final_weights_max"] <= 1


def test_invalid_stream_sample_is_unavailable_and_never_enters_calibration():
    calibration = np.linspace(0.0, 3.0, 120)
    stream = np.linspace(0.2, 2.0, 24)
    valid = np.ones(len(stream), dtype=bool)
    valid[5] = False
    pvalues, diagnostics = adaptive_pvalues(
        calibration, stream, valid, window_size=128, update_batch=4
    )
    reduced, _ = adaptive_pvalues(
        calibration, np.delete(stream, 5), window_size=128, update_batch=4
    )
    assert np.isnan(pvalues[5])
    assert pvalues[np.arange(len(stream)) != 5] == pytest.approx(reduced)
    assert diagnostics["updates"] == 6


def test_block_vectorization_matches_sequential_causal_pvalues_without_adaptation():
    calibration = np.linspace(0.0, 3.0, 120)
    stream = np.linspace(0.05, 2.95, 23)
    actual, _ = adaptive_pvalues(calibration, stream, window_size=128, update_batch=32)
    history, weights = list(calibration[-128:]), np.ones(min(len(calibration), 128))
    expected = []
    for score in stream:
        expected.append(weighted_pvalue(float(score), np.asarray(history), weights))
        history.append(float(score))
        weights = np.append(weights, weights[-1])
        if len(history) > 128:
            history, weights = history[-128:], weights[-128:]
    assert actual == pytest.approx(expected, abs=1e-15)
