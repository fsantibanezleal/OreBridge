"""Contract and causal-boundary tests for the preregistered CCTF candidate."""

from types import SimpleNamespace

import numpy as np
import pytest

from pipeline.model.scenarios import FAMILIES, generate
from pipeline.stages.cctf_experiment import (
    CALIBRATION_SEEDS,
    EPOCHS,
    FIT_SEEDS,
    INPUTS,
    TEST_SEEDS,
    _matches_environment_pin,
    causal_inputs,
    score,
    validate_seed_blocks,
    _torch_model,
)


def test_cctf_environment_accepts_only_the_pinned_torch_cpu_build():
    assert _matches_environment_pin("torch", "2.15.0", "2.15.0")
    assert _matches_environment_pin("torch", "2.15.0", "2.15.0+cpu")
    assert not _matches_environment_pin("torch", "2.15.0", "2.15.1+cpu")
    assert not _matches_environment_pin("torch", "2.15.0", "2.15.0+cu132")
    assert not _matches_environment_pin("numpy", "2.2.6", "2.2.6+cpu")


def test_cctf_seed_blocks_and_registered_test_matrix_are_frozen():
    validate_seed_blocks()
    assert FIT_SEEDS == tuple(range(81000, 81016))
    assert CALIBRATION_SEEDS == tuple(range(82000, 82032))
    assert TEST_SEEDS == tuple(range(83000, 83016))
    assert len(FAMILIES) == 12
    assert EPOCHS == 20


def test_cctf_features_are_finite_causal_and_75_wide():
    scenario = generate(family="healthy", seed=1001)
    center = np.nanmean(np.where(scenario.valid, scenario.observed, np.nan), axis=0)
    scale = np.nanstd(np.where(scenario.valid, scenario.observed, np.nan), axis=0, ddof=1)
    actual = causal_inputs(scenario, center, np.maximum(scale, 1e-9))
    changed = scenario.observed.copy()
    changed[81:] = changed[81:] + 10000.0
    later_scenario = SimpleNamespace(**vars(scenario))
    later_scenario.observed = changed
    later = causal_inputs(later_scenario, center, np.maximum(scale, 1e-9))
    assert actual.shape == (len(scenario.observed), INPUTS)
    assert np.isfinite(actual).all()
    np.testing.assert_array_equal(actual[:81], later[:81])


def test_cctf_left_padding_never_reads_future_frames():
    torch, Model = _torch_model()
    torch.set_num_threads(1)
    torch.manual_seed(417)
    model = Model().eval()
    original = torch.randn(1, INPUTS, 64)
    changed = original.clone()
    changed[:, :, 32:] += 1_000_000
    with torch.inference_mode():
        before = model(original).numpy()
        after = model(changed).numpy()
    np.testing.assert_array_equal(before[:, :, :32], after[:, :, :32])


def test_cctf_ablation_removes_only_factor_residual_inputs():
    scenario = generate(family="healthy", seed=1002)
    center = np.nanmean(np.where(scenario.valid, scenario.observed, np.nan), axis=0)
    scale = np.maximum(np.nanstd(np.where(scenario.valid, scenario.observed, np.nan), axis=0, ddof=1), 1e-9)
    full = causal_inputs(scenario, center, scale)
    ablated = causal_inputs(scenario, center, scale, ablation="no-factor-residuals")
    np.testing.assert_array_equal(ablated[:, :48], full[:, :48])
    np.testing.assert_array_equal(ablated[:, 59:], full[:, 59:])
    assert np.count_nonzero(ablated[:, 48:59]) == 0


def test_cctf_rejects_unknown_ablation():
    scenario = generate(family="healthy", seed=1003)
    with pytest.raises(ValueError, match="unknown CCTF ablation"):
        causal_inputs(scenario, np.zeros(16), np.ones(16), ablation="magic")


def test_cctf_scoring_zeroes_invalid_and_unsupported_channels():
    torch, _ = _torch_model()
    scenario = generate(family="healthy", seed=1004)
    observed, valid = scenario.observed.copy(), scenario.valid.copy()
    observed[12, 0] = np.nan
    valid[12, 0] = False
    input_scenario = SimpleNamespace(**vars(scenario))
    input_scenario.observed = observed
    input_scenario.valid = valid

    class ZeroModel(torch.nn.Module):
        def forward(self, values):
            return values.new_zeros((values.shape[0], 16, values.shape[2]))

    supported = np.zeros(16, dtype=bool)
    supported[0] = True
    probabilities, elapsed, timing = score(
        {"model": ZeroModel(), "center": np.zeros(16), "scale": np.ones(16),
         "supported": supported}, input_scenario
    )
    assert probabilities.shape == input_scenario.valid.shape
    assert elapsed >= 0 and set(timing) == {
        "feature_prepare_ms", "tensor_copy_ms", "forward_ms", "postprocess_ms"
    }
    assert probabilities[12, 0] == 0.0
    assert np.all(probabilities[:, 1:] == 0.0)
    assert probabilities[11, 0] == pytest.approx(0.5)
