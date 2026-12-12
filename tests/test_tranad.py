"""Contracts for the optional released-code-derived TranAD arm."""

import numpy as np
import pytest

pytest.importorskip("torch")

from pipeline.model.tranad import (  # noqa: E402
    TranADReleasedCode,
    normalize,
    score_windows,
    train_normalization,
    trailing_windows,
)


def test_training_range_is_fit_only_on_training_data_and_never_clips():
    low, span = train_normalization([np.array([[1.0, 4.0], [3.0, 4.0]])])
    assert low.tolist() == [1.0, 4.0]
    assert span[0] == 2.0
    assert span[1] > 0
    assert normalize(np.array([[5.0, 9.0]]), low, span).tolist() == [[2.0, 5.0 / span[1]]]


def test_trailing_windows_use_current_and_past_rows_only():
    source = np.arange(24, dtype=float).reshape(12, 2)
    before = trailing_windows(source)
    changed_future = source.copy()
    changed_future[8:] += 10_000
    after = trailing_windows(changed_future)
    np.testing.assert_array_equal(before[:8], after[:8])
    np.testing.assert_array_equal(before[7, -1], source[7])
    expected = np.concatenate((np.repeat(source[:1], 9, axis=0), source[:1]), axis=0)
    np.testing.assert_array_equal(before[0], expected)


def test_model_outputs_two_bounded_reconstructions_and_scores_channels():
    torch = pytest.importorskip("torch")
    torch.manual_seed(23)
    model = TranADReleasedCode(4).eval()
    windows = np.random.default_rng(8).normal(0.4, 0.1, size=(7, 10, 4)).astype(np.float32)
    first, second = model(torch.from_numpy(windows))
    assert first.shape == second.shape == (7, 1, 4)
    assert torch.isfinite(first).all() and torch.isfinite(second).all()
    assert torch.all((first >= 0) & (first <= 1))
    assert torch.all((second >= 0) & (second <= 1))
    scores = score_windows(model, windows, batch_size=3)
    assert scores.shape == (7, 4)
    assert np.isfinite(scores).all()


def test_model_refuses_wrong_window_contract():
    torch = pytest.importorskip("torch")
    model = TranADReleasedCode(4)
    with pytest.raises(ValueError, match="shape"):
        model(torch.zeros(3, 9, 4))
