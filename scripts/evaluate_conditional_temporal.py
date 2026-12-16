"""Evaluate the preregistered channel calibration on fresh synthetic seeds."""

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
from pipeline.model.scenarios import FAMILIES, generate  # noqa: E402
from pipeline.stages import cctf_experiment as cctf, facd_experiment as facd  # noqa: E402
from pipeline.stages.gcrc_experiment import _aggregate, _batch_innovations, _paired_recall, verify_checkpoint_manifest  # noqa: E402
from pipeline.stages.plant_evaluate import confusion  # noqa: E402
import joblib  # noqa: E402
import numpy as np  # noqa: E402

CALIBRATION = tuple(range(91000, 91032))
TEST = tuple(range(92000, 92016))
ALPHA = 0.0159102
WARMUP = 14
RESULTS = ROOT / "docs/research/results"


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def scenarios(seed):
    return [generate(family, seed, severity) for family, *_ in FAMILIES for severity in cctf.SEVERITIES]


def cutoff(values):
    values = np.asarray(values, dtype=float)
    if values.ndim != 1 or len(values) < 1000 or not np.isfinite(values).all():
        raise ValueError("at least 1000 finite negative calibration scores required")
    rank = min(len(values), math.ceil((len(values) + 1) * (1 - ALPHA))) - 1
    return float(np.partition(values, rank)[rank])


def load_models(models_root):
    mismatches = {name: (expected, importlib.metadata.version(name))
                  for name, expected in cctf.ENVIRONMENT_PINS.items()
                  if not cctf._matches_environment_pin(name, expected, importlib.metadata.version(name))}
    if mismatches:
        raise RuntimeError(f"pinned experiment environment required: {mismatches}")
    import torch
    torch.set_num_threads(1)
    manifest = json.loads((RESULTS / "orebridge-cctf-20261215.json").read_text(encoding="utf-8"))
    model_path = RESULTS / manifest["model_file"]
    facd_path = RESULTS / manifest["facd_model_file"]
    if sha(model_path) != manifest["model_file_sha256"] or sha(facd_path) != manifest["facd_model_file_sha256"]:
        raise ValueError("frozen model digest mismatch")
    verify_checkpoint_manifest(models_root, ROOT / "data/derived/benchmark.json", "forecast-model.joblib")
    saved = torch.load(model_path, map_location="cpu", weights_only=True)
    _, model_type = cctf._torch_model()

    def unpack(key, norm):
        model = model_type().eval()
        model.load_state_dict(saved[key])
        params = saved[norm]
        return {"model": model, **{name: params[name].numpy() for name in ("center", "scale", "supported")}}

    return (unpack("candidate", "candidate_normalization"),
            unpack("label_permutation_control", "label_permutation_normalization"),
            joblib.load(facd_path), joblib.load(Path(models_root) / "forecast-model.joblib"), manifest)


def calibrate(candidate, control):
    if set(CALIBRATION) & set(TEST) or (set(CALIBRATION) | set(TEST)) & (
        set(cctf.FIT_SEEDS) | set(cctf.CALIBRATION_SEEDS) | set(cctf.TEST_SEEDS)
        | set(facd.FIT_SEEDS) | set(facd.CALIBRATION_SEEDS) | set(facd.TEST_SEEDS)
    ):
        raise ValueError("seed leakage")
    supported = candidate["supported"] & control["supported"]
    pools = [[[] for _ in range(cctf.CHANNELS)] for _ in range(2)]
    for seed in CALIBRATION:
        for scenario in scenarios(seed):
            for index, bundle in enumerate((candidate, control)):
                scores, _, _ = cctf.score(bundle, scenario)
                admitted = scenario.valid & ~scenario.fault
                admitted[:WARMUP] = False
                for channel in np.flatnonzero(supported):
                    pools[index][channel].append(scores[admitted[:, channel], channel])
    thresholds, counts = [], []
    for pool in pools:
        merged = [np.concatenate(parts) if parts else np.empty(0) for parts in pool]
        thresholds.append(np.array([cutoff(v) if supported[i] else np.inf for i, v in enumerate(merged)]))
        counts.append([len(v) for v in merged])
    pooled = cutoff(np.concatenate([np.concatenate(pools[0][i]) for i in np.flatnonzero(supported)]))
    return thresholds, counts, pooled, supported


def row(scenario, alarms, supported):
    mask = scenario.valid.copy() & supported[None, :]
    mask[:WARMUP] = False
    truth = scenario.fault
    event_truth = (truth & mask).any(axis=1)
    event_alarm = (alarms & mask).any(axis=1)
    first = np.flatnonzero(event_truth)
    found = np.flatnonzero((alarms & truth & mask).any(axis=1))
    return {"family": scenario.family, "seed": scenario.seed, "severity": scenario.severity,
            "numeric": confusion(alarms[mask], truth[mask]), "event": confusion(event_alarm, event_truth),
            "detection_delay_s": int(found[0] - first[0]) if len(found) and len(first) else None,
            "scored_points": int(mask.sum()), "unscorable_points": int(mask.size - mask.sum())}


def run(models_root):
    import psutil
    from threadpoolctl import threadpool_limits

    host_before = psutil.cpu_percent(interval=1)
    started = time.perf_counter()
    with threadpool_limits(limits=1):
        candidate, control, facd_model, hgb, manifest = load_models(models_root)
        thresholds, counts, pooled, supported = calibrate(candidate, control)
        rows = {name: [] for name in ("conditional", "permuted", "pooled", "original", "facd", "hgb")}
        latency = []
        for seed in TEST:
            cases = scenarios(seed)
            forecasts = _batch_innovations(hgb, cases)
            for scenario, forecast in zip(cases, forecasts, strict=True):
                scores, elapsed, _ = cctf.score(candidate, scenario)
                latency.append(elapsed)
                perm, _, _ = cctf.score(control, scenario)
                facd_scores, _ = facd.score(facd_model, scenario)
                alarms = {
                    "conditional": scores > thresholds[0], "permuted": perm > thresholds[1],
                    "pooled": scores > pooled, "original": scores > manifest["protocol"]["threshold"],
                    "facd": facd_scores > manifest["facd_calibration"]["threshold"], "hgb": np.abs(forecast) > 1,
                }
                for name, prediction in alarms.items():
                    rows[name].append(row(scenario, prediction, supported))
    elapsed = time.perf_counter() - started
    host_after = psutil.cpu_percent(interval=1)
    aggregate = {name: _aggregate(records) for name, records in rows.items()}
    paired = {name: _paired_recall(rows["conditional"], rows[name]) for name in ("hgb", "facd")}
    p95 = float(np.quantile(latency, .95))
    memory = cctf._peak_working_set_bytes()
    statistical = (aggregate["conditional"]["recall"] > max(.8399375, aggregate["hgb"]["recall"], aggregate["facd"]["recall"])
                   and aggregate["conditional"]["false_positive_rate"] <= ALPHA
                   and all(p["ci95"][0] > 0 for p in paired.values())
                   and aggregate["permuted"]["recall"] <= .05)
    resources = p95 <= 10 and memory <= 2 * 1024**3 and elapsed <= 300 and max(host_before, host_after) <= 20
    return {"schema": "orebridge.conditional-temporal/v1", "classification": "authored synthetic research only",
            "calibration_seeds": list(CALIBRATION), "test_seeds": list(TEST), "alpha": ALPHA,
            "thresholds": [[float(v) if np.isfinite(v) else None for v in t] for t in thresholds],
            "negative_counts": counts, "pooled_threshold": pooled, "supported": supported.tolist(),
            "model_sha256": manifest["model_file_sha256"], "facd_sha256": manifest["facd_model_file_sha256"],
            "hgb_sha256": manifest["checkpoint_sha256"], "source_sha256": sha(__file__),
            "aggregate": aggregate, "rows": rows, "paired": paired,
            "resources": {"p95_scenario_ms": p95, "peak_bytes": memory, "elapsed_seconds": elapsed,
                          "host_before_percent": host_before, "host_after_percent": host_after, "passed": resources},
            "statistical_passed": statistical, "accepted": bool(statistical and resources)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models-root", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = run(args.models_root)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
    print(json.dumps({k: result[k] for k in ("aggregate", "paired", "resources", "statistical_passed", "accepted")}))


if __name__ == "__main__":
    main()
