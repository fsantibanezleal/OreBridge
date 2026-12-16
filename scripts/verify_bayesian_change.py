"""Independently audit saved Bayesian experiment counts and gate decisions."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]


def verify(report):
    for key, path in (("source_sha256", "data-pipeline/pipeline/stages/bayesian_change.py"),
                      ("runner_sha256", "scripts/evaluate_bayesian_change.py")):
        assert hashlib.sha256((ROOT / path).read_bytes()).hexdigest() == report[key]
    seeds = report["test_seeds"]
    assert len(set(report["fit_seeds"] + report["calibration_seeds"] + seeds)) == 80
    assert len(seeds) == 16
    arrays = {}
    for name, rows in report["seed_counts"].items():
        assert [r["seed"] for r in rows] == seeds
        totals = {k: sum(r[k] for r in rows) for k in ("tp", "fp", "fn", "tn")}
        aggregate = report["aggregate"][name]
        assert all(totals[k] == aggregate[k] for k in totals)
        assert np.isclose(totals["tp"] / (totals["tp"] + totals["fn"]), aggregate["recall"])
        assert np.isclose(totals["fp"] / (totals["fp"] + totals["tn"]), aggregate["false_positive_rate"])
        arrays[name] = np.array([[r["tp"], r["fn"]] for r in rows])
    sampled = np.random.default_rng(414).integers(0, 16, (5000, 16))
    recalls = {}
    for name, counts in arrays.items():
        sums = counts[sampled].sum(axis=1)
        recalls[name] = sums[:, 0] / sums.sum(axis=1)
    for ref in ("facd", "hgb"):
        interval = np.quantile(recalls["candidate"] - recalls[ref], [.025, .975])
        assert np.allclose(interval, report["paired"][ref]["ci95"])
    a = report["aggregate"]
    statistical = (a["candidate"]["recall"] > max(.8399375, a["facd"]["recall"], a["hgb"]["recall"])
                   and a["candidate"]["false_positive_rate"] <= .0159102
                   and a["control"]["recall"] <= .05
                   and all(report["paired"][r]["ci95"][0] > 0 for r in ("facd", "hgb")))
    r = report["resources"]
    resources = (r["p95_ms"] <= 10 and r["peak_bytes"] <= 2 * 1024**3 and r["elapsed_seconds"] <= 300
                 and max(r["host_before"], r["host_after"]) <= 20)
    assert statistical == report["statistical_passed"]
    assert resources == r["passed"]
    assert (statistical and resources) == report["accepted"]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("report", type=Path)
    args = parser.parse_args()
    verify(json.loads(args.report.read_text(encoding="utf-8")))
    print("Saved counts, bootstrap intervals, hashes and gates verified.")
