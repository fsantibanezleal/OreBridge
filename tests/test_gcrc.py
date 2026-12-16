"""Adversarial contracts for the predeclared graph-conditioned experiment."""

import hashlib
import json

import numpy as np
import pytest

from pipeline.stages.gcrc_experiment import (
    factor_graph,
    fit_graph_model,
    raw_score,
    signed_innovations,
    forecast_alarms,
    evaluate,
    verify_checkpoint_manifest,
)
from pipeline.model.scenarios import generate


class ZeroPredictor:
    def predict(self, x):
        return np.zeros((len(x), 16))


@pytest.fixture
def forecast_bundle():
    return {"model": ZeroPredictor(), "scale": np.ones(16), "threshold": np.ones(16), "lags": 4}


def test_forecast_alarm_matches_absolute_reference_for_both_residual_signs(forecast_bundle):
    from pipeline.model.learning import forecast_scores

    values = np.zeros((20, 16))
    values[5, 0], values[6, 1] = -2, 2
    signed = signed_innovations(forecast_bundle, values)
    np.testing.assert_array_equal(forecast_alarms(signed), forecast_scores(forecast_bundle, values) > 1)
    assert forecast_alarms(signed)[5, 0] and forecast_alarms(signed)[6, 1]
    assert not forecast_alarms(signed)[0, 0]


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


@pytest.mark.parametrize(("checkpoint", "manifest"), [
    ("forecast-model.joblib", "state-model.json"),
    ("ridge-model.joblib", "state-model-ridge.json"),
])
def test_reference_checkpoint_must_match_its_manifest(tmp_path, checkpoint, manifest):
    models, derived = tmp_path / "models", tmp_path / "derived"
    models.mkdir()
    derived.mkdir()
    payload = b"pinned checkpoint bytes"
    (models / checkpoint).write_bytes(payload)
    (derived / "benchmark.json").write_text("{}", encoding="utf-8")
    record = {"checkpoint": checkpoint, "checkpoint_sha256": hashlib.sha256(payload).hexdigest()}
    (derived / manifest).write_text(json.dumps(record), encoding="utf-8")
    assert verify_checkpoint_manifest(models, derived / "benchmark.json", checkpoint) == record["checkpoint_sha256"]
    record["checkpoint_sha256"] = "0" * 64
    (derived / manifest).write_text(json.dumps(record), encoding="utf-8")
    with pytest.raises(ValueError, match="does not match"):
        verify_checkpoint_manifest(models, derived / "benchmark.json", checkpoint)
