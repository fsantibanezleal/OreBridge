"""Confirm the independent-emission variant on a fresh frozen test block."""
import argparse
import hashlib
import json
from pathlib import Path

import evaluate_conditional_state_filter as experiment


def run(root, native_library):
    if not native_library:
        raise ValueError('the confirmation requires the native reference reader')
    old_cal, old_test = experiment.CAL, experiment.TEST
    experiment.CAL = tuple(range(172000, 172032))
    experiment.TEST = tuple(range(173000, 173016))
    try:
        if set(experiment.CAL + experiment.TEST) & set(old_cal + old_test + experiment.FIT):
            raise ValueError('confirmation seed overlap')
        result = experiment.run(root, native_library, primary='independent')
    finally:
        experiment.CAL, experiment.TEST = old_cal, old_test
    primary, conditional = result['aggregate']['independent'], result['aggregate']['conditional']
    ablation_passed = (primary['recall'] >= conditional['recall']
                       and primary['false_positive_rate'] <= conditional['false_positive_rate'])
    result['confirmation_runner_sha256'] = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
    result['ablation_passed'] = bool(ablation_passed)
    result['accepted'] = bool(result['accepted'] and ablation_passed)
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
    print(json.dumps({key: result[key] for key in ('aggregate', 'paired', 'resources', 'accepted')}))
