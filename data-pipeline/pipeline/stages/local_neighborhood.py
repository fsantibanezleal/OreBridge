"""Bounded causal neighborhood evidence over the likelihood-bank features."""

import numpy as np
from scipy.spatial import cKDTree

from .fault_likelihood_bank import features

__all__ = ["features", "fit", "score"]


def fit(blocks, supported):
    """Fit balanced, deterministic class prototypes without retaining test data."""
    supported = np.asarray(supported, bool)
    if supported.shape != (16,):
        raise ValueError("invalid supported channels")
    buckets = [[] for _ in range(16)]
    labels = [[] for _ in range(16)]
    for x, valid, fault in blocks:
        x, valid, fault = np.asarray(x, float), np.asarray(valid, bool), np.asarray(fault, bool)
        if valid.ndim != 2 or valid.shape[1] != 16 or x.shape != (*valid.shape, 8) or fault.shape != valid.shape:
            raise ValueError("invalid training block")
        if not np.isfinite(x[valid]).all():
            raise ValueError("nonfinite training evidence")
        for c in np.flatnonzero(supported):
            buckets[c].append(x[valid[:, c], c])
            labels[c].append(fault[valid[:, c], c])
    rng = np.random.default_rng(37)
    model = [None] * 16
    for c in np.flatnonzero(supported):
        x, y = np.concatenate(buckets[c]), np.concatenate(labels[c])
        if min(np.count_nonzero(y), np.count_nonzero(~y)) < 5:
            raise ValueError("insufficient class support")
        center = np.median(x, axis=0)
        scale = np.maximum(np.median(np.abs(x-center), axis=0), .001)
        trees = []
        for state in (False, True):
            points = x[y == state]
            if len(points) > 2048:
                points = points[rng.choice(len(points), 2048, replace=False)]
            trees.append(cKDTree((points-center)/scale))
        model[c] = (center, scale, trees)
    return model


def score(x, valid, model):
    x, valid = np.asarray(x, float), np.asarray(valid, bool)
    if valid.ndim != 2 or valid.shape[1] != 16 or x.shape != (*valid.shape, 8) or len(model) != 16:
        raise ValueError("invalid neighborhood evidence")
    if not np.isfinite(x[valid]).all():
        raise ValueError("nonfinite neighborhood evidence")
    out = np.full(valid.shape, np.nan)
    for c, entry in enumerate(model):
        if entry is None or not valid[:, c].any():
            continue
        center, scale, trees = entry
        points = (x[valid[:, c], c]-center)/scale
        distances = [np.maximum(tree.query(points, k=5, eps=0, workers=1)[0].mean(axis=1), 1e-6)
                     for tree in trees]
        out[valid[:, c], c] = np.log(distances[0]) - np.log(distances[1])
    return out
