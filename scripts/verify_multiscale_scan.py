"""Independent sliding-window oracle and count audit for the frozen scan."""
import argparse
import json
import math
from pathlib import Path
import runpy
import numpy as np
from threadpoolctl import threadpool_limits

ROOT = Path(__file__).resolve().parents[1]
e = runpy.run_path(str(ROOT / "scripts/evaluate_multiscale_scan.py"))
ms = e["ms"]


def oracle(graph, innovations, valid, widths, conditional):
    x = np.where(valid, innovations, np.nan)
    residual = np.full_like(x, np.nan)
    for i, neighbors in enumerate(graph["neighbors"]):
        intercept, coef = graph["models"][i]
        admitted = np.isfinite(x[:, i]) & np.isfinite(x[:, neighbors]).all(axis=1)
        if len(neighbors):
            prediction = np.sum(x[:, neighbors] * coef[None, :], axis=1) + intercept
            residual[admitted, i] = ((x[:, i] - prediction) / graph["residual_scale"][i])[admitted]
        else:
            residual[admitted, i] = x[admitted, i]
    out = np.full_like(x, np.nan)
    for branch in ((x, residual) if conditional else (x,)):
        for width in widths:
            windows = np.lib.stride_tricks.sliding_window_view(branch, width, axis=0)
            good = np.isfinite(windows).all(axis=2)
            score = np.where(good, np.abs(np.nan_to_num(windows).sum(axis=2)) / math.sqrt(width), np.nan)
            out[width - 1:] = np.fmax(out[width - 1:], score)
    out[:ms.WARMUP] = np.nan
    return out


def counts(p, t):
    return {"tp": int((p & t).sum()), "fp": int((p & ~t).sum()),
            "fn": int((~p & t).sum()), "tn": int((~p & ~t).sum())}


def verify(root, r):
    assert r["source_sha256"] == e["sha"](ROOT / "scripts/evaluate_multiscale_scan.py")
    assert r["algorithm_sha256"] == e["sha"](ROOT / "data-pipeline/pipeline/stages/multiscale_scan.py")
    assert r["fit_seeds"] == list(ms.FIT_SEEDS) and r["calibration_seeds"] == list(ms.CALIBRATION_SEEDS)
    assert r["test_seeds"] == list(ms.TEST_SEEDS)
    hgb, facd, manifest = e["load_models"](root)
    assert r["forecast_sha256"] == manifest["checkpoint_sha256"]
    assert r["facd_sha256"] == manifest["facd_model_file_sha256"]
    graph = e["fit_graph_model"](hgb, e["factor_graph"](), seeds=ms.FIT_SEEDS)
    variants = {"scan": (ms.WINDOWS, True), "identity": (ms.WINDOWS, False), "single": ((1,), True)}
    pools = {name: [[] for _ in graph["neighbors"]] for name in variants}
    healthy = [e["generate"](family="healthy", seed=s) for s in ms.CALIBRATION_SEEDS]
    for case, x in zip(healthy, e["_batch_innovations"](hgb, healthy), strict=True):
        for name, (widths, conditional) in variants.items():
            scores = oracle(graph, x, case.valid, widths, conditional)
            for i in range(scores.shape[1]):
                pools[name][i].extend(scores[np.isfinite(scores[:, i]), i].tolist())
    for name, channels in pools.items():
        for i, values in enumerate(channels):
            ordered = sorted(values)
            k = min(len(ordered), math.ceil((len(ordered) + 1) * (1 - e["ALPHA"]))) - 1
            assert len(ordered) == r["calibration_counts"][name][i]
            assert abs(ordered[k] - r["thresholds"][name][i]) < 1e-8
    supported = np.array([m is not None for m in facd["estimators"]])
    assert supported.tolist() == r["supported"]
    index = 0
    for seed in ms.TEST_SEEDS:
        cases = [e["generate"](f, seed, s) for f, *_ in e["FAMILIES"] for s in e["facd"].SEVERITIES]
        for case, x in zip(cases, e["_batch_innovations"](hgb, cases), strict=True):
            scores = {n: oracle(graph, x, case.valid, w, c) for n, (w, c) in variants.items()}
            mask = case.valid & supported[None, :]
            for v in scores.values():
                mask &= np.isfinite(v)
            alarms = {n: v > np.array(r["thresholds"][n]) for n, v in scores.items()}
            alarms["hgb"] = np.isfinite(x) & (np.abs(x) > 1)
            alarms["facd"] = e["facd"].score(facd, case)[0] > manifest["facd_calibration"]["threshold"]
            for name, alarm in alarms.items():
                row = r["rows"][name][index]
                assert (row["family"], row["seed"], row["severity"]) == (case.family, seed, case.severity)
                assert all(row["numeric"][k] == v for k, v in counts(alarm[mask], case.fault[mask]).items())
                assert all(row["event"][k] == v for k, v in counts((alarm & mask).any(axis=1), (case.fault & mask).any(axis=1)).items())
                starts = np.flatnonzero((case.fault & mask).any(axis=1))
                hits = np.flatnonzero((alarm & case.fault & mask).any(axis=1))
                assert row["detection_delay_s"] == (int(hits[0] - starts[0]) if len(starts) and len(hits) else None)
                assert row["scored_points"] == int(mask.sum())
                assert row["unscorable_points"] == int(mask.size - mask.sum())
            index += 1
    assert index == 768 and all(len(rows) == index for rows in r["rows"].values())
    for name, rows in r["rows"].items():
        for k in ("tp", "fp", "fn", "tn"):
            assert r["aggregate"][name][k] == sum(row["numeric"][k] for row in rows)
            assert r["aggregate"][name]["event_counts"][k] == sum(row["event"][k] for row in rows)
    for ref in ("hgb", "facd"):
        blocks = []
        for seed in ms.TEST_SEEDS:
            blocks.append([[sum(row["numeric"][k] for row in r["rows"][name] if row["seed"] == seed)
                            for k in ("tp", "fn")] for name in ("scan", ref)])
        blocks = np.array(blocks)
        draws = np.random.default_rng(414).integers(0, len(blocks), (5000, len(blocks)))
        sums = blocks[draws].sum(axis=1)
        delta = sums[:, 0, 0] / sums[:, 0].sum(axis=1) - sums[:, 1, 0] / sums[:, 1].sum(axis=1)
        np.testing.assert_allclose(np.quantile(delta, [.025, .975]), r["paired"][ref]["ci95"])
    a, p = r["aggregate"], r["resources"]
    statistical = (a["scan"]["recall"] > max(.8399375, a["hgb"]["recall"], a["facd"]["recall"])
                   and a["scan"]["false_positive_rate"] <= e["ALPHA"]
                   and all(r["paired"][k]["ci95"][0] > 0 for k in ("hgb", "facd")))
    resources = (p["p95_ms"] <= 10 and p["peak_bytes"] <= 2 * 1024**3 and p["elapsed_seconds"] <= 300
                 and max(p["host_before"], p["host_after"]) <= 20)
    assert r["statistical_passed"] == statistical and p["passed"] == resources
    assert r["accepted"] == (statistical and resources)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--models-root", type=Path, required=True)
    parser.add_argument("report", type=Path)
    args = parser.parse_args()
    with threadpool_limits(limits=1):
        verify(args.models_root, json.loads(args.report.read_text(encoding="utf-8")))
    print("Verified independent scan windows, 768 cases, five arms and paired intervals")
