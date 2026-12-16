"""Causal conservation parity reconstruction for a preregistered offline screen."""
import numpy as np

from ..model.scenarios import align, conservation_matrix, generate
from ..model.tags import CHANNELS

FIT_SEEDS = tuple(range(121000, 121032))
CALIBRATION_SEEDS = tuple(range(122000, 122032))
TEST_SEEDS = tuple(range(123000, 123016))
SEVERITIES = (0.5, 1.0, 2.0, 4.0)
ALPHA = 0.0159102
WARMUP = 14


def aligned(case):
    y = align(case.observed)
    valid = align(case.valid) & np.isfinite(y)
    return y, valid


def fit(scramble=False):
    if len(set(FIT_SEEDS + CALIBRATION_SEEDS + TEST_SEEDS)) != 80:
        raise ValueError("overlapping seed blocks")
    a = conservation_matrix()
    if scramble:
        a = a[:, np.random.default_rng(216).permutation(a.shape[1])]
    residuals = [[] for _ in a]
    for seed in FIT_SEEDS:
        y, valid = aligned(generate(family="healthy", seed=seed))
        for i, row in enumerate(a):
            admitted = valid[:, row != 0].all(axis=1)
            residuals[i].extend((np.where(valid, y, 0)[admitted] @ row).tolist())
    mean = np.array([np.mean(r) for r in residuals])
    scale = np.array([np.std(r, ddof=1) for r in residuals])
    if not np.isfinite(scale).all() or np.any(scale <= 0):
        raise ValueError("invalid healthy parity scale")
    sigma = np.maximum(np.array([c[5] for c in CHANNELS]) * .01, .1)
    directions = a * sigma[None, :] / scale[:, None]
    return {"matrix": a, "mean": mean, "scale": scale, "directions": directions}


def score(bundle, case):
    y, valid = aligned(case)
    a = bundle["matrix"]
    available = (valid.astype(int) @ (a != 0).T.astype(int)) == (a != 0).sum(axis=1)
    residual = (np.where(valid, y, 0) @ a.T - bundle["mean"]) / bundle["scale"]
    residual = np.where(available, residual, 0)
    directions = bundle["directions"]
    numerator = residual @ directions
    denominator = available.astype(float) @ (directions ** 2)
    score = np.divide(np.abs(numerator), np.sqrt(denominator),
                      out=np.full_like(numerator, np.nan), where=denominator > 0)
    score[~(valid & case.valid)] = np.nan
    score[:WARMUP] = np.nan
    return score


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
        for j in range(len(CHANNELS)):
            use = np.isfinite(scores[:, j]) & ~case.fault[:, j]
            pools[j].append(scores[use, j])
    thresholds, counts = [], []
    for parts in pools:
        values = np.concatenate(parts)
        if len(values) < 1000:
            raise ValueError("insufficient negative calibration points")
        k = min(len(values), int(np.ceil((len(values) + 1) * (1 - ALPHA)))) - 1
        thresholds.append(np.partition(values, k)[k])
        counts.append(len(values))
    return np.asarray(thresholds), counts
