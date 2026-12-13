"""Predeclared Sequential Residual Evidence Fusion experiment."""

from __future__ import annotations

import argparse
import importlib.metadata
import json
from pathlib import Path
import platform
import time

import joblib
import numpy as np

from ..model.scenarios import FAMILIES, generate
from .gcrc_experiment import (
    CALIBRATION_SEEDS,
    FPR_LIMIT,
    QUANTILE,
    RECALL_REFERENCE,
    TEST_SEEDS,
    SEVERITIES,
    _aggregate,
    _batch_innovations,
    _paired_recall,
    _peak_working_set_bytes,
    verify_checkpoint_manifest,
)
from .plant_evaluate import confusion

DRIFT_ALLOWANCE = 1.0


def cusum_state(scores, valid, *, allowance=DRIFT_ALLOWANCE, start=0):
    """One-sided cumulative excess, reset at every invalid sample and case boundary."""
    score = np.asarray(scores, float)
    accepted = np.asarray(valid, bool)
    if score.ndim != 2 or accepted.shape != score.shape:
        raise ValueError("SREF scores and channel validity must be equal 2-D arrays")
    if not np.isfinite(allowance) or allowance < 0:
        raise ValueError("CUSUM drift allowance must be finite and nonnegative")
    if not isinstance(start, int) or start < 0 or start > len(score):
        raise ValueError("CUSUM start index is outside the scenario")
    state = np.zeros(score.shape[1], dtype=float)
    result = np.full(score.shape, np.nan)
    for t in range(len(score)):
        if t < start:
            state[:] = 0.0
            continue
        good = accepted[t] & np.isfinite(score[t])
        state = np.where(good, np.maximum(0.0, state + np.where(good, score[t] - allowance, 0.0)), 0.0)
        result[t, good] = state[good]
    return result


def _source_scores(hgb, ridge):
    if hgb.shape != ridge.shape:
        raise ValueError("HGB and Ridge innovation matrices differ in shape")
    return {
        "hgb-cusum": np.abs(hgb),
        "ridge-cusum": np.abs(ridge),
        "fusion-cusum": np.maximum(np.abs(hgb), np.abs(ridge)),
        "fusion-memoryless": np.maximum(np.abs(hgb), np.abs(ridge)),
    }


def calibration_quantiles(values):
    """Return channel diagnostics and one pooled threshold from calibration data."""
    calibration = np.asarray(values, float)
    if calibration.ndim != 2 or not calibration.size or np.isinf(calibration).any():
        raise ValueError("calibration score matrix must be nonempty, 2-D and free of infinities")
    per_channel = np.nanquantile(calibration, QUANTILE, axis=0, method="higher")
    pooled = float(np.nanquantile(calibration, QUANTILE, method="higher"))
    if not np.isfinite(pooled) or pooled <= 0:
        raise ValueError("zero or invalid pooled sequential calibration threshold")
    return pooled, per_channel


def calibrate(hgb_bundle, ridge_bundle):
    """Fit no parameters; finish all normal-only thresholds before test access."""
    scenarios = [generate(seed=seed) for seed in CALIBRATION_SEEDS]
    hgb_rows = _batch_innovations(hgb_bundle, scenarios)
    ridge_rows = _batch_innovations(ridge_bundle, scenarios)
    variants = [_source_scores(h, r) for h, r in zip(hgb_rows, ridge_rows)]
    masks = [scenario.valid for scenario in scenarios]
    thresholds, evidence = {}, {}
    for name in ("hgb-cusum", "ridge-cusum", "fusion-cusum"):
        scores = [variant[name] for variant in variants]
        states = [cusum_state(score, mask, start=14)[14:] for score, mask in zip(scores, masks)]
        values = np.concatenate(states, axis=0)
        pooled, per_channel = calibration_quantiles(values)
        thresholds[name] = np.full(values.shape[1], pooled)
        evidence[name] = {"pooled_threshold": pooled, "per_channel_quantile_diagnostic": per_channel.tolist()}
    thresholds["fusion-memoryless"] = np.ones(variants[0]["fusion-memoryless"].shape[1])
    evidence["fusion-memoryless"] = {"pooled_threshold": 1.0, "calibration": "source models' frozen thresholds"}
    return thresholds, evidence


def _evaluate(scenario, scores, threshold, *, memoryless=False):
    started = time.perf_counter()
    if memoryless:
        alarm_scores = scores
    else:
        alarm_scores = cusum_state(scores, scenario.valid, start=14)
    inference_ms = (time.perf_counter() - started) * 1000
    alarms = alarm_scores > threshold
    valid = scenario.valid[14:]
    truth = scenario.fault[14:]
    comparable = valid & np.isfinite(alarm_scores[14:])
    numeric = confusion(alarms[14:][comparable], truth[comparable])
    event_truth = (truth & comparable).any(axis=1)
    event_alarm = (alarms[14:] & comparable).any(axis=1)
    event = confusion(event_alarm, event_truth)
    affected = np.flatnonzero(event_truth)
    found = np.flatnonzero((alarms[14:] & truth & comparable).any(axis=1))
    return {
        "family": scenario.family,
        "seed": scenario.seed,
        "severity": scenario.severity,
        "numeric": numeric,
        "event": event,
        "detection_delay_s": int(found[0] - affected[0]) if len(found) and len(affected) else None,
        "scored_points": int(comparable.sum()),
        "unscorable_points": int((~comparable).sum()),
        "inference_ms": inference_ms,
    }


def _make_output_rows(rows):
    return [
        {"family": row["family"], "seed": row["seed"], "severity": row["severity"],
         "numeric": {key: row["numeric"][key] for key in ("tp", "fp", "fn", "tn")},
         "event": {key: row["event"][key] for key in ("tp", "fp", "fn", "tn")},
         "detection_delay_s": row["detection_delay_s"],
         "scored_points": row["scored_points"], "unscorable_points": row["unscorable_points"]}
        for row in rows
    ]


def run(hgb_bundle, ridge_bundle, reference):
    protocol = reference.get("protocol", {})
    if protocol.get("test_seeds") != list(TEST_SEEDS) or protocol.get("severity") != list(SEVERITIES):
        raise ValueError("SREF requires the complete frozen test matrix")
    for bundle in (hgb_bundle, ridge_bundle):
        if set(TEST_SEEDS) & (set(bundle["train_seeds"]) | set(bundle["calibration_seeds"])):
            raise ValueError("test-seed leakage in a source checkpoint")
    if (hgb_bundle["train_seeds"] != ridge_bundle["train_seeds"]
            or hgb_bundle["calibration_seeds"] != ridge_bundle["calibration_seeds"]):
        raise ValueError("SREF source models use different training/calibration groups")
    reference_rows = [row for row in reference["rows"] if row["method"] == "forecast"]
    expected = {(family, seed, severity) for family, *_ in FAMILIES for seed in TEST_SEEDS for severity in SEVERITIES}
    if len(reference_rows) != len(expected) or {
        (row["family"], row["seed"], row["severity"]) for row in reference_rows
    } != expected:
        raise ValueError("forecast reference matrix is incomplete or duplicated")

    thresholds, calibration_evidence = calibrate(hgb_bundle, ridge_bundle)

    # Do not generate or infer the frozen test matrix until every threshold is
    # calibrated and validated from the disjoint normal calibration group.
    test_scenarios = [generate(family, seed, severity) for family, *_ in FAMILIES
                      for severity in SEVERITIES for seed in TEST_SEEDS]
    hgb_test = _batch_innovations(hgb_bundle, test_scenarios)
    ridge_test = _batch_innovations(ridge_bundle, test_scenarios)
    test_variants = [
        _source_scores(h, r) for h, r in zip(hgb_test, ridge_test)
    ]
    outputs = {}
    for name in ("hgb-cusum", "ridge-cusum", "fusion-cusum", "fusion-memoryless"):
        threshold = thresholds[name]
        scores = [variant[name] for variant in test_variants]
        rows = [_evaluate(scenario, score, threshold, memoryless=name == "fusion-memoryless")
                for scenario, score in zip(test_scenarios, scores)]
        aggregate = _aggregate(rows)
        outputs[name] = {"aggregate": aggregate, "threshold": threshold.tolist(), "rows": _make_output_rows(rows)}

    paired = _paired_recall(outputs["fusion-cusum"]["rows"], reference_rows)
    fused = outputs["fusion-cusum"]["aggregate"]
    accepted = fused["recall"] > RECALL_REFERENCE and fused["false_positive_rate"] <= FPR_LIMIT and paired["ci95"][0] > 0
    return {
        "schema": "orebridge.sref-comparison/v1",
        "provenance": "authored synthetic reference plant; no field performance claim",
        "method": "Sequential Residual Evidence Fusion: max of normalized HGB/Ridge innovations, one-sided CUSUM, k=1, reset on invalid",
        "protocol": {"calibration_seeds": list(CALIBRATION_SEEDS), "test_seeds": list(TEST_SEEDS),
                     "severity": list(SEVERITIES), "quantile": QUANTILE,
                     "drift_allowance": DRIFT_ALLOWANCE, "point_adjustment": False},
        "predeclared_acceptance": {"recall_strictly_above": RECALL_REFERENCE,
                                   "false_positive_rate_at_most": FPR_LIMIT,
                                   "paired_recall_ci95_lower_above": 0,
                                   "accepted": bool(accepted)},
        "paired_recall_vs_forecast": paired,
        "calibration": calibration_evidence,
        "variants": outputs,
    }


def run_to_path(models_root, reference_path, output_path):
    from threadpoolctl import threadpool_limits

    with threadpool_limits(limits=2):
        root = Path(models_root)
        hgb_path, ridge_path = root / "forecast-model.joblib", root / "ridge-model.joblib"
        hgb_sha256 = verify_checkpoint_manifest(root, reference_path, hgb_path.name)
        ridge_sha256 = verify_checkpoint_manifest(root, reference_path, ridge_path.name)
        hgb, ridge = joblib.load(hgb_path), joblib.load(ridge_path)
        reference = json.loads(Path(reference_path).read_text(encoding="utf-8"))
        started = time.perf_counter()
        result = run(hgb, ridge, reference)
        result["checkpoint_sha256"] = {
            "hgb": hgb_sha256,
            "ridge": ridge_sha256,
        }
        result["environment"] = {"python": platform.python_version(),
                                  **{name: importlib.metadata.version(name) for name in
                                     ("numpy", "scipy", "scikit-learn", "joblib")}}
        result["run_elapsed_seconds"] = time.perf_counter() - started
        result["peak_working_set_bytes"] = _peak_working_set_bytes()
        output = Path(output_path)
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(result, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
        print(json.dumps({"accepted": result["predeclared_acceptance"]["accepted"],
                          "aggregate": result["variants"]["fusion-cusum"]["aggregate"],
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
