"""Audit mixture report counts, paired intervals, hashes and rejection gates."""
import argparse
import hashlib
import json
from pathlib import Path
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "data-pipeline"))
from pipeline.stages import channel_mixture as cm  # noqa: E402
from pipeline.model.scenarios import FAMILIES  # noqa: E402


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def verify(report):
    assert report["source_sha256"] == sha(ROOT / "data-pipeline/pipeline/stages/channel_mixture.py")
    assert report["runner_sha256"] == sha(ROOT / "scripts/evaluate_channel_mixture.py")
    manifest = json.loads((ROOT / "docs/research/results/orebridge-cctf-20261215.json").read_text(encoding="utf8"))
    assert report["forecast_sha256"] == manifest["checkpoint_sha256"]
    assert report["facd_sha256"] == manifest["facd_model_file_sha256"]
    assert report["fit_seeds"] == list(cm.FIT_SEEDS)
    assert report["calibration_seeds"] == list(cm.CALIBRATION_SEEDS)
    assert report["test_seeds"] == list(cm.TEST_SEEDS)
    assert report["severities"] == list(cm.SEVERITIES)
    expected = {(family, seed, severity) for family, *_ in FAMILIES
                for seed in cm.TEST_SEEDS for severity in cm.SEVERITIES}
    keys = ("tp", "fp", "fn", "tn")
    for name, rows in report["rows"].items():
        assert len(rows) == len(expected)
        assert {(r["family"], r["seed"], r["severity"]) for r in rows} == expected
        for r in rows:
            assert all(isinstance(r["numeric"][k], int) and r["numeric"][k] >= 0 for k in keys)
            assert sum(r["numeric"][k] for k in keys) == r["scored_points"]
        agg = report["aggregate"][name]
        counts = {k: sum(r["numeric"][k] for r in rows) for k in keys}
        assert all(agg[k] == counts[k] for k in keys)
        assert agg["event_counts"] == {k: sum(r["event"][k] for r in rows) for k in keys}
        tp, fp, fn, tn = (counts[k] for k in keys)
        assert np.isclose(agg["recall"], tp / (tp + fn))
        assert np.isclose(agg["false_positive_rate"], fp / (fp + tn))
    for ref in ("facd", "hgb"):
        blocks = np.array([[[sum(r["numeric"][k] for r in report["rows"][name] if r["seed"] == seed)
                             for k in ("tp", "fn")] for name in ("mixture", ref)]
                           for seed in cm.TEST_SEEDS])
        draws = np.random.default_rng(414).integers(0, len(blocks), (5000, len(blocks)))
        sums = blocks[draws].sum(axis=1)
        delta = sums[:, 0, 0] / sums[:, 0].sum(axis=1) - sums[:, 1, 0] / sums[:, 1].sum(axis=1)
        np.testing.assert_allclose(np.quantile(delta, [.025, .975]), report["paired"][ref]["ci95"])
    a, p = report["aggregate"], report["resources"]
    statistical = (a["mixture"]["recall"] > max(.8399375, a["facd"]["recall"], a["hgb"]["recall"])
                   and a["mixture"]["false_positive_rate"] <= cm.ALPHA
                   and a["control"]["recall"] <= .05
                   and all(report["paired"][k]["ci95"][0] > 0 for k in ("facd", "hgb")))
    resources = (p["p95_ms"] <= 10 and p["peak_bytes"] <= 2 * 1024**3
                 and p["elapsed_seconds"] <= 300 and max(p["host_before"], p["host_after"]) <= 20)
    assert report["statistical_passed"] == statistical and p["passed"] == resources
    assert report["accepted"] == (statistical and resources
                                  and np.asarray(report["convergence"]).all()
                                  and np.asarray(report["control_convergence"]).all())


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("report", type=Path)
    args = parser.parse_args()
    verify(json.loads(args.report.read_text(encoding="utf8")))
    print("Channel mixture report: counts, intervals, hashes and gates verified.")
