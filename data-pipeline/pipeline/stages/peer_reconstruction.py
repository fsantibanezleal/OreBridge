"""Causal leave-one-out peer reconstruction for the frozen offline experiment."""
import warnings

import numpy as np

from ..model.scenarios import generate
from ..model.tags import CHANNELS

FIT_SEEDS = tuple(range(131000, 131032))
CALIBRATION_SEEDS = tuple(range(132000, 132032))
TEST_SEEDS = tuple(range(133000, 133016))
SEVERITIES = (0.5, 1.0, 2.0, 4.0)
ALPHA = 0.0159102
WINDOWS = (1, 4, 12)
NOMINAL = np.array([c[5] for c in CHANNELS])
DELAYS = np.array([c[6] for c in CHANNELS])


def residuals(values, valid, *, shift=0):
    """Predict each channel from same-group peers at causal parcel times."""
    y, mask = np.asarray(values, float), np.asarray(valid, bool)
    if y.ndim != 2 or y.shape[1] != len(CHANNELS) or mask.shape != y.shape or shift < 0:
        raise ValueError("invalid peer reconstruction inputs")
    if np.any(mask & ~np.isfinite(y)):
        raise ValueError("nonfinite valid observation")
    result = np.full(y.shape, np.nan)
    for j in range(y.shape[1]):
        peers = []
        for k in range(y.shape[1]):
            if k == j or (k < 12) != (j < 12) or DELAYS[k] > DELAYS[j]:
                continue
            lag = int(DELAYS[j] - DELAYS[k]) + shift
            column = np.full(len(y), np.nan)
            if lag < len(y):
                end = len(y) - lag
                column[lag:] = np.where(mask[:end, k], y[:end, k] / NOMINAL[k], np.nan)
            peers.append(column)
        if not peers:
            continue
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", RuntimeWarning)  # no valid peers at warmup
            reference = np.nanmedian(np.column_stack(peers), axis=1) * NOMINAL[j]
        result[:, j] = np.where(mask[:, j], y[:, j] - reference, np.nan)
    return result


def fit(*, shift=0):
    if len(set(FIT_SEEDS + CALIBRATION_SEEDS + TEST_SEEDS)) != 80:
        raise ValueError("overlapping seed blocks")
    rows = []
    for seed in FIT_SEEDS:
        case = generate(family="healthy", seed=seed)
        rows.append(residuals(case.observed, case.valid, shift=shift))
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
    raw = residuals(case.observed, case.valid, shift=bundle["shift"])
    z = (raw - bundle["center"]) / bundle["scale"]
    valid = np.isfinite(z) & bundle["supported"][None, :]
    sums = np.vstack((np.zeros(16), np.cumsum(np.where(valid, z, 0), axis=0)))
    counts = np.vstack((np.zeros(16), np.cumsum(valid, axis=0)))
    out = np.full(z.shape, np.nan)
    for width in WINDOWS:
        if width > len(z):
            continue
        complete = counts[width:] - counts[:-width] == width
        window = np.abs(sums[width:] - sums[:-width]) / np.sqrt(width)
        window = np.where(complete, window, np.nan)
        out[width - 1:] = np.fmax(out[width - 1:], window)
    return out


def cases(seeds):
    from ..model.scenarios import FAMILIES
    for seed in seeds:
        for family, *_ in FAMILIES:
            for severity in SEVERITIES:
                yield generate(family=family, seed=seed, severity=severity)


def calibrate(bundle):
    pools = [[] for _ in CHANNELS]
    for case in cases(CALIBRATION_SEEDS):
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
            rank = min(len(values), int(np.ceil((len(values) + 1) * (1 - ALPHA)))) - 1
            thresholds[j] = np.partition(values, rank)[rank]
    return thresholds, counts
