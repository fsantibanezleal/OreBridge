"""Evaluate frozen FACD persistence on disjoint synthetic seeds."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / 'data-pipeline'), str(ROOT / 'scripts')]
import numpy as np  # noqa: E402
import psutil  # noqa: E402
from threadpoolctl import threadpool_limits  # noqa: E402
from pipeline.model.scenarios import generate  # noqa: E402
from pipeline.stages import facd_experiment as facd  # noqa: E402
from pipeline.stages.persistent_evidence import persistent_scores  # noqa: E402
from pipeline.stages.gcrc_experiment import (  # noqa: E402
    _aggregate, _batch_innovations, _paired_recall, _peak_working_set_bytes, forecast_alarms,
)
from pipeline.stages.peer_reconstruction import ALPHA, cases  # noqa: E402
from evaluate_multiscale_scan import cutoff, load_models, row  # noqa: E402

CALIBRATION = tuple(range(152000, 152032))
TEST = tuple(range(153000, 153016))


def shuffled(scores, valid, seed):
    rng = np.random.default_rng(seed)
    out = scores.copy()
    for j in range(scores.shape[1]):
        indices = np.flatnonzero(valid[:, j])
        out[indices, j] = scores[rng.permutation(indices), j]
    return out


def run(root):
    before = psutil.cpu_percent(interval=1)
    start = time.perf_counter()
    latency, filter_ms, rows = [], [], {k: [] for k in ('persistent', 'shuffled', 'facd', 'hgb')}
    with threadpool_limits(limits=1):
        hgb, model, manifest = load_models(root)
        supported = np.array([m is not None for m in model['estimators']])
        pools = {'persistent': [], 'shuffled': []}
        for seed in CALIBRATION:
            case = generate(family='healthy', seed=seed)
            probs, _ = facd.score(model, case)
            valid = case.valid & supported[None, :]
            for name, scores in (('persistent', persistent_scores(probs, valid)),
                                 ('shuffled', persistent_scores(shuffled(probs, valid, seed), valid))):
                pools[name].extend(scores[facd.WARMUP:][np.isfinite(scores[facd.WARMUP:])].tolist())
        thresholds = {name: cutoff(values) for name, values in pools.items()}
        for seed in TEST:
            batch = list(cases([seed]))
            innovations = _batch_innovations(hgb, batch)
            for case, innovation in zip(batch, innovations, strict=True):
                tick = time.perf_counter()
                probs, _ = facd.score(model, case)
                filter_tick = time.perf_counter()
                filtered = persistent_scores(probs, case.valid & supported[None, :])
                filter_ms.append((time.perf_counter() - filter_tick) * 1000)
                latency.append((time.perf_counter() - tick) * 1000)
                control = persistent_scores(shuffled(probs, case.valid & supported[None, :], seed),
                                            case.valid & supported[None, :])
                mask = case.valid & np.isfinite(filtered) & np.isfinite(control) & supported[None, :]
                mask[:facd.WARMUP] = False
                alarms = {'persistent': filtered > thresholds['persistent'], 'shuffled': control > thresholds['shuffled'],
                          'facd': probs > manifest['facd_calibration']['threshold'], 'hgb': forecast_alarms(innovation)}
                for name, alarm in alarms.items():
                    rows[name].append(row(case, alarm, mask))
    aggregate = {k: _aggregate(v) for k, v in rows.items()}
    paired = {k: _paired_recall(rows['persistent'], rows[k]) for k in ('facd', 'hgb')}
    elapsed, peak = time.perf_counter() - start, _peak_working_set_bytes()
    p95 = float(np.quantile(latency, .95))
    statistical = (aggregate['persistent']['recall'] > max(.8399375, aggregate['facd']['recall'], aggregate['hgb']['recall'])
                   and aggregate['persistent']['false_positive_rate'] <= ALPHA
                   and all(v['ci95'][0] > 0 for v in paired.values()))
    resources = peak is not None and peak <= 2 * 1024**3 and elapsed <= 300 and p95 <= 10
    return {'schema': 'orebridge.persistent-evidence/v1', 'classification': 'synthetic research only',
            'source_sha256': hashlib.sha256((ROOT / 'data-pipeline/pipeline/stages/persistent_evidence.py').read_bytes()).hexdigest(),
            'runner_sha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
            'facd_sha256': manifest['facd_model_file_sha256'], 'forecast_sha256': manifest['checkpoint_sha256'],
            'calibration_seeds': list(CALIBRATION), 'test_seeds': list(TEST), 'thresholds': thresholds,
            'aggregate': aggregate, 'paired': paired, 'rows': rows,
            'resources': {'p95_ms': p95, 'filter_p95_ms': float(np.quantile(filter_ms, .95)),
                          'peak_bytes': peak, 'elapsed_seconds': elapsed, 'host_before': before,
                          'host_after': psutil.cpu_percent(interval=1), 'passed': bool(resources)},
            'statistical_passed': bool(statistical), 'accepted': bool(statistical and resources)}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--models-root', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    result = run(args.models_root)
    with args.output.open('x', encoding='utf-8') as output:
        json.dump(result, output, separators=(',', ':'), allow_nan=False)
        output.write('\n')
    print(json.dumps({k: result[k] for k in ('aggregate', 'paired', 'resources', 'accepted')}, default=lambda v: v.tolist()))
