from itertools import product

import numpy as np
import pytest

from pipeline.stages.conditional_state_filter import Counts, _prepare, score, score_serial


def test_forward_matches_explicit_state_path_sum():
    p = np.array([[.02], [.2], [.9], [.98]])
    valid = np.ones_like(p, dtype=bool)
    counts = Counts(1)
    counts.add(p, valid, [[False], [False], [True], [True]])
    model = counts.model()
    bins, _ = _prepare(p, valid)
    actual = score(model, p, valid)[:, 0]
    for n in range(1, len(p) + 1):
        weights = np.zeros(2)
        for path in product(range(2), repeat=n):
            weight = model['prior'][0, path[0]] * model['emissions'][0, path[0], bins[0, 0]]
            for t in range(1, n):
                weight *= model['transitions'][0, path[t-1], path[t]]
                weight *= model['conditional'][0, path[t], bins[t-1, 0], bins[t, 0]]
            weights[path[-1]] += weight
        assert actual[n-1] == pytest.approx(weights[1] / weights.sum())


def test_missing_resets_and_future_cannot_change_past():
    p = np.array([[.1], [.8], [.9], [.3]])
    valid = np.array([[True], [False], [True], [True]])
    counts = Counts(1)
    counts.add(p, valid, [[False], [False], [True], [True]])
    model = counts.model()
    full = score(model, p, valid)
    assert np.isnan(full[1, 0])
    assert full[2, 0] == pytest.approx(score(model, p[2:3], valid[2:3])[0, 0])
    np.testing.assert_allclose(full[:3], score(model, p[:3], valid[:3]), equal_nan=True)
    with pytest.raises(ValueError):
        score(model, [[float('nan')]], [[True]])


@pytest.mark.parametrize('independent', [False, True])
def test_prefix_products_match_serial_with_gaps(independent):
    rng = np.random.default_rng(714)
    p = rng.random((127, 16))
    valid = rng.random(p.shape) > .15
    counts = Counts(16)
    counts.add(p, valid, rng.random(p.shape) > .8)
    model = counts.model()
    np.testing.assert_allclose(score(model, p, valid, independent=independent),
                               score_serial(model, p, valid, independent=independent),
                               atol=1e-12, rtol=1e-12, equal_nan=True)
