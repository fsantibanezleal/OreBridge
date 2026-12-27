"""Evaluate frozen structured innovation evidence on disjoint synthetic groups."""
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
from sklearn.linear_model import LogisticRegression
from threadpoolctl import threadpool_limits
from pipeline.model.scenarios import generate
from pipeline.stages import structured_innovation as peer, conditional_state_filter as cs, facd_experiment as facd
from pipeline.stages.native_facd import NativeFACD
from pipeline.stages.peer_reconstruction import cases
from pipeline.stages.gcrc_experiment import _aggregate, _batch_innovations, _paired_recall, _peak_working_set_bytes, forecast_alarms
from evaluate_multiscale_scan import cutoff, load_models, row
from evaluate_conditional_confirmation import paired_fpr

FIT = tuple(range(1201000, 1201016))
CAL = tuple(range(1202000, 1202024))
TEST = tuple(range(1203000, 1203016))
STACK = tuple(range(1204000, 1204016))


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def run(root, library):
    groups = FIT + CAL + TEST + STACK + facd.FIT_SEEDS + facd.CALIBRATION_SEEDS + facd.TEST_SEEDS
    if len(set(groups)) != len(groups):
        raise ValueError("overlapping seed groups")
    started = time.perf_counter()
    rows = {name: [] for name in ("structured", "conditional", "facd", "hgb")}
    timings = []
    with threadpool_limits(limits=1):
        hgb, supervised, manifest = load_models(root)
        native = NativeFACD(supervised["estimators"], library)
        supported = np.array([m is not None for m in supervised["estimators"]])

        def evidence(case):
            values = facd.finite_history(np.where(case.valid, case.observed, np.nan))
            p = native.predict(facd.features(values, case.valid, supervised["center"], supervised["scale"]))
            valid = case.valid & supported[None, :]
            valid[:facd.WARMUP] = False
            return p, valid

        transition = peer.fit((case.observed, case.valid) for case in (generate(family="healthy", seed=seed) for seed in FIT))
        counts = cs.Counts(len(supported))
        for case in cases(FIT):
            p, valid = evidence(case)
            counts.add(p, valid, case.fault)
        model = counts.model()
        x, y = [], []
        for case in cases(STACK):
            p, valid = evidence(case)
            baseline = cs.score(model, p, valid)
            features = peer.features(transition, case.observed, valid, baseline)
            mask = valid.copy()
            mask[np.arange(len(mask)) % 4 != 0] = False
            x.append(features[mask])
            y.append(case.fault[mask])
        learner = LogisticRegression(C=1, max_iter=200, solver="lbfgs", random_state=414)
        learner.fit(np.concatenate(x), np.concatenate(y))
        if learner.n_iter_[0] >= 200:
            raise ValueError("logistic fit did not converge")
        del x, y
        coef, intercept = learner.coef_[0], learner.intercept_[0]
        pools = {name: [] for name in ("structured", "conditional")}
        for seed in CAL:
            case = generate(family="healthy", seed=seed)
            p, valid = evidence(case)
            baseline = cs.score(model, p, valid)
            combined = peer.score(transition, coef, intercept, case.observed, valid, baseline)
            for name, values in (("structured", combined), ("conditional", baseline)):
                pools[name].extend(values[valid].tolist())
        thresholds = {name: cutoff(values) for name, values in pools.items()}
        for seed in TEST:
            batch = list(cases([seed]))
            innovations = _batch_innovations(hgb, batch)
            for case, innovation in zip(batch, innovations, strict=True):
                tick = time.perf_counter()
                p, valid = evidence(case)
                baseline = cs.score(model, p, valid)
                combined = peer.score(transition, coef, intercept, case.observed, valid, baseline)
                timings.append((time.perf_counter() - tick) * 1000)
                mask = valid & np.isfinite(combined) & np.isfinite(baseline)
                alarms = {"structured": combined > thresholds["structured"], "conditional": baseline > thresholds["conditional"],
                          "facd": p > manifest["facd_calibration"]["threshold"], "hgb": forecast_alarms(innovation)}
                for name, alarm in alarms.items():
                    rows[name].append(row(case, alarm, mask))
    aggregate = {name: _aggregate(values) for name, values in rows.items()}
    paired = {name: _paired_recall(rows["structured"], rows[name]) for name in ("conditional", "facd", "hgb")}
    fpr = paired_fpr(rows["structured"], rows["conditional"])
    p95, peak, elapsed = float(np.quantile(timings, .95)), _peak_working_set_bytes(), time.perf_counter() - started
    statistical = (aggregate["structured"]["recall"] > max(.8399375, *(aggregate[k]["recall"] for k in paired))
                   and aggregate["structured"]["false_positive_rate"] <= .0159102
                   and all(v["ci95"][0] > 0 for v in paired.values()) and fpr["ci95"][1] <= .002)
    resources = peak is not None and peak <= 2 * 1024**3 and elapsed <= 300 and p95 <= 10
    return {"schema": "orebridge.structured-innovation/v1", "fit": FIT, "stack": STACK, "calibration": CAL, "test": TEST,
            "runner_sha256": sha(__file__), "model_sha256": sha(peer.__file__), "native_sha256": sha(library),
            "facd_sha256": manifest["facd_model_file_sha256"], "forecast_sha256": manifest["checkpoint_sha256"],
            "transition": {k: v.tolist() for k, v in transition.items()},
            "coefficients": coef.tolist(), "intercept": float(intercept), "thresholds": thresholds,
            "rows": rows, "aggregate": aggregate, "paired": paired, "fpr_comparison": fpr,
            "resources": {"p95_ms": p95, "peak_bytes": peak, "elapsed_seconds": elapsed, "passed": bool(resources)},
            "statistical_passed": bool(statistical), "accepted": bool(statistical and resources)}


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
