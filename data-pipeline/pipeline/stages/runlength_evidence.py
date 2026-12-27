"""Bounded causal run-length evidence for research-only fault classification."""
import numpy as np

from . import conditional_state_filter as base

CAP = 32
HAZARD = 1 / 64
CONCENTRATION = 16.


def fit_prior(healthy):
    counts = None
    for probabilities, valid in healthy:
        bins, valid = base._prepare(probabilities, valid)
        if counts is None:
            counts = np.ones((valid.shape[1], base.K))
        if valid.shape[1] != len(counts):
            raise ValueError("inconsistent channel count")
        t, c = np.nonzero(valid)
        np.add.at(counts, (c, bins[t, c]), 1)
    if counts is None:
        raise ValueError("healthy training data required")
    return CONCENTRATION * counts / counts.sum(axis=1, keepdims=True)


def run_evidence(prior, probabilities, valid):
    bins, valid = base._prepare(probabilities, valid)
    n, channels = valid.shape
    prior = np.asarray(prior, float)
    if prior.shape != (channels, base.K) or not np.isfinite(prior).all() or np.any(prior <= 0):
        raise ValueError("invalid categorical prior")
    result = np.zeros((n, channels, 3))
    if not n:
        return result
    onehot = np.eye(base.K)[bins] * valid[..., None]
    cumulative = np.concatenate((np.zeros((1, channels, base.K)), np.cumsum(onehot, axis=0)))
    t = np.arange(n)
    predictive = np.empty((n, channels, CAP))
    alpha = prior[np.arange(channels)[None, :], bins]
    for r in range(1, CAP + 1):
        counts = cumulative[t] - cumulative[np.maximum(0, t-r)]
        hits = np.take_along_axis(counts, bins[..., None], axis=2)[..., 0]
        predictive[..., r-1] = (hits + alpha) / (np.minimum(t, r)[:, None] + prior.sum(axis=1))
    initial = alpha / prior.sum(axis=1)
    posterior = np.zeros((channels, CAP))
    previous = np.zeros(channels, bool)
    for i in range(n):
        growth = posterior * (1 - HAZARD) * predictive[i]
        reset = np.where(previous, HAZARD * initial[i], initial[i])
        updated = np.zeros_like(posterior)
        updated[:, 0] = reset
        updated[:, 1:] = growth[:, :-1]
        updated[:, -1] += growth[:, -1]
        mass = updated.sum(axis=1)
        posterior = np.where(valid[i, :, None], updated / mass[:, None], 0.)
        result[i, :, 0] = posterior[:, :4].sum(axis=1)
        result[i, :, 1] = posterior[:, :12].sum(axis=1)
        result[i, :, 2] = np.where(valid[i], -np.log(mass), 0.)
        previous = valid[i]
    return result


def features(prior, probabilities, valid, conditional):
    valid, conditional = np.asarray(valid, bool), np.asarray(conditional, float)
    if valid.shape != conditional.shape or np.any(valid & (~np.isfinite(conditional) | (conditional < 0) | (conditional > 1))):
        raise ValueError("invalid conditional evidence")
    run = run_evidence(prior, probabilities, valid)
    p = np.clip(np.where(valid, conditional, .5), 1e-6, 1-1e-6)
    odds = np.log(p) - np.log1p(-p)
    identity = np.broadcast_to(np.eye(valid.shape[1]), (*valid.shape, valid.shape[1]))
    return np.concatenate((run, odds[..., None], identity), axis=-1)


def score(prior, coef, intercept, probabilities, valid, conditional):
    logits = features(prior, probabilities, valid, conditional) @ np.asarray(coef, float) + float(intercept)
    if not np.isfinite(logits).all():
        raise ValueError("nonfinite run-length score")
    return np.where(valid, 1 / (1 + np.exp(-np.clip(logits, -40, 40))), np.nan)
