import numpy as np
import pytest

from pipeline.model.scenarios import generate
from pipeline.stages import peer_reconstruction as peer


def test_peer_reconstruction_is_causal_and_excludes_target():
    case = generate(seed=31)
    raw = peer.residuals(case.observed, case.valid)
    prefix = peer.residuals(case.observed[:80], case.valid[:80])
    np.testing.assert_allclose(raw[:80], prefix, equal_nan=True)
    changed = case.observed.copy()
    changed[60, 6] += 100
    altered = peer.residuals(changed, case.valid)
    assert altered[60, 6] - raw[60, 6] == pytest.approx(100)
    assert np.isnan(raw[:, 0]).all()  # no earlier same-group peer


def test_peer_reconstruction_uses_only_valid_aligned_peers():
    case = generate(seed=32)
    mask = case.valid.copy()
    mask[:, :12] = False
    mask[:, 6] = True
    assert np.isnan(peer.residuals(case.observed, mask)[:, 6]).all()
    mask[:, 0] = True
    result = peer.residuals(case.observed, mask)
    t = 40
    expected = case.observed[t, 6] - case.observed[t - peer.DELAYS[6], 0] / peer.NOMINAL[0] * peer.NOMINAL[6]
    assert result[t, 6] == pytest.approx(expected)
    with pytest.raises(ValueError):
        peer.residuals(case.observed, mask, shift=-1)


def test_scores_are_prefix_invariant_and_missing_is_not_evidence():
    model = peer.fit()
    case = generate(family="bias", seed=33)
    from dataclasses import replace

    full = peer.score(model, case)
    prefix = peer.score(model, replace(case, observed=case.observed[:90], valid=case.valid[:90]))
    np.testing.assert_allclose(full[:90], prefix, equal_nan=True, atol=1e-10)
    assert np.isnan(full[:, 0]).all()
