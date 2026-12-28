"""Recompute the frozen experiment's counts, paired intervals and gates."""

import argparse
import hashlib
import json
from pathlib import Path
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "data-pipeline"))

from pipeline.model.scenarios import FAMILIES  # noqa: E402


def source_matches(path, expected):
    raw = path.read_bytes()
    lf = raw.replace(b"\r\n", b"\n")
    return expected in {hashlib.sha256(v).hexdigest() for v in (raw, lf, lf.replace(b"\n", b"\r\n"))}


def audit(path, test_start=1803000):
    raw = path.read_bytes()
    report = json.loads(raw)
    root = Path(__file__).resolve().parents[1]
    for key, source in (("runner_sha256", "scripts/evaluate_joint_fault_patterns.py"),
                        ("model_sha256", "data-pipeline/pipeline/stages/joint_fault_patterns.py")):
        if not source_matches(root / source, report[key]):
            raise ValueError(f"source digest mismatch: {source}")
    if test_start not in (1803000, 1903000):
        raise ValueError("unapproved test block")
    seeds = list(range(test_start, test_start + 16))
    if (report["schema"] != "orebridge.joint-fault-patterns/v1" or report["test"] != seeds
            or report["fit"] != list(range(1801000, 1801016))
            or report["calibration"] != list(range(1802000, 1802024))
            or report["stack"] != list(range(1804000, 1804016))):
        raise ValueError("protocol mismatch")
    expected = {(family, seed, severity) for family, *_ in FAMILIES for seed in seeds for severity in (.5, 1., 2., 4.)}
    keys = ("tp", "fn", "fp", "tn")
    blocks = {}
    for arm in ("joint", "conditional", "facd", "hgb"):
        rows = report["rows"][arm]
        if len(rows) != len(expected) or {(r["family"], r["seed"], r["severity"]) for r in rows} != expected:
            raise ValueError("case matrix mismatch")
        if any(sum(r["numeric"][k] for k in keys) != r["scored_points"] for r in rows):
            raise ValueError("coverage mismatch")
        counts = np.array([[sum(r["numeric"][k] for r in rows if r["seed"] == seed) for k in keys] for seed in seeds])
        aggregate = report["aggregate"][arm]
        if not np.array_equal(counts.sum(axis=0), [aggregate[k] for k in keys]):
            raise ValueError("count mismatch")
        if any(aggregate["event_counts"][k] != sum(r["event"][k] for r in rows) for k in keys):
            raise ValueError("event mismatch")
        total = counts.sum(axis=0)
        if not np.allclose([aggregate["recall"], aggregate["false_positive_rate"]],
                           [total[0] / total[:2].sum(), total[2] / total[2:].sum()], rtol=0, atol=1e-12):
            raise ValueError("rate mismatch")
        blocks[arm] = counts
    draws = np.random.default_rng(414).integers(0, 16, (5000, 16))
    sampled = {arm: values[draws].sum(axis=1) for arm, values in blocks.items()}

    def recall(a):
        return a[:, 0] / a[:, :2].sum(axis=1)

    def fpr(a):
        return a[:, 2] / a[:, 2:].sum(axis=1)

    for arm in ("facd", "hgb", "conditional"):
        interval = np.quantile(recall(sampled["joint"]) - recall(sampled[arm]), [.025, .975])
        if not np.allclose(interval, report["paired"][arm]["ci95"], rtol=0, atol=1e-12):
            raise ValueError("recall interval mismatch")
    interval = np.quantile(fpr(sampled["joint"]) - fpr(sampled["conditional"]), [.025, .975])
    if not np.allclose(interval, report["fpr_comparison"]["ci95"], rtol=0, atol=1e-12):
        raise ValueError("FPR interval mismatch")
    a = report["aggregate"]
    statistical = (a["joint"]["recall"] > max(.8399375, *(a[k]["recall"] for k in ("facd", "hgb", "conditional")))
                   and a["joint"]["false_positive_rate"] <= .0159102
                   and all(report["paired"][k]["ci95"][0] > 0 for k in ("facd", "hgb", "conditional"))
                   and interval[1] <= .002)
    r = report["resources"]
    resources = r["peak_bytes"] is not None and r["peak_bytes"] <= 2 * 1024**3 and r["elapsed_seconds"] <= 300 and r["p95_ms"] <= 10
    if (report["statistical_passed"] != bool(statistical) or r["passed"] != bool(resources)
            or report["accepted"] != bool(statistical and resources)):
        raise ValueError("gate mismatch")
    return {"sha256": hashlib.sha256(raw.replace(b"\r\n", b"\n")).hexdigest(),
            "cases_per_arm": len(expected), "accepted": report["accepted"]}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("report", type=Path)
    print(json.dumps(audit(parser.parse_args().report)))
