"""Evaluate the preregistered local neighborhood once on disjoint synthetic seeds."""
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
from pipeline.stages import local_neighborhood as bank, conditional_state_filter as cs, facd_experiment as facd
from pipeline.stages.native_facd import NativeFACD
from pipeline.stages.peer_reconstruction import cases
from pipeline.stages.gcrc_experiment import _aggregate, _batch_innovations, _paired_recall, _peak_working_set_bytes, forecast_alarms
from evaluate_multiscale_scan import cutoff, load_models, row
from evaluate_conditional_confirmation import paired_fpr

FIT = tuple(range(612000, 612016))
CAL = tuple(range(613000, 613024))
TEST = tuple(range(614000, 614016))


def run(root, library):
    groups = (FIT, CAL, TEST, facd.FIT_SEEDS, facd.CALIBRATION_SEEDS, facd.TEST_SEEDS)
    if len(set().union(*groups)) != sum(map(len, groups)):
        raise ValueError('overlapping seed blocks')
    start = time.perf_counter()
    rows = {name: [] for name in ('bank', 'conditional', 'facd', 'hgb')}
    latency = []
    with threadpool_limits(limits=1):
        hgb, supervised, manifest = load_models(root)
        supported = np.array([m is not None for m in supervised['estimators']])
        native = NativeFACD(supervised['estimators'], library)

        def evidence(case):
            values = facd.finite_history(np.where(case.valid, case.observed, np.nan))
            f = facd.features(values, case.valid, supervised['center'], supervised['scale'])
            p = native.predict(f)
            valid = case.valid & supported[None, :]
            x = bank.features(case.observed, valid, p, supervised['center'], supervised['scale'])
            return x, p, valid

        counts = cs.Counts(len(supported))
        def training():
            for case in cases(FIT):
                x, p, valid = evidence(case)
                valid[:facd.WARMUP] = False
                counts.add(p, valid, case.fault)
                yield x, valid, case.fault
        model = bank.fit(training(), supported)
        conditional = counts.model()

        def scores(case):
            x, p, valid = evidence(case)
            return bank.score(x, valid, model), cs.score(conditional, p, valid), p, valid

        pools = {name: [[] for _ in supported] for name in ('bank', 'conditional')}
        for case in cases(CAL):
            candidate, baseline, _, valid = scores(case)
            valid[:facd.WARMUP] = False
            for name, values in (('bank', candidate), ('conditional', baseline)):
                for c in np.flatnonzero(supported):
                    pools[name][c].extend(values[valid[:, c] & ~case.fault[:, c], c].tolist())
        thresholds = {name: [cutoff(pool) if supported[c] else 1. for c, pool in enumerate(channels)]
                      for name, channels in pools.items()}
        for seed in TEST:
            batch = list(cases([seed]))
            innovations = _batch_innovations(hgb, batch)
            for case, innovation in zip(batch, innovations, strict=True):
                tick = time.perf_counter()
                candidate, baseline, probabilities, valid = scores(case)
                latency.append((time.perf_counter() - tick) * 1000)
                mask = valid & np.isfinite(candidate) & np.isfinite(baseline)
                mask[:facd.WARMUP] = False
                alarms = {'bank': candidate > thresholds['bank'], 'conditional': baseline > thresholds['conditional'],
                          'facd': probabilities > manifest['facd_calibration']['threshold'],
                          'hgb': forecast_alarms(innovation)}
                for name, alarm in alarms.items():
                    rows[name].append(row(case, alarm, mask))
    aggregate = {name: _aggregate(values) for name, values in rows.items()}
    paired = {name: _paired_recall(rows['bank'], rows[name]) for name in ('facd', 'hgb', 'conditional')}
    fpr = paired_fpr(rows['bank'], rows['conditional'])
    peak, elapsed, p95 = _peak_working_set_bytes(), time.perf_counter() - start, float(np.quantile(latency, .95))
    statistical = (aggregate['bank']['recall'] > max(.8399375, *(aggregate[n]['recall'] for n in paired))
                   and aggregate['bank']['false_positive_rate'] <= .0159102
                   and all(v['ci95'][0] > 0 for v in paired.values()) and fpr['ci95'][1] <= .002)
    resources = peak is not None and peak <= 2*1024**3 and elapsed <= 300 and p95 <= 10
    def sha(path):
        return hashlib.sha256(Path(path).read_bytes()).hexdigest()
    return {'schema':'orebridge.local-neighborhood/v1', 'fit_seeds':FIT, 'calibration_seeds':CAL,
            'test_seeds':TEST, 'thresholds':thresholds, 'rows':rows, 'aggregate':aggregate, 'paired':paired,
            'fpr_comparison':fpr, 'resources':{'p95_ms':p95, 'peak_bytes':peak, 'elapsed_seconds':elapsed,
                                             'passed':bool(resources)},
            'runner_sha256':sha(__file__), 'model_sha256':sha(ROOT/'data-pipeline/pipeline/stages/local_neighborhood.py'),
            'facd_sha256':manifest['facd_model_file_sha256'], 'forecast_sha256':manifest['checkpoint_sha256'],
            'native_sha256':sha(library), 'statistical_passed':bool(statistical), 'accepted':bool(statistical and resources)}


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
    print(json.dumps({k:result[k] for k in ('aggregate', 'paired', 'fpr_comparison', 'resources', 'accepted')}))
