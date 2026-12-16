"""Evaluate a preregistered causal stack on disjoint synthetic seed groups."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / 'data-pipeline'), str(ROOT / 'scripts')]
import numpy as np  # noqa: E402
from sklearn.linear_model import LogisticRegression  # noqa: E402
from threadpoolctl import threadpool_limits  # noqa: E402
from pipeline.model.scenarios import generate  # noqa: E402
from pipeline.stages import conditional_state_filter as csf, facd_experiment as facd  # noqa: E402
from pipeline.stages import stacked_fault_evidence as stack  # noqa: E402
from pipeline.stages.gcrc_experiment import (  # noqa: E402
    _aggregate, _batch_innovations, _paired_recall, _peak_working_set_bytes, forecast_alarms,
)
from pipeline.stages.native_facd import NativeFACD  # noqa: E402
from pipeline.stages.peer_reconstruction import ALPHA, cases  # noqa: E402
from evaluate_multiscale_scan import cutoff, load_models, row  # noqa: E402

BASE_FIT = tuple(range(161000, 161016))
BASE_CAL = tuple(range(162000, 162032))
STACK_FIT = tuple(range(191000, 191016))
CAL = tuple(range(192000, 192032))
TEST = tuple(range(193000, 193016))


def run(root, library):
    groups = (BASE_FIT, BASE_CAL, STACK_FIT, CAL, TEST, tuple(facd.FIT_SEEDS),
              tuple(facd.CALIBRATION_SEEDS), tuple(facd.TEST_SEEDS))
    if len(set().union(*groups)) != sum(map(len, groups)):
        raise ValueError('overlapping seed groups')
    started = time.perf_counter()
    rows = {k: [] for k in ('stack', 'conditional', 'independent', 'facd', 'hgb')}
    timings = []
    with threadpool_limits(limits=1):
        hgb, supervised, manifest = load_models(root)
        native = NativeFACD(supervised['estimators'], library)
        supported = np.array([m is not None for m in supervised['estimators']])

        def predict(case):
            values = facd.finite_history(np.where(case.valid, case.observed, np.nan))
            return native.predict(facd.features(values, case.valid, supervised['center'], supervised['scale']))

        def states(case):
            p = predict(case)
            valid = case.valid & supported[None, :]
            return p, valid, csf.score(model, p, valid), csf.score(model, p, valid, independent=True)

        counts = csf.Counts(len(supported))
        for case in cases(BASE_FIT):
            valid = case.valid & supported[None, :]
            valid[:facd.WARMUP] = False
            counts.add(predict(case), valid, case.fault)
        model = counts.model()
        x, y = [], []
        for case in cases(STACK_FIT):
            _, valid, c, i = states(case)
            mask = valid.copy()
            mask[:facd.WARMUP] = False
            x.append(stack.features(c, i, valid)[mask])
            y.append(case.fault[mask])
        learner = LogisticRegression(C=1, max_iter=200, solver='lbfgs', random_state=414)
        learner.fit(np.concatenate(x), np.concatenate(y))
        if learner.n_iter_[0] >= 200:
            raise ValueError('stack fit did not converge')
        del x, y
        coef, intercept = learner.coef_[0], learner.intercept_[0]
        pools = {k: [] for k in ('stack', 'conditional', 'independent')}
        for seeds, names in ((BASE_CAL, ('conditional', 'independent')), (CAL, ('stack',))):
            for seed in seeds:
                case = generate(family='healthy', seed=seed)
                _, valid, c, i = states(case)
                scores = {'conditional': c, 'independent': i, 'stack': stack.score(coef, intercept, c, i, valid)}
                for name in names:
                    pools[name].extend(scores[name][facd.WARMUP:][valid[facd.WARMUP:]].tolist())
        thresholds = {name: cutoff(pool) for name, pool in pools.items()}
        for seed in TEST:
            batch = list(cases([seed]))
            innovations = _batch_innovations(hgb, batch)
            for case, innovation in zip(batch, innovations, strict=True):
                tick = time.perf_counter()
                p, valid, c, i = states(case)
                combined = stack.score(coef, intercept, c, i, valid)
                timings.append((time.perf_counter() - tick) * 1000)
                mask = valid.copy()
                mask[:facd.WARMUP] = False
                alarms = {'stack': combined > thresholds['stack'], 'conditional': c > thresholds['conditional'],
                          'independent': i > thresholds['independent'],
                          'facd': p > manifest['facd_calibration']['threshold'], 'hgb': forecast_alarms(innovation)}
                for name, alarm in alarms.items():
                    rows[name].append(row(case, alarm, mask))
    aggregate = {name: _aggregate(values) for name, values in rows.items()}
    paired = {name: _paired_recall(rows['stack'], rows[name]) for name in ('facd', 'hgb', 'independent')}
    p95, peak, elapsed = float(np.quantile(timings, .95)), _peak_working_set_bytes(), time.perf_counter() - started
    statistical = (aggregate['stack']['recall'] > max(.8399375, aggregate['facd']['recall'], aggregate['hgb']['recall'])
                   and aggregate['stack']['false_positive_rate'] <= min(ALPHA, aggregate['conditional']['false_positive_rate'])
                   and all(v['ci95'][0] > 0 for v in paired.values()))
    resources = peak is not None and peak <= 2 * 1024**3 and elapsed <= 300 and p95 <= 10
    return {'schema': 'orebridge.stacked-fault-evidence/v1', 'classification': 'synthetic research only',
            'source_sha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
            'feature_sha256': hashlib.sha256(Path(stack.__file__).read_bytes()).hexdigest(),
            'native_sha256': hashlib.sha256(Path(library).read_bytes()).hexdigest(),
            'facd_sha256': manifest['facd_model_file_sha256'], 'forecast_sha256': manifest['checkpoint_sha256'],
            'base_fit': list(BASE_FIT), 'base_calibration': list(BASE_CAL), 'stack_fit': list(STACK_FIT),
            'calibration': list(CAL), 'test': list(TEST), 'coefficients': coef.tolist(), 'intercept': float(intercept),
            'thresholds': thresholds, 'aggregate': aggregate, 'paired': paired, 'rows': rows,
            'resources': {'p95_ms': p95, 'peak_bytes': peak, 'elapsed_seconds': elapsed, 'passed': bool(resources)},
            'statistical_passed': bool(statistical), 'accepted': bool(statistical and resources)}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--models-root', type=Path, required=True)
    parser.add_argument('--native-library', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    result = run(args.models_root, args.native_library)
    with args.output.open('x', encoding='utf-8') as output:
        json.dump(result, output, separators=(',', ':'), allow_nan=False)
        output.write('\n')
    print(json.dumps({k: result[k] for k in ('aggregate', 'paired', 'resources', 'accepted')}))
