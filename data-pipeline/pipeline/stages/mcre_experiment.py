"""Mode-conditioned residual-envelope experiment on synthetic reference data."""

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
from sklearn.cluster import KMeans

from ..model.learning import LAGS
from ..model.scenarios import FAMILIES, generate
from .gcrc_experiment import (
    FPR_LIMIT,
    RECALL_REFERENCE,
    SEVERITIES,
    _batch_innovations,
    _paired_recall,
    _peak_working_set_bytes,
    verify_checkpoint_manifest,
)
from .plant_evaluate import confusion, finite_history

FIT_SEEDS = tuple(range(700, 708))
CALIBRATION_SEEDS = tuple(range(4000, 4256))
TEST_SEEDS = tuple(range(2000, 2016))
N_REGIMES = 8
QUANTILE = 0.995
MIN_CELL_SUPPORT = 1000
WARMUP = 14
BOOTSTRAP_SEED = 414
BOOTSTRAP_RESAMPLES = 5000


def _lag_features(bundle, scenario):
    """Return one causal lag vector per scored target, using the pipeline's quality preparation."""
    values = finite_history(np.where(scenario.valid, scenario.observed, np.nan))
    if values.ndim != 2 or values.shape[1] != 16 or values.shape[0] <= LAGS:
        raise ValueError("MCRE scenario has an invalid shape")
    if not np.isfinite(values).all():
        raise ValueError("MCRE requires finite causal history after quality preparation")
    features = np.concatenate(
        [values[LAGS - k : len(values) - k] for k in range(1, LAGS + 1)], axis=1
    )
    return features / np.tile(np.asarray(bundle["scale"], dtype=float), LAGS)


def fit_regimes(bundle, scenarios):
    if not scenarios:
        raise ValueError("empty MCRE regime-fit batch")
    vectors = np.concatenate([_lag_features(bundle, scenario)[WARMUP - LAGS :] for scenario in scenarios], axis=0)
    if not np.isfinite(vectors).all() or len(vectors) < N_REGIMES * 20:
        raise ValueError("insufficient finite vectors for regime fitting")
    estimator = KMeans(n_clusters=N_REGIMES, n_init=20, random_state=614, algorithm="lloyd", max_iter=300)
    estimator.fit(vectors)
    if estimator.cluster_centers_.shape != (N_REGIMES, LAGS * 16):
        raise ValueError("MCRE regime model has an invalid center matrix")
    return estimator


def assign_regimes(model, vectors):
    vectors = np.asarray(vectors, dtype=float)
    if vectors.ndim != 2 or vectors.shape[1] != LAGS * 16 or not np.isfinite(vectors).all():
        raise ValueError("MCRE regime assignment requires finite causal lag vectors")
    labels = model.predict(vectors)
    if labels.shape != (len(vectors),) or np.any(labels < 0) or np.any(labels >= N_REGIMES):
        raise ValueError("MCRE regime assignment is invalid")
    return labels


def calibrate_limits(bundle, regimes, scenarios, innovations):
    if not scenarios or len(scenarios) != len(innovations):
        raise ValueError("empty or mismatched MCRE calibration data")
    cells = [[[] for _ in range(16)] for _ in range(N_REGIMES)]
    for scenario, innovation in zip(scenarios, innovations):
        values = np.asarray(innovation, dtype=float)
        if values.shape != scenario.observed.shape or not np.isfinite(values[LAGS:]).all():
            raise ValueError("MCRE calibration innovations are invalid")
        labels = assign_regimes(regimes, _lag_features(bundle, scenario))[WARMUP - LAGS :]
        scores = np.abs(values[WARMUP:])
        if len(labels) != len(scores):
            raise ValueError("MCRE calibration time axes differ")
        for mode in range(N_REGIMES):
            selected = scores[labels == mode]
            if len(selected):
                for channel in range(16):
                    cells[mode][channel].append(selected[:, channel])

    limits = np.empty((N_REGIMES, 16), dtype=float)
    support = np.zeros((N_REGIMES, 16), dtype=int)
    for mode in range(N_REGIMES):
        for channel in range(16):
            samples = cells[mode][channel]
            count = sum(len(sample) for sample in samples)
            support[mode, channel] = count
            if count < MIN_CELL_SUPPORT:
                raise ValueError(f"MCRE calibration cell ({mode}, {channel}) has support {count} < {MIN_CELL_SUPPORT}")
            values = np.concatenate(samples)
            limits[mode, channel] = np.quantile(values, QUANTILE, method="higher")
    if not np.isfinite(limits).all() or np.any(limits <= 0):
        raise ValueError("MCRE calibration produced a nonfinite or nonpositive limit")
    return limits, support


def evaluate(regimes, limits, bundle, scenario, innovations):
    values = np.asarray(innovations, dtype=float)
    labels = assign_regimes(regimes, _lag_features(bundle, scenario))[WARMUP - LAGS :]
    started = time.perf_counter()
    if values.shape != scenario.observed.shape or not np.isfinite(values[LAGS:]).all():
        raise ValueError("MCRE test innovations are invalid")
    scores = np.abs(values[WARMUP:])
    alarms = scores > limits[labels]
    baseline_alarms = scores > 1.0
    valid = scenario.valid[WARMUP:]
    truth = scenario.fault[WARMUP:]
    comparable = valid & np.isfinite(scores)
    numeric = confusion(alarms[comparable], truth[comparable])
    baseline = confusion(baseline_alarms[comparable], truth[comparable])
    event_truth = (truth & comparable).any(axis=1)
    event_alarm = (alarms & comparable).any(axis=1)
    baseline_event_alarm = (baseline_alarms & comparable).any(axis=1)
    event = confusion(event_alarm, event_truth)
    baseline_event = confusion(baseline_event_alarm, event_truth)
    affected = np.flatnonzero(event_truth)
    found = np.flatnonzero((alarms & truth & comparable).any(axis=1))
    delay = int(found[0] - affected[0]) if len(found) and len(affected) else None
    return {
        "family": scenario.family,
        "seed": scenario.seed,
        "severity": scenario.severity,
        "numeric": numeric,
        "baseline_numeric": baseline,
        "event": event,
        "baseline_event": baseline_event,
        "detection_delay_s": delay,
        "scored_points": int(comparable.sum()),
        "unscorable_points": int((~comparable).sum()),
        "scoring_ms": (time.perf_counter() - started) * 1000,
    }


def _rows_compact(rows):
    keys = ("tp", "fp", "fn", "tn")
    return [
        {
            "family": row["family"],
            "seed": row["seed"],
            "severity": row["severity"],
            "numeric": {key: row["numeric"][key] for key in keys},
            "baseline_numeric": {key: row["baseline_numeric"][key] for key in keys},
            "event": {key: row["event"][key] for key in keys},
            "baseline_event": {key: row["baseline_event"][key] for key in keys},
            "detection_delay_s": row["detection_delay_s"],
            "scored_points": row["scored_points"],
            "unscorable_points": row["unscorable_points"],
        }
        for row in rows
    ]


def _aggregate(rows, event_field):
    numeric = {key: sum(row["numeric"][key] for row in rows) for key in ("tp", "fp", "fn", "tn")}
    tp, fp, fn, tn = (numeric[key] for key in ("tp", "fp", "fn", "tn"))
    events = {key: sum(row[event_field][key] for row in rows) for key in ("tp", "fp", "fn", "tn")}
    etp, efp, efn, _ = (events[key] for key in ("tp", "fp", "fn", "tn"))
    return {
        **numeric,
        "precision": tp / (tp + fp) if tp + fp else None,
        "recall": tp / (tp + fn) if tp + fn else None,
        "false_positive_rate": fp / (fp + tn) if fp + tn else None,
        "event_f1": 2 * etp / (2 * etp + efp + efn) if 2 * etp + efp + efn else None,
        "event_counts": events,
        "scored_points": sum(row["scored_points"] for row in rows),
        "unscorable_points": sum(row["unscorable_points"] for row in rows),
        "scoring_p95_ms_per_scenario": float(np.quantile([row["scoring_ms"] for row in rows], 0.95)),
    }


def run(bundle):
    all_seeds = set(FIT_SEEDS) | set(CALIBRATION_SEEDS) | set(TEST_SEEDS)
    if len(all_seeds) != len(FIT_SEEDS) + len(CALIBRATION_SEEDS) + len(TEST_SEEDS):
        raise ValueError("MCRE seed groups overlap")
    if all_seeds & (set(bundle["train_seeds"]) | set(bundle["calibration_seeds"])):
        raise ValueError("MCRE seed groups overlap the frozen predictor training/calibration")
    if tuple(bundle.get("train_seeds", ())) != tuple(range(100, 108)):
        raise ValueError("MCRE requires the exact frozen HGB training identity")

    fit_scenarios = [generate(seed=seed) for seed in FIT_SEEDS]
    regimes = fit_regimes(bundle, fit_scenarios)
    calibration_scenarios = [generate(seed=seed) for seed in CALIBRATION_SEEDS]
    calibration_innovations = _batch_innovations(bundle, calibration_scenarios)
    limits, support = calibrate_limits(bundle, regimes, calibration_scenarios, calibration_innovations)

    scenarios = [generate(family, seed, severity)
                 for family, *_ in FAMILIES for severity in SEVERITIES for seed in TEST_SEEDS]
    test_innovations = _batch_innovations(bundle, scenarios)
    rows = [evaluate(regimes, limits, bundle, scenario, innovation)
            for scenario, innovation in zip(scenarios, test_innovations)]
    candidate = _aggregate(rows, "event")
    # The comparator uses the same cases, predictor, quality exclusions and evaluation code.
    baseline_rows = [dict(row, numeric=row["baseline_numeric"], event=row["baseline_event"])
                     for row in rows]
    baseline = _aggregate(baseline_rows, "event")
    paired = _paired_recall(
        [{**row, "numeric": row["numeric"]} for row in rows],
        [{**row, "numeric": row["baseline_numeric"]} for row in rows],
        seed=BOOTSTRAP_SEED,
        resamples=BOOTSTRAP_RESAMPLES,
    )
    coverage_loss = (baseline["scored_points"] - candidate["scored_points"]) / max(baseline["scored_points"], 1)
    accepted = (
        candidate["recall"] > RECALL_REFERENCE
        and candidate["false_positive_rate"] <= FPR_LIMIT
        and paired["ci95"][0] > 0
        and candidate["recall"] > baseline["recall"]
        and coverage_loss <= 0.01
    )
    return {
        "schema": "orebridge.mcre-comparison/v1",
        "provenance": "authored synthetic reference plant; no field performance claim",
        "method": "Mode-Conditioned Residual Envelope; eight causal lag-state centroids and regime/channel empirical limits",
        "protocol": {
            "fit_seeds": list(FIT_SEEDS), "calibration_seeds": list(CALIBRATION_SEEDS),
            "test_seeds": list(TEST_SEEDS), "severity": list(SEVERITIES),
            "regimes": N_REGIMES, "quantile": QUANTILE, "minimum_cell_support": MIN_CELL_SUPPORT,
            "fit_seed": 614, "n_init": 20, "point_adjustment": False,
            "scoring": "absolute frozen HGB innovation divided by frozen channel threshold",
        },
        "predeclared_acceptance": {
            "recall_strictly_above": RECALL_REFERENCE, "fpr_at_most": FPR_LIMIT,
            "paired_recall_ci95_lower_above": 0, "coverage_loss_at_most": 0.01,
            "accepted": bool(accepted),
        },
        "paired_recall_vs_hgb": paired,
        "coverage_loss": coverage_loss,
        "baseline_hgb": baseline,
        "candidate": {
            "aggregate": candidate,
            "centers_sha256": hashlib.sha256(np.asarray(regimes.cluster_centers_, dtype="<f8").tobytes()).hexdigest(),
            "thresholds": limits.tolist(), "calibration_support": support.tolist(),
            "rows": _rows_compact(rows),
        },
    }


def run_to_path(models_root, reference_path, output_path):
    from threadpoolctl import threadpool_limits

    with threadpool_limits(limits=2):
        checkpoint_sha = verify_checkpoint_manifest(models_root, reference_path, "forecast-model.joblib")
        bundle = joblib.load(Path(models_root) / "forecast-model.joblib")
        started = time.perf_counter()
        result = run(bundle)
        result["checkpoint_sha256"] = checkpoint_sha
        result["run_elapsed_seconds"] = time.perf_counter() - started
        result["environment"] = {
            "python": platform.python_version(),
            **{name: importlib.metadata.version(name) for name in ("numpy", "scipy", "scikit-learn", "joblib")},
        }
        result["peak_working_set_bytes"] = _peak_working_set_bytes()
        destination = Path(output_path)
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
        print(json.dumps({"accepted": result["predeclared_acceptance"]["accepted"],
                          "candidate": result["candidate"]["aggregate"],
                          "baseline_hgb": result["baseline_hgb"],
                          "paired": result["paired_recall_vs_hgb"]}, indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models-root", type=Path, required=True)
    parser.add_argument("--reference", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    run_to_path(args.models_root, args.reference, args.output)


if __name__ == "__main__":
    main()
