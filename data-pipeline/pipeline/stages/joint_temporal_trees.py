"""Causal multioutput tree features and bounded inference for research."""
import numpy as np

from . import facd_experiment as facd
from .plant_evaluate import finite_history

LAGS = (2, 8, 12)


def features(case, center, scale):
    values = finite_history(np.where(case.valid, case.observed, np.nan))
    base = facd.features(values, case.valid, center, scale)
    z = (np.where(case.valid, values, center) - center) / scale
    lagged = []
    for lag in LAGS:
        x = np.zeros_like(z)
        x[lag:] = z[:-lag]
        lagged.append(x)
    valid = np.zeros(len(z), bool)
    if len(z) > max(LAGS):
        valid[max(LAGS):] = np.lib.stride_tricks.sliding_window_view(
            case.valid.all(axis=1), max(LAGS) + 1).all(axis=-1)
    return np.concatenate([base, *lagged], axis=1), valid


def score(bundle, case):
    x, valid = features(case, bundle['center'], bundle['scale'])
    scores = np.full(case.valid.shape, np.nan)
    if valid.any():
        probabilities = bundle['model'].predict_proba(x[valid])
        for j, (classes, p) in enumerate(zip(bundle['model'].classes_, probabilities, strict=True)):
            positive = np.flatnonzero(classes == 1)
            scores[valid, j] = p[:, positive[0]] if len(positive) else 0.0
    return scores, np.broadcast_to(valid[:, None], scores.shape) & np.isfinite(scores)
