"""Evaluate the preregistered independently validated risk calibration."""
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
from scipy.special import expit, logit
from threadpoolctl import threadpool_limits
from pipeline.stages import cardinality_filter as cf, conditional_state_filter as cs, facd_experiment as facd
from pipeline.stages.gcrc_experiment import _aggregate, _batch_innovations, _paired_recall, _peak_working_set_bytes, forecast_alarms
from pipeline.stages.native_facd import NativeFACD
from pipeline.stages.peer_reconstruction import cases
from evaluate_conditional_confirmation import paired_fpr
from evaluate_multiscale_scan import cutoff, load_models, row

FIT = tuple(range(161000, 161016))
CAL = tuple(range(352000, 352024))
RISK = tuple(range(362000, 362024))
TEST = tuple(range(372000, 372016))


OFFSETS = np.array([0., .125, .25, .5, 1., 2., 4.])


def offset_thresholds(base):
    base = np.asarray(base, float)
    shifted = expit(logit(np.clip(base, 1e-12, 1-1e-12))[None, :] + OFFSETS[:, None])
    return np.where(base[None, :] >= 1, 1., shifted)


def select_risk(counts, negatives):
    counts, negatives = np.asarray(counts, float), np.asarray(negatives, float)
    if counts.ndim != 2 or counts.shape[1] != len(OFFSETS) or np.any(negatives <= 0):
        raise ValueError('invalid risk counts')
    risk = counts.sum(axis=0) / negatives.sum()
    draws = np.random.default_rng(414).integers(0, len(negatives), (5000, len(negatives)))
    boot = counts[draws].sum(axis=1) / negatives[draws].sum(axis=1)[:, None]
    margin = np.quantile(np.max(boot - risk, axis=1), .95)
    upper = np.minimum(1., risk + max(0., margin))
    eligible = np.flatnonzero(upper <= .0159102)
    if not len(eligible):
        raise ValueError('no risk offset meets the preregistered bound')
    return int(eligible[0]), upper


def run(root, library):
    groups = (FIT, CAL, RISK, TEST, facd.FIT_SEEDS, facd.CALIBRATION_SEEDS, facd.TEST_SEEDS)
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
        pools = {name: [[] for _ in supported] for name in ('cardinality', 'conditional')}
        for case in cases(CAL):
            valid = case.valid & supported[None, :]
            baseline = cs.score(model, predict(case), valid)
            candidate = cf.correct(baseline, valid, model)
            valid[:facd.WARMUP] = False
            for name, values in (('cardinality', candidate), ('conditional', baseline)):
                for c in np.flatnonzero(supported):
                    pools[name][c].extend(values[valid[:, c] & ~case.fault[:, c], c].tolist())
        thresholds = {name: np.array([cutoff(pool) if supported[c] else 1. for c, pool in enumerate(channels)])
                      for name, channels in pools.items()}
        candidates = {name: offset_thresholds(values) for name, values in thresholds.items()}
        risk_counts = {name: [] for name in candidates}
        negatives = []
        for seed in RISK:
            fp = {name: np.zeros(len(OFFSETS), dtype=np.int64) for name in candidates}
            total = 0
            for case in cases([seed]):
                valid = case.valid & supported[None, :]
                baseline = cs.score(model, predict(case), valid)
                candidate = cf.correct(baseline, valid, model)
                valid[:facd.WARMUP] = False
                negative = valid & ~case.fault
                total += int(negative.sum())
                for name, values in (('cardinality', candidate), ('conditional', baseline)):
                    fp[name] += ((values[None, :, :] > candidates[name][:, None, :]) & negative[None]).sum(axis=(1, 2))
            negatives.append(total)
            for name in candidates:
                risk_counts[name].append(fp[name].tolist())
        selected, bounds = {}, {}
        for name in candidates:
            index, upper = select_risk(risk_counts[name], negatives)
            selected[name], bounds[name] = index, upper.tolist()
            thresholds[name] = candidates[name][index]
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
    return {'schema': 'orebridge.validated-risk-calibration/v1', 'fit_seeds': FIT, 'calibration_seeds': CAL,
            'risk_seeds': RISK, 'risk_counts': risk_counts, 'risk_negatives': negatives, 'risk_upper': bounds, 'selected': selected, 'design_thresholds': {k: v.tolist() for k, v in candidates.items()},
            'test_seeds': TEST, 'thresholds': {k: v.tolist() for k, v in thresholds.items()},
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
