"""Independently recalculate TranAD result counts and replay a checkpoint case."""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path
import sys

import numpy as np
import torch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "data-pipeline"))

from pipeline.model.scenarios import FAMILIES, generate  # noqa: E402
from pipeline.model.tranad import TranADReleasedCode, normalize, score_windows, trailing_windows  # noqa: E402
from pipeline.stages.plant_evaluate import finite_history  # noqa: E402


def verify(result_path: Path, reference_path: Path, learned_reference_path: Path, checkpoint_path: Path) -> dict:
    result = json.loads(result_path.read_text(encoding="utf-8"))
    reference = json.loads(reference_path.read_text(encoding="utf-8"))
    learned_reference = json.loads(learned_reference_path.read_text(encoding="utf-8"))
    rows = result["rows"]
    protocol = result["protocol"]
    expected = {(family, seed, severity) for family, *_ in FAMILIES
                for severity in protocol["severity"] for seed in protocol["test_seeds"]}
    actual = {(row["family"], row["seed"], row["severity"]) for row in rows}
    if len(rows) != len(expected) or actual != expected:
        raise AssertionError("held-out scenario matrix is incomplete or duplicated")
    groups = (set(protocol["train_seeds"]), set(protocol["validation_seeds"]),
              set(protocol["calibration_seeds"]), set(protocol["test_seeds"]))
    if any(groups[i] & groups[j] for i in range(len(groups)) for j in range(i + 1, len(groups))):
        raise AssertionError("seed groups overlap")

    keys = ("tp", "fp", "fn", "tn")
    counts = {key: sum(row["numeric"][key] for row in rows) for key in keys}
    if counts != {key: result["aggregate"][key] for key in keys}:
        raise AssertionError("result aggregate counts differ from raw per-case rows")
    recall = counts["tp"] / (counts["tp"] + counts["fn"])
    fpr = counts["fp"] / (counts["fp"] + counts["tn"])
    if not math.isclose(recall, result["aggregate"]["recall"], rel_tol=0, abs_tol=1e-15):
        raise AssertionError("recall does not recalculate from counts")
    if not math.isclose(fpr, result["aggregate"]["false_positive_rate"], rel_tol=0, abs_tol=1e-15):
        raise AssertionError("FPR does not recalculate from counts")

    seeds = protocol["test_seeds"]

    def by_seed(group):
        return np.asarray([[sum(row["numeric"][key] for row in group if row["seed"] == seed)
                            for key in ("tp", "fn")] for seed in seeds], dtype=np.int64)

    comparisons = {}
    baseline_groups = {
        method: [row for row in reference["rows"] if row["method"] == method]
        for method in {row["method"] for row in reference["rows"]}
    }
    baseline_groups["ridge"] = [row for row in learned_reference["rows"] if row["method"] == "ridge"]
    for method, baseline_rows in sorted(baseline_groups.items()):
        if len(baseline_rows) != len(expected):
            raise AssertionError(f"baseline {method} matrix is incomplete")
        candidate_counts, reference_counts = by_seed(rows), by_seed(baseline_rows)
        sampled = np.random.default_rng(414).integers(0, len(seeds), (5000, len(seeds)))
        candidate_blocks = candidate_counts[sampled].sum(axis=1)
        reference_blocks = reference_counts[sampled].sum(axis=1)
        differences = (candidate_blocks[:, 0] / np.maximum(candidate_blocks.sum(axis=1), 1)
                       - reference_blocks[:, 0] / np.maximum(reference_blocks.sum(axis=1), 1))
        interval = np.quantile(differences, [0.025, 0.975]).tolist()
        stored = result["comparisons"][method]["candidate_minus_reference_recall"]
        if not np.allclose(interval, stored["ci95"], rtol=0, atol=1e-15):
            raise AssertionError(f"paired bootstrap does not recalculate for {method}")
        comparisons[method] = {"difference": stored["difference"], "ci95": interval}
    interval = comparisons["forecast"]["ci95"]
    if hashlib.sha256(checkpoint_path.read_bytes()).hexdigest() != result["checkpoint_sha256"]:
        raise AssertionError("checkpoint digest differs from result artifact")
    reference_hashes = {
        "benchmark": hashlib.sha256(reference_path.read_bytes()).hexdigest(),
        "learned_comparison": hashlib.sha256(learned_reference_path.read_bytes()).hexdigest(),
    }
    if reference_hashes != result["reference_sha256"]:
        raise AssertionError("frozen reference digest differs from result artifact")

    checkpoint = torch.load(checkpoint_path, map_location="cpu", weights_only=False)
    model = TranADReleasedCode(checkpoint["contract"]["channels"]).eval()
    model.load_state_dict(checkpoint["state_dict"])
    case = rows[0]
    scenario = generate(case["family"], case["seed"], case["severity"])
    values = finite_history(np.where(scenario.valid, scenario.observed, np.nan))
    scaled = normalize(values, checkpoint["low"].numpy(), checkpoint["span"].numpy())
    score = score_windows(model, trailing_windows(scaled))
    score[~scenario.valid] = np.nan
    valid = scenario.valid[14:] & np.isfinite(score[14:])
    truth, predicted = scenario.fault[14:], score[14:] > checkpoint["threshold"].numpy()
    replay = {"tp": int((predicted & truth & valid).sum()),
              "fp": int((predicted & ~truth & valid).sum()),
              "fn": int((~predicted & truth & valid).sum()),
              "tn": int((~predicted & ~truth & valid).sum())}
    if replay != case["numeric"]:
        raise AssertionError("saved checkpoint cannot independently replay the first held-out case")
    return {"status": "PASS", "rows": len(rows), "counts": counts, "recall": recall,
            "false_positive_rate": fpr, "paired_ci95_vs_forecast": interval,
            "comparisons": comparisons,
            "checkpoint_first_case_replay": replay}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--result", type=Path, required=True)
    parser.add_argument("--reference", type=Path, required=True)
    parser.add_argument("--learned-reference", type=Path, required=True)
    parser.add_argument("--checkpoint", type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(verify(args.result, args.reference, args.learned_reference, args.checkpoint), indent=2))
