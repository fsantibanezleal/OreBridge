"""Independently recompute frozen CCTF artifact coverage, calibration and metrics."""

from __future__ import annotations

import argparse
import hashlib
import json
import joblib
import math
from pathlib import Path
import subprocess
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "data-pipeline"))

from scripts.cctf_checkpoint import read_checkpoint  # noqa: E402
from pipeline.model.scenarios import FAMILIES  # noqa: E402
from pipeline.stages.facd_experiment import _calibrate as calibrate_facd  # noqa: E402

FIT_SEEDS = tuple(range(81000, 81016))
CALIBRATION_SEEDS = tuple(range(82000, 82032))
TEST_SEEDS = tuple(range(83000, 83016))
SEVERITIES = (0.5, 1.0, 2.0, 4.0)
RECALL_REFERENCE = 0.8399375
FPR_LIMIT = 0.0159102
WARMUP = 14
MAX_RUNTIME = 300.0
MAX_MEMORY = 2 * 1024**3
MAX_P95_MS = 10.0
MAX_HOST_LOAD = 20.0
COUNT_KEYS = ("tp", "fp", "fn", "tn")


def _counts(prediction, truth):
    prediction, truth = np.asarray(prediction, bool), np.asarray(truth, bool)
    return {"tp": int(np.sum(prediction & truth)), "fp": int(np.sum(prediction & ~truth)),
            "fn": int(np.sum(~prediction & truth)), "tn": int(np.sum(~prediction & ~truth))}


def _aggregate(rows):
    counts = {key: sum(row["numeric"][key] for row in rows) for key in COUNT_KEYS}
    event = {key: sum(row["event"][key] for row in rows) for key in COUNT_KEYS}
    tp, fp, fn, tn = (counts[k] for k in COUNT_KEYS)
    etp, efp, efn, _ = (event[k] for k in COUNT_KEYS)
    answer = {
        **counts,
        "precision": tp / (tp + fp) if tp + fp else None,
        "recall": tp / (tp + fn) if tp + fn else None,
        "false_positive_rate": fp / (fp + tn) if fp + tn else None,
        "event_f1": 2 * etp / (2 * etp + efp + efn) if 2 * etp + efp + efn else None,
        "event_counts": event,
        "scored_points": sum(row["scored_points"] for row in rows),
        "unscorable_points": sum(row["unscorable_points"] for row in rows),
    }
    latency = [row["inference_ms"] for row in rows if "inference_ms" in row]
    if latency:
        answer["inference_p95_ms_per_scenario"] = float(np.quantile(latency, 0.95))
    return answer


def _paired(candidate, baseline):
    seeds = sorted({row["seed"] for row in candidate})
    if seeds != sorted({row["seed"] for row in baseline}) or len(seeds) != 16:
        raise ValueError("paired seed-block sets differ from the frozen 16-block design")

    def block_counts(rows):
        return np.asarray([
            [sum(row["numeric"][key] for row in rows if row["seed"] == seed) for key in ("tp", "fn")]
            for seed in seeds
        ], dtype=np.int64)

    c, b = block_counts(candidate), block_counts(baseline)
    rng = np.random.default_rng(414)
    samples = rng.integers(0, len(seeds), (5000, len(seeds)))
    cs, bs = c[samples].sum(axis=1), b[samples].sum(axis=1)
    cr = cs[:, 0] / np.maximum(cs.sum(axis=1), 1)
    br = bs[:, 0] / np.maximum(bs.sum(axis=1), 1)
    return {"seed_blocks": len(seeds), "resamples": 5000, "seed": 414,
            "difference": _aggregate(candidate)["recall"] - _aggregate(baseline)["recall"],
            "ci95": np.quantile(cr - br, [0.025, 0.975]).tolist()}


def _per_seed_recall(rows):
    result = []
    for seed in sorted({row["seed"] for row in rows}):
        tp = sum(row["numeric"]["tp"] for row in rows if row["seed"] == seed)
        fn = sum(row["numeric"]["fn"] for row in rows if row["seed"] == seed)
        result.append({"seed": seed, "tp": tp, "fn": fn, "recall": tp / (tp + fn) if tp + fn else None})
    return result


def _close_tree(actual, expected, path="artifact"):
    if isinstance(expected, dict):
        if not isinstance(actual, dict) or actual.keys() != expected.keys():
            raise ValueError(f"{path} fields differ")
        for key in expected:
            _close_tree(actual[key], expected[key], f"{path}.{key}")
    elif isinstance(expected, list):
        if not isinstance(actual, list) or len(actual) != len(expected):
            raise ValueError(f"{path} length differs")
        for index, (left, right) in enumerate(zip(actual, expected, strict=True)):
            _close_tree(left, right, f"{path}[{index}]")
    elif isinstance(expected, (float, np.floating)):
        if actual is None or not math.isclose(float(actual), float(expected), rel_tol=1e-12, abs_tol=1e-12):
            raise ValueError(f"{path} differs: stored={actual!r}, recomputed={expected!r}")
    elif actual != expected:
        raise ValueError(f"{path} differs: stored={actual!r}, recomputed={expected!r}")


def _expected_cells():
    return {(family, seed, severity) for family, *_ in FAMILIES
            for seed in TEST_SEEDS for severity in SEVERITIES}


def _environment_lock_sha256():
    digest = hashlib.sha256()
    for name in ("requirements-cctf.txt", "requirements-tranad.txt"):
        digest.update(name.encode("utf-8") + b"\0")
        digest.update((ROOT / name).read_bytes())
    return digest.hexdigest()


def _check_rows(rows, expected, label, *, per_channel=False):
    cells = [(row["family"], row["seed"], row["severity"]) for row in rows]
    if len(cells) != 768 or len(set(cells)) != len(cells) or set(cells) != expected:
        raise ValueError(f"{label} does not contain the exact 768-cell frozen test matrix")
    for row in rows:
        if sum(row["numeric"][key] for key in COUNT_KEYS) != row["scored_points"]:
            raise ValueError(f"{label} confusion totals do not equal scored coverage")
        if sum(row["event"][key] for key in COUNT_KEYS) != 160 - WARMUP:
            raise ValueError(f"{label} event counts do not cover 146 post-warmup steps")
        if per_channel:
            if len(row.get("per_channel", [])) != 16:
                raise ValueError(f"{label} per-channel result does not have 16 channels")
            for key in COUNT_KEYS:
                if sum(channel[key] for channel in row["per_channel"]) != row["numeric"][key]:
                    raise ValueError(f"{label} channel counts do not sum to row counts")


def verify(path):
    artifact_path = Path(path)
    artifact = json.loads(artifact_path.read_text(encoding="utf-8"))
    if artifact.get("schema") != "orebridge.cctf-comparison/v1":
        raise ValueError("unexpected CCTF result schema")
    commit = artifact["implementation_commit"]
    source = subprocess.run(
        ["git", "show", f"{commit}:data-pipeline/pipeline/stages/cctf_experiment.py"],
        cwd=ROOT, check=True, capture_output=True,
    ).stdout
    if hashlib.sha256(source).hexdigest() != artifact.get("scoring_code_sha256"):
        raise ValueError("implementation source hash differs from the recorded commit")
    facd_source = subprocess.run(
        ["git", "show", f"{commit}:data-pipeline/pipeline/stages/facd_experiment.py"],
        cwd=ROOT, check=True, capture_output=True,
    ).stdout
    if hashlib.sha256(facd_source).hexdigest() != artifact.get("facd_scoring_code_sha256"):
        raise ValueError("FACD comparator source hash differs from the recorded commit")
    model_path = artifact_path.with_name(artifact["model_file"])
    if hashlib.sha256(model_path.read_bytes()).hexdigest() != artifact.get("model_file_sha256"):
        raise ValueError("serialized candidate/control model hash mismatch")
    facd_model_path = artifact_path.with_name(artifact["facd_model_file"])
    if hashlib.sha256(facd_model_path.read_bytes()).hexdigest() != artifact.get("facd_model_file_sha256"):
        raise ValueError("serialized FACD comparator model hash mismatch")
    facd_bundle = joblib.load(facd_model_path)
    facd_threshold, facd_points = calibrate_facd(facd_bundle)
    if facd_threshold != artifact["facd_calibration"]["threshold"]:
        raise ValueError("FACD healthy-only calibration threshold does not reproduce")
    if facd_points != artifact["facd_calibration"]["points"]:
        raise ValueError("FACD calibration point count does not reproduce")
    if artifact["facd_calibration"]["fit_seeds"] != list(range(71000, 71016)) or \
            artifact["facd_calibration"]["calibration_seeds"] != list(range(72000, 72032)):
        raise ValueError("FACD fit/calibration block differs from its frozen protocol")
    if _environment_lock_sha256() != artifact.get("environment_lock_sha256"):
        raise ValueError("offline CCTF environment lock hash mismatch")
    model_state = read_checkpoint(model_path)
    expected_model_keys = {
        "candidate", "candidate_normalization", "label_permutation_control",
        "label_permutation_normalization", "time_order_shuffle_ablation",
        "time_order_shuffle_normalization", "no_factor_residuals_ablation",
        "no_factor_residuals_normalization", "architecture",
    }
    if model_state.keys() != expected_model_keys:
        raise ValueError("CCTF model bundle keys differ from the frozen artifact contract")
    if model_state["architecture"] != {"inputs": 75, "hidden": 16, "channels": 16,
                                      "kernel": 3, "dilations": [1, 2], "output_kernel": 1}:
        raise ValueError("serialized CCTF architecture manifest mismatch")
    shapes = {"conv1.weight": (16, 75, 3), "conv1.bias": (16,),
              "conv2.weight": (16, 16, 3), "conv2.bias": (16,),
              "head.weight": (16, 16, 1), "head.bias": (16,)}
    for arm in ("candidate", "label_permutation_control", "time_order_shuffle_ablation",
                "no_factor_residuals_ablation"):
        weights = model_state[arm]
        if weights.keys() != shapes.keys():
            raise ValueError(f"{arm} parameter names differ from the frozen architecture")
        for name, shape in shapes.items():
            tensor = weights[name]
            if tensor.shape != shape or tensor.dtype != np.float32 or not np.isfinite(tensor).all():
                raise ValueError(f"{arm}.{name} has invalid shape, type or values")
        if sum(tensor.size for tensor in weights.values()) != 4672:
            raise ValueError("serialized CCTF parameter count differs from the frozen 4,672")
    for key in ("candidate_normalization", "label_permutation_normalization",
                "time_order_shuffle_normalization", "no_factor_residuals_normalization"):
        state = model_state[key]
        center, scale, supported = state["center"], state["scale"], state["supported"]
        if center.shape != (16,) or scale.shape != (16,) or supported.shape != (16,):
            raise ValueError(f"{key} has invalid channel dimensions")
        if not np.isfinite(center).all() or not np.isfinite(scale).all() or np.any(scale <= 0):
            raise ValueError(f"{key} has invalid normalization")
    manifest = json.loads((ROOT / "data/derived/state-model.json").read_text(encoding="utf-8"))
    if manifest.get("checkpoint_sha256") != artifact.get("checkpoint_sha256"):
        raise ValueError("HGB checkpoint differs from the committed manifest")
    if artifact["checkpoint_sha256"] != artifact["calibration_checkpoint_sha256"]:
        raise ValueError("HGB comparator checkpoint changed across the experiment")

    protocol = artifact["protocol"]
    for key, values in (("fit_seeds", FIT_SEEDS), ("calibration_seeds", CALIBRATION_SEEDS),
                        ("test_seeds", TEST_SEEDS), ("severity", SEVERITIES)):
        if protocol[key] != list(values):
            raise ValueError(f"frozen {key} protocol differs")
    if len(set(FIT_SEEDS + CALIBRATION_SEEDS + TEST_SEEDS)) != 64:
        raise ValueError("CCTF seed blocks overlap")

    calibration = np.asarray(protocol["calibration_scores"], dtype=float)
    if len(calibration) != protocol["calibration_points"] or not np.isfinite(calibration).all():
        raise ValueError("stored healthy calibration scores are incomplete/nonfinite")
    rank = int(np.ceil((len(calibration) + 1) * (1.0 - FPR_LIMIT))) - 1
    rank = min(max(rank, 0), len(calibration) - 1)
    threshold = float(np.partition(calibration, rank)[rank])
    if threshold != protocol["threshold"]:
        raise ValueError("global threshold does not recompute from preserved healthy calibration scores")

    expected = _expected_cells()
    rows = artifact["rows"]
    baseline = artifact["forecast_comparator_rows"]
    facd = artifact["facd_comparator_rows"]
    _check_rows(rows, expected, "CCTF", per_channel=True)
    _check_rows(baseline, expected, "HGB", per_channel=True)
    _check_rows(facd, expected, "FACD", per_channel=True)
    aggregate = _aggregate(rows)
    baseline_aggregate = _aggregate(baseline)
    facd_aggregate = _aggregate(facd)
    _close_tree(artifact["aggregate"], aggregate, "CCTF aggregate")
    _close_tree(artifact["forecast_comparator"], baseline_aggregate, "HGB aggregate")
    _close_tree(artifact["facd_comparator"], facd_aggregate, "FACD aggregate")
    paired = _paired(rows, baseline)
    _close_tree(artifact["paired_recall_vs_forecast"], paired, "paired interval")
    paired_facd = _paired(rows, facd)
    _close_tree(artifact["paired_recall_vs_facd"], paired_facd, "paired FACD interval")
    _close_tree(artifact["per_seed_recall"], {
        "cctf": _per_seed_recall(rows), "facd": _per_seed_recall(facd),
        "hgb": _per_seed_recall(baseline)}, "per-seed recall")

    controls = (("label_permutation_control", "permuted-label"),
                ("time_order_shuffle_ablation", "time-order-shuffle"),
                ("no_factor_residuals_ablation", "no-factor-residuals"))
    for key, name in controls:
        control = artifact[key]
        _check_rows(control["rows"], expected, name, per_channel=True)
        _close_tree(control["aggregate"], _aggregate(control["rows"]), f"{name} aggregate")
        scores = np.asarray(control["calibration_scores"], dtype=float)
        if len(scores) != control["calibration_points"] or not np.isfinite(scores).all():
            raise ValueError(f"{name} calibration scores are incomplete/nonfinite")
        rank = int(np.ceil((len(scores) + 1) * (1.0 - FPR_LIMIT))) - 1
        rank = min(max(rank, 0), len(scores) - 1)
        if float(np.partition(scores, rank)[rank]) != control["threshold"]:
            raise ValueError(f"{name} threshold does not recompute from preserved calibration scores")

    label_recall = artifact["label_permutation_control"]["aggregate"]["recall"]
    negative_control_pass = label_recall <= 0.05
    if artifact["falsification_gate"] != {
        "label_permutation_recall_max": 0.05,
        "label_permutation_recall": label_recall,
        "label_permutation_passed": negative_control_pass,
    }:
        raise ValueError("label-permutation falsification gate does not recompute")

    statistical = bool(
        aggregate["recall"] > RECALL_REFERENCE
        and aggregate["false_positive_rate"] <= FPR_LIMIT
        and aggregate["recall"] > facd_aggregate["recall"]
        and aggregate["recall"] > baseline_aggregate["recall"]
        and paired["ci95"][0] > 0 and paired_facd["ci95"][0] > 0
    )
    latency = artifact["inference_latency_ms"]
    resource = bool(
        artifact["run_elapsed_seconds"] <= MAX_RUNTIME
        and artifact["peak_working_set_bytes"] is not None
        and artifact["peak_working_set_bytes"] <= MAX_MEMORY
        and latency["p95"] <= MAX_P95_MS
        and artifact["host_load_before_percent"] <= MAX_HOST_LOAD
        and artifact["host_load_after_percent"] <= MAX_HOST_LOAD
    )
    if artifact["predeclared_acceptance"]["statistical_criteria_passed"] != statistical:
        raise ValueError("statistical acceptance flag does not recompute")
    if artifact["resource_gate"]["feasible"] != resource:
        raise ValueError("resource acceptance flag does not recompute")
    if artifact["predeclared_acceptance"]["negative_control_passed"] != negative_control_pass:
        raise ValueError("negative-control acceptance flag does not recompute")
    if artifact["predeclared_acceptance"]["accepted"] != (statistical and resource and negative_control_pass):
        raise ValueError("overall acceptance flag does not recompute")
    print(json.dumps({"sha256": hashlib.sha256(artifact_path.read_bytes()).hexdigest(),
                      "cases": len(rows), "aggregate": aggregate, "paired": paired,
                      "statistical_pass": statistical, "resource_pass": resource,
                      "negative_control_pass": negative_control_pass,
                      "accepted": statistical and resource and negative_control_pass}, indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("artifact", nargs="?", default="docs/research/results/orebridge-cctf-20261215.json")
    args = parser.parse_args()
    verify(ROOT / args.artifact)


if __name__ == "__main__":
    main()
