"""Offline causal multiscale scan of signed graph-conditioned innovations."""
import numpy as np

from .gcrc_experiment import factor_graph, fit_graph_model

WINDOWS = (1, 4, 12)
FIT_SEEDS = tuple(range(100100, 100132))
CALIBRATION_SEEDS = tuple(range(101000, 101032))
TEST_SEEDS = tuple(range(102000, 102016))
WARMUP = 14 + max(WINDOWS) - 1


def signed_branches(graph_model, innovations, valid):
    x = np.asarray(innovations, dtype=float)
    valid = np.asarray(valid, dtype=bool)
    if x.ndim != 2 or valid.shape != x.shape or x.shape[1] != len(graph_model["neighbors"]):
        raise ValueError("matching time/channel innovations and validity required")
    own = valid & np.isfinite(x)
    safe = np.where(own, x, 0.0)
    conditional = np.full_like(x, np.nan)
    for channel, neighbors in enumerate(graph_model["neighbors"]):
        intercept, coef = graph_model["models"][channel]
        admitted = own[:, channel].copy()
        if len(neighbors):
            admitted &= own[:, neighbors].all(axis=1)
            residual = (safe[:, channel] - (safe[:, neighbors] @ coef + intercept)) / graph_model["residual_scale"][channel]
        else:
            residual = safe[:, channel]
        conditional[admitted, channel] = residual[admitted]
    return np.where(own, x, np.nan), conditional


def window_score(branch, width):
    """Strictly causal signed window sums, with gaps invalidating the window."""
    x = np.asarray(branch, dtype=float)
    if x.ndim != 2 or width < 1 or int(width) != width:
        raise ValueError("2D branch and positive integer width required")
    width = int(width)
    out = np.full_like(x, np.nan)
    if width > len(x):
        return out
    valid = np.isfinite(x)
    sums = np.vstack((np.zeros((1, x.shape[1])), np.cumsum(np.where(valid, x, 0), axis=0)))
    counts = np.vstack((np.zeros((1, x.shape[1]), dtype=np.int64), np.cumsum(valid, axis=0)))
    totals = sums[width:] - sums[:-width]
    admitted = counts[width:] - counts[:-width] == width
    out[width - 1:] = np.where(admitted, np.abs(totals) / np.sqrt(width), np.nan)
    return out


def scan(graph_model, innovations, valid, windows=WINDOWS, conditional=True):
    marginal, residual = signed_branches(graph_model, innovations, valid)
    if not windows or any(w not in WINDOWS for w in windows):
        raise ValueError("unsupported scan windows")
    result = np.full_like(marginal, np.nan)
    for branch in ((marginal, residual) if conditional else (marginal,)):
        for width in windows:
            candidate = window_score(branch, width)
            result = np.fmax(result, candidate)
    result[:WARMUP] = np.nan
    return result
