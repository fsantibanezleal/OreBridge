"""Independently recompute cardinality-filter counts and paired intervals."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from pipeline.model.scenarios import FAMILIES


def audit(path):
    raw = path.read_bytes()
    report = json.loads(raw)
    if report['schema'] != 'orebridge.validated-risk-calibration/v1' or report['test_seeds'] != list(range(372000, 372016)):
        raise ValueError('unexpected protocol')
    expected = {(family, seed, severity) for family, *_ in FAMILIES for seed in range(372000, 372016)
                for severity in (.5, 1., 2., 4.)}
    if report['calibration_seeds'] != list(range(352000, 352024)) or report['risk_seeds'] != list(range(362000, 362024)):
        raise ValueError('unexpected calibration seeds')
    negatives = np.asarray(report['risk_negatives'])
    draws = np.random.default_rng(414).integers(0, 24, (5000, 24))
    for name in ('cardinality', 'conditional'):
        counts = np.asarray(report['risk_counts'][name])
        risk = counts.sum(axis=0) / negatives.sum()
        sampled_risk = counts[draws].sum(axis=1) / negatives[draws].sum(axis=1)[:, None]
        margin = max(0., np.quantile((sampled_risk - risk).max(axis=1), .95))
        upper = np.minimum(1., risk + margin)
        eligible = np.flatnonzero(upper <= .0159102)
        if not len(eligible) or int(eligible[0]) != report['selected'][name]:
            raise ValueError('risk selection mismatch')
        if not np.allclose(upper, report['risk_upper'][name], atol=1e-12, rtol=0):
            raise ValueError('risk bound mismatch')
        if not np.allclose(report['design_thresholds'][name][int(eligible[0])], report['thresholds'][name], atol=1e-12, rtol=0):
            raise ValueError('threshold mismatch')
    blocks = {}
    keys = ('tp', 'fn', 'fp', 'tn')
    for arm in ('cardinality', 'conditional', 'facd', 'hgb'):
        rows = report['rows'][arm]
        if len(rows) != len(expected) or {(r['family'], r['seed'], r['severity']) for r in rows} != expected:
            raise ValueError('incomplete case matrix')
        counts = np.array([[sum(r['numeric'][k] for r in rows if r['seed'] == seed) for k in keys]
                           for seed in range(372000, 372016)])
        totals = counts.sum(axis=0)
        agg = report['aggregate'][arm]
        if any(agg[k] != v for k, v in zip(keys, totals, strict=True)):
            raise ValueError('aggregate mismatch')
        for row in rows:
            if sum(row['numeric'][k] for k in keys) != row['scored_points']:
                raise ValueError('coverage mismatch')
        for k in keys:
            if agg['event_counts'][k] != sum(r['event'][k] for r in rows):
                raise ValueError('event count mismatch')
        if not np.allclose([agg['recall'], agg['false_positive_rate']],
                           [totals[0] / totals[:2].sum(), totals[2] / totals[2:].sum()], rtol=0, atol=1e-12):
            raise ValueError('rate mismatch')
        blocks[arm] = counts
    draws = np.random.default_rng(414).integers(0, 16, (5000, 16))
    sampled = {arm: counts[draws].sum(axis=1) for arm, counts in blocks.items()}
    def recall(a):
        return a[:, 0] / a[:, :2].sum(axis=1)
    for arm in ('facd', 'hgb', 'conditional'):
        interval = np.quantile(recall(sampled['cardinality']) - recall(sampled[arm]), [.025, .975])
        target = report['paired'][arm]
        if not np.allclose(interval, target['ci95'], rtol=0, atol=1e-12):
            raise ValueError('paired interval mismatch')
    a = report['aggregate']
    statistical = (a['cardinality']['recall'] > max(.8399375, a['facd']['recall'], a['hgb']['recall'])
                   and a['cardinality']['false_positive_rate'] <= .0159102
                   and all(report['paired'][arm]['ci95'][0] > 0 for arm in ('facd', 'hgb', 'conditional')))
    def fpr(values):
        return values[:, 2] / values[:, 2:].sum(axis=1)
    fpr_interval = np.quantile(fpr(sampled['cardinality']) - fpr(sampled['conditional']), [.025, .975])
    if not np.allclose(fpr_interval, report['fpr_comparison']['ci95'], rtol=0, atol=1e-12):
        raise ValueError('FPR interval mismatch')
    statistical = bool(statistical and fpr_interval[1] <= .002)
    if report['statistical_passed'] != statistical:
        raise ValueError('gate mismatch')
    if report['accepted'] != bool(statistical and report['resources']['passed']):
        raise ValueError('acceptance mismatch')
    return {'sha256': hashlib.sha256(raw).hexdigest(), 'cases_per_arm': len(expected), 'accepted': report['accepted']}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('report', type=Path)
    print(json.dumps(audit(parser.parse_args().report)))
