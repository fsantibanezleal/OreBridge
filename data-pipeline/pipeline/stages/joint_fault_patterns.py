"""Bounded joint fault-pattern prior with an independent fallback."""
import numpy as np
from scipy.special import expit

MAX_PATTERNS = 128
MIX = .9
TEMPERATURE = .5


def fit(examples, prior):
    labels = np.concatenate([np.asarray(x, bool) for x in examples])
    prior = np.asarray(prior, float)
    if labels.ndim != 2 or prior.shape != (labels.shape[1],) or not np.isfinite(prior).all() or np.any((prior <= 0) | (prior >= 1)):
        raise ValueError("invalid joint training data")
    patterns, counts = np.unique(labels, axis=0, return_counts=True)
    if not len(counts):
        raise ValueError("empty joint training data")
    order = np.argsort(-counts, kind="stable")[:MAX_PATTERNS]
    weights = counts[order].astype(float)
    return {"patterns": patterns[order], "weights": weights / weights.sum(), "prior": prior}


def marginal(model, probabilities, valid):
    p, valid = np.asarray(probabilities, float), np.asarray(valid, bool)
    patterns = np.asarray(model["patterns"], float)
    weights, prior = np.asarray(model["weights"], float), np.asarray(model["prior"], float)
    if (p.ndim != 2 or p.shape != valid.shape or prior.shape != (p.shape[1],) or
            patterns.ndim != 2 or patterns.shape[1] != p.shape[1] or not 1 <= len(patterns) <= MAX_PATTERNS or
            weights.shape != (len(patterns),) or not np.isfinite(patterns).all() or
            np.any((patterns != 0) & (patterns != 1)) or not np.isfinite(weights).all() or
            np.any(weights <= 0) or not np.isclose(weights.sum(), 1) or not np.isfinite(prior).all() or
            np.any((prior <= 0) | (prior >= 1)) or np.any(valid & (~np.isfinite(p) | (p < 0) | (p > 1)))):
        raise ValueError("invalid joint evidence")
    clipped = np.clip(np.where(valid, p, prior), 1e-6, 1-1e-6)
    prior_odds = np.log(prior) - np.log1p(-prior)
    lr = np.where(valid, (np.log(clipped) - np.log1p(-clipped) - prior_odds) * TEMPERATURE, 0.)
    scores = lr @ patterns.T + np.log(weights)[None, :] + np.log(MIX)
    log_joint = np.logaddexp.reduce(scores, axis=1)
    log_individual = np.logaddexp(np.log1p(-prior), np.log(prior) + lr).sum(axis=1) + np.log1p(-MIX)
    normalizer = np.logaddexp(log_joint, log_individual)
    joint_marginal = np.exp(scores - normalizer[:, None]) @ patterns
    individual = expit(prior_odds + lr) * np.exp(log_individual - normalizer)[:, None]
    return np.where(valid, np.clip(joint_marginal + individual, 0, 1), np.nan)


def features(model, valid, conditional):
    joint = marginal(model, conditional, valid)
    valid = np.asarray(valid, bool)
    def odds(p):
        p = np.clip(np.where(valid, p, .5), 1e-6, 1-1e-6)
        return np.log(p) - np.log1p(-p)
    a, b = odds(conditional), odds(joint)
    identity = np.broadcast_to(np.eye(valid.shape[1]), (*valid.shape, valid.shape[1]))
    return np.concatenate((np.stack((a, b, b-a, a*b), axis=-1), identity), axis=-1)


def score(model, coef, intercept, valid, conditional):
    logits = features(model, valid, conditional) @ np.asarray(coef, float) + float(intercept)
    if not np.isfinite(logits).all():
        raise ValueError("nonfinite joint score")
    return np.where(valid, expit(logits), np.nan)
