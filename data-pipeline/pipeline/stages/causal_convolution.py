"""Causal random convolution features for the frozen synthetic experiment."""
import time

import numpy as np

from . import facd_experiment as facd
from .plant_evaluate import finite_history

DILATIONS = (1, 2, 4)
WARMUP = 19


def kernels():
    rng = np.random.default_rng(8721)
    weights = rng.normal(size=(3, 8, 5))
    weights[:, :4] -= weights[:, :4].mean(axis=2, keepdims=True)
    return weights, rng.normal(size=(3, 8))


def transform(values, valid, center, scale, *, shuffled=False):
    y, mask = np.asarray(values, float), np.asarray(valid, bool)
    base = facd.features(y, mask, center, scale)
    z = (np.where(mask, y, center) - center) / scale
    weights, biases = kernels()
    features = np.zeros((len(y), facd.CHANNELS, 72))
    admitted = np.zeros(mask.shape, dtype=bool)
    if len(y) <= WARMUP:
        return base, features, admitted
    for k, dilation in enumerate(DILATIONS):
        span = 4 * dilation + 1
        windows = np.lib.stride_tricks.sliding_window_view(z, span, axis=0)[..., ::dilation]
        if shuffled:
            windows = windows[..., [2, 4, 0, 3, 1]]
        projection = np.einsum('tck,dk->tcd', windows, weights[k]) + biases[k]
        pooled = np.lib.stride_tricks.sliding_window_view(projection, 4, axis=0)
        block = np.concatenate((projection[3:], pooled.mean(axis=-1), pooled.max(axis=-1)), axis=2)
        offset = span + 2
        features[offset:, :, k * 24:(k + 1) * 24] = block
    validity = np.lib.stride_tricks.sliding_window_view(mask, WARMUP + 1, axis=0)
    admitted[WARMUP:] = validity.all(axis=-1)
    return base, features, admitted


def scenario_features(case, center, scale, *, shuffled=False):
    values = finite_history(np.where(case.valid, case.observed, np.nan))
    return transform(values, case.valid, center, scale, shuffled=shuffled)


def score(bundle, case, *, shuffled=False):
    started = time.perf_counter()
    base, temporal, valid = scenario_features(case, bundle['center'], bundle['scale'], shuffled=shuffled)
    transformed = time.perf_counter()
    scores = np.full(valid.shape, np.nan)
    for j, model in enumerate(bundle['models']):
        if model is not None and valid[:, j].any():
            x = np.concatenate((base[valid[:, j]], temporal[valid[:, j], j]), axis=1)
            scores[valid[:, j], j] = model.predict_proba(x)[:, 1]
    finished = time.perf_counter()
    return scores, valid, ((transformed - started) * 1000, (finished - transformed) * 1000)
