"""Execute the preregistered W1-ACAS comparator on held-out synthetic cases."""

from __future__ import annotations

import argparse
import hashlib
import importlib.metadata
import json
import platform
import time
from pathlib import Path

import joblib
import numpy as np

from ..model.scenarios import FAMILIES, generate
from ..model.w1acas import adaptive_pvalues
from .gcrc_experiment import (
    FPR_LIMIT,
    RECALL_REFERENCE,
    SEVERITIES,
    _aggregate,
    _batch_innovations,
    _paired_recall,
    _peak_working_set_bytes,
)
from .plant_evaluate import confusion

CALIBRATION_SEEDS = (50000,)
TEST_SEEDS = tuple(range(60000, 60016))
ALPHA = 0.01
WINDOW_SIZE = 256
UPDATE_BATCH = 10
WARMUP = 14
BOOTSTRAP_SEED = 414
BOOTSTRAP_RESAMPLES = 5000


def run(bundle):
    if set(CALIBRATION_SEEDS) & set(TEST_SEEDS):
        raise ValueError("W1-ACAS calibration and test seed groups overlap")
    if (set(CALIBRATION_SEEDS) | set(TEST_SEEDS)) & (
        set(bundle["train_seeds"]) | set(bundle["calibration_seeds"])
    ):
        raise ValueError("W1-ACAS seed groups overlap the frozen predictor training/calibration")
    if tuple(bundle.get("train_seeds", ())) != tuple(range(100, 108)):
        raise ValueError("W1-ACAS requires the exact frozen HGB training identity")

    calibration_scenarios = [generate(seed=CALIBRATION_SEEDS[0], steps=5200)]
    calibration_innovations = _batch_innovations(bundle, calibration_scenarios)
    calibration = np.concatenate(
        [np.abs(values[WARMUP:]) for values in calibration_innovations], axis=0
    )
    if calibration.shape != (5200 - WARMUP, 16) or not np.isfinite(calibration).all():
        raise ValueError("W1-ACAS healthy calibration matrix has invalid shape or values")

    scenarios = [
        generate(family, seed, severity)
        for family, *_ in FAMILIES
        for severity in SEVERITIES
        for seed in TEST_SEEDS
    ]
    test_innovations = _batch_innovations(bundle, scenarios)
    candidate_rows, reference_rows = [], []
    for scenario, innovations in zip(scenarios, test_innovations):
        started = time.perf_counter()
        scores = np.abs(innovations[WARMUP:])
        valid = scenario.valid[WARMUP:] & np.isfinite(scores)
        pvalues = np.full(scores.shape, np.nan)
        diagnostics = []
        for channel in range(scores.shape[1]):
            pvalues[:, channel], state = adaptive_pvalues(
                calibration[:, channel],
                scores[:, channel],
                valid[:, channel],
                alpha=ALPHA,
                window_size=WINDOW_SIZE,
                update_batch=UPDATE_BATCH,
            )
            diagnostics.append(state)
        elapsed_ms = (time.perf_counter() - started) * 1000.0
        comparable = valid & np.isfinite(pvalues)
        truth = scenario.fault[WARMUP:]
        alarm = pvalues <= ALPHA
        baseline_alarm = scores > 1.0
        event_truth = (truth & comparable).any(axis=1)
        event_alarm = (alarm & comparable).any(axis=1)
        baseline_event_alarm = (baseline_alarm & comparable).any(axis=1)
        candidate_rows.append(
            {
                "family": scenario.family,
                "seed": scenario.seed,
                "severity": scenario.severity,
                "numeric": confusion(alarm[comparable], truth[comparable]),
                "event": confusion(event_alarm, event_truth),
                "scored_points": int(comparable.sum()),
                "unscorable_points": int((~comparable).sum()),
                "inference_ms": elapsed_ms,
                "channel_diagnostics": diagnostics,
            }
        )
        reference_rows.append(
            {
                "family": scenario.family,
                "seed": scenario.seed,
                "severity": scenario.severity,
                "numeric": confusion(baseline_alarm[comparable], truth[comparable]),
                "event": confusion(baseline_event_alarm, event_truth),
                "scored_points": int(comparable.sum()),
                "unscorable_points": int((~comparable).sum()),
            }
        )
        if len(candidate_rows) % 48 == 0:
            print(f"W1-ACAS: {len(candidate_rows)}/{len(scenarios)} scenarios", flush=True)

    candidate = _aggregate(candidate_rows)
    baseline = _aggregate(reference_rows)
    paired = _paired_recall(
        candidate_rows,
        reference_rows,
        seed=BOOTSTRAP_SEED,
        resamples=BOOTSTRAP_RESAMPLES,
    )
    return {
        "schema": "orebridge.w1acas-comparison/v1",
        "provenance": "authored synthetic reference plant; no field performance claim",
        "method": "W1-ACAS adaptive weighted per-channel conformal scoring; NumPy CPU profile with 10-sample optimizer update blocks",
        "protocol": {
            "calibration_seeds": list(CALIBRATION_SEEDS),
            "test_seeds": list(TEST_SEEDS),
            "severity": list(SEVERITIES),
            "alpha": ALPHA,
            "window_size": WINDOW_SIZE,
            "calibration_steps": 5200,
            "update_batch": UPDATE_BATCH,
            "optimizer_stride": UPDATE_BATCH,
            "warmup": WARMUP,
            "point_adjustment": False,
            "score": "absolute frozen HGB innovation divided by frozen channel calibration threshold",
            "calibration": "separate healthy trajectories; no fault-contaminated test prefix",
        },
        "predeclared_acceptance": {
            "comparator_only": True,
            "candidate_claims_acceptance": False,
            "fixed_reference_recall": RECALL_REFERENCE,
            "fixed_fpr_limit": FPR_LIMIT,
            "paired_bootstrap": "descriptive only for a published comparator",
        },
        "paired_recall_vs_hgb": paired,
        "candidate": {"aggregate": candidate, "rows": candidate_rows},
        "baseline_hgb": {"aggregate": baseline, "rows": reference_rows},
    }


def verify_model_identity(models_root: Path, reference_path: Path) -> dict[str, object]:
    """Require byte identity or a fail-closed replay of the released HGB evidence."""
    checkpoint = Path(models_root) / "forecast-model.joblib"
    manifest_path = Path(reference_path)
    if not checkpoint.is_file() or not manifest_path.is_file():
        raise ValueError("W1-ACAS requires the HGB checkpoint and state-model manifest")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    actual_sha = hashlib.sha256(checkpoint.read_bytes()).hexdigest()
    expected_sha = manifest.get("checkpoint_sha256")
    if manifest.get("checkpoint") != checkpoint.name or not expected_sha:
        raise ValueError("state-model manifest does not identify forecast-model.joblib")
    if actual_sha == expected_sha:
        return {
            "identity": "byte-exact",
            "expected_sha256": expected_sha,
            "actual_sha256": actual_sha,
            "historical_forecast_rows": 0,
        }

    bundle = joblib.load(checkpoint)
    expected_environment = manifest.get("environment", {})
    actual_environment = {
        name: importlib.metadata.version(name) for name in ("numpy", "scipy", "scikit-learn", "joblib")
    }
    if expected_environment != actual_environment:
        raise ValueError("recreated HGB checkpoint environment differs from its manifest")
    for key in ("train_seeds", "calibration_seeds", "lags"):
        left, right = np.asarray(bundle.get(key)), np.asarray(manifest.get(key))
        if not np.array_equal(left, right):
            raise ValueError(f"recreated HGB checkpoint {key} differs from its manifest")
    for key in ("scale", "threshold", "normal_mae"):
        if not np.allclose(bundle.get(key), manifest.get(key), rtol=0, atol=5.1e-7):
            raise ValueError(f"recreated HGB checkpoint {key} differs from rounded manifest evidence")

    benchmark_path = manifest_path.parent / "benchmark.json"
    if not benchmark_path.is_file():
        raise ValueError("checkpoint digest mismatch and historical benchmark.json is absent")
    reference = json.loads(benchmark_path.read_text(encoding="utf-8"))
    protocol = reference.get("protocol", {})
    if protocol.get("train_seeds") != list(bundle["train_seeds"]) or protocol.get(
        "forecast_calibration_seeds"
    ) != list(bundle["calibration_seeds"]):
        raise ValueError("historical HGB benchmark training identity differs from the recreated model")
    expected_rows = {
        (row["family"], row["seed"], row["severity"]): row
        for row in reference.get("rows", [])
        if row.get("method") == "forecast"
    }
    expected_keys = {
        (family, seed, severity)
        for family, *_ in FAMILIES
        for severity in SEVERITIES
        for seed in protocol.get("test_seeds", [])
    }
    if set(expected_rows) != expected_keys or len(expected_rows) != 768:
        raise ValueError("committed historical HGB benchmark is incomplete")
    scenarios = [
        generate(family, seed, severity)
        for family, *_ in FAMILIES
        for severity in SEVERITIES
        for seed in protocol["test_seeds"]
    ]
    innovations = _batch_innovations(bundle, scenarios)
    for scenario, values in zip(scenarios, innovations):
        scores = np.abs(values[WARMUP:])
        valid = scenario.valid[WARMUP:] & np.isfinite(scores)
        truth = scenario.fault[WARMUP:]
        counts = confusion((scores > 1.0)[valid], truth[valid])
        row = expected_rows[(scenario.family, scenario.seed, scenario.severity)]
        if any(counts[key] != row["numeric"][key] for key in ("tp", "fp", "fn", "tn")):
            raise ValueError("recreated HGB checkpoint does not reproduce historical forecast counts")
        if int(valid.sum()) != row["scored_points"] or int((~valid).sum()) != row["unscorable_points"]:
            raise ValueError("recreated HGB checkpoint does not reproduce historical forecast coverage")
    return {
        "identity": "behavioral-replay-not-byte-exact",
        "expected_sha256": expected_sha,
        "actual_sha256": actual_sha,
        "historical_forecast_rows": len(expected_rows),
        "historical_count_and_coverage_rows_exact": True,
        "replay_training_seeds": list(bundle["train_seeds"]),
        "replay_calibration_seeds": list(bundle["calibration_seeds"]),
        "environment": actual_environment,
    }


def run_to_path(models_root, reference_path, output_path):
    from threadpoolctl import threadpool_limits

    with threadpool_limits(limits=2):
        identity = verify_model_identity(models_root, reference_path)
        bundle = joblib.load(Path(models_root) / "forecast-model.joblib")
        started = time.perf_counter()
        result = run(bundle)
        result["checkpoint_identity"] = identity
        result["run_elapsed_seconds"] = time.perf_counter() - started
        result["environment"] = {
            "python": platform.python_version(),
            **{name: importlib.metadata.version(name) for name in ("numpy", "scipy", "scikit-learn", "joblib")},
        }
        result["peak_working_set_bytes"] = _peak_working_set_bytes()
        destination = Path(output_path)
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
        print(
            json.dumps(
                {
                    "candidate": result["candidate"]["aggregate"],
                    "baseline_hgb": result["baseline_hgb"]["aggregate"],
                    "paired": result["paired_recall_vs_hgb"],
                    "elapsed_seconds": result["run_elapsed_seconds"],
                    "peak_working_set_bytes": result["peak_working_set_bytes"],
                },
                indent=2,
            )
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models-root", type=Path, required=True)
    parser.add_argument("--reference", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    run_to_path(args.models_root, args.reference, args.output)


if __name__ == "__main__":
    main()
