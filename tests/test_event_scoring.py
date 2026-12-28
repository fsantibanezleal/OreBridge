"""The frozen event score is a channel-aggregated time-step score."""
import os
from pathlib import Path
import subprocess
import sys
from types import SimpleNamespace

import numpy as np

from scripts.evaluate_conditional_temporal import WARMUP, row


def counts(value):
    return {k: value[k] for k in ('tp', 'fp', 'fn', 'tn')}


def test_adversarial_event_score_does_not_match_channels_or_count_episodes():
    shape = (WARMUP + 4, 2)
    truth = np.zeros(shape, dtype=bool)
    alarms = np.zeros(shape, dtype=bool)
    valid = np.ones(shape, dtype=bool)
    truth[WARMUP:WARMUP + 2, 0] = True
    alarms[WARMUP:WARMUP + 3, 1] = True
    case = SimpleNamespace(fault=truth, valid=valid, family='test', seed=1, severity=1)
    result = row(case, alarms, np.ones(2, dtype=bool))
    assert counts(result['numeric']) == {'tp': 0, 'fp': 3, 'fn': 2, 'tn': 3}
    # Two adjacent wrong-channel alarms are two true-positive time steps.
    # The masked warmup contributes only true negatives to this score.
    assert counts(result['event']) == {'tp': 2, 'fp': 1, 'fn': 0, 'tn': WARMUP + 1}
    assert result['detection_delay_s'] is None
    valid[WARMUP + 2, :] = False
    masked = row(case, alarms, np.ones(2, dtype=bool))
    assert counts(masked['event']) == {'tp': 2, 'fp': 0, 'fn': 0, 'tn': WARMUP + 2}


def test_adversarial_confirmation_cli_imports_without_pythonpath():
    root = Path(__file__).resolve().parents[1]
    env = {k: v for k, v in os.environ.items() if k != "PYTHONPATH"}
    result = subprocess.run([sys.executable, "-B", str(root / "scripts/verify_joint_confirmation.py"), "--help"],
                            cwd=root, env=env, capture_output=True, text=True, timeout=30, check=False)
    assert result.returncode == 0, result.stderr
    assert "report" in result.stdout
