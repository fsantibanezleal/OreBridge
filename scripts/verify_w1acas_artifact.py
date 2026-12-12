"""Independently reconstruct the W1-ACAS comparison from its compact case rows."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "data-pipeline"))
from pipeline.model.scenarios import FAMILIES  # noqa: E402
from pipeline.stages.gcrc_experiment import SEVERITIES  # noqa: E402
from pipeline.stages.w1acas_experiment import TEST_SEEDS  # noqa: E402


def aggregate(rows):
    counts = {key: sum(row["numeric"][key] for row in rows) for key in ("tp", "fp", "fn", "tn")}
    tp, fp, fn, tn = (counts[key] for key in ("tp", "fp", "fn", "tn"))
    event = {key: sum(row["event"][key] for row in rows) for key in ("tp", "fp", "fn", "tn")}
    etp, efp, efn, _ = (event[key] for key in ("tp", "fp", "fn", "tn"))
    result = {
        **counts,
        "precision": tp / (tp + fp) if tp + fp else None,
        "recall": tp / (tp + fn) if tp + fn else None,
        "false_positive_rate": fp / (fp + tn) if fp + tn else None,
        "event_f1": 2 * etp / (2 * etp + efp + efn) if 2 * etp + efp + efn else None,
        "event_counts": event,
        "scored_points": sum(row["scored_points"] for row in rows),
        "unscorable_points": sum(row["unscorable_points"] for row in rows),
    }
    if any("inference_ms" in row for row in rows):
        result["inference_p95_ms_per_scenario"] = float(
            np.quantile([row["inference_ms"] for row in rows], 0.95)
        )
    return result


def verify(path: Path) -> dict:
    result = json.loads(path.read_text(encoding="utf-8"))
    if result.get("schema") != "orebridge.w1acas-comparison/v1":
        raise ValueError("unexpected W1-ACAS artifact schema")
    identity = result.get("checkpoint_identity", {})
    if identity.get("identity") not in ("byte-exact", "behavioral-replay-not-byte-exact"):
        raise ValueError("artifact has no accepted HGB identity evidence")
    if identity["identity"] == "behavioral-replay-not-byte-exact" and (
        identity.get("historical_forecast_rows") != 768
        or identity.get("historical_count_and_coverage_rows_exact") is not True
        or identity.get("expected_sha256") == identity.get("actual_sha256")
    ):
        raise ValueError("behaviorally replayed HGB evidence is incomplete or mislabeled")
    expected = {
        (family, seed, severity)
        for family, *_ in FAMILIES
        for severity in SEVERITIES
        for seed in TEST_SEEDS
    }
    candidate = result["candidate"]
    baseline = result["baseline_hgb"]
    candidate_rows, baseline_rows = candidate["rows"], baseline["rows"]
    def keys(rows):
        return [(row["family"], row["seed"], row["severity"]) for row in rows]
    if len(candidate_rows) != len(expected) or set(keys(candidate_rows)) != expected or len(set(keys(candidate_rows))) != len(expected):
        raise ValueError("candidate case rows are incomplete, duplicated or out of protocol")
    if keys(candidate_rows) != keys(baseline_rows):
        raise ValueError("candidate and baseline case row identities differ")
    for row in candidate_rows:
        if row["scored_points"] + row["unscorable_points"] != 146 * 16:
            raise ValueError("candidate point coverage does not close per scenario")
        for channel in row["channel_diagnostics"]:
            if channel["final_weight_mass"] < 99 or channel["final_weights_min"] < 0 or channel["final_weights_max"] > 1:
                raise ValueError("candidate adaptive weight state violates box/mass contract")
    for row, ref in zip(candidate_rows, baseline_rows):
        if (row["scored_points"], row["unscorable_points"]) != (
            ref["scored_points"], ref["unscorable_points"]
        ):
            raise ValueError("candidate coverage differs from its paired HGB baseline")
    candidate_aggregate, baseline_aggregate = aggregate(candidate_rows), aggregate(baseline_rows)
    if candidate_aggregate != candidate["aggregate"] or baseline_aggregate != baseline["aggregate"]:
        raise ValueError("aggregate metrics do not match independent case-row recomputation")

    seed_order = list(TEST_SEEDS)
    def by_seed(rows):
        return np.array(
            [[sum(r["numeric"][key] for r in rows if r["seed"] == seed) for key in ("tp", "fn")] for seed in seed_order]
        )
    c, b = by_seed(candidate_rows), by_seed(baseline_rows)
    rng = np.random.default_rng(414)
    sampled = rng.integers(0, len(seed_order), (5000, len(seed_order)))
    c_count, b_count = c[sampled].sum(axis=1), b[sampled].sum(axis=1)
    c_recall = c_count[:, 0] / np.maximum(c_count.sum(axis=1), 1)
    b_recall = b_count[:, 0] / np.maximum(b_count.sum(axis=1), 1)
    ci = np.quantile(c_recall - b_recall, [0.025, 0.975]).tolist()
    diff = candidate_aggregate["recall"] - baseline_aggregate["recall"]
    paired = result["paired_recall_vs_hgb"]
    if not np.allclose(ci, paired["ci95"], atol=1e-15) or not np.isclose(diff, paired["difference"], atol=1e-15):
        raise ValueError("paired seed-block interval does not reproduce")
    if result["predeclared_acceptance"].get("candidate_claims_acceptance") is not False:
        raise ValueError("published comparator must not claim candidate acceptance")
    return {"cases": len(expected), "candidate": candidate_aggregate, "baseline": baseline_aggregate, "paired_ci95": ci}


def main():
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("artifact", type=Path)
    args = parser.parse_args()
    print(json.dumps(verify(args.artifact), indent=2))


if __name__ == "__main__":
    main()
