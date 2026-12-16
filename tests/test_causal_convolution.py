"""Independent scalar and causal checks for the convolution experiment."""
import numpy as np

from pipeline.stages import causal_convolution as cc


def test_adversarial_convolution_causality_and_missing_windows():
    rng = np.random.default_rng(5)
    y = rng.normal(size=(60, 16))
    valid = np.ones_like(y, dtype=bool)
    valid[25, 3] = False
    center, scale = np.zeros(16), np.ones(16)
    _, features, admitted = cc.transform(y, valid, center, scale)
    assert not admitted[:19].any()
    assert not admitted[25:45, 3].any() and admitted[45, 3]
    assert admitted[30, 4]
    changed = y.copy()
    changed[40:] += 100
    _, other, _ = cc.transform(changed, valid, center, scale)
    np.testing.assert_allclose(features[:40], other[:40])
    weights, bias = cc.kernels()
    for k, dilation in enumerate(cc.DILATIONS):
        t, channel, kernel = 50, 2, 3
        projections = [sum(y[t - offset - (4 - i) * dilation, channel] * weights[k, kernel, i]
                           for i in range(5)) + bias[k, kernel] for offset in range(4)]
        block = k * 24
        np.testing.assert_allclose(features[t, channel, block + kernel], projections[0])
        np.testing.assert_allclose(features[t, channel, block + 8 + kernel], np.mean(projections))
        np.testing.assert_allclose(features[t, channel, block + 16 + kernel], max(projections))
