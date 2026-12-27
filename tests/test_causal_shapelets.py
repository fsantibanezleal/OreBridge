import numpy as np
import pytest

from pipeline.stages import causal_shapelets as shape


def test_adversarial_shapelets_are_causal_and_reset_on_missing_data():
    rng = np.random.default_rng(43)
    p = rng.uniform(.01, .99, (40, 2))
    valid = np.ones_like(p, bool)
    valid[12, 0] = False
    centers = rng.normal(size=(2, 2, shape.CENTERS, shape.WINDOW))
    distances, usable = shape.distances(centers, p, valid)
    assert not usable[:7].any()
    assert not usable[12:20, 0].any() and usable[20, 0]
    t, c = 25, 1
    logits = np.log(p[t-7:t+1, c]) - np.log1p(-p[t-7:t+1, c])
    for z in range(2):
        expected = min(sum((a-b)**2 for a, b in zip(logits, center)) for center in centers[c, z])
        assert distances[t, c, z] == pytest.approx(expected)
    changed = p.copy()
    changed[26:] = .999
    np.testing.assert_allclose(shape.distances(centers, changed, valid)[0][:26], distances[:26])
    with pytest.raises(ValueError):
        shape.distances(centers[:, :, :, :-1], p, valid)
    centers[0, 0, 0, 0] = np.nan
    with pytest.raises(ValueError, match="partially"):
        shape.distances(centers, p, valid)
