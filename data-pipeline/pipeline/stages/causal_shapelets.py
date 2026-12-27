"""Bounded causal class-prototype distances for research-only fault scoring."""

import numpy as np
from sklearn.cluster import KMeans

from . import conditional_state_filter as base

WINDOW = 8
CENTERS = 4
CAP = 512


def windows(probabilities, valid):
    _, valid = base._prepare(probabilities, valid)
    p = np.asarray(probabilities, float)
    p = np.clip(np.where(valid, p, .5), 1e-6, 1 - 1e-6)
    logits = np.log(p) - np.log1p(-p)
    n, channels = valid.shape
    values = np.zeros((n, channels, WINDOW))
    complete = np.zeros_like(valid)
    if n >= WINDOW:
        values[WINDOW-1:] = np.lib.stride_tricks.sliding_window_view(logits, WINDOW, axis=0)
        complete[WINDOW-1:] = np.lib.stride_tricks.sliding_window_view(valid, WINDOW, axis=0).all(axis=-1)
    return values, complete


def fit(examples):
    rng = np.random.default_rng(43)
    pools = None
    for probabilities, valid, labels in examples:
        values, complete = windows(probabilities, valid)
        labels = np.asarray(labels, bool)
        if labels.shape != complete.shape:
            raise ValueError("label shape mismatch")
        if pools is None:
            pools = [[[] for _ in range(2)] for _ in range(complete.shape[1])]
        if len(pools) != complete.shape[1]:
            raise ValueError("channel count mismatch")
        for c, groups in enumerate(pools):
            for z in range(2):
                rows = values[complete[:, c] & (labels[:, c] == bool(z)), c]
                if len(rows):
                    groups[z].append(rows)
    if pools is None:
        raise ValueError("training examples required")
    centers = np.full((len(pools), 2, CENTERS, WINDOW), np.nan)
    for c, groups in enumerate(pools):
        if any(not group or sum(map(len, group)) < CENTERS for group in groups):
            continue
        for z, group in enumerate(groups):
            rows = np.concatenate(group)
            if len(rows) > CAP:
                rows = rows[rng.choice(len(rows), CAP, replace=False)]
            fitted = KMeans(n_clusters=CENTERS, n_init=1, max_iter=30, random_state=43)
            centers[c, z] = fitted.fit(rows).cluster_centers_
    return centers


def distances(centers, probabilities, valid):
    values, complete = windows(probabilities, valid)
    centers = np.asarray(centers, float)
    if centers.shape != (complete.shape[1], 2, CENTERS, WINDOW):
        raise ValueError("invalid prototype shape")
    supported = np.isfinite(centers).all(axis=(1, 2, 3))
    partial = np.isfinite(centers).any(axis=(1, 2, 3)) & ~supported
    if partial.any():
        raise ValueError("partially missing prototypes")
    usable = complete & supported[None, :]
    safe = np.where(np.isfinite(centers), centers, 0.)
    squared = ((values[:, :, None, None, :] - safe[None, ...]) ** 2).sum(axis=-1)
    nearest = squared.min(axis=-1)
    return np.where(usable[..., None], nearest, 0.), usable


def features(centers, probabilities, valid, conditional):
    valid, conditional = np.asarray(valid, bool), np.asarray(conditional, float)
    if valid.shape != conditional.shape or np.any(valid & (~np.isfinite(conditional) | (conditional < 0) | (conditional > 1))):
        raise ValueError("invalid conditional evidence")
    nearest, usable = distances(centers, probabilities, valid)
    p = np.clip(np.where(valid, conditional, .5), 1e-6, 1-1e-6)
    odds = np.log(p) - np.log1p(-p)
    identity = np.broadcast_to(np.eye(valid.shape[1]), (*valid.shape, valid.shape[1]))
    return np.concatenate((nearest, (nearest[..., 0] - nearest[..., 1])[..., None],
                           usable[..., None], odds[..., None], identity), axis=-1)


def score(centers, coef, intercept, probabilities, valid, conditional):
    logits = features(centers, probabilities, valid, conditional) @ np.asarray(coef, float) + float(intercept)
    if not np.isfinite(logits).all():
        raise ValueError("nonfinite shapelet score")
    return np.where(valid, 1 / (1 + np.exp(-np.clip(logits, -40, 40))), np.nan)
