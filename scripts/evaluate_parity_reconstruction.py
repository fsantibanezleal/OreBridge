"""Evaluate the frozen causal parity reconstruction on fresh synthetic seeds."""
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
from pipeline.stages import parity_reconstruction as pr, facd_experiment as facd
from pipeline.stages.gcrc_experiment import _aggregate, _batch_innovations, _paired_recall, _peak_working_set_bytes, forecast_alarms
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
        model, control = pr.fit(), pr.fit(scramble=True)
        thresholds, counts = pr.calibrate(model)
        control_thresholds, control_counts = pr.calibrate(control)
        supported = np.array([m is not None for m in baseline["estimators"]])
        rows = {k: [] for k in ("parity", "control", "facd", "hgb")}
        latency = []
        for seed in pr.TEST_SEEDS:
            cases = list(pr.cases([seed]))
            forecasts = _batch_innovations(hgb, cases)
            for case, innovation in zip(cases, forecasts, strict=True):
                t = time.perf_counter()
                scores = pr.score(model, case)
                latency.append((time.perf_counter() - t) * 1000)
                permuted = pr.score(control, case)
                mask = case.valid & np.isfinite(scores) & np.isfinite(permuted) & supported[None, :]
                alarms = {"parity": scores > thresholds, "control": permuted > control_thresholds,
                          "facd": facd.score(baseline, case)[0] > manifest["facd_calibration"]["threshold"],
                          "hgb": forecast_alarms(innovation)}
                for name, alarm in alarms.items():
                    rows[name].append(row(case, alarm, mask))
    elapsed = time.perf_counter() - started
    after = psutil.cpu_percent(interval=1)
    aggregate = {name: _aggregate(values) for name, values in rows.items()}
    paired = {name: _paired_recall(rows["parity"], rows[name]) for name in ("facd", "hgb")}
    p95, peak = float(np.quantile(latency, .95)), _peak_working_set_bytes()
    statistical = (aggregate["parity"]["recall"] > max(.8399375, aggregate["facd"]["recall"], aggregate["hgb"]["recall"])
                   and aggregate["parity"]["false_positive_rate"] <= pr.ALPHA
                   and aggregate["control"]["recall"] <= .05
                   and all(v["ci95"][0] > 0 for v in paired.values()))
    resources = p95 <= 10 and peak <= 2 * 1024**3 and elapsed <= 300 and max(before, after) <= 20
    return {"schema": "orebridge.parity-reconstruction/v1", "provenance": "authored synthetic only",
            "source_sha256": digest(ROOT / "data-pipeline/pipeline/stages/parity_reconstruction.py"),
            "runner_sha256": digest(__file__), "forecast_sha256": manifest["checkpoint_sha256"],
            "facd_sha256": manifest["facd_model_file_sha256"],
            "fit_seeds": list(pr.FIT_SEEDS), "calibration_seeds": list(pr.CALIBRATION_SEEDS),
            "test_seeds": list(pr.TEST_SEEDS), "severities": list(pr.SEVERITIES),
            "thresholds": thresholds.tolist(), "control_thresholds": control_thresholds.tolist(),
            "calibration_counts": counts, "control_calibration_counts": control_counts,
            "rows": rows, "aggregate": aggregate, "paired": paired,
            "resources": {"p95_ms": p95, "peak_bytes": peak, "elapsed_seconds": elapsed,
                          "host_before": before, "host_after": after, "passed": bool(resources)},
            "statistical_passed": bool(statistical), "accepted": bool(statistical and resources)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--models-root", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = run(args.models_root)
    args.output.write_text(json.dumps(result, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf8")
    print(json.dumps({k: result[k] for k in ("aggregate", "paired", "resources", "accepted")}))
