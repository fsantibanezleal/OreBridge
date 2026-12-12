"""Predeclared dense shrinkage-precision residual experiment (synthetic reference only)."""

from __future__ import annotations

import argparse
import importlib.metadata
import json
from pathlib import Path
import platform
import time

import joblib
import numpy as np
from sklearn.covariance import LedoitWolf

from ..model.scenarios import FAMILIES, generate
from .gcrc_experiment import (
    CALIBRATION_SEEDS,
    FIT_SEEDS,
    FPR_LIMIT,
    QUANTILE,
    RECALL_REFERENCE,
    SEVERITIES,
    TEST_SEEDS,
    _aggregate,
    _batch_innovations,
    _paired_recall,
    _peak_working_set_bytes,
    verify_checkpoint_manifest,
)
from .plant_evaluate import confusion

CONDITION_LIMIT = 1e12
PERMUTATION_SEED = 414
CHANNELS = 16


def _fit_values(samples):
    if not samples:
        raise ValueError("empty fit innovation batch")
    rows = []
    for sample in samples:
        values = np.asarray(sample, dtype=float)
        if values.ndim != 2 or values.shape[1] != CHANNELS or values.shape[0] <= 14:
            raise ValueError("fit innovations have an invalid shape")
        values = values[14:]
        if not np.isfinite(values).all():
            raise ValueError("fit innovations must be finite after warm-up")
        rows.append(values)
    values = np.concatenate(rows, axis=0)
    if len(values) <= CHANNELS:
        raise ValueError("insufficient rows for dense covariance")
    return values


def fit_model(samples, *, mode="ledoit-wolf"):
    """Fit a shrinkage, diagonal, empirical or permuted precision scoring model."""
    values = _fit_values(samples)
    if mode == "ledoit-wolf":
        estimator = LedoitWolf(assume_centered=False).fit(values)
        location = np.asarray(estimator.location_, dtype=float)
        covariance = np.asarray(estimator.covariance_, dtype=float)
        shrinkage = float(estimator.shrinkage_)
    elif mode == "diagonal":
        location = values.mean(axis=0)
        covariance = np.diag(values.var(axis=0, ddof=1))
        shrinkage = None
    elif mode == "empirical":
        location = values.mean(axis=0)
        covariance = np.cov(values, rowvar=False, ddof=1)
        shrinkage = 0.0
    elif mode == "permuted":
        base = fit_model(samples, mode="ledoit-wolf")
        permutation = np.random.default_rng(PERMUTATION_SEED).permutation(CHANNELS)
        precision = base["precision"][np.ix_(permutation, permutation)]
        location = base["location"][permutation]
        return {"mode": mode, "location": location, "precision": precision,
                "precision_scale": np.sqrt(np.diag(precision)),
                "condition_number": base["condition_number"], "shrinkage": base["shrinkage"],
                "permutation": permutation}
    else:
        raise ValueError("unknown DSPR covariance mode")

    if location.shape != (CHANNELS,) or covariance.shape != (CHANNELS, CHANNELS):
        raise ValueError("covariance model has an invalid shape")
    if not np.isfinite(location).all() or not np.isfinite(covariance).all():
        raise ValueError("covariance model contains nonfinite values")
    eigenvalues = np.linalg.eigvalsh(covariance)
    if not np.isfinite(eigenvalues).all() or eigenvalues[0] <= 0:
        raise ValueError("covariance is not positive definite")
    condition_number = float(eigenvalues[-1] / eigenvalues[0])
    if not np.isfinite(condition_number) or condition_number > CONDITION_LIMIT:
        raise ValueError("covariance condition number exceeds 1e12")
    precision = np.linalg.inv(covariance)
    precision_scale = np.sqrt(np.diag(precision))
    if not np.isfinite(precision).all() or not np.isfinite(precision_scale).all() or np.any(precision_scale <= 0):
        raise ValueError("precision model is invalid")
    return {"mode": mode, "location": location, "covariance": covariance, "precision": precision,
            "precision_scale": precision_scale, "condition_number": condition_number, "shrinkage": shrinkage}


def score_innovations(model, innovations):
    values = np.asarray(innovations, dtype=float)
    if values.ndim != 2 or values.shape[1] != CHANNELS or values.shape[0] <= 14:
        raise ValueError("DSPR scoring requires a 2-D 16-channel innovation matrix")
    if np.isinf(values).any() or not np.isfinite(values[14:]).all():
        raise ValueError("DSPR scoring requires finite post-warm-up innovations")
    centered = values - model["location"]
    conditional = centered @ model["precision"].T
    score = np.abs(conditional / model["precision_scale"])
    score[:14] = np.nan
    return score


def calibrate_threshold(model, samples):
    if not samples:
        raise ValueError("empty DSPR calibration batch")
    scores = []
    for sample in samples:
        values = np.asarray(sample, dtype=float)
        if values.ndim != 2 or values.shape[1] != CHANNELS or values.shape[0] <= 14:
            raise ValueError("calibration innovations have an invalid shape")
        if not np.isfinite(values[14:]).all():
            raise ValueError("calibration innovations must be finite after warm-up")
        scores.append(score_innovations(model, values)[14:])
    threshold = np.quantile(np.concatenate(scores, axis=0), QUANTILE, axis=0, method="higher")
    if threshold.shape != (CHANNELS,) or not np.isfinite(threshold).all() or np.any(threshold <= 0):
        raise ValueError("invalid DSPR calibration threshold")
    return threshold


def evaluate(model, threshold, scenario, innovations):
    values = np.asarray(innovations, dtype=float)
    if np.any(scenario.valid & ~np.isfinite(scenario.observed)):
        raise ValueError("admission mask accepts a nonfinite observation")
    started = time.perf_counter()
    scores = score_innovations(model, values)
    elapsed_ms = (time.perf_counter() - started) * 1000
    alarms = scores > threshold
    valid = scenario.valid[14:]
    truth = scenario.fault[14:]
    comparable = valid & np.isfinite(scores[14:])
    numeric = confusion(alarms[14:][comparable], truth[comparable])
    event_truth = (truth & comparable).any(axis=1)
    event_alarm = (alarms[14:] & comparable).any(axis=1)
    event = confusion(event_alarm, event_truth)
    affected = np.flatnonzero(event_truth)
    found = np.flatnonzero((alarms[14:] & truth & comparable).any(axis=1))
    delay = int(found[0] - affected[0]) if len(found) and len(affected) else None
    return {"family": scenario.family, "seed": scenario.seed, "severity": scenario.severity,
            "numeric": numeric, "event": event, "detection_delay_s": delay,
            "scored_points": int(comparable.sum()), "unscorable_points": int((~comparable).sum()),
            "inference_ms": elapsed_ms}


def _compact_rows(rows):
    return [{"family": row["family"], "seed": row["seed"], "severity": row["severity"],
             "numeric": {k: row["numeric"][k] for k in ("tp", "fp", "fn", "tn")},
             "event": {k: row["event"][k] for k in ("tp", "fp", "fn", "tn")},
             "detection_delay_s": row["detection_delay_s"], "scored_points": row["scored_points"],
             "unscorable_points": row["unscorable_points"]} for row in rows]


def _run_arm(name, model, calibration_samples, scenarios, test_samples):
    threshold = calibrate_threshold(model, calibration_samples)
    rows = [evaluate(model, threshold, scenario, innovations)
            for scenario, innovations in zip(scenarios, test_samples)]
    aggregate = _aggregate(rows)
    return {"status": "measured", "aggregate": aggregate, "threshold": threshold.tolist(),
            "condition_number": model["condition_number"], "shrinkage": model.get("shrinkage"),
            "rows": _compact_rows(rows)}


def run(bundle, reference):
    protocol = reference.get("protocol", {})
    if protocol.get("test_seeds") != list(TEST_SEEDS) or protocol.get("severity") != list(SEVERITIES):
        raise ValueError("DSPR requires the complete frozen held-out matrix")
    if set(TEST_SEEDS) & (set(bundle["train_seeds"]) | set(bundle["calibration_seeds"]) | set(FIT_SEEDS) | set(CALIBRATION_SEEDS)):
        raise ValueError("DSPR fit, calibration or test seeds overlap")
    forecast_rows = [row for row in reference.get("rows", []) if row.get("method") == "forecast"]
    expected = {(family, seed, severity) for family, *_ in FAMILIES for seed in TEST_SEEDS for severity in SEVERITIES}
    if len(forecast_rows) != len(expected) or {
        (row["family"], row["seed"], row["severity"]) for row in forecast_rows
    } != expected:
        raise ValueError("forecast reference matrix is incomplete or duplicated")

    fit_scenarios = [generate(seed=seed) for seed in FIT_SEEDS]
    calibration_scenarios = [generate(seed=seed) for seed in CALIBRATION_SEEDS]
    fit_samples = _batch_innovations(bundle, fit_scenarios)
    calibration_samples = _batch_innovations(bundle, calibration_scenarios)
    scenarios = [generate(family, seed, severity) for family, *_ in FAMILIES
                 for severity in SEVERITIES for seed in TEST_SEEDS]
    test_samples = _batch_innovations(bundle, scenarios)

    full_model = fit_model(fit_samples, mode="ledoit-wolf")
    outputs = {"ledoit-wolf": _run_arm("ledoit-wolf", full_model, calibration_samples, scenarios, test_samples)}
    diagonal_model = fit_model(fit_samples, mode="diagonal")
    outputs["diagonal"] = _run_arm("diagonal", diagonal_model, calibration_samples, scenarios, test_samples)
    permuted_model = fit_model(fit_samples, mode="permuted")
    outputs["permuted"] = _run_arm("permuted", permuted_model, calibration_samples, scenarios, test_samples)
    try:
        empirical_model = fit_model(fit_samples, mode="empirical")
        outputs["empirical"] = _run_arm("empirical", empirical_model, calibration_samples, scenarios, test_samples)
    except ValueError as exc:
        outputs["empirical"] = {"status": "refused", "reason": str(exc), "aggregate": None, "rows": []}

    paired = _paired_recall(outputs["ledoit-wolf"]["rows"], forecast_rows)
    aggregate = outputs["ledoit-wolf"]["aggregate"]
    accepted = (aggregate["recall"] > RECALL_REFERENCE
                and aggregate["false_positive_rate"] <= FPR_LIMIT
                and paired["ci95"][0] > 0)
    return {"schema": "orebridge.dspr-comparison/v1",
            "provenance": "authored synthetic reference plant; no field performance claim",
            "method": "Dense Shrinkage-Precision Residual; Ledoit-Wolf covariance, per-channel conditional innovations",
            "protocol": {"fit_seeds": list(FIT_SEEDS), "calibration_seeds": list(CALIBRATION_SEEDS),
                         "test_seeds": list(TEST_SEEDS), "severity": list(SEVERITIES),
                         "quantile": QUANTILE, "condition_limit": CONDITION_LIMIT,
                         "point_adjustment": False, "checkpoint_binding": "committed model manifest"},
            "predeclared_acceptance": {"recall_strictly_above": RECALL_REFERENCE,
                                       "false_positive_rate_at_most": FPR_LIMIT,
                                       "paired_recall_ci95_lower_above": 0, "accepted": bool(accepted)},
            "paired_recall_vs_forecast": paired, "variants": outputs}


def run_to_path(models_root, reference_path, output_path):
    from threadpoolctl import threadpool_limits

    with threadpool_limits(limits=2):
        checkpoint_sha256 = verify_checkpoint_manifest(models_root, reference_path, "forecast-model.joblib")
        bundle = joblib.load(Path(models_root) / "forecast-model.joblib")
        reference = json.loads(Path(reference_path).read_text(encoding="utf-8"))
        started = time.perf_counter()
        result = run(bundle, reference)
        result["checkpoint_sha256"] = checkpoint_sha256
        result["run_elapsed_seconds"] = time.perf_counter() - started
        result["environment"] = {"python": platform.python_version(),
                                  **{name: importlib.metadata.version(name) for name in
                                     ("numpy", "scipy", "scikit-learn", "joblib")}}
        result["peak_working_set_bytes"] = _peak_working_set_bytes()
        destination = Path(output_path)
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
        print(json.dumps({"accepted": result["predeclared_acceptance"]["accepted"],
                          "aggregate": result["variants"]["ledoit-wolf"]["aggregate"],
                          "paired": result["paired_recall_vs_forecast"]}, indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models-root", type=Path, required=True)
    parser.add_argument("--reference", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    run_to_path(args.models_root, args.reference, args.output)


if __name__ == "__main__":
    main()
