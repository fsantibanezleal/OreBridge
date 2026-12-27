import numpy as np
import pytest

from pipeline.model.scenarios import generate
from pipeline.stages import structured_innovation as si


def test_adversarial_causal_prefix_and_missing_observations():
    train = [generate(family="healthy", seed=s) for s in range(1201000, 1201003)]
    model = si.fit((s.observed, s.valid) for s in train)
    case = generate(family="bias", seed=1204010)
    score, support = si.projections(model, case.observed, case.valid)
    prefix, prefix_support = si.projections(model, case.observed[:90], case.valid[:90])
    np.testing.assert_allclose(score[:90], prefix, rtol=1e-12, atol=1e-12)
    np.testing.assert_array_equal(support[:90], prefix_support)
    changed = case.observed.copy()
    changed[90:] *= 100
    actual, _ = si.projections(model, changed, case.valid)
    np.testing.assert_allclose(score[:90], actual[:90])
    valid = case.valid.copy()
    valid[70:80, 5] = False
    changed[70:80, 5] = np.nan
    result, _ = si.projections(model, changed, valid)
    assert np.isfinite(result).all()


def test_adversarial_invalid_training_and_inference_are_refused():
    case = generate(family="healthy", seed=1201000)
    with pytest.raises(ValueError):
        si.fit([(case.observed[:5], case.valid[:5])])
    model = si.fit([(case.observed, case.valid)])
    bad = case.observed.copy()
    bad[5, 0] = np.nan
    with pytest.raises(ValueError):
        si.projections(model, bad, case.valid)
    with pytest.raises(ValueError):
        si.projections({**model, "variance": np.zeros(16)}, case.observed, case.valid)

def test_adversarial_onset_projection_matches_known_weighted_residual():
    c = len(si.NOMINAL)
    model = {"center": np.zeros(c), "transition": np.eye(c) * .5, "variance": np.ones(c)}
    observed = np.zeros((3, c))
    observed[2, 4] = 2 * si.NOMINAL[4]
    score, support = si.projections(model, observed, np.ones_like(observed, dtype=bool))
    assert score[2, 4] == pytest.approx(4.)
    assert np.count_nonzero(score[2]) == 1
    assert support[2, 4] == pytest.approx(1 / 12)
