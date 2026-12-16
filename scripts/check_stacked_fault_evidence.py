"""Audit the complete stacked-evidence case matrix and paired recall bounds."""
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
                for seed in range(193000, 193016) for severity in (.5, 1., 2., 4.)}
    if report['test'] != list(range(193000, 193016)):
        raise ValueError('unexpected test seeds')
    blocks = {}
    for arm in ('stack', 'conditional', 'independent', 'facd', 'hgb'):
        rows = report['rows'][arm]
        if len(rows) != len(expected) or {(r['family'], r['seed'], r['severity']) for r in rows} != expected:
            raise ValueError(f'incomplete case matrix: {arm}')
        sums = {k: sum(r['numeric'][k] for r in rows) for k in ('tp', 'fp', 'fn', 'tn')}
        events = {k: sum(r['event'][k] for r in rows) for k in sums}
        if any(sum(r['numeric'][k] for k in sums) != r['scored_points'] for r in rows):
            raise ValueError('coverage mismatch')
        agg = report['aggregate'][arm]
        if any(agg[k] != v or agg['event_counts'][k] != events[k] for k, v in sums.items()):
            raise ValueError(f'count mismatch: {arm}')
        if not np.isclose(agg['recall'], sums['tp'] / (sums['tp'] + sums['fn']), atol=1e-12, rtol=0):
            raise ValueError('recall mismatch')
        if not np.isclose(agg['false_positive_rate'], sums['fp'] / (sums['fp'] + sums['tn']), atol=1e-12, rtol=0):
            raise ValueError('FPR mismatch')
        blocks[arm] = np.array([[sum(r['numeric'][k] for r in rows if r['seed'] == seed)
                                 for k in ('tp', 'fn')] for seed in range(193000, 193016)])
    draws = np.random.default_rng(414).integers(0, 16, (5000, 16))
    def recall(arm):
        sums = blocks[arm][draws].sum(axis=1)
        return sums[:, 0] / sums.sum(axis=1)
    for arm in ('facd', 'hgb', 'independent'):
        ci = np.quantile(recall('stack') - recall(arm), [.025, .975])
        if not np.allclose(ci, report['paired'][arm]['ci95'], atol=1e-12, rtol=0):
            raise ValueError(f'interval mismatch: {arm}')
    return {'sha256': hashlib.sha256(raw).hexdigest(), 'cases_per_arm': len(expected),
            'arms': len(blocks), 'accepted': report['accepted']}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('report', type=Path)
    print(json.dumps(audit(parser.parse_args().report)))
