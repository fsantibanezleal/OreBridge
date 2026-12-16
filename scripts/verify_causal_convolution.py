"""Independently audit the frozen convolution report without rerunning training."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]


def verify(report, checkpoint=None):
    assert report['schema'] == 'orebridge.causal-convolution/v1'
    for key, path in (('runner_sha256', 'scripts/evaluate_causal_convolution.py'),
                      ('feature_sha256', 'data-pipeline/pipeline/stages/causal_convolution.py')):
        assert hashlib.sha256((ROOT / path).read_bytes()).hexdigest() == report[key]
    if checkpoint:
        assert hashlib.sha256(checkpoint.read_bytes()).hexdigest() == report['checkpoint_sha256']
    groups = [report[k] for k in ('fit_seeds', 'calibration_seeds', 'test_seeds')]
    assert [len(g) for g in groups] == [16, 32, 16]
    assert len(set().union(*groups)) == sum(map(len, groups))
    keys = ('tp', 'fp', 'fn', 'tn')
    expected = {(r['family'], r['seed'], r['severity']) for r in report['rows']['candidate']}
    assert len(expected) == 768 and {r[1] for r in expected} == set(groups[2])
    counts = {}
    for name, rows in report['rows'].items():
        assert len(rows) == 768 and {(r['family'], r['seed'], r['severity']) for r in rows} == expected
        for r in rows:
            assert sum(r['numeric'][k] for k in keys) == r['scored_points']
            assert r['scored_points'] + r['unscorable_points'] == 2560
            assert sum(r['event'][k] for k in keys) == 160
        totals = {k: sum(r['numeric'][k] for r in rows) for k in keys}
        a = report['aggregate'][name]
        assert all(a[k] == v for k, v in totals.items())
        assert np.isclose(a['recall'], totals['tp'] / (totals['tp'] + totals['fn']))
        assert np.isclose(a['false_positive_rate'], totals['fp'] / (totals['fp'] + totals['tn']))
        counts[name] = np.array([[sum(r['numeric'][k] for r in rows if r['seed'] == seed)
                                  for k in ('tp', 'fn')] for seed in groups[2]])
    sampled = np.random.default_rng(414).integers(0, 16, (5000, 16))
    recalls = {}
    for name, values in counts.items():
        sampled_counts = values[sampled].sum(axis=1)
        recalls[name] = sampled_counts[:, 0] / sampled_counts.sum(axis=1)
    for reference in ('facd', 'hgb'):
        assert np.allclose(np.quantile(recalls['candidate'] - recalls[reference], [.025, .975]),
                           report['paired'][reference]['ci95'])
    a = report['aggregate']
    statistical = (a['candidate']['recall'] > max(.8399375, a['facd']['recall'], a['hgb']['recall'])
                   and a['candidate']['false_positive_rate'] <= .0159102
                   and all(report['paired'][r]['ci95'][0] > 0 for r in ('facd', 'hgb')))
    r = report['resources']
    resources = r['p95_ms'] <= 10 and r['peak_bytes'] <= 2 * 1024**3 and r['evaluation_seconds'] <= 300
    assert statistical == report['statistical_passed'] and resources == r['passed']
    assert (statistical and resources) == report['accepted']


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('report', type=Path)
    parser.add_argument('--checkpoint', type=Path)
    args = parser.parse_args()
    verify(json.loads(args.report.read_text(encoding='utf-8')), args.checkpoint)
    print('Counts, paired intervals, hashes and gates verified.')
