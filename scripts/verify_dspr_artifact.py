"""Independently reconstruct a committed DSPR candidate result from case-level rows."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "data-pipeline"))

from pipeline.model.scenarios import FAMILIES  # noqa: E402
from pipeline.stages.gcrc_experiment import (  # noqa: E402
    FPR_LIMIT,
    RECALL_REFERENCE,
    TEST_SEEDS,
    SEVERITIES,
    _paired_recall,
)


def _aggregate(rows):
    counts = {key: sum(row["numeric"][key] for row in rows) for key in ("tp", "fp", "fn", "tn")}
    tp, fp, fn, tn = (counts[key] for key in ("tp", "fp", "fn", "tn"))
    events = {key: sum(row["event"][key] for row in rows) for key in ("tp", "fp", "fn", "tn")}
    etp, efp, efn, _ = (events[key] for key in ("tp", "fp", "fn", "tn"))
    return {**counts, "precision": tp / (tp + fp) if tp + fp else None,
            "recall": tp / (tp + fn) if tp + fn else None,
            "false_positive_rate": fp / (fp + tn) if fp + tn else None,
            "event_f1": 2 * etp / (2 * etp + efp + efn) if 2 * etp + efp + efn else None,
            "event_counts": events,
            "scored_points": sum(row["scored_points"] for row in rows),
            "unscorable_points": sum(row["unscorable_points"] for row in rows)}


def verify(result_path):
    result_path = Path(result_path)
    result = json.loads(result_path.read_text(encoding="utf-8"))
    reference_path = ROOT / "data/derived/benchmark.json"
    model_path = ROOT / "data/derived/state-model.json"
    model = json.loads(model_path.read_text(encoding="utf-8"))
    checkpoint_sha = model.get("checkpoint_sha256")
    if result.get("checkpoint_sha256") != checkpoint_sha:
        raise ValueError("DSPR result checkpoint digest differs from the committed benchmark manifest")
    if result.get("schema") != "orebridge.dspr-comparison/v1":
        raise ValueError("unexpected DSPR result schema")
    expected = {(family, seed, severity) for family, *_ in FAMILIES for seed in TEST_SEEDS for severity in SEVERITIES}
    variants = result.get("variants", {})
    primary = variants.get("ledoit-wolf", {})
    rows = primary.get("rows", [])
    cells = [(row["family"], row["seed"], row["severity"]) for row in rows]
    if len(cells) != len(expected) or set(cells) != expected or len(set(cells)) != len(cells):
        raise ValueError("DSPR result must contain every unique frozen case")
    for row in rows:
        if sum(row["numeric"].values()) != row["scored_points"]:
            raise ValueError("DSPR numeric confusion counts do not equal scored points")
        if sum(row["event"].values()) != 146:
            raise ValueError("DSPR event confusion counts do not cover the aligned time axis")
    aggregate = _aggregate(rows)
    stored = primary.get("aggregate", {})
    for key, value in aggregate.items():
        if value != stored.get(key):
            raise ValueError(f"DSPR aggregate mismatch: {key}")
    reference = json.loads(reference_path.read_text(encoding="utf-8"))
    forecast_rows = [row for row in reference["rows"] if row["method"] == "forecast"]
    paired = _paired_recall(rows, forecast_rows)
    if paired != result.get("paired_recall_vs_forecast"):
        raise ValueError("DSPR paired seed-block result does not reconstruct")
    accepted = (aggregate["recall"] > RECALL_REFERENCE
                and aggregate["false_positive_rate"] <= FPR_LIMIT and paired["ci95"][0] > 0)
    if accepted != result["predeclared_acceptance"]["accepted"]:
        raise ValueError("DSPR acceptance flag does not match the frozen gates")
    print(f"DSPR artifact verified: {len(rows)} cases; accepted={accepted}; checkpoint={checkpoint_sha}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("result", nargs="?", default="docs/research/results/orebridge-dspr-20261212.json")
    args = parser.parse_args()
    verify(ROOT / args.result)


if __name__ == "__main__":
    main()
