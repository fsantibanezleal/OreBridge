"""Recompute MCRE result aggregates from its frozen case-level evidence."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "data-pipeline"))
TEST_SEEDS = tuple(range(2000, 2016))
SEVERITIES = (0.5, 1.0, 2.0, 4.0)
FPR_LIMIT = 0.0159102
RECALL_REFERENCE = 0.8399375


def _counts(rows, prefix):
    fields = {"candidate": "numeric", "baseline": "baseline_numeric"}
    field = fields[prefix]
    totals = {key: sum(row[field][key] for row in rows) for key in ("tp", "fp", "fn", "tn")}
    tp, fp, fn, tn = (totals[key] for key in ("tp", "fp", "fn", "tn"))
    event_field = "event" if prefix == "candidate" else "baseline_event"
    events = {key: sum(row[event_field][key] for row in rows) for key in ("tp", "fp", "fn", "tn")}
    etp, efp, efn, _ = (events[key] for key in ("tp", "fp", "fn", "tn"))
    return {
        **totals,
        "precision": tp / (tp + fp) if tp + fp else None,
        "recall": tp / (tp + fn) if tp + fn else None,
        "false_positive_rate": fp / (fp + tn) if fp + tn else None,
        "event_f1": 2 * etp / (2 * etp + efp + efn) if 2 * etp + efp + efn else None,
        "event_counts": events,
        "scored_points": sum(row["scored_points"] for row in rows),
        "unscorable_points": sum(row["unscorable_points"] for row in rows),
    }


def _bootstrap(rows, *, seed=414, resamples=5000):
    ordered = sorted(TEST_SEEDS)
    candidate = np.asarray([
        [sum(row["numeric"][key] for row in rows if row["seed"] == value) for key in ("tp", "fn")]
        for value in ordered
    ])
    baseline = np.asarray([
        [sum(row["baseline_numeric"][key] for row in rows if row["seed"] == value) for key in ("tp", "fn")]
        for value in ordered
    ])
    rng = np.random.default_rng(seed)
    samples = rng.integers(0, len(ordered), (resamples, len(ordered)))
    cand = candidate[samples].sum(axis=1)
    base = baseline[samples].sum(axis=1)
    cand_recall = cand[:, 0] / np.maximum(cand.sum(axis=1), 1)
    base_recall = base[:, 0] / np.maximum(base.sum(axis=1), 1)
    return {
        "seed_blocks": len(ordered),
        "resamples": resamples,
        "seed": seed,
        "difference": _counts(rows, "candidate")["recall"] - _counts(rows, "baseline")["recall"],
        "ci95": np.quantile(cand_recall - base_recall, [0.025, 0.975]).tolist(),
    }


def verify(path):
    result = json.loads(Path(path).read_text(encoding="utf-8"))
    if result.get("schema") != "orebridge.mcre-comparison/v1":
        raise ValueError("unexpected MCRE result schema")
    manifest = json.loads((ROOT / "data/derived/state-model.json").read_text(encoding="utf-8"))
    if result.get("checkpoint_sha256") != manifest.get("checkpoint_sha256"):
        raise ValueError("MCRE checkpoint digest differs from the committed HGB manifest")
    protocol = result.get("protocol", {})
    groups = [protocol.get("fit_seeds", []), protocol.get("calibration_seeds", []), protocol.get("test_seeds", [])]
    if groups != [list(range(700, 708)), list(range(4000, 4256)), list(range(2000, 2016))]:
        raise ValueError("MCRE seed groups differ from the frozen preregistration")
    flattened = [seed for group in groups for seed in group]
    if len(flattened) != len(set(flattened)) or set(groups[1]) & set(range(1000, 1016)):
        raise ValueError("MCRE seed groups overlap or reuse the earlier exposed test block")
    candidate = result.get("candidate", {})
    rows = candidate.get("rows", [])
    from pipeline.model.scenarios import FAMILIES  # noqa: PLC0415

    expected = {
        (family, seed, severity)
        for family, *_ in FAMILIES for seed in TEST_SEEDS for severity in SEVERITIES
    }
    cells = [(row.get("family"), row.get("seed"), row.get("severity")) for row in rows]
    if len(cells) != len(expected) or len(set(cells)) != len(cells) or set(cells) != expected:
        raise ValueError("MCRE evidence must contain each fresh test case exactly once")
    for row in rows:
        for field in ("numeric", "baseline_numeric"):
            if sum(row[field].values()) != row["scored_points"]:
                raise ValueError(f"MCRE {field} counts do not match scored points")
        for field in ("event", "baseline_event"):
            if sum(row[field].values()) != 146:
                raise ValueError(f"MCRE {field} counts do not cover the common aligned time axis")
    if result.get("baseline_hgb", {}).get("scored_points") != candidate.get("aggregate", {}).get("scored_points"):
        raise ValueError("MCRE and HGB comparator do not have identical scored coverage")
    for prefix, stored in (("candidate", candidate.get("aggregate", {})),
                           ("baseline", result.get("baseline_hgb", {}))):
        calculated = _counts(rows, prefix)
        for key, value in calculated.items():
            if stored.get(key) != value:
                raise ValueError(f"MCRE aggregate mismatch for {prefix}.{key}")
    paired = _bootstrap(rows)
    if paired != result.get("paired_recall_vs_hgb"):
        raise ValueError("MCRE paired seed-block bootstrap does not reconstruct")
    support = np.asarray(candidate.get("calibration_support"), dtype=int)
    limits = np.asarray(candidate.get("thresholds"), dtype=float)
    if support.shape != (8, 16) or np.any(support < 1000):
        raise ValueError("MCRE calibration support is incomplete")
    if limits.shape != (8, 16) or not np.isfinite(limits).all() or np.any(limits <= 0):
        raise ValueError("MCRE thresholds are invalid")
    coverage_loss = (result["baseline_hgb"]["scored_points"] - candidate["aggregate"]["scored_points"])
    coverage_loss /= max(result["baseline_hgb"]["scored_points"], 1)
    if coverage_loss != result.get("coverage_loss"):
        raise ValueError("MCRE coverage-loss value does not reconstruct")
    aggregate = candidate["aggregate"]
    accepted = (
        aggregate["recall"] > RECALL_REFERENCE
        and aggregate["false_positive_rate"] <= FPR_LIMIT
        and paired["ci95"][0] > 0
        and aggregate["recall"] > result["baseline_hgb"]["recall"]
        and coverage_loss <= 0.01
    )
    if accepted != result.get("predeclared_acceptance", {}).get("accepted"):
        raise ValueError("MCRE acceptance flag does not reconstruct")
    print(f"MCRE artifact verified: {len(rows)} paired cases; accepted={accepted}; checkpoint={result['checkpoint_sha256']}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("result", nargs="?", default="docs/research/results/orebridge-mcre-20261212.json")
    args = parser.parse_args()
    verify(ROOT / args.result)


if __name__ == "__main__":
    main()
