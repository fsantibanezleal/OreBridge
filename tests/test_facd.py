"""Boundary tests for the preregistered FACD synthetic research adapter."""

import numpy as np
import pytest

from pipeline.stages.facd_experiment import (
    CALIBRATION_SEEDS, FIT_SEEDS, TEST_SEEDS, features,
)


def test_facd_seed_blocks_are_disjoint_and_frozen():
    assert not (set(FIT_SEEDS) & set(CALIBRATION_SEEDS))
    assert not (set(FIT_SEEDS) & set(TEST_SEEDS))
    assert not (set(CALIBRATION_SEEDS) & set(TEST_SEEDS))
    assert FIT_SEEDS == tuple(range(71000, 71016))
    assert CALIBRATION_SEEDS == tuple(range(72000, 72032))
    assert TEST_SEEDS == tuple(range(73000, 73016))


def test_facd_features_do_not_read_future_frames():
    rng = np.random.default_rng(41)
    values = rng.normal(size=(40, 16))
    valid = np.ones_like(values, dtype=bool)
    center, scale = np.zeros(16), np.ones(16)
    actual = features(values, valid, center, scale)
    changed = values.copy()
    changed[25:] = 1e8
    later = features(changed, valid, center, scale)
    assert np.array_equal(actual[:25], later[:25])


def test_facd_invalid_observations_are_explicit_and_do_not_poison_features():
    values = np.ones((12, 16))
    valid = np.ones_like(values, dtype=bool)
    values[6, 3] = np.nan
    valid[6, 3] = False
    actual = features(values, valid, np.zeros(16), np.ones(16))
    assert np.isfinite(actual).all()
    assert actual[6, 3] == 0
    assert actual[6, -16 + 3] == 0
    values[7, 4] = np.nan
    with pytest.raises(ValueError, match="valid FACD observations"):
        features(values, valid, np.zeros(16), np.ones(16))


def test_facd_rejects_invalid_normalization_and_dimensions():
    with pytest.raises(ValueError, match="matching"):
        features(np.ones((4, 15)), np.ones((4, 15), bool), np.zeros(16), np.ones(16))
    with pytest.raises(ValueError, match="scales"):
        features(np.ones((4, 16)), np.ones((4, 16), bool), np.zeros(16), np.zeros(16))
