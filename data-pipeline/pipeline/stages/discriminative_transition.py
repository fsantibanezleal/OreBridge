"""Causal conditional transitions over frozen classifier probabilities."""

import numpy as np
from scipy.special import expit
from sklearn.linear_model import LogisticRegression
from threadpoolctl import threadpool_limits

CHANNELS = 16
CAP = 10_000


def prepare(probabilities, valid):
    p, valid = np.asarray(probabilities, float), np.asarray(valid, bool)
    if p.ndim != 2 or p.shape != valid.shape or p.shape[1] != CHANNELS:
        raise ValueError("matching time by 16 channel matrices required")
    if np.any(valid & (~np.isfinite(p) | (p < 0) | (p > 1))):
        raise ValueError("invalid admitted probability")
    clipped = np.clip(np.where(valid, p, .5), 1e-5, 1 - 1e-5)
    return p, valid, np.log(clipped / (1 - clipped))


def design(current, previous, state, channel):
    delta = current - previous
    indicators = np.eye(CHANNELS)[channel]
    return np.column_stack((current, previous, delta, np.abs(delta), state,
                            state * current, state * previous, indicators, indicators * state[:, None]))


def fit(blocks, supported):
    supported = np.asarray(supported, bool)
    if supported.shape != (CHANNELS,):
        raise ValueError("invalid supported channels")
    samples = [[] for _ in range(CHANNELS)]
    for probabilities, valid, labels in blocks:
        _, valid, logits = prepare(probabilities, valid)
        labels = np.asarray(labels, bool)
        if labels.shape != valid.shape:
            raise ValueError("label shape mismatch")
        for c in np.flatnonzero(supported):
            t = np.flatnonzero(valid[1:, c] & valid[:-1, c]) + 1
            if len(t):
                samples[c].append(np.column_stack((logits[t, c], logits[t - 1, c],
                                                   labels[t - 1, c], labels[t, c])))
    rng = np.random.default_rng(38)
    features, targets = [], []
    for c, chunks in enumerate(samples):
        if not chunks:
            continue
        values = np.concatenate(chunks)
        if len(values) > CAP:
            values = values[rng.choice(len(values), CAP, replace=False)]
        features.append(design(values[:, 0], values[:, 1], values[:, 2], np.full(len(values), c)))
        targets.append(values[:, 3])
    if not targets:
        raise ValueError("no adjacent training samples")
    x, y = np.concatenate(features), np.concatenate(targets)
    if len(np.unique(y)) != 2:
        raise ValueError("both training states required")
    model = LogisticRegression(C=1, solver="lbfgs", max_iter=300, tol=1e-7)
    with threadpool_limits(limits=1):
        model.fit(x, y)
    if model.n_iter_[0] >= model.max_iter:
        raise ValueError("transition fit did not converge")
    return model.coef_[0].copy(), float(model.intercept_[0])


def score(model, probabilities, valid):
    p, valid, logits = prepare(probabilities, valid)
    n, channels = valid.shape
    if not n:
        return np.empty_like(p)
    adjacent = valid[1:] & valid[:-1]
    a = np.where(valid, p, 0.)
    d = np.zeros_like(a)
    if n > 1:
        current, previous = logits[1:].ravel(), logits[:-1].ravel()
        channel = np.tile(np.arange(channels), n - 1)
        coef, intercept = model
        zero = expit(design(current, previous, np.zeros_like(current), channel) @ coef + intercept)
        one = expit(design(current, previous, np.ones_like(current), channel) @ coef + intercept)
        a[1:] = np.where(adjacent, zero.reshape(n - 1, channels), a[1:])
        d[1:] = np.where(adjacent, (one - zero).reshape(n - 1, channels), 0.)
    # Compose affine updates in parallel. A gap has zero slope and resets history.
    offset = 1
    while offset < n:
        a[offset:] = a[offset:] + d[offset:] * a[:-offset]
        d[offset:] = d[offset:] * d[:-offset]
        offset *= 2
    return np.where(valid, a, np.nan)
