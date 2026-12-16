"""Boundary checks for the preregistered calibration experiment."""

import importlib.util
from pathlib import Path

import numpy as np
import pytest

SPEC = importlib.util.spec_from_file_location(
    "conditional_temporal", Path(__file__).resolve().parents[1] / "scripts/evaluate_conditional_temporal.py"
)
experiment = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(experiment)


def test_cutoff_uses_one_based_finite_sample_rank_and_strict_alarm():
    values = np.arange(1000, dtype=float)
    rank = min(1000, int(np.ceil(1001 * (1 - experiment.ALPHA))))
    assert experiment.cutoff(values) == values[rank - 1]
    for invalid in (values[:999], np.full(1000, np.nan), np.ones((1000, 1))):
        with pytest.raises(ValueError):
            experiment.cutoff(invalid)


def test_seed_groups_are_disjoint_and_case_matrix_is_complete():
    groups = (set(experiment.CALIBRATION), set(experiment.TEST), set(experiment.cctf.FIT_SEEDS),
              set(experiment.cctf.CALIBRATION_SEEDS), set(experiment.cctf.TEST_SEEDS))
    assert all(not a & b for i, a in enumerate(groups) for b in groups[i + 1:])
    cases = experiment.scenarios(experiment.TEST[0])
    assert len(cases) == 48
    assert len({(case.family, case.severity) for case in cases}) == 48


def test_mask_excludes_warmup_and_unsupported_channels():
    case = experiment.scenarios(experiment.TEST[0])[0]
    supported = np.zeros(experiment.cctf.CHANNELS, dtype=bool)
    supported[0] = True
    result = experiment.row(case, np.ones_like(case.valid), supported)
    assert result["numeric"]["tp"] + result["numeric"]["fp"] == int(case.valid[14:, 0].sum())
    assert result["scored_points"] == int(case.valid[14:, 0].sum())
