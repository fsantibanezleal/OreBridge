"""Exact semantics for sequential and channel-parallel FACD scoring."""

from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pytest

from pipeline.stages.facd_experiment import CHANNELS, predict_channels


class _Estimator:
    def __init__(self, offset):
        self.offset = offset

    def predict_proba(self, values):
        probability = np.clip(0.5 + values[:, 0] * 0.01 + self.offset, 0.0, 1.0)
        return np.column_stack((1.0 - probability, probability))


def _estimators():
    return [None if channel in (0, 4, 12, 15) else _Estimator(channel / 1000)
            for channel in range(CHANNELS)]


def test_channel_parallelism_preserves_exact_scores_and_no_alarm_channels():
    values = np.arange(32, dtype=float).reshape(8, 4) / 10
    models = _estimators()
    sequential = predict_channels(values, models)
    with ThreadPoolExecutor(max_workers=4) as executor:
        parallel = predict_channels(values, models, executor=executor)
    assert np.array_equal(parallel, sequential)
    assert np.all(sequential[:, [0, 4, 12, 15]] == 0)
    assert np.isfinite(sequential).all()


@pytest.mark.parametrize("values, models", [
    (np.array([[np.nan]]), _estimators()),
    (np.array([[1.0]]), _estimators()[:-1]),
])
def test_scoring_refuses_nonfinite_features_or_incomplete_channel_map(values, models):
    with pytest.raises(ValueError, match="finite 2D feature matrix and 16 channel estimators"):
        predict_channels(values, models)


def test_scoring_refuses_a_nonfinite_estimator_output():
    class _InvalidEstimator:
        def predict_proba(self, values):
            return np.full((len(values), 2), np.nan)

    models = _estimators()
    models[1] = _InvalidEstimator()
    with pytest.raises(ValueError, match="nonfinite probability"):
        predict_channels(np.zeros((1, 2)), models)
