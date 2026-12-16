"""Preregistered supervised fault-assisted channel diagnostic experiment."""

from __future__ import annotations

import argparse
from concurrent.futures import Executor
import hashlib
import importlib.metadata
import json
from pathlib import Path
import platform
import time

import joblib
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier

from ..model.scenarios import FAMILIES, conservation_matrix, generate
from .gcrc_experiment import (
    FPR_LIMIT, RECALL_REFERENCE, _aggregate,
    _peak_working_set_bytes, verify_checkpoint_manifest,
)
from .plant_evaluate import confusion, finite_history

FIT_SEEDS = tuple(range(71000, 71016))
CALIBRATION_SEEDS = tuple(range(72000, 72032))
TEST_SEEDS = tuple(range(73000, 73016))
SEVERITIES = (0.5, 1.0, 2.0, 4.0)
CHANNELS = 16
WARMUP = 14
THRESHOLD_FPR = FPR_LIMIT
BALANCE_CAP = 6000
MAX_WORKING_SET_BYTES = 2 * 1024**3
MAX_RUNTIME_SECONDS = 300.0
MAX_SCENARIO_P95_MS = 10.0
MODEL_PARAMETERS = {
    "max_iter": 75, "max_leaf_nodes": 15, "learning_rate": 0.1,
    "l2_regularization": 1.0, "max_bins": 64, "min_samples_leaf": 20,
}


def predict_channels(x, estimators, *, executor: Executor | None = None):
    """Return exact per-channel probabilities, optionally scheduling independent models concurrently."""
    values = np.asarray(x, dtype=float)
    if values.ndim != 2 or not np.isfinite(values).all() or len(estimators) != CHANNELS:
        raise ValueError("FACD scoring requires a finite 2D feature matrix and 16 channel estimators")
    out = np.zeros((len(values), CHANNELS), dtype=float)
    modeled = [(channel, model) for channel, model in enumerate(estimators) if model is not None]
    if executor is None:
        for channel, model in modeled:
            out[:, channel] = model.predict_proba(values)[:, 1]
    else:
        predictions = executor.map(lambda pair: pair[1].predict_proba(values)[:, 1], modeled)
        for (channel, _), probability in zip(modeled, predictions, strict=True):
            out[:, channel] = probability
    if not np.isfinite(out).all():
        raise ValueError("FACD estimator returned a nonfinite probability")
    return out


def features(values, valid, center, scale):
    """Causal per-frame features; invalid readings are explicitly neutralized."""
    y = np.asarray(values, dtype=float)
    mask = np.asarray(valid, dtype=bool)
    center, scale = np.asarray(center, float), np.asarray(scale, float)
    if y.ndim != 2 or y.shape[1] != CHANNELS or mask.shape != y.shape:
        raise ValueError("FACD requires matching (time, 16) values and validity")
    if center.shape != (CHANNELS,) or scale.shape != (CHANNELS,) or not np.isfinite(center).all():
        raise ValueError("FACD feature normalization has invalid shape or values")
    if not np.isfinite(scale).all() or np.any(scale <= 0):
        raise ValueError("FACD feature scales must be finite and positive")
    if np.any(mask & ~np.isfinite(y)):
        raise ValueError("valid FACD observations must be finite")
    safe = np.where(mask, y, center)
    z = (safe - center) / scale
    delta1 = np.zeros_like(z)
    delta4 = np.zeros_like(z)
    delta1[1:] = z[1:] - z[:-1]
    delta4[4:] = z[4:] - z[:-4]
    valid1 = np.zeros_like(mask)
    valid4 = np.zeros_like(mask)
    valid1[1:] = mask[1:] & mask[:-1]
    valid4[4:] = mask[4:] & mask[:-4]
    delta1[~valid1] = 0.0
    delta4[~valid4] = 0.0
    factor_residuals = z @ conservation_matrix().T
    out = np.concatenate((z, delta1, delta4, factor_residuals, mask.astype(float)), axis=1)
    if not np.isfinite(out).all():
        raise ValueError("FACD features contain nonfinite values")
    return out


def _training_scenarios():
    for seed in FIT_SEEDS:
        yield generate(family="healthy", seed=seed), False
        for family, *_ in FAMILIES:
            if family == "healthy":
                continue
            for severity in SEVERITIES:
                yield generate(family=family, seed=seed, severity=severity), True


def fit_facd(*, permute_labels=False):
    if set(FIT_SEEDS) & (set(CALIBRATION_SEEDS) | set(TEST_SEEDS)) or set(CALIBRATION_SEEDS) & set(TEST_SEEDS):
        raise ValueError("FACD seed groups overlap")
    normal_rows = []
    training = []
    for scenario, _ in _training_scenarios():
        prepared = finite_history(np.where(scenario.valid, scenario.observed, np.nan))
        if scenario.family == "healthy":
            normal_rows.append(prepared[WARMUP:])
        training.append((scenario, prepared))
    normal = np.concatenate(normal_rows)
    center = np.mean(normal, axis=0)
    scale = np.std(normal, axis=0, ddof=1)
    scale = np.maximum(scale, 1e-9)
    x_rows, y_rows, v_rows = [], [], []
    for scenario, prepared in training:
        x_rows.append(features(prepared, scenario.valid, center, scale)[WARMUP:])
        y_rows.append(scenario.fault[WARMUP:].astype(bool))
        v_rows.append(scenario.valid[WARMUP:])
    x = np.concatenate(x_rows)
    y = np.concatenate(y_rows)
    valid = np.concatenate(v_rows)
    rng = np.random.default_rng(414)
    if permute_labels:
        y = y.copy()
        for channel in range(CHANNELS):
            indices = np.flatnonzero(valid[:, channel])
            y[indices, channel] = y[rng.permutation(indices), channel]
    estimators = []
    training_counts = []
    for channel in range(CHANNELS):
        admitted = valid[:, channel]
        positive = np.flatnonzero(admitted & y[:, channel])
        negative = np.flatnonzero(admitted & ~y[:, channel])
        if not len(positive):
            # The authored simulator injects no positive labels for this channel.
            # A constant zero score is explicit abstention from unsupported
            # fault claims, not a fitted one-class classifier.
            estimators.append(None)
            training_counts.append({"positive": 0, "negative": int(len(negative)),
                                    "status": "no injected positive family; fixed no-alarm"})
            continue
        if not len(negative):
            raise ValueError(f"FACD channel {channel} has no valid negative fit rows")
        n = min(len(positive), len(negative), BALANCE_CAP)
        p = rng.choice(positive, n, replace=False)
        q = rng.choice(negative, n, replace=False)
        idx = np.concatenate((p, q))
        labels = y[idx, channel].astype(np.uint8)
        model = HistGradientBoostingClassifier(**MODEL_PARAMETERS, random_state=41)
        model.fit(x[idx], labels)
        if list(model.classes_) != [0, 1]:
            raise ValueError(f"FACD channel {channel} did not fit both classes")
        estimators.append(model)
        training_counts.append({"positive": int(len(p)), "negative": int(len(q)), "status": "fitted"})
    return {"center": center, "scale": scale, "estimators": estimators,
            "training_counts": training_counts, "fit_seeds": list(FIT_SEEDS),
            "label_permutation": bool(permute_labels),
            "model_parameters": MODEL_PARAMETERS.copy(), "balance_cap": BALANCE_CAP}


def score(bundle, scenario, *, executor: Executor | None = None):
    values = finite_history(np.where(scenario.valid, scenario.observed, np.nan))
    x = features(values, scenario.valid, bundle["center"], bundle["scale"])
    started = time.perf_counter()
    out = predict_channels(x, bundle["estimators"], executor=executor)
    return out, (time.perf_counter() - started) * 1000.0


def _calibrate(bundle):
    scores = []
    for seed in CALIBRATION_SEEDS:
        scenario = generate(family="healthy", seed=seed)
        probabilities, _ = score(bundle, scenario)
        valid = scenario.valid[WARMUP:]
        scores.append(probabilities[WARMUP:][valid])
    pooled = np.concatenate(scores)
    rank = int(np.ceil((len(pooled) + 1) * (1.0 - THRESHOLD_FPR))) - 1
    rank = min(max(rank, 0), len(pooled) - 1)
    threshold = float(np.partition(pooled, rank)[rank])
    if not np.isfinite(threshold):
        raise ValueError("FACD calibration threshold is nonfinite")
    return threshold, len(pooled)


def _evaluate(bundle, threshold, scenario):
    probabilities, elapsed = score(bundle, scenario)
    alarms = probabilities > threshold
    comparable = scenario.valid[WARMUP:] & np.isfinite(probabilities[WARMUP:])
    truth = scenario.fault[WARMUP:]
    numeric = confusion(alarms[WARMUP:][comparable], truth[comparable])
    event_truth = (truth & comparable).any(axis=1)
    event_alarm = (alarms[WARMUP:] & comparable).any(axis=1)
    event = confusion(event_alarm, event_truth)
    affected = np.flatnonzero(event_truth)
    found = np.flatnonzero((alarms[WARMUP:] & truth & comparable).any(axis=1))
    delay = int(found[0] - affected[0]) if len(found) and len(affected) else None
    return {"family": scenario.family, "seed": scenario.seed, "severity": scenario.severity,
            "numeric": numeric, "event": event, "detection_delay_s": delay,
            "scored_points": int(comparable.sum()), "unscorable_points": int((~comparable).sum()),
            "inference_ms": elapsed}


def run(bundle):
    threshold, calibration_points = _calibrate(bundle)
    rows = []
    for family, *_ in FAMILIES:
        for seed in TEST_SEEDS:
            for severity in SEVERITIES:
                scenario = generate(family=family, seed=seed, severity=severity)
                rows.append(_evaluate(bundle, threshold, scenario))
    aggregate = _aggregate(rows)
    accepted = (aggregate["recall"] > RECALL_REFERENCE
                and aggregate["false_positive_rate"] <= FPR_LIMIT)
    return {"schema": "orebridge.facd-comparison/v1",
            "provenance": "authored synthetic data; supervised injected-fault labels; no field performance claim",
            "method": "Fault-Assisted Channel Diagnosis; independent per-channel HistGradientBoostingClassifier",
            "protocol": {"fit_seeds": list(FIT_SEEDS), "calibration_seeds": list(CALIBRATION_SEEDS),
                         "test_seeds": list(TEST_SEEDS), "severity": list(SEVERITIES),
                         "calibration_points": calibration_points, "threshold_fpr": THRESHOLD_FPR,
                         "threshold": threshold, "model_parameters": bundle["model_parameters"],
                         "balance_cap_per_class_channel": BALANCE_CAP, "warmup_steps": WARMUP,
                         "point_adjustment": False, "validity_policy": "same explicit channel mask as comparator"},
            "predeclared_acceptance": {"recall_strictly_above": RECALL_REFERENCE,
                                       "false_positive_rate_at_most": FPR_LIMIT,
                                       "paired_recall_ci95_lower_above": 0, "accepted": bool(accepted)},
            "aggregate": aggregate,
            "training_counts": bundle["training_counts"],
            "label_permutation": bundle["label_permutation"],
            "rows": [{"family": row["family"], "seed": row["seed"], "severity": row["severity"],
                      "numeric": row["numeric"], "event": row["event"],
                      "detection_delay_s": row["detection_delay_s"],
                      "scored_points": row["scored_points"], "unscorable_points": row["unscorable_points"],
                      "inference_ms": row["inference_ms"]} for row in rows]}


def _sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def run_to_path(models_root, reference_path, output_path):
    from threadpoolctl import threadpool_limits
    from .gcrc_experiment import _paired_recall

    with threadpool_limits(limits=2):
        checkpoint_sha = verify_checkpoint_manifest(models_root, reference_path, "forecast-model.joblib")
        baseline = joblib.load(Path(models_root) / "forecast-model.joblib")
        started = time.perf_counter()
        bundle = fit_facd()
        result = run(bundle)
        # The committed reference matrix predates this disjoint seed block. Generate
        # the exact same registered HGB checkpoint's comparator rows for these seeds.
        baseline_case_rows = []
        from .gcrc_experiment import _batch_innovations, forecast_alarms
        from ..model.scenarios import generate
        for family, *_ in FAMILIES:
            for seed in TEST_SEEDS:
                for severity in SEVERITIES:
                    scenario = generate(family=family, seed=seed, severity=severity)
                    innovations = _batch_innovations(baseline, [scenario])[0]
                    scores = innovations[WARMUP:]
                    valid = scenario.valid[WARMUP:] & np.isfinite(scores)
                    alarms = forecast_alarms(scores)
                    truth = scenario.fault[WARMUP:]
                    num = confusion(alarms[valid], truth[valid])
                    event_truth = (truth & valid).any(axis=1)
                    event_alarm = (alarms & valid).any(axis=1)
                    ev = confusion(event_alarm, event_truth)
                    baseline_case_rows.append({"family": family, "seed": seed, "severity": severity,
                                               "numeric": num, "event": ev,
                                               "scored_points": int(valid.sum()),
                                               "unscorable_points": int((~valid).sum())})
        result["paired_recall_vs_forecast"] = _paired_recall(result["rows"], baseline_case_rows)
        result["predeclared_acceptance"]["accepted"] = bool(
            result["predeclared_acceptance"]["accepted"]
            and result["paired_recall_vs_forecast"]["ci95"][0] > 0
        )
        result["forecast_comparator"] = _aggregate(baseline_case_rows)
        result["forecast_comparator_rows"] = baseline_case_rows
        # Label permutation is a preregistered negative control. It gets its own
        # healthy-only threshold, but uses exactly the same held-out scenarios.
        perm_bundle = fit_facd(permute_labels=True)
        perm_threshold, perm_cal_points = _calibrate(perm_bundle)
        perm_rows = []
        for family, *_ in FAMILIES:
            for seed in TEST_SEEDS:
                for severity in SEVERITIES:
                    perm_rows.append(_evaluate(perm_bundle, perm_threshold,
                                               generate(family=family, seed=seed, severity=severity)))
        result["label_permutation_control"] = {
            "threshold": perm_threshold, "calibration_points": perm_cal_points,
            "aggregate": _aggregate(perm_rows),
            "paired_recall_vs_forecast": _paired_recall(perm_rows, baseline_case_rows),
            "rows": [{"family": row["family"], "seed": row["seed"], "severity": row["severity"],
                      "numeric": row["numeric"], "event": row["event"],
                      "scored_points": row["scored_points"], "unscorable_points": row["unscorable_points"]}
                     for row in perm_rows],
        }
        result["checkpoint_sha256"] = checkpoint_sha
        result["calibration_checkpoint_sha256"] = _sha(Path(models_root) / "forecast-model.joblib")
        result["run_elapsed_seconds"] = time.perf_counter() - started
        result["environment"] = {"python": platform.python_version(), **{
            name: importlib.metadata.version(name) for name in ("numpy", "scipy", "scikit-learn", "joblib")}}
        result["peak_working_set_bytes"] = _peak_working_set_bytes()
        resource_feasible = bool(
            result["run_elapsed_seconds"] <= MAX_RUNTIME_SECONDS
            and result["peak_working_set_bytes"] is not None
            and result["peak_working_set_bytes"] <= MAX_WORKING_SET_BYTES
            and result["aggregate"]["inference_p95_ms_per_scenario"] <= MAX_SCENARIO_P95_MS
        )
        result["resource_gate"] = {
            "max_runtime_seconds": MAX_RUNTIME_SECONDS,
            "max_working_set_bytes": MAX_WORKING_SET_BYTES,
            "max_scenario_p95_ms": MAX_SCENARIO_P95_MS,
            "feasible": resource_feasible,
        }
        result["predeclared_acceptance"]["statistical_criteria_passed"] = bool(
            result["aggregate"]["recall"] > RECALL_REFERENCE
            and result["aggregate"]["false_positive_rate"] <= FPR_LIMIT
            and result["paired_recall_vs_forecast"]["ci95"][0] > 0
        )
        result["predeclared_acceptance"]["accepted"] = bool(
            result["predeclared_acceptance"]["statistical_criteria_passed"] and resource_feasible
        )
        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        Path(output_path).write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
        print(json.dumps({"accepted": result["predeclared_acceptance"]["accepted"],
                          "facd": result["aggregate"], "forecast": result["forecast_comparator"],
                          "label_permutation": result["label_permutation_control"]["aggregate"],
                          "paired": result["paired_recall_vs_forecast"]}, indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models-root", type=Path, required=True)
    parser.add_argument("--reference", type=Path, default=Path("data/derived/benchmark.json"))
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    run_to_path(args.models_root, args.reference, args.output)


if __name__ == "__main__":
    main()
