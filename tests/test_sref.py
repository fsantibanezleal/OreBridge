"""Independent oracles and fail-closed reset checks for Sequential Residual Evidence Fusion."""

import numpy as np
import pytest

from pipeline.stages.sref_experiment import calibration_quantiles, cusum_state, run


def test_cusum_matches_hand_computation_and_resets_on_invalid():
    scores = np.ones((6, 16))
    scores[:, 0] = [1.5, 1.2, 0.8, 1.5, 1.4, 1.8]
    valid = np.ones_like(scores, dtype=bool)
    valid[3, 0] = False
    states = cusum_state(scores, valid)
    assert np.allclose(states[[0, 1, 2, 4, 5], 0], [0.5, 0.7, 0.5, 0.4, 1.2])
    assert np.isnan(states[3, 0])
    assert np.all(states[:, 1:] == 0)


def test_cusum_does_not_read_future_samples():
    scores = np.ones((12, 16))
    scores[:6, 0] = 1.2
    valid = np.ones_like(scores, dtype=bool)
    before = cusum_state(scores, valid)
    scores[7:, 0] = 1e9
    after = cusum_state(scores, valid)
    assert np.allclose(before[:7], after[:7])


def test_transport_warmup_resets_accumulator_before_scoring_start():
    scores = np.ones((20, 16))
    scores[:14] = 8.0
    states = cusum_state(scores, np.ones_like(scores, bool), start=14)
    assert np.isnan(states[:14]).all()
    assert np.all(states[14:] == 0)


def test_cusum_resets_and_never_fills_a_nonfinite_score():
    scores = np.ones((5, 16)) * 1.5
    scores[2, 0] = np.nan
    valid = np.ones_like(scores, dtype=bool)
    states = cusum_state(scores, valid)
    assert np.isnan(states[2, 0])
    assert states[3, 0] == pytest.approx(0.5)


@pytest.mark.parametrize("scores,valid", [
    (np.ones(16), np.ones(16, bool)),
    (np.ones((3, 16)), np.ones((4, 16), bool)),
])
def test_cusum_refuses_malformed_dimensions(scores, valid):
    with pytest.raises(ValueError):
        cusum_state(scores, valid)


def test_sref_refuses_partial_frozen_reference_before_model_scoring():
    reference = {"protocol": {"test_seeds": [1000, 1001], "severity": [1.0]}, "rows": []}
    with pytest.raises(ValueError, match="complete frozen test matrix"):
        run({}, {}, reference)


def test_pooled_calibration_handles_zero_per_channel_quantiles_without_floors():
    scores = np.zeros((200, 16))
    scores[:2, :10] = 0.8
    pooled, per_channel = calibration_quantiles(scores)
    assert pooled == pytest.approx(0.8)
    assert per_channel[10] == 0
    with pytest.raises(ValueError, match="zero or invalid pooled"):
        calibration_quantiles(np.zeros((200, 16)))
