"""Causal, supervised channel mixture likelihood ratios for offline evaluation."""
import numpy as np
from scipy.special import logsumexp
from sklearn.mixture import GaussianMixture

from ..model.scenarios import FAMILIES, conservation_matrix, generate

FIT_SEEDS = tuple(range(111000, 111016))
CALIBRATION_SEEDS = tuple(range(112000, 112032))
TEST_SEEDS = tuple(range(113000, 113016))
SEVERITIES = (0.5, 1.0, 2.0, 4.0)
WARMUP = 14
ALPHA = 0.0159102
CHANNELS = 16
CAP = 3000


def features(values, valid, center, scale):
    y, mask = np.asarray(values, float), np.asarray(valid, bool)
    center, scale = np.asarray(center, float), np.asarray(scale, float)
    if (y.ndim != 2 or y.shape[1] != CHANNELS or mask.shape != y.shape
            or center.shape != (CHANNELS,) or scale.shape != (CHANNELS,)
            or not np.isfinite(center).all() or not np.isfinite(scale).all()
            or np.any(scale <= 0) or np.any(mask & ~np.isfinite(y))):
        raise ValueError("invalid channel mixture inputs")
    z = (np.where(mask, y, center) - center) / scale
    d1, d4, mean4 = (np.zeros_like(z) for _ in range(3))
    d1[1:] = z[1:] - z[:-1]
    d4[4:] = z[4:] - z[:-4]
    if len(z) >= 4:
        mean4[3:] = (z[3:] + z[2:-1] + z[1:-2] + z[:-3]) / 4
    own = np.zeros_like(mask)
    if len(z) > 4:
        own[4:] = np.logical_and.reduce([mask[k:len(z)-4+k] for k in range(5)])
    own[:WARMUP] = False
    a = conservation_matrix()
    available = np.stack([mask[:, row != 0].all(axis=1) for row in a], axis=1)
    residual = (z @ a.T) * available
    projection = (residual @ a) / np.maximum(available @ np.abs(a), 1)
    fraction = (available.astype(float) @ (a != 0)) / np.maximum((a != 0).sum(axis=0), 1)
    x = np.stack((z, d1, d4, mean4, projection, fraction), axis=-1)
    if not np.isfinite(x).all():
        raise ValueError("nonfinite mixture features")
    return x, own


def cases(seeds):
    for seed in seeds:
        for family, *_ in FAMILIES:
            for severity in SEVERITIES:
                yield generate(family=family, seed=seed, severity=severity)


def fit(permute=False):
    if len(set(FIT_SEEDS + CALIBRATION_SEEDS + TEST_SEEDS)) != (
            len(FIT_SEEDS) + len(CALIBRATION_SEEDS) + len(TEST_SEEDS)):
        raise ValueError("overlapping seed blocks")
    healthy = [generate(family="healthy", seed=s) for s in FIT_SEEDS]
    normal = np.concatenate([np.where(c.valid, c.observed, np.nan) for c in healthy])
    center = np.nanmean(normal, axis=0)
    scale = np.maximum(np.nanstd(normal, axis=0, ddof=1), 1e-9)
    rng = np.random.default_rng(212)
    reservoirs = [[(np.empty((0, 6)), np.empty(0)) for _ in range(2)] for _ in range(CHANNELS)]
    for case in cases(FIT_SEEDS):
        x, valid = features(case.observed, case.valid, center, scale)
        for channel in range(CHANNELS):
            xx = x[valid[:, channel], channel]
            yy = case.fault[valid[:, channel], channel].astype(bool)
            if permute:
                yy = rng.permutation(yy)
            for label in (0, 1):
                rows = xx[yy == label]
                old, keys = reservoirs[channel][label]
                keys = np.concatenate((keys, rng.random(len(rows))))
                rows = np.concatenate((old, rows))
                if len(keys) > CAP:
                    keep = np.argpartition(keys, CAP - 1)[:CAP]
                    rows, keys = rows[keep], keys[keep]
                reservoirs[channel][label] = rows, keys
    means, precisions, constants, counts, convergence = [], [], [], [], []
    supported = []
    for channel in range(CHANNELS):
        cm, cp, cc, cn, cv = [], [], [], [], []
        eligible = all(len(rows) >= 100 for rows, _ in reservoirs[channel])
        supported.append(eligible)
        if not eligible:
            means.append(np.zeros((2, 2, 6)))
            precisions.append(np.zeros((2, 2, 6, 6)))
            constants.append(np.zeros((2, 2)))
            counts.append([len(rows) for rows, _ in reservoirs[channel]])
            convergence.append([True, True])
            continue
        for rows, _ in reservoirs[channel]:
            if len(rows) < 100:
                raise ValueError("insufficient class samples")
            model = GaussianMixture(n_components=2, covariance_type="full", reg_covar=0.01,
                                    max_iter=60, n_init=1, random_state=212).fit(rows)
            precision = np.linalg.inv(model.covariances_)
            logdet = np.linalg.slogdet(model.covariances_)[1]
            cm.append(model.means_)
            cp.append(precision)
            cc.append(np.log(model.weights_) - .5 * (logdet + rows.shape[1] * np.log(2 * np.pi)))
            cn.append(len(rows))
            cv.append(bool(model.converged_))
        means.append(cm)
        precisions.append(cp)
        constants.append(cc)
        counts.append(cn)
        convergence.append(cv)
    return {"center": center, "scale": scale, "means": np.asarray(means),
            "precision": np.asarray(precisions), "constant": np.asarray(constants), "counts": counts,
            "convergence": convergence, "supported": supported}


def score(bundle, case):
    x, valid = features(case.observed, case.valid, bundle["center"], bundle["scale"])
    delta = x[:, :, None, None, :] - bundle["means"][None, ...]
    quadratic = np.einsum("tclkd,clkdj,tclkj->tclk", delta, bundle["precision"], delta, optimize=True)
    logprob = logsumexp(bundle["constant"][None, ...] - .5 * quadratic, axis=-1)
    return np.where(valid & np.asarray(bundle["supported"])[None, :],
                    logprob[:, :, 1] - logprob[:, :, 0], np.nan)


def calibrate(bundle):
    negatives = [[] for _ in range(CHANNELS)]
    for case in cases(CALIBRATION_SEEDS):
        scores = score(bundle, case)
        for channel in range(CHANNELS):
            valid = np.isfinite(scores[:, channel]) & ~case.fault[:, channel]
            negatives[channel].append(scores[valid, channel])
    thresholds, counts = [], []
    for channel, parts in enumerate(negatives):
        if not bundle["supported"][channel]:
            thresholds.append(0.0)
            counts.append(0)
            continue
        values = np.concatenate(parts)
        if len(values) < 1000:
            raise ValueError("insufficient calibration negatives")
        rank = min(len(values), int(np.ceil((len(values) + 1) * (1 - ALPHA)))) - 1
        thresholds.append(np.partition(values, rank)[rank])
        counts.append(len(values))
    return np.asarray(thresholds), counts
