from types import SimpleNamespace

import numpy as np

from pipeline.stages import joint_temporal_trees as jt


def test_causal_features_and_complete_history_refusal():
    values = np.arange(40 * 16, dtype=float).reshape(40, 16)
    case = SimpleNamespace(observed=values, valid=np.ones(values.shape, bool))
    x, admitted = jt.features(case, np.zeros(16), np.ones(16))
    assert not admitted[:12].any() and admitted[12:].all()
    np.testing.assert_array_equal(x[12, -16:], values[0])
    case.observed[25:] += 1000
    changed, _ = jt.features(case, np.zeros(16), np.ones(16))
    np.testing.assert_array_equal(x[:25], changed[:25])
    case.valid[15, 2] = False
    _, admitted = jt.features(case, np.zeros(16), np.ones(16))
    assert not admitted[15:28].any() and admitted[28]
