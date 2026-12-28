"""Generate manuscript tables and vector plots from frozen confirmation counts."""
import hashlib
import json
from collections import defaultdict
from pathlib import Path

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
SOURCE = ROOT / 'docs/research/results/joint-confirmation-20261227.json'
METHODS = ('joint', 'conditional', 'facd', 'hgb')
NAMES = ('Joint mixture', 'Conditional HMM', 'FACD', 'HGB')
EXPECTED = '43c27bb461804dc742c0fae3cfa858f5acdc830f3d60da0ee2390bdd4b70573d'


def counts(rows):
    return {k: sum(row['numeric'][k] for row in rows) for k in ('tp', 'fp', 'fn', 'tn')}


def rate(c, kind):
    a, b = ('tp', 'fn') if kind == 'recall' else ('fp', 'tn')
    return c[a] / (c[a] + c[b]) if c[a] + c[b] else None


def main():
    raw = SOURCE.read_bytes().replace(b'\r\n', b'\n')
    if hashlib.sha256(raw).hexdigest() != EXPECTED:
        raise ValueError('Confirmation artifact changed')
    data = json.loads(raw)
    identity = lambda row: (row['family'], row['seed'], row['severity'])
    expected_cases = {identity(row) for row in data['rows']['joint']}
    if len(expected_cases) != 768:
        raise ValueError('Duplicate or missing confirmation cases')
    for method in METHODS:
        if ({identity(row) for row in data['rows'][method]} != expected_cases or
                len(data['rows'][method]) != 768 or counts(data['rows'][method]) != {
                k: data['aggregate'][method][k] for k in ('tp', 'fp', 'fn', 'tn')}):
            raise ValueError(f'Inconsistent counts: {method}')
    out = HERE / 'figures'
    out.mkdir(exist_ok=True)
    plt.rcParams.update({'font.size': 9, 'axes.spines.top': False, 'axes.spines.right': False,
                         'pdf.fonttype': 42, 'figure.dpi': 120})

    def save(fig, name):
        fig.tight_layout()
        fig.savefig(out / (name + '.pdf'), metadata={'CreationDate': None, 'ModDate': None})
        plt.close(fig)

    for metric, title in [('recall', 'Pointwise recall'), ('false_positive_rate', 'Pointwise false-positive rate')]:
        fig, ax = plt.subplots(figsize=(5.8, 3.1))
        values = [data['aggregate'][m][metric] for m in METHODS]
        ax.bar(NAMES, values, color=['#245b78', '#6d818a', '#999999', '#b7b7b7'])
        ax.set_ylabel(title)
        ax.set_ylim(0, 1 if metric == 'recall' else max(values) * 1.25)
        save(fig, metric)

    fig, ax = plt.subplots(figsize=(5.8, 3.1))
    for i, method in enumerate(METHODS[1:]):
        r = data['paired'][method]
        lo, hi = r['ci95']
        ax.errorbar(r['difference'], i, xerr=[[r['difference']-lo], [hi-r['difference']]], fmt='o', color='#245b78', capsize=3)
    ax.axvline(0, color='black', linestyle=':')
    ax.set_yticks(range(3), NAMES[1:])
    ax.set_xlabel('Joint minus comparator recall, 95% seed-block interval')
    save(fig, 'paired')

    for field, metric, name in [('family', 'recall', 'family-recall'), ('family', 'fpr', 'family-fpr'),
                                ('severity', 'recall', 'severity-recall')]:
        groups = []
        for method in METHODS:
            grouped = defaultdict(list)
            for row in data['rows'][method]:
                grouped[row[field]].append(row)
            groups.append(grouped)
        labels = sorted(groups[0])
        fig, ax = plt.subplots(figsize=(8.5, 3.8))
        for i, (group, label) in enumerate(zip(groups, NAMES)):
            values = [rate(counts(group[key]), 'recall' if metric == 'recall' else 'fpr') for key in labels]
            ax.plot(range(len(labels)), [float('nan') if v is None else v for v in values], marker='o', ms=3,
                    linestyle=['-', '--', '-.', ':'][i], label=label)
        ax.set_xticks(range(len(labels)), [str(v) for v in labels], rotation=45 if field == 'family' else 0, ha='right' if field == 'family' else 'center')
        ax.set_ylabel('Recall' if metric == 'recall' else 'False-positive rate')
        ax.set_xlabel(field.capitalize())
        ax.legend(fontsize=7)
        save(fig, name)

    lines = [r'\begin{tabular}{lrrrrr}', r'\toprule',
             r'Method & Recall & FPR & Precision & Event F1 & Scored \\', r'\midrule']
    for method, name in zip(METHODS, NAMES):
        r = data['aggregate'][method]
        lines.append(f"{name} & {r['recall']:.6f} & {r['false_positive_rate']:.6f} & "
                     f"{r['precision']:.6f} & {r['event_f1']:.6f} & {r['scored_points']} \\\\")
    lines.extend([r'\bottomrule', r'\end{tabular}'])
    (HERE / 'results-table.tex').write_text('\n'.join(lines) + '\n', encoding='utf-8')
    paired = [r'\begin{tabular}{lrrr}', r'\toprule',
              r'Comparator & Difference & Lower & Upper \\', r'\midrule']
    for method, name in zip(METHODS[1:], NAMES[1:]):
        r = data['paired'][method]
        paired.append(f"{name} & {r['difference']:.6f} & {r['ci95'][0]:.6f} & {r['ci95'][1]:.6f} \\\\")
    paired.extend([r'\bottomrule', r'\end{tabular}'])
    (HERE / 'paired-table.tex').write_text('\n'.join(paired) + '\n', encoding='utf-8')
    confusion = [r'\begin{tabular}{lrrrr}', r'\toprule',
                 r'Method & TP & FP & FN & TN \\', r'\midrule']
    for method, name in zip(METHODS, NAMES):
        r = data['aggregate'][method]
        confusion.append(f"{name} & {r['tp']} & {r['fp']} & {r['fn']} & {r['tn']} \\\\")
    confusion.extend([r'\bottomrule', r'\end{tabular}'])
    (HERE / 'counts-table.tex').write_text('\n'.join(confusion) + '\n', encoding='utf-8')
    splits = [r'\begin{tabular}{lrrr}', r'\toprule',
              r'Partition & First seed & Last seed & Seeds \\', r'\midrule']
    for key in ('fit', 'stack', 'calibration', 'test'):
        values = data[key]
        splits.append(f"{key.capitalize()} & {min(values)} & {max(values)} & {len(values)} \\\\")
    splits.extend([r'\bottomrule', r'\end{tabular}'])
    (HERE / 'split-table.tex').write_text('\n'.join(splits) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
