"""Train and evaluate the frozen shared-tree hypothesis."""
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
from sklearn.ensemble import ExtraTreesClassifier
from threadpoolctl import threadpool_limits
from pipeline.model.scenarios import FAMILIES, generate
from pipeline.stages import facd_experiment as facd, joint_temporal_trees as jt
from pipeline.stages.gcrc_experiment import _aggregate, _batch_innovations, _paired_recall, _peak_working_set_bytes, forecast_alarms
from pipeline.stages.peer_reconstruction import ALPHA, cases
from evaluate_multiscale_scan import cutoff, load_models, row

FIT = tuple(range(231000, 231016))
CAL = tuple(range(232000, 232032))
TEST = tuple(range(233000, 233016))


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def fit():
    normal = np.concatenate([np.where(c.valid, c.observed, np.nan) for c in (generate('healthy', s) for s in FIT)])
    center = np.nanmean(normal, axis=0)
    scale = np.maximum(np.nanstd(normal, axis=0, ddof=1), 1e-9)
    rng = np.random.default_rng(414)
    xs, ys = [], []
    for seed in FIT:
        scenarios = [generate('healthy', seed)]
        scenarios.extend(generate(f, seed, s) for f, *_ in FAMILIES if f != 'healthy' for s in facd.SEVERITIES)
        for case in scenarios:
            x, valid = jt.features(case, center, scale)
            for label in (False, True):
                idx = np.flatnonzero(valid & (case.fault.any(axis=1) == label))
                if len(idx):
                    idx = rng.choice(idx, min(8, len(idx)), replace=False)
                    xs.append(x[idx])
                    ys.append(case.fault[idx].astype(np.uint8))
    x, y = np.concatenate(xs), np.concatenate(ys)
    pos, neg = np.flatnonzero(y.any(axis=1)), np.flatnonzero(~y.any(axis=1))
    n = min(len(pos), len(neg), 6000)
    idx = np.concatenate([rng.choice(pos, n, replace=False), rng.choice(neg, n, replace=False)])
    model = ExtraTreesClassifier(n_estimators=64, max_depth=18, min_samples_leaf=4,
                                 max_features=0.5, random_state=41, n_jobs=1)
    model.fit(x[idx], y[idx])
    return {'center': center, 'scale': scale, 'model': model, 'training_rows': len(idx)}


def run(root, checkpoint):
    groups = (FIT, CAL, TEST, facd.FIT_SEEDS, facd.CALIBRATION_SEEDS, facd.TEST_SEEDS)
    if len(set().union(*groups)) != sum(map(len, groups)):
        raise ValueError('Overlapping seed groups')
    started = time.perf_counter()
    with threadpool_limits(limits=1):
        hgb, supervised, manifest = load_models(root)
        bundle = fit()
        with checkpoint.open('xb') as output:
            joblib.dump(bundle, output)
        training = time.perf_counter() - started
        pool = []
        for seed in CAL:
            scores, valid = jt.score(bundle, generate('healthy', seed))
            pool.extend(scores[valid].tolist())
        threshold = cutoff(pool)
        rows = {name: [] for name in ('candidate', 'facd', 'hgb')}
        timings = []
        eval_start = time.perf_counter()
        supported = np.array([m is not None for m in supervised['estimators']])
        for seed in TEST:
            batch = list(cases([seed]))
            innovations = _batch_innovations(hgb, batch)
            for case, innovation in zip(batch, innovations, strict=True):
                tick = time.perf_counter()
                scores, valid = jt.score(bundle, case)
                timings.append((time.perf_counter() - tick) * 1000)
                baseline, _ = facd.score(supervised, case)
                mask = valid & case.valid & supported[None, :]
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
    return {'schema': 'orebridge.joint-temporal-trees/v1', 'classification': 'synthetic research only',
            'runner_sha256': sha(__file__), 'feature_sha256': sha(jt.__file__), 'checkpoint_sha256': sha(checkpoint),
            'facd_sha256': manifest['facd_model_file_sha256'], 'forecast_sha256': manifest['checkpoint_sha256'],
            'fit_seeds': FIT, 'calibration_seeds': CAL, 'test_seeds': TEST, 'training_rows': bundle['training_rows'],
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
