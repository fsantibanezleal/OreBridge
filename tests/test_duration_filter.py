import numpy as np
import pytest

from pipeline.stages import duration_filter as df, conditional_state_filter as base


def test_duration_matches_independent_forward_and_resets():
    rng = np.random.default_rng(41)
    p = rng.uniform(0, 1, (70, 3))
    valid = rng.uniform(0, 1, p.shape) > .15
    labels = rng.uniform(0, 1, p.shape) > .7
    counts = df.Counts(3)
    counts.add(p, valid, labels)
    model = counts.model()
    assert np.allclose(model['duration_transition'].sum(axis=-1), 1)
    bins, _ = base._prepare(p, valid)
    result = df.score(model, p, valid)
    for c in range(3):
        posterior = None
        for t in range(len(p)):
            if not valid[t, c]:
                posterior = None
                assert np.isnan(result[t, c])
                continue
            if posterior is None:
                predicted = model['duration_prior'][c]
                emission = model['emissions'][c, :, bins[t, c]]
            else:
                predicted = posterior @ model['duration_transition'][c]
                emission = model['conditional'][c, :, bins[t-1, c], bins[t, c]]
            posterior = predicted * np.repeat(emission, 2)
            posterior /= posterior.sum()
            assert result[t, c] == pytest.approx(posterior[2:].sum(), abs=1e-12)
    assert np.allclose(df.score(model, p[:30], valid[:30]), result[:30], equal_nan=True)


def test_duration_entry_and_sustained_counts_and_invalid_inputs():
    p = np.full((5, 1), .5)
    valid = np.ones_like(p, bool)
    counts = df.Counts(1)
    counts.add(p, valid, np.array([[0], [0], [0], [1], [1]]))
    assert counts.phase[0, 0, 0, 0] == 1
    assert counts.phase[0, 0, 1, 0] == 1
    assert counts.phase[0, 0, 1, 1] == 1
    assert counts.phase[0, 1, 0, 1] == 1
    with pytest.raises(ValueError):
        df.score(counts.model(), np.array([[np.nan]]), np.ones((1, 1), bool))
    assert df.score(counts.model(), p[:0], valid[:0]).shape == (0, 1)
