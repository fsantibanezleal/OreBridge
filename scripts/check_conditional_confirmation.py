"""Independently audit the prospective confirmation's counts and paired intervals."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from pipeline.model.scenarios import FAMILIES


def audit(path):
    raw = path.read_bytes()
    report = json.loads(raw)
    expected = {(family, seed, severity) for family, *_ in FAMILIES
                for seed in range(183000, 183016) for severity in (.5, 1., 2., 4.)}
    if report['test_seeds'] != list(range(183000, 183016)) or report['primary'] != 'conditional':
        raise ValueError('unexpected protocol')
    blocks = {}
    for arm in ('conditional', 'independent', 'facd', 'hgb'):
        rows = report['rows'][arm]
        if len(rows) != len(expected) or {(r['family'], r['seed'], r['severity']) for r in rows} != expected:
            raise ValueError(f'incomplete case matrix: {arm}')
        sums = {k: sum(r['numeric'][k] for r in rows) for k in ('tp', 'fp', 'fn', 'tn')}
        events = {k: sum(r['event'][k] for r in rows) for k in sums}
        for r in rows:
            if sum(r['numeric'][k] for k in sums) != r['scored_points']:
                raise ValueError('point coverage mismatch')
        agg = report['aggregate'][arm]
        if any(agg[k] != v or agg['event_counts'][k] != events[k] for k, v in sums.items()):
            raise ValueError(f'count mismatch: {arm}')
        for key, value in (('recall', sums['tp'] / (sums['tp'] + sums['fn'])),
                           ('false_positive_rate', sums['fp'] / (sums['fp'] + sums['tn']))):
            if not np.isclose(agg[key], value, rtol=0, atol=1e-12):
                raise ValueError(f'metric mismatch: {arm}/{key}')
        blocks[arm] = np.array([[sum(r['numeric'][k] for r in rows if r['seed'] == seed)
                                 for k in ('tp', 'fn', 'fp', 'tn')] for seed in range(183000, 183016)])
    draws = np.random.default_rng(414).integers(0, 16, (5000, 16))
    totals = {arm: counts[draws].sum(axis=1) for arm, counts in blocks.items()}

    def interval(arm, indices):
        def rate(values):
            return values[:, indices[0]] / values[:, list(indices)].sum(axis=1)
        return np.quantile(rate(totals['conditional']) - rate(totals[arm]), [.025, .975])

    for arm in ('facd', 'hgb'):
        if not np.allclose(interval(arm, (0, 1)), report['paired'][arm]['ci95'], atol=1e-12, rtol=0):
            raise ValueError(f'recall interval mismatch: {arm}')
    comparison = report['independent_comparison']
    if not np.allclose(interval('independent', (0, 1)), comparison['recall']['ci95'], atol=1e-12, rtol=0):
        raise ValueError('independent recall interval mismatch')
    if not np.allclose(interval('independent', (2, 3)), comparison['fpr']['ci95'], atol=1e-12, rtol=0):
        raise ValueError('independent FPR interval mismatch')
    comparison_passed = interval('independent', (0, 1))[0] >= -.005 and interval('independent', (2, 3))[1] <= 0
    if bool(comparison_passed) != comparison['passed'] or (report['accepted'] and not comparison_passed):
        raise ValueError('acceptance mismatch')
    return {'sha256': hashlib.sha256(raw).hexdigest(), 'cases_per_arm': len(expected),
            'arms': len(blocks), 'comparison_passed': bool(comparison_passed), 'accepted': report['accepted']}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('report', type=Path)
    print(json.dumps(audit(parser.parse_args().report)))
