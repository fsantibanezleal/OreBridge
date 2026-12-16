import numpy as np
import pytest

from pipeline.stages import fault_likelihood_bank as bank


def test_adversarial_features_are_causal_and_missing_values_do_not_leak():
    rng = np.random.default_rng(41)
    y = rng.normal(size=(30, 16))
    valid = np.ones_like(y, dtype=bool)
    valid[3, 2] = False
    p = np.full_like(y, .4)
    x = bank.features(y, valid, p, np.zeros(16), np.ones(16))
    y[15:] = 1000
    y[3, 2] = np.nan
    altered = bank.features(y, valid, p, np.zeros(16), np.ones(16))
    np.testing.assert_allclose(x[:15], altered[:15])
    assert np.isfinite(altered).all()
    with pytest.raises(ValueError):
        bank.features(y, np.ones_like(valid), p, np.zeros(16), np.ones(16))


def test_adversarial_regularized_bank_handles_sparse_sign_and_refuses_no_classes():
    rng = np.random.default_rng(42)
    valid = np.ones((200, 16), dtype=bool)
    y = rng.normal(size=valid.shape)
    labels = y > 1
    x = bank.features(y, valid, np.full_like(y, .5), np.zeros(16), np.ones(16))
    moments = bank.Moments(np.ones(16, dtype=bool))
    with pytest.raises(ValueError):
        moments.model()
    moments.add(x, valid, labels)
    scores = bank.score(x, valid, moments.model())
    assert np.isfinite(scores).all() and np.all((scores >= 0) & (scores <= 1))
    valid[0, 0] = False
    assert np.isnan(bank.score(x, valid, moments.model())[0, 0])
