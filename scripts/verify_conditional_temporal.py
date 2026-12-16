"""Recompute conditional temporal calibration and held-out counts independently."""

import argparse
import hashlib
import json
import math
from pathlib import Path
import runpy

import numpy as np
from threadpoolctl import threadpool_limits

ROOT = Path(__file__).resolve().parents[1]
experiment = runpy.run_path(str(ROOT / "scripts/evaluate_conditional_temporal.py"))


def counts(prediction, truth):
    p, t = np.asarray(prediction, bool), np.asarray(truth, bool)
    return {"tp": int(np.count_nonzero(p & t)), "fp": int(np.count_nonzero(p & ~t)),
            "fn": int(np.count_nonzero(~p & t)), "tn": int(np.count_nonzero(~p & ~t))}


def check(models_root, report):
    candidate, control, facd_model, hgb, manifest = experiment["load_models"](models_root)
    cctf, facd = experiment["cctf"], experiment["facd"]
    supported = candidate["supported"] & control["supported"]
    assert report["supported"] == supported.tolist()
    assert report["source_sha256"] == hashlib.sha256(
        (ROOT / "scripts/evaluate_conditional_temporal.py").read_bytes()).hexdigest()
    assert report["calibration_seeds"] == list(experiment["CALIBRATION"])
    assert report["test_seeds"] == list(experiment["TEST"])
    pools = [[[] for _ in range(cctf.CHANNELS)] for _ in range(2)]
    for seed in experiment["CALIBRATION"]:
        for scenario in experiment["scenarios"](seed):
            valid = scenario.valid & ~scenario.fault
            valid[:14] = False
            for index, model in enumerate((candidate, control)):
                scores = cctf.score(model, scenario)[0]
                for channel in np.flatnonzero(supported):
                    pools[index][channel].extend(scores[valid[:, channel], channel].tolist())

    def quantile(values):
        ordered = sorted(values)
        assert len(ordered) >= 1000
        return ordered[min(len(ordered), math.ceil((len(ordered) + 1) * (1 - experiment["ALPHA"]))) - 1]

    thresholds = [[quantile(p[i]) if supported[i] else None for i in range(cctf.CHANNELS)] for p in pools]
    np.testing.assert_allclose(np.array(thresholds, dtype=float), np.array(report["thresholds"], dtype=float),
                               rtol=0, atol=0, equal_nan=True)
    pooled = quantile([v for i in np.flatnonzero(supported) for v in pools[0][i]])
    assert pooled == report["pooled_threshold"]
    cutoffs = [np.array([v if v is not None else np.inf for v in row]) for row in thresholds]
    names = ("conditional", "permuted", "pooled", "original", "facd", "hgb")
    index = 0
    for seed in experiment["TEST"]:
        cases = experiment["scenarios"](seed)
        forecasts = experiment["_batch_innovations"](hgb, cases)
        for scenario, forecast in zip(cases, forecasts, strict=True):
            score = cctf.score(candidate, scenario)[0]
            permutation = cctf.score(control, scenario)[0]
            supervised = facd.score(facd_model, scenario)[0]
            alarms = (score > cutoffs[0], permutation > cutoffs[1], score > pooled,
                      score > manifest["protocol"]["threshold"],
                      supervised > manifest["facd_calibration"]["threshold"], np.abs(forecast) > 1)
            valid = scenario.valid & supported[None, :]
            valid[:14] = False
            truth = scenario.fault
            for name, alarm in zip(names, alarms, strict=True):
                stored = report["rows"][name][index]
                assert (stored["family"], stored["seed"], stored["severity"]) == (
                    scenario.family, scenario.seed, scenario.severity)
                expected = counts(alarm[valid], truth[valid])
                assert all(stored["numeric"][k] == v for k, v in expected.items())
                event = counts((alarm & valid).any(axis=1), (truth & valid).any(axis=1))
                assert all(stored["event"][k] == v for k, v in event.items())
                starts = np.flatnonzero((truth & valid).any(axis=1))
                hits = np.flatnonzero((alarm & truth & valid).any(axis=1))
                delay = int(hits[0] - starts[0]) if len(starts) and len(hits) else None
                assert stored["detection_delay_s"] == delay
                assert stored["scored_points"] == int(valid.sum())
                assert stored["unscorable_points"] == int(valid.size - valid.sum())
            index += 1
    assert index == 768 and all(len(report["rows"][name]) == index for name in names)
    for name in names:
        for key in ("tp", "fp", "fn", "tn"):
            assert report["aggregate"][name][key] == sum(row["numeric"][key] for row in report["rows"][name])
        a = report["aggregate"][name]
        assert a["recall"] == a["tp"] / (a["tp"] + a["fn"])
        assert a["false_positive_rate"] == a["fp"] / (a["fp"] + a["tn"])
    for reference in ("hgb", "facd"):
        blocks = []
        for seed in experiment["TEST"]:
            pair = []
            for name in ("conditional", reference):
                rows = [r for r in report["rows"][name] if r["seed"] == seed]
                pair.append([sum(r["numeric"][k] for r in rows) for k in ("tp", "fn")])
            blocks.append(pair)
        blocks = np.array(blocks)
        sample = np.random.default_rng(414).integers(0, len(blocks), (5000, len(blocks)))
        sums = blocks[sample].sum(axis=1)
        differences = sums[:, 0, 0] / sums[:, 0].sum(axis=1) - sums[:, 1, 0] / sums[:, 1].sum(axis=1)
        np.testing.assert_allclose(np.quantile(differences, [.025, .975]), report["paired"][reference]["ci95"])
    a, r = report["aggregate"], report["resources"]
    statistical = (a["conditional"]["recall"] > max(.8399375, a["hgb"]["recall"], a["facd"]["recall"])
                   and a["conditional"]["false_positive_rate"] <= experiment["ALPHA"]
                   and all(report["paired"][k]["ci95"][0] > 0 for k in ("hgb", "facd"))
                   and a["permuted"]["recall"] <= .05)
    resources = (r["p95_scenario_ms"] <= 10 and r["peak_bytes"] <= 2 * 1024**3
                 and r["elapsed_seconds"] <= 300 and max(r["host_before_percent"], r["host_after_percent"]) <= 20)
    assert report["statistical_passed"] == statistical and r["passed"] == resources
    assert report["accepted"] == (statistical and resources)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models-root", type=Path, required=True)
    parser.add_argument("report", type=Path)
    args = parser.parse_args()
    report = json.loads(args.report.read_text(encoding="utf-8"))
    with threadpool_limits(limits=1):
        check(args.models_root, report)
    print("Calibration, 768 cases, six arms, counts and paired intervals verified")


if __name__ == "__main__":
    main()
