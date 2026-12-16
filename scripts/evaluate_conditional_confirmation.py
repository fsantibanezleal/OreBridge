"""Prospective confirmation of the frozen conditional fault-state filter."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

import evaluate_conditional_state_filter as experiment


def paired_fpr(candidate, reference, *, seed=414, resamples=5000):
    seeds = sorted({r['seed'] for r in candidate})
    if not seeds or seeds != sorted({r['seed'] for r in reference}):
        raise ValueError('paired bootstrap seed groups differ')

    def counts(rows):
        return np.array([[sum(r['numeric'][k] for r in rows if r['seed'] == s)
                          for k in ('fp', 'tn')] for s in seeds])

    c, r = counts(candidate), counts(reference)
    if np.any(c.sum(axis=1) == 0) or np.any(r.sum(axis=1) == 0):
        raise ValueError('each seed requires negative observations')
    sampled = np.random.default_rng(seed).integers(0, len(seeds), (resamples, len(seeds)))
    bc, br = c[sampled].sum(axis=1), r[sampled].sum(axis=1)
    differences = bc[:, 0] / bc.sum(axis=1) - br[:, 0] / br.sum(axis=1)
    return {'difference': float(c[:, 0].sum() / c.sum() - r[:, 0].sum() / r.sum()),
            'ci95': np.quantile(differences, [.025, .975]).tolist()}


def run(root, native_library):
    if not native_library:
        raise ValueError('the confirmation requires the native reference reader')
    old_cal, old_test = experiment.CAL, experiment.TEST
    experiment.CAL = tuple(range(182000, 182032))
    experiment.TEST = tuple(range(183000, 183016))
    try:
        if set(experiment.CAL + experiment.TEST) & set(old_cal + old_test + experiment.FIT +
                                                      tuple(range(172000, 172032)) + tuple(range(173000, 173016))):
            raise ValueError('confirmation seed overlap')
        result = experiment.run(root, native_library, primary='conditional')
    finally:
        experiment.CAL, experiment.TEST = old_cal, old_test
    candidate, reference = result['rows']['conditional'], result['rows']['independent']
    recall = experiment._paired_recall(candidate, reference)
    fpr = paired_fpr(candidate, reference)
    comparison_passed = recall['ci95'][0] >= -.005 and fpr['ci95'][1] <= 0
    result['confirmation_runner_sha256'] = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
    result['independent_comparison'] = {'recall': recall, 'fpr': fpr, 'passed': bool(comparison_passed)}
    result['accepted'] = bool(result['accepted'] and comparison_passed)
    return result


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
    print(json.dumps({k: result[k] for k in ('aggregate', 'paired', 'independent_comparison', 'resources', 'accepted')}))
