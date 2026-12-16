"""Prospectively confirm the frozen cardinality correction."""
import argparse
import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / 'data-pipeline'), str(ROOT / 'scripts')]
import evaluate_conditional_state_filter as experiment  # noqa: E402
from pipeline.stages import conditional_state_filter as base, cardinality_filter as cardinality  # noqa: E402


def run(root, native):
    if not native:
        raise ValueError('native reference required')
    old = experiment.CAL, experiment.TEST, base.Counts, base.score
    original_score = base.score
    experiment.CAL = tuple(range(272000, 272032))
    experiment.TEST = tuple(range(273000, 273016))
    if set(experiment.CAL + experiment.TEST) & set(experiment.FIT + old[0] + old[1]):
        raise ValueError('seed overlap')
    base.Counts = cardinality.Counts

    def score(model, probabilities, valid, *, independent=False):
        return original_score(model, probabilities, valid) if independent else cardinality.correct(original_score(model, probabilities, valid), valid, model)

    base.score = score
    try:
        result = experiment.run(root, native)
    finally:
        experiment.CAL, experiment.TEST, base.Counts, base.score = old
    for key in ('rows', 'aggregate', 'thresholds'):
        result[key]['cardinality'] = result[key].pop('conditional')
        result[key]['conditional'] = result[key].pop('independent')
    from pipeline.stages.gcrc_experiment import _paired_recall
    comparison = _paired_recall(result['rows']['cardinality'], result['rows']['conditional'])
    from evaluate_conditional_confirmation import paired_fpr
    fpr = paired_fpr(result['rows']['cardinality'], result['rows']['conditional'])
    passed = comparison['ci95'][0] > 0 and fpr['ci95'][1] <= .002
    result['schema'] = 'orebridge.cardinality-confirmation/v1'
    result['fpr_comparison'] = fpr
    result['primary'] = 'cardinality'
    result['comparison'] = comparison
    result['comparison_passed'] = bool(passed)
    result['accepted'] = bool(result['accepted'] and passed)
    result['cardinality_source_sha256'] = hashlib.sha256((ROOT / 'data-pipeline/pipeline/stages/cardinality_filter.py').read_bytes()).hexdigest()
    result['cardinality_runner_sha256'] = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
    return result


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
    print(json.dumps({k: result[k] for k in ('aggregate', 'paired', 'comparison', 'resources', 'accepted')}))
