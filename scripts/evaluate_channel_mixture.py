"""Evaluate the preregistered causal channel mixture on disjoint synthetic seeds."""
# ruff: noqa: E402
import argparse
import hashlib
import json
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "data-pipeline"))
sys.path.insert(0, str(ROOT / "scripts"))
from pipeline.stages import channel_mixture as cm, facd_experiment as facd
from pipeline.stages.gcrc_experiment import (
    _aggregate, _batch_innovations, _paired_recall, _peak_working_set_bytes, forecast_alarms,
)
from evaluate_multiscale_scan import load_models, row
import numpy as np
import psutil
from threadpoolctl import threadpool_limits


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def run(root):
    before = psutil.cpu_percent(interval=1)
    started = time.perf_counter()
    with threadpool_limits(limits=1):
        hgb, baseline, manifest = load_models(root)
        bundle = cm.fit()
        control = cm.fit(permute=True)
        thresholds, counts = cm.calibrate(bundle)
        control_thresholds, control_counts = cm.calibrate(control)
        supported = np.array([m is not None for m in baseline["estimators"]])
        rows = {k: [] for k in ("mixture", "control", "facd", "hgb")}
        latency = []
        for seed in cm.TEST_SEEDS:
            cases = list(cm.cases([seed]))
            forecasts = _batch_innovations(hgb, cases)
            for case, innovation in zip(cases, forecasts, strict=True):
                t = time.perf_counter()
                scores = cm.score(bundle, case)
                latency.append((time.perf_counter() - t) * 1000)
                permuted = cm.score(control, case)
                mask = case.valid & np.isfinite(scores) & np.isfinite(permuted) & supported[None, :]
                alarms = {
                    "mixture": scores > thresholds,
                    "control": permuted > control_thresholds,
                    "facd": facd.score(baseline, case)[0] > manifest["facd_calibration"]["threshold"],
                    "hgb": forecast_alarms(innovation),
                }
                for name, alarm in alarms.items():
                    rows[name].append(row(case, alarm, mask))
    elapsed = time.perf_counter() - started
    after = psutil.cpu_percent(interval=1)
    aggregate = {name: _aggregate(values) for name, values in rows.items()}
    paired = {name: _paired_recall(rows["mixture"], rows[name]) for name in ("facd", "hgb")}
    p95 = float(np.quantile(latency, .95))
    peak = _peak_working_set_bytes()
    converged = bool(np.asarray(bundle["convergence"]).all() and np.asarray(control["convergence"]).all())
    statistical = (aggregate["mixture"]["recall"] > max(.8399375, aggregate["facd"]["recall"], aggregate["hgb"]["recall"])
                   and aggregate["mixture"]["false_positive_rate"] <= cm.ALPHA
                   and aggregate["control"]["recall"] <= .05
                   and all(v["ci95"][0] > 0 for v in paired.values()))
    resources = p95 <= 10 and peak <= 2 * 1024**3 and elapsed <= 300 and max(before, after) <= 20
    return {
        "schema": "orebridge.channel-mixture/v1", "provenance": "authored synthetic only",
        "source_sha256": digest(ROOT / "data-pipeline/pipeline/stages/channel_mixture.py"),
        "runner_sha256": digest(__file__), "forecast_sha256": manifest["checkpoint_sha256"],
        "facd_sha256": manifest["facd_model_file_sha256"],
        "fit_seeds": list(cm.FIT_SEEDS), "calibration_seeds": list(cm.CALIBRATION_SEEDS),
        "test_seeds": list(cm.TEST_SEEDS), "severities": list(cm.SEVERITIES),
        "thresholds": thresholds.tolist(), "control_thresholds": control_thresholds.tolist(),
        "calibration_counts": counts, "control_calibration_counts": control_counts,
        "training_counts": bundle["counts"], "convergence": bundle["convergence"],
        "control_convergence": control["convergence"], "rows": rows, "aggregate": aggregate,
        "paired": paired, "resources": {"p95_ms": p95, "peak_bytes": peak,
        "elapsed_seconds": elapsed, "host_before": before, "host_after": after, "passed": bool(resources)},
        "statistical_passed": bool(statistical), "accepted": bool(statistical and resources and converged),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--models-root", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = run(args.models_root)
    args.output.write_text(json.dumps(result, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf8")
    print(json.dumps({k: result[k] for k in ("aggregate", "paired", "resources", "accepted")}))
