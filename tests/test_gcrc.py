"""Adversarial contracts for the predeclared graph-conditioned experiment."""

import numpy as np
import pytest

from pipeline.stages.gcrc_experiment import (
    factor_graph,
    fit_graph_model,
    raw_score,
    signed_innovations,
    evaluate,
)
from pipeline.model.scenarios import generate


class ZeroPredictor:
    def predict(self, x):
        return np.zeros((len(x), 16))


@pytest.fixture
def forecast_bundle():
    return {"model": ZeroPredictor(), "scale": np.ones(16), "threshold": np.ones(16), "lags": 4}


def test_factor_graph_is_symmetric_nonreflexive_and_has_process_edges():
    graph = factor_graph()
    assert graph.shape == (16, 16)
    assert np.array_equal(graph, graph.T)
    assert not np.diag(graph).any()
    assert graph[0, 1] and graph[5, 6] and graph[14, 15]


def test_fit_graph_model_batches_default_normal_innovations(forecast_bundle):
    forecast_bundle["train_seeds"] = [100]
    forecast_bundle["calibration_seeds"] = [200]
    model = fit_graph_model(forecast_bundle, factor_graph("identity"))
    assert model["graph"].shape == (16, 16)
    assert len(model["neighbors"]) == 16
    assert np.array_equal(model["residual_scale"], np.ones(16))


def test_randomized_falsification_graph_preserves_degree():
    graph = factor_graph()
    shuffled = factor_graph("degree-preserving-permutation")
    assert np.array_equal(graph.sum(axis=0), shuffled.sum(axis=0))
    assert np.array_equal(shuffled, shuffled.T)
    assert not np.diag(shuffled).any()
    assert not np.array_equal(graph, shuffled)


def test_signed_innovation_is_causal_and_retains_sign(forecast_bundle):
    values = np.ones((24, 16))
    values[:, 0] = np.arange(24)
    scores = signed_innovations(forecast_bundle, values)
    changed = values.copy()
    changed[20:, 0] = -1e6
    changed_scores = signed_innovations(forecast_bundle, changed)
    assert np.isnan(scores[:4]).all()
    assert scores[4, 0] > 0
    assert np.allclose(scores[:20], changed_scores[:20], equal_nan=True)


def test_raw_score_refuses_nonfinite_prepared_history(forecast_bundle):
    graph = factor_graph("identity")
    model = {"graph": graph, "neighbors": [np.array([], dtype=int) for _ in range(16)],
             "models": [(0.0, np.zeros(0)) for _ in range(16)], "residual_scale": np.ones(16)}
    values = np.ones((24, 16))
    values[10, 0] = np.nan
    with pytest.raises(ValueError, match="finite"):
        raw_score(forecast_bundle, model, values)


def test_scoring_refuses_accepted_nonfinite_input(forecast_bundle):
    graph = factor_graph("identity")
    model = {"graph": graph, "neighbors": [np.array([], dtype=int) for _ in range(16)],
             "models": [(0.0, np.zeros(0)) for _ in range(16)], "residual_scale": np.ones(16)}
    scenario = generate("unit", seed=1000)
    scenario.observed[20, 0] = np.nan
    scenario.valid[20, 0] = True
    with pytest.raises(ValueError, match="nonfinite"):
        evaluate(forecast_bundle, model, np.ones(16), scenario)
