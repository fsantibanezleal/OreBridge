"""Evaluate the preregistered bounded Bayesian change experiment."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "data-pipeline"), str(ROOT / "scripts")]
from pipeline.stages import bayesian_change as bc, facd_experiment as facd, peer_reconstruction as peer  # noqa: E402
from pipeline.stages.gcrc_experiment import (  # noqa: E402
    _aggregate, _batch_innovations, _paired_recall, _peak_working_set_bytes, forecast_alarms,
)
from evaluate_multiscale_scan import load_models, row  # noqa: E402
import numpy as np  # noqa: E402
import psutil  # noqa: E402
from threadpoolctl import threadpool_limits  # noqa: E402


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def by_seed(rows):
    return [{"seed": seed, **{k: sum(r["numeric"][k] for r in rows if r["seed"] == seed)
                             for k in ("tp", "fp", "fn", "tn")}}
            for seed in bc.TEST_SEEDS]


def run(root):
    assert len(set(bc.FIT_SEEDS + bc.CALIBRATION_SEEDS + bc.TEST_SEEDS)) == 80
    before = psutil.cpu_percent(interval=1)
    start = time.perf_counter()
    with threadpool_limits(limits=1):
        hgb, baseline, manifest = load_models(root)
        model, control = bc.fit(), bc.fit(shift=31)
        thresholds, counts = bc.calibrate(model)
        control_thresholds, control_counts = bc.calibrate(control)
        supported = np.array([m is not None for m in baseline["estimators"]])
        rows = {k: [] for k in ("candidate", "control", "facd", "hgb")}
        latency = []
        for seed in bc.TEST_SEEDS:
            cases = list(peer.cases([seed]))
            forecasts = _batch_innovations(hgb, cases)
            for case, innovation in zip(cases, forecasts, strict=True):
                t = time.perf_counter()
                scores = bc.score(model, case)
                latency.append((time.perf_counter() - t) * 1000)
                shifted = bc.score(control, case)
                mask = case.valid & np.isfinite(scores) & np.isfinite(shifted) & supported[None, :]
                alarms = {"candidate": scores > thresholds, "control": shifted > control_thresholds,
                          "facd": facd.score(baseline, case)[0] > manifest["facd_calibration"]["threshold"],
                          "hgb": forecast_alarms(innovation)}
                for name, alarm in alarms.items():
                    rows[name].append(row(case, alarm, mask))
    elapsed = time.perf_counter() - start
    after = psutil.cpu_percent(interval=1)
    aggregate = {k: _aggregate(v) for k, v in rows.items()}
    paired = {k: _paired_recall(rows["candidate"], rows[k]) for k in ("facd", "hgb")}
    p95, peak = float(np.quantile(latency, .95)), _peak_working_set_bytes()
    statistical = (aggregate["candidate"]["recall"] > max(.8399375, aggregate["facd"]["recall"], aggregate["hgb"]["recall"])
                   and aggregate["candidate"]["false_positive_rate"] <= peer.ALPHA
                   and aggregate["control"]["recall"] <= .05
                   and all(v["ci95"][0] > 0 for v in paired.values()))
    resources = peak is not None and p95 <= 10 and peak <= 2 * 1024**3 and elapsed <= 300 and max(before, after) <= 20
    def finite(values):
        return [float(v) if np.isfinite(v) else None for v in values]
    return {"schema": "orebridge.bayesian-change/v1", "classification": "authored synthetic only",
            "source_sha256": digest(ROOT / "data-pipeline/pipeline/stages/bayesian_change.py"),
            "runner_sha256": digest(__file__), "forecast_sha256": manifest["checkpoint_sha256"],
            "facd_sha256": manifest["facd_model_file_sha256"],
            "fit_seeds": list(bc.FIT_SEEDS), "calibration_seeds": list(bc.CALIBRATION_SEEDS),
            "test_seeds": list(bc.TEST_SEEDS), "thresholds": finite(thresholds),
            "control_thresholds": finite(control_thresholds), "calibration_counts": counts,
            "control_calibration_counts": control_counts, "seed_counts": {k: by_seed(v) for k, v in rows.items()},
            "aggregate": aggregate, "paired": paired,
            "resources": {"p95_ms": p95, "peak_bytes": peak, "elapsed_seconds": elapsed,
                          "host_before": before, "host_after": after, "passed": bool(resources)},
            "statistical_passed": bool(statistical), "accepted": bool(statistical and resources)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--models-root", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    report = run(args.models_root)
    args.output.write_text(json.dumps(report, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
    print(json.dumps({k: report[k] for k in ("aggregate", "paired", "resources", "accepted")}))
