import numpy as np
import pytest

from pipeline.stages import conditional_state_filter as base, peer_context_filter as pc


def test_context_excludes_target_and_invalid_peers():
    p = np.array([[.9, .8, .1, .9]])
    valid = np.array([[True, True, True, False]])
    assert pc.context(p, valid).tolist() == [[1, 1, 2, 2]]


def test_context_filter_matches_serial_and_is_causal():
    rng = np.random.default_rng(17)
    p = rng.uniform(0, 1, (60, 4))
    valid = rng.uniform(0, 1, p.shape) > .15
    counts = pc.Counts(4)
    counts.add(p, valid, rng.uniform(0, 1, p.shape) > .8)
    model = counts.model()
    assert np.allclose(model['contextual'].sum(axis=3), 1)
    bins, _ = base._prepare(p, valid)
    ctx = pc.context(p, valid)
    result = pc.score(model, p, valid)
    for c in range(4):
        posterior = None
        for t in range(len(p)):
            if not valid[t, c]:
                posterior = None
                assert np.isnan(result[t, c])
                continue
            if posterior is None:
                predicted = model['prior'][c]
                emission = model['emissions'][c, :, bins[t, c]]
            else:
                predicted = posterior @ model['transitions'][c]
                emission = model['contextual'][c, :, bins[t-1, c], bins[t, c], ctx[t, c]]
            posterior = predicted * emission
            posterior /= posterior.sum()
            assert result[t, c] == pytest.approx(posterior[1], abs=1e-12)
    assert np.allclose(pc.score(model, p[:25], valid[:25]), result[:25], equal_nan=True)
