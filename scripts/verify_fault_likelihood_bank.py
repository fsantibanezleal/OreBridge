"""Independently recompute held-out counts and paired intervals from the report."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from pipeline.model.scenarios import FAMILIES


def audit(path):
    raw = path.read_bytes()
    report = json.loads(raw)
    seeds = list(range(393000, 393016))
    if (report['schema'] != 'orebridge.fault-likelihood-bank/v1' or report['test_seeds'] != seeds
            or report['fit_seeds'] != list(range(161000, 161016))
            or report['calibration_seeds'] != list(range(382000, 382024))):
        raise ValueError('protocol mismatch')
    expected = {(family, seed, severity) for family, *_ in FAMILIES for seed in seeds for severity in (.5, 1., 2., 4.)}
    keys = ('tp', 'fn', 'fp', 'tn')
    blocks = {}
    for arm in ('bank', 'conditional', 'facd', 'hgb'):
        rows = report['rows'][arm]
        if len(rows) != len(expected) or {(r['family'], r['seed'], r['severity']) for r in rows} != expected:
            raise ValueError('case matrix mismatch')
        if any(sum(r['numeric'][k] for k in keys) != r['scored_points'] for r in rows):
            raise ValueError('coverage mismatch')
        counts = np.array([[sum(r['numeric'][k] for r in rows if r['seed'] == seed) for k in keys] for seed in seeds])
        aggregate = report['aggregate'][arm]
        if not np.array_equal(counts.sum(axis=0), [aggregate[k] for k in keys]):
            raise ValueError('count mismatch')
        if any(aggregate['event_counts'][k] != sum(r['event'][k] for r in rows) for k in keys):
            raise ValueError('event mismatch')
        totals = counts.sum(axis=0)
        if not np.allclose([aggregate['recall'], aggregate['false_positive_rate']],
                           [totals[0]/totals[:2].sum(), totals[2]/totals[2:].sum()], rtol=0, atol=1e-12):
            raise ValueError('rate mismatch')
        blocks[arm] = counts
    draws = np.random.default_rng(414).integers(0, 16, (5000, 16))
    sampled = {arm: values[draws].sum(axis=1) for arm, values in blocks.items()}
    def recall(a):
        return a[:, 0] / a[:, :2].sum(axis=1)

    def fpr(a):
        return a[:, 2] / a[:, 2:].sum(axis=1)
    for arm in ('facd', 'hgb', 'conditional'):
        interval = np.quantile(recall(sampled['bank']) - recall(sampled[arm]), [.025, .975])
        if not np.allclose(interval, report['paired'][arm]['ci95'], rtol=0, atol=1e-12):
            raise ValueError('recall interval mismatch')
    interval = np.quantile(fpr(sampled['bank']) - fpr(sampled['conditional']), [.025, .975])
    if not np.allclose(interval, report['fpr_comparison']['ci95'], rtol=0, atol=1e-12):
        raise ValueError('FPR interval mismatch')
    a = report['aggregate']
    passed = (a['bank']['recall'] > max(.8399375, *(a[k]['recall'] for k in ('facd', 'hgb', 'conditional')))
              and a['bank']['false_positive_rate'] <= .0159102
              and all(report['paired'][k]['ci95'][0] > 0 for k in ('facd', 'hgb', 'conditional'))
              and interval[1] <= .002)
    resources = report['resources']
    resource_pass = (resources['peak_bytes'] is not None and resources['peak_bytes'] <= 2*1024**3
                     and resources['elapsed_seconds'] <= 300 and resources['p95_ms'] <= 10)
    if report['statistical_passed'] != bool(passed) or resources['passed'] != resource_pass:
        raise ValueError('gate mismatch')
    if report['accepted'] != bool(passed and resource_pass):
        raise ValueError('acceptance mismatch')
    return {'sha256': hashlib.sha256(raw.replace(b'\r\n', b'\n')).hexdigest(),
            'cases_per_arm': len(expected), 'accepted': report['accepted']}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('report', type=Path)
    print(json.dumps(audit(parser.parse_args().report)))
