"""Causal features for a pooled discriminative fault-state stack."""
import numpy as np


def features(conditional, independent, valid):
    c, i, valid = np.asarray(conditional, float), np.asarray(independent, float), np.asarray(valid, bool)
    if c.ndim != 2 or c.shape != i.shape or c.shape != valid.shape:
        raise ValueError('matching time/channel arrays required')
    if np.any(valid & (~np.isfinite(c) | ~np.isfinite(i) | (c < 0) | (c > 1) | (i < 0) | (i > 1))):
        raise ValueError('invalid admitted state score')
    def logit(x):
        x = np.clip(np.where(valid, x, .5), 1e-6, 1 - 1e-6)
        return np.log(x) - np.log1p(-x)
    a, b = logit(c), logit(i)
    delta = np.zeros_like(a)
    delta[1:] = np.where(valid[1:] & valid[:-1], a[1:] - a[:-1], 0)
    return np.stack((a, b, delta, np.abs(a - b)), axis=-1)


def score(coefficients, intercept, conditional, independent, valid):
    x = features(conditional, independent, valid)
    logits = x @ np.asarray(coefficients, float) + float(intercept)
    if not np.isfinite(logits).all():
        raise ValueError('nonfinite stack output')
    return np.where(valid, 1 / (1 + np.exp(-np.clip(logits, -40, 40))), np.nan)
