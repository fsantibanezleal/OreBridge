"""Causal aligned peer-load shift projections for research."""
import numpy as np

from ..model.tags import CHANNELS

NOMINAL = np.array([c[5] for c in CHANNELS])
DELAYS = np.array([c[6] for c in CHANNELS])
SIGMA = np.maximum(.01 * NOMINAL, .1)
WINDOWS = (1, 4, 12)


def features(observed, valid, conditional):
    y, valid, conditional = np.asarray(observed, float), np.asarray(valid, bool), np.asarray(conditional, float)
    if y.ndim != 2 or y.shape[1] != len(CHANNELS) or valid.shape != y.shape or conditional.shape != y.shape:
        raise ValueError("matching channel matrices required")
    if np.any(valid & ~np.isfinite(y)) or np.any(valid & (~np.isfinite(conditional) | (conditional < 0) | (conditional > 1))):
        raise ValueError("invalid admitted evidence")
    n, channels = y.shape
    residual = np.full_like(y, np.nan)
    count = np.zeros_like(y)
    for j in range(channels):
        peers = [k for k in range(channels) if k != j and (k < 12) == (j < 12) and DELAYS[k] <= DELAYS[j]]
        if len(peers) < 2:
            continue
        values = np.full((n, len(peers)), np.nan)
        for col, k in enumerate(peers):
            lag = int(DELAYS[j] - DELAYS[k])
            if lag < n:
                values[lag:, col] = np.where(valid[:n-lag, k], y[:n-lag, k] / NOMINAL[k], np.nan)
        present = np.isfinite(values)
        number = present.sum(axis=1)
        center = np.divide(np.nansum(values, axis=1), number, out=np.zeros(n), where=number > 0)
        scale = np.maximum(SIGMA[peers] / NOMINAL[peers], 1e-6)
        for _ in range(2):
            distance = np.abs(values - center[:, None]) / scale
            weight = np.where(present, np.minimum(1., 1.5 / np.maximum(distance, 1e-12)) / scale**2, 0.)
            denom = weight.sum(axis=1)
            center = np.divide(np.sum(np.where(present, values, 0.) * weight, axis=1), denom,
                               out=center.copy(), where=denom > 0)
        admitted = valid[:, j] & (number >= 2)
        uncertainty = np.sqrt(SIGMA[j]**2 + NOMINAL[j]**2 / np.maximum(denom, 1e-12))
        residual[admitted, j] = (y[admitted, j] - NOMINAL[j] * center[admitted]) / uncertainty[admitted]
        count[:, j] = np.where(admitted, number, 0)
    columns = []
    for width in WINDOWS:
        step, ramp = np.zeros_like(y), np.zeros_like(y)
        if n >= width:
            windows = np.lib.stride_tricks.sliding_window_view(residual, width, axis=0)
            complete = np.isfinite(windows).all(axis=-1)
            safe = np.where(np.isfinite(windows), windows, 0.)
            weights = np.arange(1, width + 1, dtype=float)
            step[width-1:] = np.where(complete, np.abs(safe.sum(axis=-1)) / np.sqrt(width), 0.)
            ramp[width-1:] = np.where(complete, np.abs(safe @ weights) / np.linalg.norm(weights), 0.)
        columns.extend((step, ramp))
    p = np.clip(np.where(valid, conditional, .5), 1e-6, 1-1e-6)
    columns.extend((np.log(p) - np.log1p(-p), count / channels))
    base = np.stack(columns, axis=-1)
    identity = np.broadcast_to(np.eye(channels), (n, channels, channels))
    return np.concatenate((base, identity), axis=-1)


def score(coef, intercept, observed, valid, conditional):
    x = features(observed, valid, conditional)
    logits = x @ np.asarray(coef, float) + float(intercept)
    if not np.isfinite(logits).all():
        raise ValueError("nonfinite output")
    return np.where(valid, 1 / (1 + np.exp(-np.clip(logits, -40, 40))), np.nan)
