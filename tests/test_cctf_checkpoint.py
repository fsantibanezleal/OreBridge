"""Adversarial checks for the restricted frozen-checkpoint reader."""
import os
import pickle

import numpy as np
import pytest

from scripts.cctf_checkpoint import _CheckpointReader, _rebuild_tensor, read_checkpoint


def test_frozen_checkpoint_has_expected_readonly_tensors():
    state = read_checkpoint("docs/research/results/orebridge-cctf-20261215.pt")
    assert sum(t.size for t in state["candidate"].values()) == 4672
    assert state["candidate"]["conv1.weight"].shape == (16, 75, 3)
    assert not state["candidate"]["conv1.weight"].flags.writeable
    assert state["candidate_normalization"]["supported"].dtype == np.bool_


def test_pickle_cannot_resolve_executable_globals():
    payload = pickle.dumps(os.system)
    with pytest.raises(ValueError, match="unsupported checkpoint global"):
        _CheckpointReader(payload, None, "").load()


@pytest.mark.parametrize("offset,shape,stride", [
    (0, (5,), (1,)), (0, (2, 3), (3, 1)), (-1, (1,), (1,)),
    (0, (2,), (-1,)), (0, (2, 2), (1,)),
])
def test_tensor_views_cannot_escape_storage(offset, shape, stride):
    with pytest.raises(ValueError):
        _rebuild_tensor(np.zeros(4, dtype="<f4"), offset, shape, stride, False, {})


def test_tensor_view_preserves_strides():
    data = np.arange(8, dtype="<f4")
    tensor = _rebuild_tensor(data, 1, (2, 2), (3, 1), False, {})
    np.testing.assert_array_equal(tensor, [[1, 2], [4, 5]])
