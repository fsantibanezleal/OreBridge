"""Causal three-sample median of valid per-channel fault probabilities."""
import numpy as np


def persistent_scores(probabilities, valid):
    p = np.asarray(probabilities, dtype=float)
    mask = np.asarray(valid, dtype=bool)
    if p.ndim != 2 or mask.shape != p.shape:
        raise ValueError("probabilities and validity must have matching time/channel shape")
    if np.any(mask & (~np.isfinite(p) | (p < 0) | (p > 1))):
        raise ValueError("valid probabilities must be finite and within [0, 1]")
    out = np.full(p.shape, np.nan)
    if len(p) < 3:
        return out
    admitted = mask[2:] & mask[1:-1] & mask[:-2]
    # Median of three, without sorting or looking ahead.
    a, b, c = p[:-2], p[1:-1], p[2:]
    med = np.maximum(np.minimum(a, b), np.minimum(np.maximum(a, b), c))
    out[2:] = np.where(admitted, med, np.nan)
    return out
