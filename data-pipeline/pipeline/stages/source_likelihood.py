"""Research-only causal source-anchored measurement evidence."""
import numpy as np

from ..model.tags import CHANNELS

NOMINAL = np.array([c[5] for c in CHANNELS], dtype=float)
DELAYS = np.array([c[6] for c in CHANNELS], dtype=int)
WINDOWS = (1, 4, 12)


def residuals(observed, valid):
    y, valid = np.asarray(observed, float), np.asarray(valid, bool)
    if y.ndim != 2 or y.shape[1] != len(NOMINAL) or y.shape != valid.shape or np.any(valid & ~np.isfinite(y)):
        raise ValueError("invalid source observations")
    n = len(y)
    if not n:
        return np.empty_like(y)
    source_time = np.arange(n)[:, None] - DELAYS[None, 1:12]
    available = (source_time >= 0) & valid[:, 1:12] & valid[np.maximum(source_time, 0), 0]
    reference = y[np.maximum(source_time, 0), 0] / NOMINAL[0]
    result = np.full(y.shape, np.nan)
    result[:, 1:12] = np.where(available, y[:, 1:12] / NOMINAL[None, 1:12] - reference, np.nan)
    return result


def fit(examples):
    values = np.concatenate([residuals(y, valid) for y, valid in examples])
    center, scale = np.zeros(len(NOMINAL)), np.ones(len(NOMINAL))
    for j in range(1, 12):
        column = values[np.isfinite(values[:, j]), j]
        if len(column) < 100 or np.std(column) <= 0:
            raise ValueError("insufficient healthy source evidence")
        center[j], scale[j] = np.mean(column), np.std(column, ddof=1)
    return {"center": center, "scale": scale}


def evidence(model, observed, valid):
    raw = residuals(observed, valid)
    center, scale = np.asarray(model["center"], float), np.asarray(model["scale"], float)
    if (center.shape != NOMINAL.shape or scale.shape != NOMINAL.shape or
            not np.isfinite(center).all() or not np.isfinite(scale).all() or np.any(scale <= 0)):
        raise ValueError("invalid source model")
    admitted = np.isfinite(raw)
    z = np.where(admitted, (raw - center) / scale, 0.)
    n, c = z.shape
    sums = np.vstack((np.zeros(c), np.cumsum(z, axis=0)))
    counts = np.vstack((np.zeros(c), np.cumsum(admitted, axis=0)))
    weighted = np.vstack((np.zeros(c), np.cumsum(z * np.arange(n)[:, None], axis=0)))
    out = np.zeros((n, c, 3))
    for width in WINDOWS:
        if n < width:
            continue
        complete = counts[width:] - counts[:-width] == width
        total = sums[width:] - sums[:-width]
        ramp = (weighted[width:] - weighted[:-width] - (np.arange(n-width+1)[:, None] - 1) * total) / width
        h = (width + 1) * (2 * width + 1) / (6 * width)
        step_bf = -.5 * np.log1p(width) + total**2 / (2 * (1 + width))
        ramp_bf = -.5 * np.log1p(h) + ramp**2 / (2 * (1 + h))
        out[width-1:, :, 0] = np.maximum(out[width-1:, :, 0], np.where(complete, np.logaddexp(0, step_bf), 0))
        out[width-1:, :, 1] = np.maximum(out[width-1:, :, 1], np.where(complete, np.logaddexp(0, ramp_bf), 0))
        out[width-1:, :, 2] = np.where(complete, width / max(WINDOWS), out[width-1:, :, 2])
    return out


def features(model, observed, valid, conditional):
    valid, conditional = np.asarray(valid, bool), np.asarray(conditional, float)
    if valid.shape != conditional.shape or np.any(valid & (~np.isfinite(conditional) | (conditional < 0) | (conditional > 1))):
        raise ValueError("invalid conditional evidence")
    source = evidence(model, observed, valid)
    p = np.clip(np.where(valid, conditional, .5), 1e-6, 1-1e-6)
    odds = np.log(p) - np.log1p(-p)
    identity = np.broadcast_to(np.eye(len(NOMINAL)), (*valid.shape, len(NOMINAL)))
    return np.concatenate((odds[..., None], source, odds[..., None] * source[..., :2], identity), axis=-1)


def score(model, coef, intercept, observed, valid, conditional):
    logits = features(model, observed, valid, conditional) @ np.asarray(coef, float) + float(intercept)
    if not np.isfinite(logits).all():
        raise ValueError("nonfinite source score")
    return np.where(valid, 1 / (1 + np.exp(-np.clip(logits, -40, 40))), np.nan)
