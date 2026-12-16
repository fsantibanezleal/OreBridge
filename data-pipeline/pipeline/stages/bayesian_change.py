"""Bounded causal change evidence under a working Gaussian likelihood."""
import numpy as np

from . import peer_reconstruction as peer
from ..model.scenarios import generate

FIT_SEEDS = tuple(range(141000, 141032))
CALIBRATION_SEEDS = tuple(range(142000, 142032))
TEST_SEEDS = tuple(range(143000, 143016))
WIDTH = 24
HAZARD = 0.04
PRIOR_VARIANCE = 4.0


def _templates():
    templates, weights = [], []
    for age in range(1, WIDTH + 1):
        for shape in (np.ones(age), np.arange(1, age + 1) / age):
            templates.append(np.pad(shape, (WIDTH - age, 0)))
            weights.append(HAZARD * (1 - HAZARD) ** (age - 1) / 2)
    g, weights = np.array(templates), np.array(weights)
    denominator = 1 + PRIOR_VARIANCE * np.sum(g * g, axis=1)
    return g, denominator, np.log(weights / weights.sum())


TEMPLATES, DENOMINATOR, LOG_WEIGHTS = _templates()


def log_evidence(windows):
    """Log mixture BF for arrays whose final axis contains WIDTH residuals."""
    z = np.asarray(windows, dtype=float)
    if z.ndim < 1 or z.shape[-1] != WIDTH or not np.isfinite(z).all():
        raise ValueError("finite full residual windows required")
    projection = z @ TEMPLATES.T
    log_bf = -0.5 * np.log(DENOMINATOR) + 0.5 * PRIOR_VARIANCE * projection**2 / DENOMINATOR
    return np.logaddexp.reduce(log_bf + LOG_WEIGHTS, axis=-1)


def fit(*, shift=0):
    rows = [peer.residuals(s.observed, s.valid, shift=shift)
            for s in (generate(family="healthy", seed=seed) for seed in FIT_SEEDS)]
    pooled = np.concatenate(rows)
    center, scale = np.zeros(16), np.ones(16)
    supported = np.zeros(16, bool)
    for j in range(16):
        col = pooled[np.isfinite(pooled[:, j]), j]
        if len(col) >= 100:
            center[j], scale[j] = np.mean(col), np.std(col, ddof=1)
            supported[j] = scale[j] > 0
    return {"center": center, "scale": scale, "supported": supported, "shift": shift}


def score(bundle, case):
    raw = peer.residuals(case.observed, case.valid, shift=bundle["shift"])
    z = (raw - bundle["center"]) / bundle["scale"]
    out = np.full(z.shape, np.nan)
    if len(z) < WIDTH:
        return out
    windows = np.lib.stride_tricks.sliding_window_view(z, WIDTH, axis=0)
    valid = np.isfinite(windows).all(axis=-1) & bundle["supported"][None, :]
    if valid.any():
        out[WIDTH - 1:][valid] = log_evidence(windows[valid])
    return out


def calibrate(bundle):
    pools = [[] for _ in range(16)]
    for case in peer.cases(CALIBRATION_SEEDS):
        scores = score(bundle, case)
        for j in range(16):
            pools[j].append(scores[np.isfinite(scores[:, j]) & ~case.fault[:, j], j])
    thresholds = np.full(16, np.inf)
    counts = []
    for j, parts in enumerate(pools):
        values = np.concatenate(parts)
        counts.append(len(values))
        if bundle["supported"][j]:
            if len(values) < 1000:
                raise ValueError("insufficient negative calibration points")
            rank = min(len(values), int(np.ceil((len(values) + 1) * (1 - peer.ALPHA)))) - 1
            thresholds[j] = np.partition(values, rank)[rank]
    return thresholds, counts
