"""Train and evaluate the frozen causal convolution hypothesis on disjoint seeds."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / 'data-pipeline'), str(ROOT / 'scripts')]
import joblib  # noqa: E402
import numpy as np  # noqa: E402
from sklearn.ensemble import HistGradientBoostingClassifier  # noqa: E402
from threadpoolctl import threadpool_limits  # noqa: E402
from pipeline.model.scenarios import FAMILIES, generate  # noqa: E402
from pipeline.stages import causal_convolution as cc, facd_experiment as facd  # noqa: E402
from pipeline.stages.gcrc_experiment import (  # noqa: E402
    _aggregate, _batch_innovations, _paired_recall, _peak_working_set_bytes, forecast_alarms,
)
from pipeline.stages.peer_reconstruction import ALPHA, cases  # noqa: E402
from evaluate_multiscale_scan import cutoff, load_models, row  # noqa: E402

FIT = tuple(range(211000, 211016))
CAL = tuple(range(212000, 212032))
TEST = tuple(range(213000, 213016))


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def fit():
    normal = np.concatenate([facd.finite_history(generate('healthy', seed).observed)[cc.WARMUP:] for seed in FIT])
    center = normal.mean(axis=0)
    scale = np.maximum(normal.std(axis=0, ddof=1), 1e-9)
    rng = np.random.default_rng(414)
    xs = [[] for _ in range(facd.CHANNELS)]
    ys = [[] for _ in range(facd.CHANNELS)]
    for seed in FIT:
        scenarios = [generate('healthy', seed)]
        scenarios.extend(generate(f, seed, s) for f, *_ in FAMILIES if f != 'healthy' for s in facd.SEVERITIES)
        for case in scenarios:
            base, temporal, valid = cc.scenario_features(case, center, scale)
            for j in range(facd.CHANNELS):
                for label in (False, True):
                    candidates = np.flatnonzero(valid[:, j] & (case.fault[:, j] == label))
                    if not len(candidates):
                        continue
                    idx = rng.choice(candidates, min(8, len(candidates)), replace=False)
                    xs[j].append(np.concatenate((base[idx], temporal[idx, j]), axis=1))
                    ys[j].append(np.full(len(idx), label, dtype=np.uint8))
    models, counts = [], []
    for j in range(facd.CHANNELS):
        x, y = np.concatenate(xs[j]), np.concatenate(ys[j])
        pos, neg = np.flatnonzero(y), np.flatnonzero(y == 0)
        if not len(pos) or not len(neg):
            models.append(None)
            counts.append([len(pos), len(neg)])
            continue
        n = min(len(pos), len(neg), 6000)
        idx = np.concatenate((rng.choice(pos, n, replace=False), rng.choice(neg, n, replace=False)))
        model = HistGradientBoostingClassifier(**facd.MODEL_PARAMETERS, random_state=41)
        model.fit(x[idx], y[idx])
        models.append(model)
        counts.append([n, n])
    return {'center': center, 'scale': scale, 'models': models, 'counts': counts}


def run(root, checkpoint):
    groups = (FIT, CAL, TEST, facd.FIT_SEEDS, facd.CALIBRATION_SEEDS, facd.TEST_SEEDS)
    if len(set().union(*groups)) != sum(map(len, groups)):
        raise ValueError('overlapping seed groups')
    started = time.perf_counter()
    with threadpool_limits(limits=1):
        hgb, supervised, manifest = load_models(root)
        bundle = fit()
        with checkpoint.open('xb') as out:
            joblib.dump(bundle, out)
        train_seconds = time.perf_counter() - started
        eval_start = time.perf_counter()
        supported = np.array([m is not None for m in bundle['models']])
        baseline_supported = np.array([m is not None for m in supervised['estimators']])
        pool = []
        for seed in CAL:
            case = generate('healthy', seed)
            scores, valid, _ = cc.score(bundle, case)
            mask = valid & supported[None, :] & baseline_supported[None, :]
            pool.extend(scores[mask].tolist())
        threshold = cutoff(pool)
        rows = {name: [] for name in ('candidate', 'shuffled', 'facd', 'hgb')}
        timings, feature_ms, scoring_ms = [], [], []
        for seed in TEST:
            batch = list(cases([seed]))
            innovations = _batch_innovations(hgb, batch)
            for case, innovation in zip(batch, innovations, strict=True):
                tick = time.perf_counter()
                candidate, valid, components = cc.score(bundle, case)
                timings.append((time.perf_counter() - tick) * 1000)
                feature_ms.append(components[0])
                scoring_ms.append(components[1])
                shuffled, _, _ = cc.score(bundle, case, shuffled=True)
                frozen = facd.score(supervised, case)[0]
                mask = valid & supported[None, :] & baseline_supported[None, :] & case.valid
                alarms = {'candidate': candidate > threshold, 'shuffled': shuffled > threshold,
                          'facd': frozen > manifest['facd_calibration']['threshold'], 'hgb': forecast_alarms(innovation)}
                for name, alarm in alarms.items():
                    rows[name].append(row(case, alarm, mask))
    elapsed = time.perf_counter() - eval_start
    aggregate = {name: _aggregate(values) for name, values in rows.items()}
    paired = {name: _paired_recall(rows['candidate'], rows[name]) for name in ('facd', 'hgb')}
    p95, peak = float(np.quantile(timings, .95)), _peak_working_set_bytes()
    statistical = (aggregate['candidate']['recall'] > max(.8399375, aggregate['facd']['recall'], aggregate['hgb']['recall'])
                   and aggregate['candidate']['false_positive_rate'] <= ALPHA and all(v['ci95'][0] > 0 for v in paired.values()))
    resources = peak is not None and peak <= 2 * 1024**3 and elapsed <= 300 and p95 <= 10
    return {'schema': 'orebridge.causal-convolution/v1', 'classification': 'synthetic research only',
            'runner_sha256': sha(__file__), 'feature_sha256': sha(cc.__file__), 'checkpoint_sha256': sha(checkpoint),
            'facd_sha256': manifest['facd_model_file_sha256'], 'forecast_sha256': manifest['checkpoint_sha256'],
            'fit_seeds': list(FIT), 'calibration_seeds': list(CAL), 'test_seeds': list(TEST),
            'training_counts': bundle['counts'], 'threshold': threshold, 'aggregate': aggregate, 'paired': paired,
            'rows': rows, 'resources': {'p95_ms': p95, 'peak_bytes': peak, 'training_seconds': train_seconds,
                                        'feature_p95_ms': float(np.quantile(feature_ms, .95)),
                                        'scoring_p95_ms': float(np.quantile(scoring_ms, .95)),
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
