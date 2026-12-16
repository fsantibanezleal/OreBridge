"""Evaluate the preregistered seed-block risk calibration."""
# ruff: noqa: E402
import argparse
import hashlib
import json
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / 'data-pipeline'), str(ROOT / 'scripts')]
import numpy as np
from threadpoolctl import threadpool_limits
from pipeline.stages import cardinality_filter as cf, conditional_state_filter as cs, facd_experiment as facd
from pipeline.stages.gcrc_experiment import _aggregate, _batch_innovations, _paired_recall, _peak_working_set_bytes, forecast_alarms
from pipeline.stages.native_facd import NativeFACD
from pipeline.stages.peer_reconstruction import cases
from evaluate_conditional_confirmation import paired_fpr
from evaluate_multiscale_scan import load_models, row

FIT = tuple(range(161000, 161016))
CAL = tuple(range(292000, 292032))
TEST = tuple(range(333000, 333016))


def run(root, library):
    groups = (FIT, CAL, TEST, facd.FIT_SEEDS, facd.CALIBRATION_SEEDS, facd.TEST_SEEDS)
    if len(set().union(*groups)) != sum(map(len, groups)):
        raise ValueError('overlapping seeds')
    start = time.perf_counter()
    rows = {name: [] for name in ('cardinality', 'conditional', 'facd', 'hgb')}
    latency = []
    with threadpool_limits(limits=1):
        hgb, supervised, manifest = load_models(root)
        supported = np.array([m is not None for m in supervised['estimators']])
        native = NativeFACD(supervised['estimators'], library)

        def predict(case):
            values = facd.finite_history(np.where(case.valid, case.observed, np.nan))
            features = facd.features(values, case.valid, supervised['center'], supervised['scale'])
            return native.predict(features)

        counts = cf.Counts(len(supported))
        for case in cases(FIT):
            valid = case.valid & supported[None, :]
            valid[:facd.WARMUP] = False
            counts.add(predict(case), valid, case.fault)
        model = counts.model()
        block_thresholds = {name: [] for name in ('cardinality', 'conditional')}
        for seed in CAL:
            pools = {name: [[] for _ in supported] for name in block_thresholds}
            for case in cases([seed]):
                valid = case.valid & supported[None, :]
                baseline = cs.score(model, predict(case), valid)
                candidate = cf.correct(baseline, valid, model)
                valid[:facd.WARMUP] = False
                for name, values in (('cardinality', candidate), ('conditional', baseline)):
                    for c in np.flatnonzero(supported):
                        pools[name][c].extend(values[valid[:, c] & ~case.fault[:, c], c].tolist())
            for name, channels in pools.items():
                values = []
                for c, pool in enumerate(channels):
                    if supported[c] and len(pool) < 1000:
                        raise ValueError('insufficient block negatives')
                    values.append(float(np.quantile(pool, .9840898, method='higher')) if supported[c] else 1.)
                block_thresholds[name].append(values)
        thresholds = {name: np.max(values, axis=0) for name, values in block_thresholds.items()}
        for seed in TEST:
            batch = list(cases([seed]))
            innovations = _batch_innovations(hgb, batch)
            for case, innovation in zip(batch, innovations, strict=True):
                tick = time.perf_counter()
                probs = predict(case)
                valid = case.valid & supported[None, :]
                baseline = cs.score(model, probs, valid)
                candidate = cf.correct(baseline, valid, model)
                latency.append((time.perf_counter() - tick) * 1000)
                mask = valid & np.isfinite(candidate) & np.isfinite(baseline)
                mask[:facd.WARMUP] = False
                alarms = {'cardinality': candidate > thresholds['cardinality'],
                          'conditional': baseline > thresholds['conditional'],
                          'facd': probs > manifest['facd_calibration']['threshold'],
                          'hgb': forecast_alarms(innovation)}
                for name, alarm in alarms.items():
                    rows[name].append(row(case, alarm, mask))
    aggregate = {name: _aggregate(values) for name, values in rows.items()}
    paired = {name: _paired_recall(rows['cardinality'], rows[name]) for name in ('facd', 'hgb', 'conditional')}
    fpr = paired_fpr(rows['cardinality'], rows['conditional'])
    peak, elapsed, p95 = _peak_working_set_bytes(), time.perf_counter() - start, float(np.quantile(latency, .95))
    statistical = (aggregate['cardinality']['recall'] > max(.8399375, *(aggregate[n]['recall'] for n in paired))
                   and aggregate['cardinality']['false_positive_rate'] <= .0159102
                   and all(v['ci95'][0] > 0 for v in paired.values()) and fpr['ci95'][1] <= .002)
    resources = peak is not None and peak <= 2 * 1024**3 and elapsed <= 300 and p95 <= 10
    return {'schema': 'orebridge.block-risk-calibration/v1', 'fit_seeds': FIT, 'calibration_seeds': CAL,
            'test_seeds': TEST, 'block_thresholds': block_thresholds, 'thresholds': {k: v.tolist() for k, v in thresholds.items()},
            'rows': rows, 'aggregate': aggregate, 'paired': paired, 'fpr_comparison': fpr,
            'resources': {'p95_ms': p95, 'peak_bytes': peak, 'elapsed_seconds': elapsed, 'passed': bool(resources)},
            'runner_sha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
            'model_source_sha256': hashlib.sha256((ROOT / 'data-pipeline/pipeline/stages/cardinality_filter.py').read_bytes()).hexdigest(),
            'facd_sha256': manifest['facd_model_file_sha256'], 'forecast_sha256': manifest['checkpoint_sha256'],
            'native_sha256': hashlib.sha256(Path(library).read_bytes()).hexdigest(),
            'statistical_passed': bool(statistical), 'accepted': bool(statistical and resources)}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--models-root', type=Path, required=True)
    parser.add_argument('--native-library', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    result = run(args.models_root, args.native_library)
    with args.output.open('x', encoding='utf-8') as f:
        json.dump(result, f, separators=(',', ':'), allow_nan=False)
        f.write('\n')
    print(json.dumps({k: result[k] for k in ('aggregate', 'paired', 'fpr_comparison', 'resources', 'accepted')}))
