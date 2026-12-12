"""Recompute FACD case metrics, calibration, paired uncertainty and decision."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "data-pipeline"))

from pipeline.model.scenarios import FAMILIES  # noqa: E402
from pipeline.stages.facd_experiment import (  # noqa: E402
    CALIBRATION_SEEDS, FIT_SEEDS, FPR_LIMIT, MAX_RUNTIME_SECONDS,
    MAX_SCENARIO_P95_MS, MAX_WORKING_SET_BYTES, RECALL_REFERENCE,
    SEVERITIES, TEST_SEEDS, _calibrate, fit_facd,
)


def _aggregate(rows):
    counts = {key: sum(row["numeric"][key] for row in rows) for key in ("tp", "fp", "fn", "tn")}
    tp, fp, fn, tn = (counts[key] for key in ("tp", "fp", "fn", "tn"))
    event_counts = {key: sum(row["event"][key] for row in rows) for key in ("tp", "fp", "fn", "tn")}
    etp, efp, efn, _ = (event_counts[key] for key in ("tp", "fp", "fn", "tn"))
    value = {
        **counts,
        "precision": tp / (tp + fp) if tp + fp else None,
        "recall": tp / (tp + fn) if tp + fn else None,
        "false_positive_rate": fp / (fp + tn) if fp + tn else None,
        "event_f1": 2 * etp / (2 * etp + efp + efn) if 2 * etp + efp + efn else None,
        "event_counts": event_counts,
        "scored_points": sum(row["scored_points"] for row in rows),
        "unscorable_points": sum(row["unscorable_points"] for row in rows),
    }
    latency = [row["inference_ms"] for row in rows if "inference_ms" in row]
    if latency:
        value["inference_p95_ms_per_scenario"] = float(np.quantile(latency, 0.95))
    return value


def _paired(candidate, baseline):
    seeds = sorted({row["seed"] for row in candidate})
    if seeds != sorted({row["seed"] for row in baseline}):
        raise ValueError("candidate and baseline seed sets differ")

    def block_counts(rows):
        return np.asarray([
            [sum(row["numeric"][key] for row in rows if row["seed"] == seed) for key in ("tp", "fn")]
            for seed in seeds
        ], dtype=np.int64)

    c, b = block_counts(candidate), block_counts(baseline)
    rng = np.random.default_rng(414)
    sample = rng.integers(0, len(seeds), (5000, len(seeds)))
    cs, bs = c[sample].sum(axis=1), b[sample].sum(axis=1)
    cr = cs[:, 0] / np.maximum(cs.sum(axis=1), 1)
    br = bs[:, 0] / np.maximum(bs.sum(axis=1), 1)
    return {
        "seed_blocks": len(seeds), "resamples": 5000, "seed": 414,
        "difference": _aggregate(candidate)["recall"] - _aggregate(baseline)["recall"],
        "ci95": np.quantile(cr - br, [0.025, 0.975]).tolist(),
    }


def _check_rows(rows, expected, name):
    cells = [(row["family"], row["seed"], row["severity"]) for row in rows]
    if len(cells) != len(expected) or len(set(cells)) != len(cells) or set(cells) != expected:
        raise ValueError(f"{name} must contain every unique frozen scenario")
    for row in rows:
        if sum(row["numeric"][key] for key in ("tp", "fp", "fn", "tn")) != row["scored_points"]:
            raise ValueError(f"{name} confusion totals differ from scored-point coverage")
        if sum(row["event"][key] for key in ("tp", "fp", "fn", "tn")) != 146:
            raise ValueError(f"{name} event counts do not cover the 146 scored time steps")


def verify(path):
    artifact = json.loads(Path(path).read_text(encoding="utf-8"))
    if artifact.get("schema") != "orebridge.facd-comparison/v1":
        raise ValueError("unexpected FACD result schema")
    source = subprocess.run(
        ["git", "show", f"{artifact['implementation_commit']}:data-pipeline/pipeline/stages/facd_experiment.py"],
        cwd=ROOT, check=True, capture_output=True,
    ).stdout
    source_sha = hashlib.sha256(source).hexdigest()
    if source_sha != artifact.get("scoring_code_sha256"):
        raise ValueError("scoring implementation hash differs from the recorded source commit")
    manifest = json.loads((ROOT / "data/derived/state-model.json").read_text(encoding="utf-8"))
    if manifest.get("checkpoint_sha256") != artifact.get("checkpoint_sha256"):
        raise ValueError("HGB checkpoint differs from the committed reference manifest")
    expected = {(family, seed, severity) for family, *_ in FAMILIES
                for seed in TEST_SEEDS for severity in SEVERITIES}
    rows = artifact["rows"]
    baseline = artifact["forecast_comparator_rows"]
    permuted = artifact["label_permutation_control"]["rows"]
    for name, group in (("FACD", rows), ("HGB", baseline), ("permuted-label", permuted)):
        _check_rows(group, expected, name)
    for name, group, key in (
        ("FACD", rows, "aggregate"),
        ("HGB", baseline, "forecast_comparator"),
        ("permuted-label", permuted, "aggregate"),
    ):
        stored = artifact[key] if name == "HGB" else (
            artifact["label_permutation_control"][key] if name == "permuted-label" else artifact[key]
        )
        computed = _aggregate(group)
        if name == "permuted-label":
            # This artifact retains aggregate-only timing for this negative
            # control; confusion counts and all event metrics remain reconstructible.
            computed.pop("inference_p95_ms_per_scenario", None)
            stored = {key: value for key, value in stored.items() if key != "inference_p95_ms_per_scenario"}
        if computed != stored:
            raise ValueError(f"{name} aggregate does not recompute")
    paired = _paired(rows, baseline)
    if paired != artifact["paired_recall_vs_forecast"]:
        raise ValueError("paired seed-block interval does not recompute")
    perm_pair = _paired(permuted, baseline)
    if perm_pair != artifact["label_permutation_control"]["paired_recall_vs_forecast"]:
        raise ValueError("permuted-label paired interval does not recompute")
    expected_threshold = _calibrate(fit_facd())[0]
    if expected_threshold != artifact["protocol"]["threshold"]:
        raise ValueError("calibration threshold does not reproduce from the frozen fit/calibration seeds")
    if artifact["protocol"]["fit_seeds"] != list(FIT_SEEDS):
        raise ValueError("fit seed manifest mismatch")
    if artifact["protocol"]["calibration_seeds"] != list(CALIBRATION_SEEDS):
        raise ValueError("calibration seed manifest mismatch")
    if artifact["protocol"]["test_seeds"] != list(TEST_SEEDS):
        raise ValueError("test seed manifest mismatch")
    if artifact["checkpoint_sha256"] != artifact["calibration_checkpoint_sha256"]:
        raise ValueError("checkpoint used for calibration and HGB comparison differs")
    statistical = (
        artifact["aggregate"]["recall"] > RECALL_REFERENCE
        and artifact["aggregate"]["false_positive_rate"] <= FPR_LIMIT
        and paired["ci95"][0] > 0
    )
    resource = (
        artifact["run_elapsed_seconds"] <= MAX_RUNTIME_SECONDS
        and artifact["peak_working_set_bytes"] is not None
        and artifact["peak_working_set_bytes"] <= MAX_WORKING_SET_BYTES
        and artifact["aggregate"]["inference_p95_ms_per_scenario"] <= MAX_SCENARIO_P95_MS
    )
    if statistical != artifact["predeclared_acceptance"]["statistical_criteria_passed"]:
        raise ValueError("statistical acceptance flag is incorrect")
    if resource != artifact["resource_gate"]["feasible"]:
        raise ValueError("resource feasibility flag is incorrect")
    if (statistical and resource) != artifact["predeclared_acceptance"]["accepted"]:
        raise ValueError("overall acceptance flag is incorrect")
    print(json.dumps({"cases": len(rows), "facd": _aggregate(rows),
                      "forecast": _aggregate(baseline), "paired": paired,
                      "statistical_criteria_passed": statistical,
                      "resource_feasible": resource,
                      "accepted": statistical and resource}, indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("artifact", nargs="?", default="docs/research/results/orebridge-facd-20261212.json")
    args = parser.parse_args()
    verify(ROOT / args.artifact)


if __name__ == "__main__":
    main()
