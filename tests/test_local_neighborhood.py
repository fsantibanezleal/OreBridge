import numpy as np
import pytest

from pipeline.stages.local_neighborhood import fit, score


def test_adversarial_local_neighborhood_matches_brute_force():
    rng = np.random.default_rng(4)
    x = rng.normal(size=(80, 16, 8))
    valid = np.zeros((80, 16), bool)
    valid[:, 0] = True
    fault = np.zeros_like(valid)
    fault[40:, 0] = True
    supported = np.arange(16) == 0
    model = fit([(x, valid, fault)], supported)
    query = x[:3].copy()
    actual = score(query, valid[:3], model)
    center, scale, _ = model[0]
    points = (x[:, 0]-center)/scale
    q = (query[:, 0]-center)/scale
    d = np.linalg.norm(q[:, None]-points[None, :], axis=2)
    healthy = np.maximum(np.sort(d[:, :40], axis=1)[:, :5].mean(axis=1), 1e-6)
    faulty = np.maximum(np.sort(d[:, 40:], axis=1)[:, :5].mean(axis=1), 1e-6)
    np.testing.assert_allclose(actual[:, 0], np.log(healthy)-np.log(faulty))
    assert np.isnan(actual[:, 1:]).all()
    with pytest.raises(ValueError, match="support"):
        fit([(x, valid, np.zeros_like(fault))], supported)
    query[0, 0, 0] = np.nan
    with pytest.raises(ValueError, match="nonfinite"):
        score(query, valid[:3], model)
