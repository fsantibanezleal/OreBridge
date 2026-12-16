"""Preregistered CCTF synthetic fault-diagnosis experiment (offline only)."""

from __future__ import annotations

import argparse
import hashlib
import importlib.metadata
import json
from pathlib import Path
import platform
import subprocess
import time

import joblib
import numpy as np

from ..model.scenarios import FAMILIES, generate
from .facd_experiment import (
    CHANNELS,
    FPR_LIMIT,
    MAX_RUNTIME_SECONDS,
    MAX_SCENARIO_P95_MS,
    MAX_WORKING_SET_BYTES,
    RECALL_REFERENCE,
    SEVERITIES,
    WARMUP,
    _calibrate as calibrate_facd,
    features as facd_features,
    fit_facd,
    score as score_facd,
)
from .gcrc_experiment import _aggregate, _paired_recall, _peak_working_set_bytes, verify_checkpoint_manifest
from .plant_evaluate import confusion, finite_history

FIT_SEEDS = tuple(range(81000, 81016))
CALIBRATION_SEEDS = tuple(range(82000, 82032))
TEST_SEEDS = tuple(range(83000, 83016))
HIDDEN = 16
EPOCHS = 20
BATCH_SCENARIOS = 32
MODEL_SEED = 417
NUMPY_SEED = 414
POSITIVE_WEIGHT_CAP = 30.0
MAX_HOST_LOAD_PERCENT = 20.0
INPUTS = 75
FACTOR_SLICE = slice(48, 59)
ENVIRONMENT_PINS = {"numpy": "2.2.6", "scipy": "1.18.1", "scikit-learn": "1.9.1",
                    "joblib": "1.6.0", "torch": "2.15.0", "psutil": "7.2.2"}


def _matches_environment_pin(name, expected, actual):
    """Accept the official CPU wheel's PEP 440 local suffix for the pinned Torch release."""
    return actual == expected or (name == "torch" and actual == f"{expected}+cpu")


def validate_seed_blocks() -> None:
    blocks = (set(FIT_SEEDS), set(CALIBRATION_SEEDS), set(TEST_SEEDS))
    if any(blocks[i] & blocks[j] for i in range(3) for j in range(i + 1, 3)):
        raise ValueError("CCTF fit, calibration and test seed blocks must be disjoint")


def causal_inputs(scenario, center, scale, *, ablation="none"):
    """Build the FACD-matched, finite 75-input sequence without future reads."""
    values = finite_history(np.where(scenario.valid, scenario.observed, np.nan))
    x = facd_features(values, scenario.valid, center, scale).astype(np.float32)
    if x.shape != (len(scenario.observed), INPUTS) or not np.isfinite(x).all():
        raise ValueError("CCTF requires finite (time, 75) causal features")
    if ablation == "no-factor-residuals":
        x[:, FACTOR_SLICE] = 0.0
    elif ablation == "time-order-shuffle":
        x = x[_time_permutation(scenario)]
    elif ablation != "none":
        raise ValueError(f"unknown CCTF ablation: {ablation}")
    return x


def _time_permutation(scenario):
    family_index = next(i for i, item in enumerate(FAMILIES) if item[0] == scenario.family)
    severity_key = int(round(float(scenario.severity) * 10))
    rng = np.random.default_rng((int(scenario.seed) * 31 + severity_key * 17 + family_index) % (2**32))
    return rng.permutation(len(scenario.observed))


def _torch_model():
    """Create the fixed, left-causal network lazily so public app imports stay light."""
    import torch
    from torch import nn
    from torch.nn import functional as F

    class CCTF(nn.Module):
        def __init__(self):
            super().__init__()
            self.conv1 = nn.Conv1d(INPUTS, HIDDEN, kernel_size=3, dilation=1)
            self.conv2 = nn.Conv1d(HIDDEN, HIDDEN, kernel_size=3, dilation=2)
            self.head = nn.Conv1d(HIDDEN, CHANNELS, kernel_size=1)

        def forward(self, x):
            x = F.gelu(self.conv1(F.pad(x, (2, 0))))
            x = F.gelu(self.conv2(F.pad(x, (4, 0))))
            return self.head(x)

    return torch, CCTF


def _training_scenarios():
    for seed in FIT_SEEDS:
        yield generate(family="healthy", seed=seed)
        for family, *_ in FAMILIES:
            if family == "healthy":
                continue
            for severity in SEVERITIES:
                yield generate(family=family, seed=seed, severity=severity)


def _prepared_scenarios(scenarios):
    healthy = [
        np.where(scenario.valid, scenario.observed, np.nan)[WARMUP:]
        for scenario in scenarios if scenario.family == "healthy"
    ]
    if not healthy:
        raise ValueError("CCTF needs healthy fit rows to establish normalization")
    normal = np.concatenate(healthy, axis=0)
    center = np.nanmean(normal, axis=0)
    scale = np.nanstd(normal, axis=0, ddof=1)
    center = np.nan_to_num(center, nan=0.0, posinf=0.0, neginf=0.0)
    scale = np.maximum(np.nan_to_num(scale, nan=1e-9, posinf=1e-9, neginf=1e-9), 1e-9)
    items = []
    for scenario in scenarios:
        x = causal_inputs(scenario, center, scale)
        items.append((scenario, np.ascontiguousarray(x.T), np.asarray(scenario.fault, dtype=np.float32),
                      np.asarray(scenario.valid, dtype=bool)))
    return center.astype(np.float64), scale.astype(np.float64), items


def fit_cctf(*, label_permutation=False, ablation="none"):
    """Fit only fixed fit seeds; calibration and test rows cannot enter this path."""
    validate_seed_blocks()
    torch, CCTF = _torch_model()
    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    torch.manual_seed(MODEL_SEED)
    scenarios = list(_training_scenarios())
    center, scale, items = _prepared_scenarios(scenarios)
    if ablation != "none":
        transformed = []
        for scenario, _, labels_for_scenario, mask_for_scenario in items:
            inputs = causal_inputs(scenario, center, scale, ablation=ablation)
            if ablation == "time-order-shuffle":
                order = _time_permutation(scenario)
                labels_for_scenario = labels_for_scenario[order]
                mask_for_scenario = mask_for_scenario[order]
            transformed.append((scenario, np.ascontiguousarray(inputs.T), labels_for_scenario, mask_for_scenario))
        items = transformed

    labels = np.stack([item[2] for item in items])
    valid = np.stack([item[3] for item in items])
    if label_permutation:
        rng = np.random.default_rng(NUMPY_SEED)
        labels = labels.copy()
        for channel in range(CHANNELS):
            channel_labels = labels[:, :, channel].copy()
            selected = valid[:, :, channel]
            values = channel_labels[selected]
            channel_labels[selected] = values[rng.permutation(len(values))]
            labels[:, :, channel] = channel_labels
    positives = np.sum((labels > 0.5) & valid, axis=(0, 1)).astype(np.int64)
    negatives = np.sum((labels <= 0.5) & valid, axis=(0, 1)).astype(np.int64)
    supported = positives > 0
    if not supported.any():
        raise ValueError("CCTF fit split has no supported positive channels")
    positive_weight = np.ones(CHANNELS, dtype=np.float32)
    positive_weight[supported] = np.minimum(
        negatives[supported] / positives[supported], POSITIVE_WEIGHT_CAP
    ).astype(np.float32)

    x = torch.from_numpy(np.stack([item[1] for item in items]).astype(np.float32, copy=False))
    y = torch.from_numpy(labels.transpose(0, 2, 1).astype(np.float32, copy=False))
    mask = torch.from_numpy(valid.transpose(0, 2, 1).astype(np.bool_, copy=False))
    model = CCTF().cpu()
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.001, weight_decay=0.0001)
    pos_weight = torch.from_numpy(positive_weight)
    rng = np.random.default_rng(NUMPY_SEED)
    epoch_losses = []
    model.train()
    for _epoch in range(EPOCHS):
        order = rng.permutation(len(items))
        total_loss = 0.0
        total_valid = 0
        for start in range(0, len(order), BATCH_SCENARIOS):
            idx = torch.from_numpy(order[start:start + BATCH_SCENARIOS])
            xb = x.index_select(0, idx)
            yb = y.index_select(0, idx)
            mb = mask.index_select(0, idx)
            logits = model(xb)
            losses = torch.nn.functional.binary_cross_entropy_with_logits(
                logits, yb, pos_weight=pos_weight.view(1, CHANNELS, 1), reduction="none"
            )
            admission = mb.clone()
            admission[:, :, :WARMUP] = False
            admission[:, ~torch.as_tensor(supported), :] = False
            denom = int(admission.sum().item())
            if denom == 0:
                continue
            loss = (losses * admission).sum() / denom
            optimizer.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            total_loss += float(loss.detach()) * denom
            total_valid += denom
        if total_valid == 0:
            raise ValueError("CCTF training epoch has no valid labeled points")
        epoch_losses.append(total_loss / total_valid)
    model.eval()
    return {
        "model": model,
        "center": center,
        "scale": scale,
        "supported": supported,
        "training_counts": [{"positive": int(positives[i]), "negative": int(negatives[i]),
                             "status": "fitted" if supported[i] else "fixed no-alarm"}
                            for i in range(CHANNELS)],
        "fit_seeds": list(FIT_SEEDS),
        "label_permutation": bool(label_permutation),
        "ablation": ablation,
        "epoch_losses": epoch_losses,
        "parameters": sum(parameter.numel() for parameter in model.parameters()),
        "optimizer": {"name": "AdamW", "lr": 0.001, "weight_decay": 0.0001,
                      "batch_scenarios": BATCH_SCENARIOS, "epochs": EPOCHS,
                      "gradient_norm_clip": 1.0, "positive_weight_cap": POSITIVE_WEIGHT_CAP},
    }


def score(bundle, scenario, *, ablation="none"):
    torch = _torch_model()[0]
    started = time.perf_counter()
    x = causal_inputs(scenario, bundle["center"], bundle["scale"], ablation=ablation)
    prepared_at = time.perf_counter()
    tensor = torch.from_numpy(np.ascontiguousarray(x.T[None, :, :]))
    copied_at = time.perf_counter()
    with torch.inference_mode():
        probabilities = torch.sigmoid(bundle["model"](tensor))[0].numpy().T
    model_finished_at = time.perf_counter()
    if ablation == "time-order-shuffle":
        chronological = np.empty_like(probabilities)
        chronological[_time_permutation(scenario)] = probabilities
        probabilities = chronological
    probabilities[:, ~bundle["supported"]] = 0.0
    probabilities[~scenario.valid] = 0.0
    if probabilities.shape != scenario.valid.shape or not np.isfinite(probabilities).all():
        raise ValueError("CCTF returned invalid score shape or values")
    finished_at = time.perf_counter()
    elapsed = (finished_at - started) * 1000.0
    timing = {"feature_prepare_ms": (prepared_at - started) * 1000.0,
              "tensor_copy_ms": (copied_at - prepared_at) * 1000.0,
              "forward_ms": (model_finished_at - copied_at) * 1000.0,
              "postprocess_ms": (finished_at - model_finished_at) * 1000.0}
    return probabilities, elapsed, timing


def calibrate(bundle, *, ablation="none"):
    pool = []
    for seed in CALIBRATION_SEEDS:
        scenario = generate(family="healthy", seed=seed)
        scores, _, _ = score(bundle, scenario, ablation=ablation)
        admitted = scenario.valid[WARMUP:] & bundle["supported"][None, :]
        pool.append(scores[WARMUP:][admitted])
    values = np.concatenate(pool)
    if not len(values):
        raise ValueError("CCTF healthy calibration has no admitted points")
    rank = int(np.ceil((len(values) + 1) * (1.0 - FPR_LIMIT))) - 1
    rank = min(max(rank, 0), len(values) - 1)
    threshold = float(np.partition(values, rank)[rank])
    return threshold, int(len(values)), values.astype(float).tolist()


def evaluate(bundle, threshold, scenario, *, ablation="none"):
    probabilities, elapsed, timing = score(bundle, scenario, ablation=ablation)
    alarms = probabilities > threshold
    admitted = scenario.valid[WARMUP:] & bundle["supported"][None, :]
    truth = scenario.fault[WARMUP:]
    numeric = confusion(alarms[WARMUP:][admitted], truth[admitted])
    per_channel = []
    for channel in range(CHANNELS):
        channel_valid = scenario.valid[WARMUP:, channel] & bundle["supported"][channel]
        per_channel.append(confusion(alarms[WARMUP:, channel][channel_valid],
                                     truth[:, channel][channel_valid]))
    event_truth = (truth & admitted).any(axis=1)
    event_alarm = (alarms[WARMUP:] & admitted).any(axis=1)
    event = confusion(event_alarm, event_truth)
    affected = np.flatnonzero(event_truth)
    found = np.flatnonzero((alarms[WARMUP:] & truth & admitted).any(axis=1))
    delay = int(found[0] - affected[0]) if len(found) and len(affected) else None
    return {"family": scenario.family, "seed": scenario.seed, "severity": scenario.severity,
            "numeric": numeric, "per_channel": per_channel, "event": event, "detection_delay_s": delay,
            "scored_points": int(admitted.sum()), "unscorable_points": int((~admitted).sum()),
            **timing,
            "inference_ms": elapsed}


def evaluate_facd(bundle, threshold, scenario, supported):
    probabilities, elapsed = score_facd(bundle, scenario)
    alarms = probabilities > threshold
    admitted = scenario.valid[WARMUP:] & supported[None, :]
    truth = scenario.fault[WARMUP:]
    numeric = confusion(alarms[WARMUP:][admitted], truth[admitted])
    per_channel = []
    for channel in range(CHANNELS):
        channel_valid = scenario.valid[WARMUP:, channel] & supported[channel]
        per_channel.append(confusion(alarms[WARMUP:, channel][channel_valid],
                                     truth[:, channel][channel_valid]))
    event_truth = (truth & admitted).any(axis=1)
    event_alarm = (alarms[WARMUP:] & admitted).any(axis=1)
    affected = np.flatnonzero(event_truth)
    found = np.flatnonzero((alarms[WARMUP:] & truth & admitted).any(axis=1))
    delay = int(found[0] - affected[0]) if len(found) and len(affected) else None
    return {"family": scenario.family, "seed": scenario.seed, "severity": scenario.severity,
            "numeric": numeric, "per_channel": per_channel,
            "event": confusion(event_alarm, event_truth), "detection_delay_s": delay,
            "scored_points": int(admitted.sum()), "unscorable_points": int((~admitted).sum()),
            "inference_ms": elapsed}


def test_scenarios():
    for family, *_ in FAMILIES:
        for seed in TEST_SEEDS:
            for severity in SEVERITIES:
                yield generate(family=family, seed=seed, severity=severity)


def run_method(bundle, *, ablation="none", threshold=None):
    if threshold is None:
        threshold, calibration_points, calibration_scores = calibrate(bundle, ablation=ablation)
    else:
        calibration_points, calibration_scores = None, []
    rows = [evaluate(bundle, threshold, scenario, ablation=ablation) for scenario in test_scenarios()]
    return {"threshold": threshold, "calibration_points": calibration_points,
            "calibration_scores": calibration_scores,
            "aggregate": _aggregate(rows), "rows": rows}


def cpu_load_percent():
    import psutil
    return float(psutil.cpu_percent(interval=1.0))


def _sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def _environment_lock_sha256(root):
    digest = hashlib.sha256()
    for name in ("requirements-cctf.txt", "requirements-tranad.txt"):
        digest.update(name.encode("utf-8") + b"\0")
        digest.update((Path(root) / name).read_bytes())
    return digest.hexdigest()


def _per_seed_recall(rows):
    seeds = sorted({row["seed"] for row in rows})
    result = []
    for seed in seeds:
        tp = sum(row["numeric"]["tp"] for row in rows if row["seed"] == seed)
        fn = sum(row["numeric"]["fn"] for row in rows if row["seed"] == seed)
        result.append({"seed": seed, "tp": tp, "fn": fn, "recall": tp / (tp + fn) if tp + fn else None})
    return result


def run_to_path(models_root, reference_path, output_path):
    """Run full frozen candidate, ablations, negative control and HGB comparison."""
    load_before = cpu_load_percent()
    if load_before > MAX_HOST_LOAD_PERCENT:
        raise RuntimeError(f"CCTF preflight refused: host CPU load {load_before:.1f}% exceeds 20%")
    root = Path(__file__).resolve().parents[3]
    implementation_commit = subprocess.run(
        ["git", "rev-parse", "HEAD"], cwd=root, check=True, capture_output=True, text=True
    ).stdout.strip()
    tracked_inputs = (
        "data-pipeline/pipeline/stages/cctf_experiment.py",
        "data-pipeline/pipeline/stages/facd_experiment.py",
        "requirements-cctf.txt",
        "requirements-tranad.txt",
        "tests/test_cctf.py",
        "scripts/verify_cctf_artifact.py",
        "docs/design/SDD.md",
        "docs/design/plant-workbench-tdd.md",
        "docs/research/09_causal_channel_temporal_factorizer.md",
    )
    for relative in tracked_inputs:
        subprocess.run(["git", "cat-file", "-e", f"{implementation_commit}:{relative}"],
                       cwd=root, check=True, capture_output=True)
        clean = subprocess.run(["git", "diff", "--quiet", "HEAD", "--", relative], cwd=root, check=False)
        if clean.returncode != 0:
            raise RuntimeError(f"CCTF preregistered run refused: {relative} is not committed and clean")
    source_bytes = subprocess.run(
        ["git", "show", f"{implementation_commit}:data-pipeline/pipeline/stages/cctf_experiment.py"],
        cwd=root, check=True, capture_output=True,
    ).stdout
    facd_source_bytes = subprocess.run(
        ["git", "show", f"{implementation_commit}:data-pipeline/pipeline/stages/facd_experiment.py"],
        cwd=root, check=True, capture_output=True,
    ).stdout
    torch_import_started = time.perf_counter()
    import torch
    torch_import_seconds = time.perf_counter() - torch_import_started
    from threadpoolctl import threadpool_limits
    installed = {name: importlib.metadata.version(name) for name in ENVIRONMENT_PINS}
    mismatches = {name: {"expected": expected, "found": installed[name]}
                  for name, expected in ENVIRONMENT_PINS.items()
                  if not _matches_environment_pin(name, expected, installed[name])}
    if mismatches:
        raise RuntimeError(f"CCTF pinned environment mismatch: {mismatches}")

    validate_seed_blocks()
    with threadpool_limits(limits=1):
        checkpoint_sha = verify_checkpoint_manifest(models_root, reference_path, "forecast-model.joblib")
        baseline = joblib.load(Path(models_root) / "forecast-model.joblib")
        started = time.perf_counter()
        candidate_bundle = fit_cctf()
        warmup_scenario = generate(family="healthy", seed=FIT_SEEDS[0])
        _, first_inference_ms, _ = score(candidate_bundle, warmup_scenario)
        _, warmed_inference_ms, _ = score(candidate_bundle, warmup_scenario)
        candidate = run_method(candidate_bundle)
        facd_bundle = fit_facd()
        facd_threshold, facd_calibration_points = calibrate_facd(facd_bundle)
        facd_rows = [evaluate_facd(facd_bundle, facd_threshold, scenario, candidate_bundle["supported"])
                     for scenario in test_scenarios()]
        facd_aggregate = _aggregate(facd_rows)
        paired_facd = _paired_recall(candidate["rows"], facd_rows)
        baseline_rows = []
        from .gcrc_experiment import _batch_innovations, forecast_alarms
        for scenario in test_scenarios():
            innovations = _batch_innovations(baseline, [scenario])[0]
            scores = innovations[WARMUP:]
            valid = scenario.valid[WARMUP:] & candidate_bundle["supported"][None, :] & np.isfinite(scores)
            alarms = forecast_alarms(scores)
            truth = scenario.fault[WARMUP:]
            numeric = confusion(alarms[valid], truth[valid])
            per_channel = [
                confusion(alarms[:, channel][valid[:, channel]], truth[:, channel][valid[:, channel]])
                for channel in range(CHANNELS)
            ]
            event_truth = (truth & valid).any(axis=1)
            event_alarm = (alarms & valid).any(axis=1)
            baseline_rows.append({"family": scenario.family, "seed": scenario.seed,
                                  "severity": scenario.severity, "numeric": numeric,
                                  "per_channel": per_channel,
                                  "event": confusion(event_alarm, event_truth),
                                  "scored_points": int(valid.sum()),
                                  "unscorable_points": int((~valid).sum())})
        paired = _paired_recall(candidate["rows"], baseline_rows)
        label_bundle = fit_cctf(label_permutation=True)
        label_control = run_method(label_bundle)
        temporal_bundle = fit_cctf(ablation="time-order-shuffle")
        temporal_ablation = run_method(temporal_bundle, ablation="time-order-shuffle")
        factor_bundle = fit_cctf(ablation="no-factor-residuals")
        factor_ablation = run_method(factor_bundle, ablation="no-factor-residuals")
        elapsed = time.perf_counter() - started
        memory = _peak_working_set_bytes()
        load_after = cpu_load_percent()
    Path(output_path).parent.mkdir(parents=True, exist_ok=True)
    model_path = Path(output_path).with_suffix(".pt")
    facd_model_path = model_path.with_name(model_path.stem + "-facd.joblib")
    joblib.dump(facd_bundle, facd_model_path, compress=3)
    torch.save({
        "candidate": candidate_bundle["model"].state_dict(),
        "candidate_normalization": {
            "center": torch.as_tensor(candidate_bundle["center"], dtype=torch.float32),
            "scale": torch.as_tensor(candidate_bundle["scale"], dtype=torch.float32),
            "supported": torch.as_tensor(candidate_bundle["supported"])},
        "label_permutation_control": label_bundle["model"].state_dict(),
        "label_permutation_normalization": {
            "center": torch.as_tensor(label_bundle["center"], dtype=torch.float32),
            "scale": torch.as_tensor(label_bundle["scale"], dtype=torch.float32),
            "supported": torch.as_tensor(label_bundle["supported"])},
        "time_order_shuffle_ablation": temporal_bundle["model"].state_dict(),
        "time_order_shuffle_normalization": {
            "center": torch.as_tensor(temporal_bundle["center"], dtype=torch.float32),
            "scale": torch.as_tensor(temporal_bundle["scale"], dtype=torch.float32),
            "supported": torch.as_tensor(temporal_bundle["supported"])},
        "no_factor_residuals_ablation": factor_bundle["model"].state_dict(),
        "no_factor_residuals_normalization": {
            "center": torch.as_tensor(factor_bundle["center"], dtype=torch.float32),
            "scale": torch.as_tensor(factor_bundle["scale"], dtype=torch.float32),
            "supported": torch.as_tensor(factor_bundle["supported"])},
        "architecture": {"inputs": INPUTS, "hidden": HIDDEN, "channels": CHANNELS,
                         "kernel": 3, "dilations": [1, 2], "output_kernel": 1},
    }, model_path)
    hgb_aggregate = _aggregate(baseline_rows)
    statistical = bool(
        candidate["aggregate"]["recall"] > RECALL_REFERENCE
        and candidate["aggregate"]["false_positive_rate"] <= FPR_LIMIT
        and candidate["aggregate"]["recall"] > facd_aggregate["recall"]
        and candidate["aggregate"]["recall"] > hgb_aggregate["recall"]
        and paired["ci95"][0] > 0 and paired_facd["ci95"][0] > 0
    )
    negative_control_pass = label_control["aggregate"]["recall"] <= 0.05
    latency = [row["inference_ms"] for row in candidate["rows"]]
    phase_latency = {key: [row[key] for row in candidate["rows"]]
                     for key in ("feature_prepare_ms", "tensor_copy_ms", "forward_ms", "postprocess_ms")}
    import psutil
    torch_version = importlib.metadata.version("torch")
    resource = bool(
        elapsed <= MAX_RUNTIME_SECONDS and memory is not None and memory <= MAX_WORKING_SET_BYTES
        and float(np.quantile(latency, 0.95)) <= MAX_SCENARIO_P95_MS
        and load_before <= MAX_HOST_LOAD_PERCENT and load_after <= MAX_HOST_LOAD_PERCENT
    )
    result = {
        "schema": "orebridge.cctf-comparison/v1",
        "provenance": "authored synthetic scenarios and injected labels; no field performance claim",
        "method": "Causal Channel Temporal Factorizer; shared causal CPU Conv1d, 16 channel heads",
        "implementation_commit": implementation_commit,
        "scoring_code_sha256": hashlib.sha256(source_bytes).hexdigest(),
        "facd_scoring_code_sha256": hashlib.sha256(facd_source_bytes).hexdigest(),
        "environment_lock_sha256": _environment_lock_sha256(root),
        "inference_startup_ms": {"first_after_fit": first_inference_ms,
                                  "warm_after_first": warmed_inference_ms},
        "model_file": model_path.name,
        "model_file_sha256": _sha(model_path),
        "facd_model_file": facd_model_path.name,
        "facd_model_file_sha256": _sha(facd_model_path),
        "checkpoint_sha256": checkpoint_sha,
        "calibration_checkpoint_sha256": _sha(Path(models_root) / "forecast-model.joblib"),
        "protocol": {"fit_seeds": list(FIT_SEEDS), "calibration_seeds": list(CALIBRATION_SEEDS),
                     "test_seeds": list(TEST_SEEDS), "severity": list(SEVERITIES),
                     "test_rows": len(candidate["rows"]), "threshold_fpr": FPR_LIMIT,
                     "threshold": candidate["threshold"], "calibration_points": candidate["calibration_points"],
                     "calibration_scores": candidate["calibration_scores"],
                     "warmup_steps": WARMUP, "point_adjustment": False,
                     "validity_policy": "same explicit channel mask; unsupported channels fixed no-alarm",
                     "model_parameters": candidate_bundle["parameters"],
                     "optimizer": candidate_bundle["optimizer"],
                     "training_counts": candidate_bundle["training_counts"],
                     "epoch_losses": candidate_bundle["epoch_losses"],
                     "positive_weights_cap": POSITIVE_WEIGHT_CAP},
        "aggregate": candidate["aggregate"], "rows": candidate["rows"],
        "inference_latency_ms": {
            "p50": float(np.quantile([row["inference_ms"] for row in candidate["rows"]], 0.50)),
            "p95": float(np.quantile([row["inference_ms"] for row in candidate["rows"]], 0.95)),
            "p99": float(np.quantile([row["inference_ms"] for row in candidate["rows"]], 0.99)),
        },
        "inference_components_ms": {key: {
            "p50": float(np.quantile(values, 0.50)), "p95": float(np.quantile(values, 0.95)),
            "p99": float(np.quantile(values, 0.99)),
        } for key, values in phase_latency.items()},
        "forecast_comparator": hgb_aggregate, "forecast_comparator_rows": baseline_rows,
        "paired_recall_vs_forecast": paired,
        "paired_recall_vs_facd": paired_facd,
        "per_seed_recall": {"cctf": _per_seed_recall(candidate["rows"]),
                            "facd": _per_seed_recall(facd_rows),
                            "hgb": _per_seed_recall(baseline_rows)},
        "facd_comparator": facd_aggregate, "facd_comparator_rows": facd_rows,
        "facd_calibration": {"threshold": facd_threshold, "points": facd_calibration_points,
                             "fit_seeds": list(range(71000, 71016)),
                             "calibration_seeds": list(range(72000, 72032))},
        "label_permutation_control": label_control,
        "time_order_shuffle_ablation": temporal_ablation,
        "no_factor_residuals_ablation": factor_ablation,
        "falsification_gate": {"label_permutation_recall_max": 0.05,
                               "label_permutation_recall": label_control["aggregate"]["recall"],
                               "label_permutation_passed": negative_control_pass},
        "run_elapsed_seconds": elapsed, "peak_working_set_bytes": memory,
        "host_load_before_percent": load_before, "host_load_after_percent": load_after,
        "resource_gate": {"max_runtime_seconds": MAX_RUNTIME_SECONDS,
                          "max_working_set_bytes": MAX_WORKING_SET_BYTES,
                          "max_scenario_p95_ms": MAX_SCENARIO_P95_MS,
                          "max_host_load_percent": MAX_HOST_LOAD_PERCENT,
                          "feasible": resource},
        "environment": {"python": platform.python_version(), "torch": torch_version,
                        "platform": platform.platform(), "processor": platform.processor(),
                        "torch_import_seconds": torch_import_seconds,
                        "cpu_threads": torch.get_num_threads(), "psutil": psutil.__version__,
                        **{name: importlib.metadata.version(name) for name in
                           ("numpy", "scipy", "scikit-learn", "joblib")}},
        "predeclared_acceptance": {"recall_strictly_above": RECALL_REFERENCE,
                                   "false_positive_rate_at_most": FPR_LIMIT,
                                   "paired_recall_ci95_lower_above": 0,
                                   "statistical_criteria_passed": statistical,
                                   "negative_control_passed": negative_control_pass,
                                   "accepted": bool(statistical and resource and negative_control_pass)},
    }
    Path(output_path).parent.mkdir(parents=True, exist_ok=True)
    Path(output_path).write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    print(json.dumps({"accepted": result["predeclared_acceptance"]["accepted"],
                      "aggregate": candidate["aggregate"], "paired": paired,
                      "resource_gate": result["resource_gate"]}, indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models-root", type=Path, required=True)
    parser.add_argument("--reference", type=Path, default=Path("data/derived/benchmark.json"))
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    run_to_path(args.models_root, args.reference, args.output)


if __name__ == "__main__":
    main()
