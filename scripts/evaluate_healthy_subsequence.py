"""Evaluate the frozen healthy-reference hypothesis on disjoint seeds."""
# ruff: noqa: E402
import argparse
import hashlib
import json
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / 'data-pipeline'), str(ROOT / 'scripts')]
import joblib
import numpy as np
from threadpoolctl import threadpool_limits
from pipeline.model.scenarios import generate
from pipeline.stages import facd_experiment as facd, healthy_subsequence as hs
from pipeline.stages.gcrc_experiment import _aggregate, _batch_innovations, _paired_recall, _peak_working_set_bytes, forecast_alarms
from pipeline.stages.peer_reconstruction import ALPHA, cases
from evaluate_multiscale_scan import cutoff, load_models, row

FIT = tuple(range(221000, 221016))
RANK = tuple(range(222000, 222032))
CAL = tuple(range(223000, 223032))
TEST = tuple(range(224000, 224016))


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def fit(supervised):
    healthy = [generate('healthy', seed) for seed in FIT]
    normal = np.concatenate([np.where(c.valid, c.observed, np.nan) for c in healthy])
    center = np.nanmean(normal, axis=0)
    scale = np.maximum(np.nanstd(normal, axis=0, ddof=1), 1e-9)
    windows = [hs.windows(c, center, scale) for c in healthy]
    rng = np.random.default_rng(414)
    bank = []
    for channel in range(facd.CHANNELS):
        pool = np.concatenate([w[v[:, channel], channel] for w, v in windows])
        bank.append(pool[rng.choice(len(pool), hs.REFERENCES, replace=False)])
    bundle = {'center': center, 'scale': scale, 'bank': np.asarray(bank), 'ranks': []}
    distances, probabilities = [], []
    for seed in RANK:
        case = generate('healthy', seed)
        d = hs.distances(case, center, scale, bundle['bank'])
        p, _ = facd.score(supervised, case)
        d[:facd.WARMUP] = np.nan
        distances.append(d)
        probabilities.append(p)
    distances, probabilities = np.concatenate(distances), np.concatenate(probabilities)
    for channel, model in enumerate(supervised['estimators']):
        valid = np.isfinite(distances[:, channel])
        bundle['ranks'].append(None if model is None or not valid.any() else (
            np.sort(distances[valid, channel]), np.sort(probabilities[valid, channel])))
    return bundle


def run(root, checkpoint):
    groups = (FIT, RANK, CAL, TEST, facd.FIT_SEEDS, facd.CALIBRATION_SEEDS, facd.TEST_SEEDS)
    if len(set().union(*groups)) != sum(map(len, groups)):
        raise ValueError('Overlapping seed groups')
    started = time.perf_counter()
    with threadpool_limits(limits=1):
        hgb, supervised, manifest = load_models(root)
        bundle = fit(supervised)
        with checkpoint.open('xb') as output:
            joblib.dump(bundle, output)
        training = time.perf_counter() - started
        pool = []
        for seed in CAL:
            scores, valid = hs.score(generate('healthy', seed), bundle, supervised)
            pool.extend(scores[valid].tolist())
        threshold = cutoff(pool)
        rows = {name: [] for name in ('candidate', 'facd', 'hgb')}
        timings = []
        eval_start = time.perf_counter()
        for seed in TEST:
            batch = list(cases([seed]))
            innovations = _batch_innovations(hgb, batch)
            for case, innovation in zip(batch, innovations, strict=True):
                tick = time.perf_counter()
                scores, valid = hs.score(case, bundle, supervised)
                timings.append((time.perf_counter() - tick) * 1000)
                baseline, _ = facd.score(supervised, case)
                mask = valid & case.valid
                alarms = {'candidate': scores > threshold, 'facd': baseline > manifest['facd_calibration']['threshold'],
                          'hgb': forecast_alarms(innovation)}
                for name, alarm in alarms.items():
                    rows[name].append(row(case, alarm, mask))
        elapsed = time.perf_counter() - eval_start
    aggregate = {name: _aggregate(values) for name, values in rows.items()}
    paired = {name: _paired_recall(rows['candidate'], rows[name]) for name in ('facd', 'hgb')}
    p95, peak = float(np.quantile(timings, .95)), _peak_working_set_bytes()
    statistical = (aggregate['candidate']['recall'] > max(.8399375, aggregate['facd']['recall'], aggregate['hgb']['recall'])
                   and aggregate['candidate']['false_positive_rate'] <= ALPHA and all(v['ci95'][0] > 0 for v in paired.values()))
    resources = peak is not None and peak <= 2 * 1024**3 and elapsed <= 300 and p95 <= 10
    return {'schema': 'orebridge.healthy-subsequence/v1', 'classification': 'synthetic research only',
            'runner_sha256': sha(__file__), 'feature_sha256': sha(hs.__file__), 'checkpoint_sha256': sha(checkpoint),
            'facd_sha256': manifest['facd_model_file_sha256'], 'forecast_sha256': manifest['checkpoint_sha256'],
            'fit_seeds': FIT, 'rank_seeds': RANK, 'calibration_seeds': CAL, 'test_seeds': TEST,
            'threshold': threshold, 'aggregate': aggregate, 'paired': paired, 'rows': rows,
            'resources': {'p95_ms': p95, 'peak_bytes': peak, 'training_seconds': training,
                          'evaluation_seconds': elapsed, 'passed': bool(resources)},
            'statistical_passed': bool(statistical), 'accepted': bool(statistical and resources)}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--models-root', type=Path, required=True)
    parser.add_argument('--checkpoint', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    result = run(args.models_root, args.checkpoint)
    with args.output.open('x', encoding='utf-8') as output:
        json.dump(result, output, separators=(',', ':'), allow_nan=False)
        output.write('\n')
    print(json.dumps({k: result[k] for k in ('aggregate', 'paired', 'resources', 'accepted')}))
