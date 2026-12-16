"""Evaluate the frozen multiscale graph scan on disjoint synthetic seeds."""
# ruff: noqa: E402
import argparse
import hashlib
import importlib.metadata
import json
import math
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "data-pipeline"))
from pipeline.model.scenarios import FAMILIES, generate
from pipeline.stages import multiscale_scan as ms, facd_experiment as facd
from pipeline.stages.gcrc_experiment import (
    _batch_innovations, _aggregate, _paired_recall, factor_graph, fit_graph_model,
    verify_checkpoint_manifest, forecast_alarms, signed_innovations, _peak_working_set_bytes,
)
from pipeline.stages.plant_evaluate import confusion
import joblib
import numpy as np

ALPHA = 0.0159102
RESULTS = ROOT / "docs/research/results"


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def load_models(root):
    pins = {"numpy": "2.2.6", "scipy": "1.18.1", "scikit-learn": "1.9.1", "joblib": "1.6.0", "psutil": "7.2.2"}
    for name, version in pins.items():
        if importlib.metadata.version(name) != version:
            raise ValueError(f"required {name}=={version}")
    manifest = json.loads((RESULTS / "orebridge-cctf-20261215.json").read_text(encoding="utf-8"))
    path = RESULTS / manifest["facd_model_file"]
    if sha(path) != manifest["facd_model_file_sha256"]:
        raise ValueError("FACD digest mismatch")
    verify_checkpoint_manifest(root, ROOT / "data/derived/benchmark.json", "forecast-model.joblib")
    return joblib.load(Path(root) / "forecast-model.joblib"), joblib.load(path), manifest


def cutoff(values):
    x = np.asarray(values, dtype=float)
    if x.ndim != 1 or len(x) < 1000 or not np.isfinite(x).all():
        raise ValueError("insufficient finite healthy calibration")
    k = min(len(x), math.ceil((len(x) + 1) * (1 - ALPHA))) - 1
    return float(np.partition(x, k)[k])


def row(case, alarm, mask):
    truth = case.fault
    events = (truth & mask).any(axis=1)
    first = np.flatnonzero(events)
    hits = np.flatnonzero((alarm & truth & mask).any(axis=1))
    return {"family": case.family, "seed": case.seed, "severity": case.severity,
            "numeric": confusion(alarm[mask], truth[mask]),
            "event": confusion((alarm & mask).any(axis=1), events),
            "detection_delay_s": int(hits[0] - first[0]) if len(first) and len(hits) else None,
            "scored_points": int(mask.sum()), "unscorable_points": int(mask.size - mask.sum())}


def run(root):
    import psutil
    from threadpoolctl import threadpool_limits
    before = psutil.cpu_percent(interval=1)
    started = time.perf_counter()
    assert len(set(ms.FIT_SEEDS + ms.CALIBRATION_SEEDS + ms.TEST_SEEDS)) == (
        len(ms.FIT_SEEDS) + len(ms.CALIBRATION_SEEDS) + len(ms.TEST_SEEDS))
    with threadpool_limits(limits=1):
        hgb, supervised, manifest = load_models(root)
        graph = fit_graph_model(hgb, factor_graph(), seeds=ms.FIT_SEEDS)
        variants = {"scan": (ms.WINDOWS, True), "identity": (ms.WINDOWS, False), "single": ((1,), True)}
        pools = {name: [[] for _ in range(facd.CHANNELS)] for name in variants}
        healthy = [generate(family="healthy", seed=s) for s in ms.CALIBRATION_SEEDS]
        for case, innovations in zip(healthy, _batch_innovations(hgb, healthy), strict=True):
            for name, (windows, conditional) in variants.items():
                scores = ms.scan(graph, innovations, case.valid, windows, conditional)
                for channel in range(facd.CHANNELS):
                    valid = case.valid[:, channel] & np.isfinite(scores[:, channel])
                    pools[name][channel].extend(scores[valid, channel].tolist())
        thresholds = {name: np.array([cutoff(v) for v in pool]) for name, pool in pools.items()}
        supported = np.array([m is not None for m in supervised["estimators"]])
        rows = {name: [] for name in (*variants, "facd", "hgb")}
        latency = []
        for seed in ms.TEST_SEEDS:
            cases = [generate(f, seed, s) for f, *_ in FAMILIES for s in facd.SEVERITIES]
            forecasts = _batch_innovations(hgb, cases)
            for case, innovations in zip(cases, forecasts, strict=True):
                scores = {name: ms.scan(graph, innovations, case.valid, w, c)
                          for name, (w, c) in variants.items()}
                mask = case.valid & supported[None, :] & np.isfinite(scores["scan"])
                for value in scores.values():
                    mask &= np.isfinite(value)
                alarms = {name: value > thresholds[name] for name, value in scores.items()}
                alarms["hgb"] = forecast_alarms(innovations)
                alarms["facd"] = facd.score(supervised, case)[0] > manifest["facd_calibration"]["threshold"]
                for name, alarm in alarms.items():
                    rows[name].append(row(case, alarm, mask))
                if len(latency) < 32:
                    t = time.perf_counter()
                    x = signed_innovations(hgb, __import__("pipeline.stages.plant_evaluate", fromlist=["finite_history"]).finite_history(
                        np.where(case.valid, case.observed, np.nan)))
                    ms.scan(graph, x, case.valid)
                    latency.append((time.perf_counter() - t) * 1000)
    elapsed = time.perf_counter() - started
    after = psutil.cpu_percent(interval=1)
    aggregate = {name: _aggregate(r) for name, r in rows.items()}
    paired = {name: _paired_recall(rows["scan"], rows[name]) for name in ("hgb", "facd")}
    p95 = float(np.quantile(latency, .95))
    peak = _peak_working_set_bytes()
    statistical = (aggregate["scan"]["recall"] > max(.8399375, aggregate["hgb"]["recall"], aggregate["facd"]["recall"])
                   and aggregate["scan"]["false_positive_rate"] <= ALPHA
                   and all(v["ci95"][0] > 0 for v in paired.values()))
    resources = p95 <= 10 and peak <= 2 * 1024**3 and elapsed <= 300 and max(before, after) <= 20
    return {"schema": "orebridge.multiscale-scan/v1", "source_sha256": sha(__file__),
            "algorithm_sha256": sha(ROOT / "data-pipeline/pipeline/stages/multiscale_scan.py"),
            "forecast_sha256": manifest["checkpoint_sha256"], "facd_sha256": manifest["facd_model_file_sha256"],
            "fit_seeds": list(ms.FIT_SEEDS), "calibration_seeds": list(ms.CALIBRATION_SEEDS),
            "test_seeds": list(ms.TEST_SEEDS), "thresholds": {k: v.tolist() for k, v in thresholds.items()},
            "calibration_counts": {k: [len(v) for v in p] for k, p in pools.items()},
            "supported": supported.tolist(), "rows": rows, "aggregate": aggregate, "paired": paired,
            "resources": {"p95_ms": p95, "peak_bytes": peak, "elapsed_seconds": elapsed,
                          "host_before": before, "host_after": after, "passed": resources},
            "statistical_passed": statistical, "accepted": bool(statistical and resources)}


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--models-root", type=Path, required=True)
    p.add_argument("--output", type=Path, required=True)
    args = p.parse_args()
    report = run(args.models_root)
    args.output.write_text(json.dumps(report, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
    print(json.dumps({k: report[k] for k in ("aggregate", "paired", "resources", "accepted")}))
