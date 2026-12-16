from types import SimpleNamespace

import numpy as np

from pipeline.stages import healthy_subsequence as hs


def fixture():
    values = np.arange(40 * 16, dtype=float).reshape(40, 16) / 100
    return SimpleNamespace(observed=values, valid=np.ones(values.shape, bool))


def test_distance_matches_direct_reference_and_is_causal():
    case = fixture()
    center, scale = np.zeros(16), np.ones(16)
    bank = np.zeros((16, hs.REFERENCES, hs.WINDOW))
    bank[:, 1, :] = 1
    result = hs.distances(case, center, scale, bank)
    assert np.isnan(result[:hs.WINDOW - 1]).all()
    expected = min(np.mean((case.observed[:hs.WINDOW, 3] - ref) ** 2) for ref in bank[3])
    assert np.isclose(result[hs.WINDOW - 1, 3], expected)
    case.observed[25:] += 1000
    changed = hs.distances(case, center, scale, bank)
    np.testing.assert_allclose(result[:25], changed[:25], equal_nan=True)


def test_invalid_history_abstains_and_tail_ties_are_conservative():
    case = fixture()
    case.valid[15, 2] = False
    bank = np.zeros((16, hs.REFERENCES, hs.WINDOW))
    result = hs.distances(case, np.zeros(16), np.ones(16), bank)
    assert np.isnan(result[15:15 + hs.WINDOW, 2]).all()
    assert np.isfinite(result[15 + hs.WINDOW, 2])
    evidence = hs.tail_evidence(np.array([1., 2., 3.]), np.array([1., 1., 2.]))
    np.testing.assert_allclose(evidence, [0., np.log(2), np.log(4)])
