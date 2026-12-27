"""Causal structured innovation projections for research, not field diagnosis."""
import numpy as np

from ..model.tags import CHANNELS

NOMINAL = np.array([c[5] for c in CHANNELS], dtype=float)
WINDOWS = (1, 4, 12)


def fit(observations):
    pairs = []
    for y, valid in observations:
        y, valid = np.asarray(y, float), np.asarray(valid, bool)
        if y.ndim != 2 or y.shape[1] != len(NOMINAL) or valid.shape != y.shape or np.any(valid & ~np.isfinite(y)):
            raise ValueError("invalid training observations")
        complete = valid.all(axis=1)
        pairs.extend(zip(y[:-1][complete[:-1] & complete[1:]] / NOMINAL,
                         y[1:][complete[:-1] & complete[1:]] / NOMINAL))
    if len(pairs) < 100:
        raise ValueError("insufficient complete healthy transitions")
    x, y = (np.stack(v) for v in zip(*pairs))
    center = (x.mean(axis=0) + y.mean(axis=0)) / 2
    x, y = x - center, y - center
    a = np.linalg.solve(x.T @ x + len(x) * .001 * np.eye(len(NOMINAL)), x.T @ y).T
    variance = np.maximum(np.mean((y - x @ a.T) ** 2, axis=0), 1e-10)
    return {"center": center, "transition": a, "variance": variance}


def projections(model, observed, valid):
    y, valid = np.asarray(observed, float), np.asarray(valid, bool)
    c = len(NOMINAL)
    if y.ndim != 2 or y.shape[1] != c or valid.shape != y.shape or np.any(valid & ~np.isfinite(y)):
        raise ValueError("invalid admitted observations")
    n = len(y)
    out = np.zeros((n, c))
    availability = np.zeros((n, c))
    if n < 2:
        return out, availability
    a = np.asarray(model["transition"], float)
    var = np.asarray(model["variance"], float)
    center = np.asarray(model["center"], float)
    if a.shape != (c, c) or var.shape != (c,) or center.shape != (c,) or not np.isfinite(a).all() or not np.isfinite(center).all() or not np.isfinite(var).all() or np.any(var <= 0):
        raise ValueError("invalid transition model")
    normalized = np.where(valid, y / NOMINAL - center, 0.)
    admitted = valid.copy()
    admitted[0] = False
    admitted[1:] &= valid[:-1].all(axis=1)[:, None]
    residual = np.zeros_like(y)
    residual[1:] = normalized[1:] - normalized[:-1] @ a.T
    weighted = np.where(admitted, residual / var, 0.)
    precision = admitted / var
    identity = np.eye(c)
    for width in WINDOWS:
        if width > n:
            continue
        complete = np.lib.stride_tricks.sliding_window_view(valid, width, axis=0).all(axis=-1)
        for ramp in (False, True) if width > 1 else (False,):
            g = np.zeros((n-width+1, c))
            h = np.zeros_like(g)
            for q in range(width):
                alpha = (q+1)/width if ramp else 1.
                previous = (q/width if ramp else 1.) if q else 0.
                signature = alpha * identity - previous * a
                g += weighted[q:q+n-width+1] @ signature
                h += precision[q:q+n-width+1] @ (signature ** 2)
            score = np.divide(g*g, h, out=np.zeros_like(g), where=h > 0)
            score = np.where(complete & (h > 0), score, 0.)
            out[width-1:] = np.maximum(out[width-1:], score)
            availability[width-1:] = np.maximum(availability[width-1:], (complete & (h > 0)).astype(float) * width / max(WINDOWS))
    return out, availability


def features(model, observed, valid, conditional):
    valid, conditional = np.asarray(valid, bool), np.asarray(conditional, float)
    if valid.shape != conditional.shape or np.any(valid & (~np.isfinite(conditional) | (conditional < 0) | (conditional > 1))):
        raise ValueError("invalid conditional evidence")
    score, available = projections(model, observed, valid)
    p = np.clip(np.where(valid, conditional, .5), 1e-6, 1-1e-6)
    odds = np.log(p) - np.log1p(-p)
    glr = np.log1p(score)
    base = np.stack((odds, glr, available, odds * glr), axis=-1)
    identity = np.broadcast_to(np.eye(len(NOMINAL)), (*valid.shape, len(NOMINAL)))
    return np.concatenate((base, identity), axis=-1)


def score(model, coef, intercept, observed, valid, conditional):
    logits = features(model, observed, valid, conditional) @ np.asarray(coef, float) + float(intercept)
    if not np.isfinite(logits).all():
        raise ValueError("nonfinite structured score")
    return np.where(valid, 1 / (1 + np.exp(-np.clip(logits, -40, 40))), np.nan)
