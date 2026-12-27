"""Run the frozen causal transition experiment on disjoint synthetic blocks."""
# ruff: noqa: E402
import argparse
import hashlib
import json
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "data-pipeline"), str(ROOT / "scripts")]
import numpy as np
from threadpoolctl import threadpool_limits
from pipeline.stages import discriminative_transition as dt, conditional_state_filter as cs, facd_experiment as facd
from pipeline.stages.native_facd import NativeFACD
from pipeline.stages.peer_reconstruction import cases
from pipeline.stages.gcrc_experiment import _aggregate, _batch_innovations, _paired_recall, _peak_working_set_bytes, forecast_alarms
from evaluate_multiscale_scan import cutoff, load_models, row
from evaluate_conditional_confirmation import paired_fpr

FIT = tuple(range(901000, 901016))
CAL = tuple(range(902000, 902024))
TEST = tuple(range(903000, 903016))


def run(root, library):
    if len(set(FIT + CAL + TEST + facd.FIT_SEEDS + facd.CALIBRATION_SEEDS + facd.TEST_SEEDS)) != (
            len(FIT + CAL + TEST + facd.FIT_SEEDS + facd.CALIBRATION_SEEDS + facd.TEST_SEEDS)):
        raise ValueError("overlapping seed blocks")
    start = time.perf_counter()
    rows = {name: [] for name in ("transition", "conditional", "facd", "hgb")}
    latency = []
    with threadpool_limits(limits=1):
        hgb, supervised, manifest = load_models(root)
        supported = np.array([m is not None for m in supervised["estimators"]])
        native = NativeFACD(supervised["estimators"], library)

        def evidence(case):
            values = facd.finite_history(np.where(case.valid, case.observed, np.nan))
            features = facd.features(values, case.valid, supervised["center"], supervised["scale"])
            probabilities = native.predict(features)
            valid = case.valid & supported[None, :]
            valid[:facd.WARMUP] = False
            return probabilities, valid

        counts = cs.Counts(len(supported))

        def training():
            for case in cases(FIT):
                p, valid = evidence(case)
                counts.add(p, valid, case.fault)
                yield p, valid, case.fault

        model = dt.fit(training(), supported)
        conditional = counts.model()
        pools = {name: [[] for _ in supported] for name in ("transition", "conditional")}
        for case in cases(CAL):
            p, valid = evidence(case)
            for name, values in (("transition", dt.score(model, p, valid)), ("conditional", cs.score(conditional, p, valid))):
                for c in np.flatnonzero(supported):
                    pools[name][c].extend(values[valid[:, c] & ~case.fault[:, c], c].tolist())
        thresholds = {name: [cutoff(pool) if supported[c] else 1. for c, pool in enumerate(channels)]
                      for name, channels in pools.items()}
        for seed in TEST:
            batch = list(cases([seed]))
            innovations = _batch_innovations(hgb, batch)
            for case, innovation in zip(batch, innovations, strict=True):
                tick = time.perf_counter()
                p, valid = evidence(case)
                candidate = dt.score(model, p, valid)
                latency.append((time.perf_counter() - tick) * 1000)
                baseline = cs.score(conditional, p, valid)
                mask = valid & np.isfinite(candidate) & np.isfinite(baseline)
                alarms = {"transition": candidate > thresholds["transition"],
                          "conditional": baseline > thresholds["conditional"],
                          "facd": p > manifest["facd_calibration"]["threshold"], "hgb": forecast_alarms(innovation)}
                for name, alarm in alarms.items():
                    rows[name].append(row(case, alarm, mask))
    aggregate = {name: _aggregate(values) for name, values in rows.items()}
    paired = {name: _paired_recall(rows["transition"], rows[name]) for name in ("facd", "hgb", "conditional")}
    fpr = paired_fpr(rows["transition"], rows["conditional"])
    peak, elapsed, p95 = _peak_working_set_bytes(), time.perf_counter() - start, float(np.quantile(latency, .95))
    statistical = (aggregate["transition"]["recall"] > max(.8399375, *(aggregate[n]["recall"] for n in paired))
                   and aggregate["transition"]["false_positive_rate"] <= .0159102
                   and all(v["ci95"][0] > 0 for v in paired.values()) and fpr["ci95"][1] <= .002)
    resources = peak is not None and peak <= 2 * 1024**3 and elapsed <= 300 and p95 <= 10

    def sha(path):
        return hashlib.sha256(Path(path).read_bytes()).hexdigest()

    return {"schema": "orebridge.discriminative-transition/v1", "fit_seeds": FIT, "calibration_seeds": CAL,
            "test_seeds": TEST, "thresholds": thresholds, "rows": rows, "aggregate": aggregate, "paired": paired,
            "fpr_comparison": fpr, "resources": {"p95_ms": p95, "peak_bytes": peak, "elapsed_seconds": elapsed,
                                                   "passed": bool(resources)},
            "runner_sha256": sha(__file__), "model_sha256": sha(ROOT / "data-pipeline/pipeline/stages/discriminative_transition.py"),
            "facd_sha256": manifest["facd_model_file_sha256"], "forecast_sha256": manifest["checkpoint_sha256"],
            "native_sha256": sha(library), "statistical_passed": bool(statistical), "accepted": bool(statistical and resources)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--models-root", type=Path, required=True)
    parser.add_argument("--native-library", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = run(args.models_root, args.native_library)
    with args.output.open("x", encoding="utf-8", newline="\n") as out:
        json.dump(result, out, separators=(",", ":"), allow_nan=False)
        out.write("\n")
    print(json.dumps({k: result[k] for k in ("aggregate", "paired", "fpr_comparison", "resources", "accepted")}))
