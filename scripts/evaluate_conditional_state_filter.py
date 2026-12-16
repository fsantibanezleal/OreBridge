"""Fit and evaluate the preregistered conditional state filter in memory."""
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
from pipeline.stages import conditional_state_filter as csf, facd_experiment as facd  # noqa: E402
from pipeline.stages.gcrc_experiment import (  # noqa: E402
    _aggregate, _batch_innovations, _paired_recall, _peak_working_set_bytes, forecast_alarms,
)
from pipeline.stages.peer_reconstruction import ALPHA, cases  # noqa: E402
from evaluate_multiscale_scan import cutoff, load_models, row  # noqa: E402

FIT = tuple(range(161000, 161016))
CAL = tuple(range(162000, 162032))
TEST = tuple(range(163000, 163016))


def run(root, native_library=None, *, primary='conditional'):
    if primary not in ('conditional', 'independent'):
        raise ValueError('unsupported primary filter')
    if len(set(FIT + CAL + TEST + tuple(facd.FIT_SEEDS) + tuple(facd.CALIBRATION_SEEDS)
               + tuple(facd.TEST_SEEDS))) != sum(map(len, (FIT, CAL, TEST, facd.FIT_SEEDS,
                                                         facd.CALIBRATION_SEEDS, facd.TEST_SEEDS))):
        raise ValueError('overlapping seed groups')
    start = time.perf_counter()
    host_before = psutil.cpu_percent(interval=1)
    rows = {name: [] for name in ('conditional', 'independent', 'facd', 'hgb')}
    latencies, filter_times = [], []
    with threadpool_limits(limits=1):
        hgb, supervised, manifest = load_models(root)
        supported = np.array([m is not None for m in supervised['estimators']])
        native = None
        if native_library:
            from pipeline.stages.native_facd import NativeFACD
            native = NativeFACD(supervised['estimators'], native_library)

        def predict(case):
            if native is None:
                return facd.score(supervised, case)[0]
            values = facd.finite_history(np.where(case.valid, case.observed, np.nan))
            features = facd.features(values, case.valid, supervised['center'], supervised['scale'])
            return native.predict(features)

        counts = csf.Counts(len(supported))
        for case in cases(FIT):
            probs = predict(case)
            valid = case.valid & supported[None, :]
            valid[:facd.WARMUP] = False
            counts.add(probs, valid, case.fault)
        model = counts.model()
        pools = {name: [] for name in ('conditional', 'independent')}
        for seed in CAL:
            case = generate(family='healthy', seed=seed)
            probs = predict(case)
            valid = case.valid & supported[None, :]
            for name in pools:
                scores = csf.score(model, probs, valid, independent=name == 'independent')
                pools[name].extend(scores[facd.WARMUP:][np.isfinite(scores[facd.WARMUP:])].tolist())
        thresholds = {name: cutoff(pool) for name, pool in pools.items()}
        for seed in TEST:
            batch = list(cases([seed]))
            innovations = _batch_innovations(hgb, batch)
            for case, innovation in zip(batch, innovations, strict=True):
                tick = time.perf_counter()
                probs = predict(case)
                filter_tick = time.perf_counter()
                valid = case.valid & supported[None, :]
                candidate = csf.score(model, probs, valid, independent=primary == 'independent')
                filter_times.append((time.perf_counter() - filter_tick) * 1000)
                latencies.append((time.perf_counter() - tick) * 1000)
                other = csf.score(model, probs, valid, independent=primary != 'independent')
                conditional, independent = (candidate, other) if primary == 'conditional' else (other, candidate)
                mask = valid & np.isfinite(conditional) & np.isfinite(independent)
                mask[:facd.WARMUP] = False
                alarms = {'conditional': conditional > thresholds['conditional'],
                          'independent': independent > thresholds['independent'],
                          'facd': probs > manifest['facd_calibration']['threshold'],
                          'hgb': forecast_alarms(innovation)}
                for name, alarm in alarms.items():
                    rows[name].append(row(case, alarm, mask))
    aggregate = {name: _aggregate(values) for name, values in rows.items()}
    paired = {name: _paired_recall(rows[primary], rows[name]) for name in ('facd', 'hgb')}
    p95 = float(np.quantile(latencies, .95))
    peak, elapsed = _peak_working_set_bytes(), time.perf_counter() - start
    statistical = (aggregate[primary]['recall'] > max(.8399375, aggregate['facd']['recall'], aggregate['hgb']['recall'])
                   and aggregate[primary]['false_positive_rate'] <= ALPHA
                   and all(v['ci95'][0] > 0 for v in paired.values()))
    resources = peak is not None and peak <= 2 * 1024**3 and elapsed <= 300 and p95 <= 10
    return {'schema': 'orebridge.conditional-state-filter/v1', 'classification': 'synthetic research only', 'primary': primary,
            'source_sha256': hashlib.sha256((ROOT / 'data-pipeline/pipeline/stages/conditional_state_filter.py').read_bytes()).hexdigest(),
            'runner_sha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
            'native_library_sha256': hashlib.sha256(Path(native_library).read_bytes()).hexdigest() if native_library else None,
            'inference_backend': 'native-numeric' if native_library else 'sklearn',
            'facd_sha256': manifest['facd_model_file_sha256'], 'forecast_sha256': manifest['checkpoint_sha256'],
            'fit_seeds': list(FIT), 'calibration_seeds': list(CAL), 'test_seeds': list(TEST),
            'thresholds': thresholds, 'aggregate': aggregate, 'paired': paired, 'rows': rows,
            'resources': {'p95_ms': p95, 'filter_p95_ms': float(np.quantile(filter_times, .95)),
                          'peak_bytes': peak, 'elapsed_seconds': elapsed, 'host_before': host_before,
                          'host_after': psutil.cpu_percent(interval=1), 'passed': bool(resources)},
            'statistical_passed': bool(statistical), 'accepted': bool(statistical and resources)}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--models-root', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--native-library', type=Path)
    args = parser.parse_args()
    result = run(args.models_root, args.native_library)
    with args.output.open('x', encoding='utf-8') as output:
        json.dump(result, output, separators=(',', ':'), allow_nan=False)
        output.write('\n')
    print(json.dumps({key: result[key] for key in ('aggregate', 'paired', 'resources', 'accepted')}))
