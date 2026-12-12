"""Seeded, disjoint evaluation of the released-code-derived TranAD arm."""

from __future__ import annotations

import argparse
import hashlib
import importlib.metadata
import json
from pathlib import Path
import platform
import time

import numpy as np
import torch
from torch.utils.data import DataLoader, TensorDataset

from ..model.scenarios import FAMILIES, generate
from ..model.tranad import TranADReleasedCode, normalize, score_windows, train_normalization, trailing_windows
from .gcrc_experiment import (
    CALIBRATION_SEEDS,
    FPR_LIMIT,
    QUANTILE,
    RECALL_REFERENCE,
    SEVERITIES,
    TEST_SEEDS,
    _aggregate,
    _paired_recall,
    _peak_working_set_bytes,
)
from .plant_evaluate import confusion, finite_history

TRAIN_SEEDS = tuple(range(100, 108))
VALIDATION_SEEDS = tuple(range(200, 204))
EPOCHS = 5
BATCH_SIZE = 128
LEARNING_RATE = 0.0001
START_INDEX = 14


def _healthy_series(seeds):
    return [generate(seed=seed) for seed in seeds]


def _prepared(scenario, low, span):
    raw = np.where(scenario.valid, scenario.observed, np.nan)
    values = finite_history(raw)
    return normalize(values, low, span)


def _normal_windows(seeds, low, span):
    windows, targets = [], []
    for scenario in _healthy_series(seeds):
        values = _prepared(scenario, low, span)
        item = trailing_windows(values)
        windows.append(item)
        targets.append(item[:, -1, :])
    return np.concatenate(windows), np.concatenate(targets)


def _loss(model, windows, targets, device, *, batch_size=BATCH_SIZE):
    model.eval()
    values, expected = [], []
    with torch.inference_mode():
        for start in range(0, len(windows), batch_size):
            x = torch.from_numpy(windows[start : start + batch_size]).to(device)
            y = torch.from_numpy(targets[start : start + batch_size]).to(device)
            first, second = model(x)
            values.append((0.2 * torch.nn.functional.mse_loss(first[:, 0, :], y)
                           + 0.8 * torch.nn.functional.mse_loss(second[:, 0, :], y)).item())
            expected.extend(y.shape[:1])
    if not values or not np.isfinite(values).all():
        raise ValueError("TranAD validation produced no finite loss")
    return float(np.mean(values)), int(sum(expected))


def fit(*, seed=20261212, device="cpu"):
    """Fit only seeds 100–107; choose checkpoint by normal validation loss."""
    if device != "cpu":
        raise ValueError("the preregistered TranAD run is CPU-only")
    torch.set_num_threads(2)
    torch.use_deterministic_algorithms(True)
    torch.manual_seed(seed)
    train_scenarios = _healthy_series(TRAIN_SEEDS)
    train_values = [finite_history(np.where(s.valid, s.observed, np.nan)) for s in train_scenarios]
    low, span = train_normalization(train_values)
    train_windows, train_targets = _normal_windows(TRAIN_SEEDS, low, span)
    validation_windows, validation_targets = _normal_windows(VALIDATION_SEEDS, low, span)
    model = TranADReleasedCode(train_windows.shape[2])
    optimizer = torch.optim.AdamW(model.parameters(), lr=LEARNING_RATE, weight_decay=1e-5)
    scheduler = torch.optim.lr_scheduler.StepLR(optimizer, step_size=5, gamma=0.9)
    generator = torch.Generator().manual_seed(seed)
    loader = DataLoader(
        TensorDataset(torch.from_numpy(train_windows), torch.from_numpy(train_targets)),
        batch_size=BATCH_SIZE,
        shuffle=True,
        generator=generator,
        num_workers=0,
    )
    history, best_state, best_loss = [], None, float("inf")
    started = time.perf_counter()
    for epoch in range(1, EPOCHS + 1):
        model.train()
        training_losses = []
        alpha = 1.0 / epoch
        for x, y in loader:
            optimizer.zero_grad(set_to_none=True)
            first, second = model(x)
            loss = alpha * torch.nn.functional.mse_loss(first[:, 0, :], y)
            loss = loss + (1.0 - alpha) * torch.nn.functional.mse_loss(second[:, 0, :], y)
            if not torch.isfinite(loss):
                raise ValueError("TranAD training loss is non-finite")
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=10.0)
            optimizer.step()
            training_losses.append(float(loss.detach()))
        scheduler.step()
        validation_loss, validation_points = _loss(model, validation_windows, validation_targets, device)
        history.append({"epoch": epoch, "training_loss": float(np.mean(training_losses)),
                        "validation_loss": validation_loss, "validation_points": validation_points,
                        "learning_rate": float(optimizer.param_groups[0]["lr"])})
        if validation_loss < best_loss:
            best_loss = validation_loss
            best_state = {key: value.detach().cpu().clone() for key, value in model.state_dict().items()}
    if best_state is None:
        raise ValueError("TranAD did not produce a validation checkpoint")
    model.load_state_dict(best_state)
    model.eval()
    return model, low, span, {"seed": seed, "epochs": history, "best_validation_loss": best_loss,
                             "fit_seconds": time.perf_counter() - started,
                             "train_windows": len(train_windows), "validation_windows": len(validation_windows)}


def score_scenarios(model, low, span, scenarios, *, with_timing=False):
    rows, latencies = [], []
    for scenario in scenarios:
        normalized = _prepared(scenario, low, span)
        started = time.perf_counter()
        scores = score_windows(model, trailing_windows(normalized))
        latencies.append((time.perf_counter() - started) * 1000)
        scores[~scenario.valid] = np.nan
        rows.append(scores)
    return (rows, latencies) if with_timing else rows


def calibrate(model, low, span):
    scenarios = _healthy_series(CALIBRATION_SEEDS)
    scores = score_scenarios(model, low, span, scenarios)
    accepted = np.concatenate([score[START_INDEX:] for score in scores], axis=0)
    if accepted.size == 0 or np.isinf(accepted).any():
        raise ValueError("TranAD calibration scores must be nonempty without infinities")
    threshold = np.nanquantile(accepted, QUANTILE, axis=0, method="higher")
    if not np.isfinite(threshold).all() or np.any(threshold <= 0):
        raise ValueError("TranAD calibration produced a nonpositive channel threshold")
    return threshold, {"seeds": list(CALIBRATION_SEEDS), "quantile": QUANTILE,
                       "per_channel_threshold": threshold.tolist(),
                       "normal_points": int(np.isfinite(accepted).sum())}


def _evaluate(scenario, scores, threshold, inference_ms):
    valid = scenario.valid[START_INDEX:] & np.isfinite(scores[START_INDEX:])
    truth = scenario.fault[START_INDEX:]
    alarms = scores[START_INDEX:] > threshold
    numeric = confusion(alarms[valid], truth[valid])
    event_truth = (truth & valid).any(axis=1)
    event_alarm = (alarms & valid).any(axis=1)
    event = confusion(event_alarm, event_truth)
    affected = np.flatnonzero(event_truth)
    detected = np.flatnonzero((alarms & truth & valid).any(axis=1))
    return {"family": scenario.family, "seed": scenario.seed, "severity": scenario.severity,
            "numeric": numeric, "event": event,
            "detection_delay_s": int(detected[0] - affected[0]) if len(affected) and len(detected) else None,
            "scored_points": int(valid.sum()), "unscorable_points": int((~valid).sum()),
            "inference_ms": float(inference_ms)}


def _compact(rows):
    return [{"family": r["family"], "seed": r["seed"], "severity": r["severity"],
             "numeric": {k: r["numeric"][k] for k in ("tp", "fp", "fn", "tn")},
             "event": {k: r["event"][k] for k in ("tp", "fp", "fn", "tn")},
             "detection_delay_s": r["detection_delay_s"], "scored_points": r["scored_points"],
             "unscorable_points": r["unscorable_points"]} for r in rows]


def evaluate(model, low, span, threshold, reference, learned_reference):
    protocol = reference.get("protocol", {})
    if protocol.get("test_seeds") != list(TEST_SEEDS) or protocol.get("severity") != list(SEVERITIES):
        raise ValueError("TranAD requires the complete frozen 768-case benchmark")
    expected = {(family, seed, severity) for family, *_ in FAMILIES for seed in TEST_SEEDS for severity in SEVERITIES}
    reference_groups = {}
    for method in sorted({row.get("method") for row in reference.get("rows", [])}):
        method_rows = [row for row in reference["rows"] if row.get("method") == method]
        actual = {(r["family"], r["seed"], r["severity"]) for r in method_rows}
        if len(method_rows) != len(expected) or actual != expected:
            raise ValueError(f"{method} comparator matrix is incomplete or duplicated")
        reference_groups[method] = method_rows
    if "forecast" not in reference_groups:
        raise ValueError("the pinned HGB forecast reference is absent")
    learned_protocol = learned_reference.get("protocol", {})
    if learned_protocol.get("test_seeds") != list(TEST_SEEDS) or learned_protocol.get("severity") != list(SEVERITIES):
        raise ValueError("the learned comparison does not use the frozen test protocol")
    ridge_rows = [row for row in learned_reference.get("rows", []) if row.get("method") == "ridge"]
    ridge_actual = {(row["family"], row["seed"], row["severity"]) for row in ridge_rows}
    if len(ridge_rows) != len(expected) or ridge_actual != expected:
        raise ValueError("the Ridge comparator matrix is incomplete or duplicated")
    reference_groups["ridge"] = ridge_rows
    scenarios = [generate(family, seed, severity) for family, *_ in FAMILIES
                 for severity in SEVERITIES for seed in TEST_SEEDS]
    started = time.perf_counter()
    scores, latencies = score_scenarios(model, low, span, scenarios, with_timing=True)
    rows = [_evaluate(scenario, score, threshold, latency)
            for scenario, score, latency in zip(scenarios, scores, latencies)]
    elapsed = time.perf_counter() - started
    aggregate = _aggregate(rows)
    compact = _compact(rows)
    comparisons = {
        method: {"aggregate": _aggregate(baseline_rows),
                 "candidate_minus_reference_recall": _paired_recall(compact, baseline_rows)}
        for method, baseline_rows in reference_groups.items()
    }
    paired = comparisons["forecast"]["candidate_minus_reference_recall"]
    accepted = (aggregate["recall"] > RECALL_REFERENCE
                and aggregate["false_positive_rate"] <= FPR_LIMIT
                and paired["ci95"][0] > 0)
    return {"method": "TranAD released-code-derived two-phase self-conditioned transformer",
            "provenance": "authored synthetic reference plant; no field performance claim",
            "protocol": {"train_seeds": list(TRAIN_SEEDS), "validation_seeds": list(VALIDATION_SEEDS),
                         "calibration_seeds": list(CALIBRATION_SEEDS), "test_seeds": list(TEST_SEEDS),
                         "severity": list(SEVERITIES), "window": 10, "quantile": QUANTILE,
                         "point_adjustment": False},
            "aggregate": aggregate, "rows": compact, "paired_recall_vs_forecast": paired,
            "comparisons": comparisons,
            "predeclared_acceptance": {"recall_strictly_above": RECALL_REFERENCE,
                                       "false_positive_rate_at_most": FPR_LIMIT,
                                       "paired_recall_ci95_lower_above": 0,
                                       "accepted": bool(accepted)},
            "inference_elapsed_seconds": elapsed, "scenario_count": len(scenarios),
            "inference_p95_ms_per_scenario": float(np.quantile(latencies, 0.95)),
            "channels": int(len(threshold)), "invalid_points_excluded": int(sum(r["unscorable_points"] for r in rows))}


def run_to_path(reference_path: Path, learned_reference_path: Path, output_path: Path, checkpoint_path: Path):
    torch.set_num_threads(2)
    started = time.perf_counter()
    model, low, span, training = fit()
    threshold, calibration = calibrate(model, low, span)
    checkpoint_path.parent.mkdir(parents=True, exist_ok=True)
    torch.save({"state_dict": model.state_dict(), "low": torch.from_numpy(low),
                "span": torch.from_numpy(span), "threshold": torch.from_numpy(threshold),
                "contract": {"window": 10, "channels": len(low), "train_seeds": list(TRAIN_SEEDS)}},
               checkpoint_path)
    reference = json.loads(reference_path.read_text(encoding="utf-8"))
    learned_reference = json.loads(learned_reference_path.read_text(encoding="utf-8"))
    result = evaluate(model, low, span, threshold, reference, learned_reference)
    result["training"] = training
    result["calibration"] = calibration
    result["environment"] = {"python": platform.python_version(), "torch": torch.__version__,
                              "numpy": importlib.metadata.version("numpy"), "device": "cpu",
                              "torch_threads": torch.get_num_threads(), "deterministic_algorithms": True}
    result["checkpoint_sha256"] = hashlib.sha256(checkpoint_path.read_bytes()).hexdigest()
    result["reference_sha256"] = {"benchmark": hashlib.sha256(reference_path.read_bytes()).hexdigest(),
                                  "learned_comparison": hashlib.sha256(learned_reference_path.read_bytes()).hexdigest()}
    result["checkpoint_bytes"] = checkpoint_path.stat().st_size
    result["elapsed_seconds"] = time.perf_counter() - started
    result["peak_working_set_bytes"] = _peak_working_set_bytes()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(result, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
    print(json.dumps({"accepted": result["predeclared_acceptance"]["accepted"],
                      "aggregate": result["aggregate"], "elapsed_seconds": result["elapsed_seconds"],
                      "peak_working_set_bytes": result["peak_working_set_bytes"],
                      "output": str(output_path)}, indent=2))
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--reference", type=Path, required=True)
    parser.add_argument("--learned-reference", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--checkpoint", type=Path, required=True)
    args = parser.parse_args()
    run_to_path(args.reference, args.learned_reference, args.output, args.checkpoint)
