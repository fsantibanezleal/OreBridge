"""Count-weighted joint marginals for causal channel fault scores."""
import numpy as np

from . import conditional_state_filter as base


def masks(valid):
    if valid.ndim != 2 or valid.shape[1] > 20:
        raise ValueError('at most 20 channels required')
    return valid.astype(np.int64) @ (1 << np.arange(valid.shape[1], dtype=np.int64))


class Counts(base.Counts):
    def __init__(self, channels):
        super().__init__(channels)
        self.histograms = {}

    def add(self, probabilities, valid, labels):
        super().add(probabilities, valid, labels)
        valid, labels = np.asarray(valid, bool), np.asarray(labels, bool)
        keys = masks(valid)
        count = (labels & valid).sum(axis=1)
        for key in np.unique(keys):
            hist = np.bincount(count[keys == key], minlength=valid.shape[1] + 1)
            self.histograms[int(key)] = self.histograms.get(int(key), np.zeros_like(hist)) + hist

    def model(self):
        result = super().model()
        channels = len(result['prior'])
        weights = {}
        for key, hist in self.histograms.items():
            prior = np.array([1.])
            for c in range(channels):
                if key & (1 << c):
                    p = result['prior'][c, 1]
                    prior = np.convolve(prior, [1 - p, p])
            n = len(prior)
            w = (hist[:n] / prior + 1000) / (hist.sum() + 1000)
            weights[key] = np.pad(np.clip(w, .01, 100), (0, channels + 1 - n), constant_values=1)
        return {**result, 'count_weights': weights}


def correct(scores, valid, model):
    scores, valid = np.asarray(scores, float), np.asarray(valid, bool)
    if scores.shape != valid.shape or scores.ndim != 2 or np.any(valid & (~np.isfinite(scores) | (scores < 0) | (scores > 1))):
        raise ValueError('invalid admitted probabilities')
    n, channels = valid.shape
    keys = masks(valid)
    p = np.where(valid, scores, 0)
    forward = np.zeros((channels + 1, n, channels + 1))
    backward = np.zeros_like(forward)
    forward[0, :, 0] = backward[channels, :, 0] = 1
    for c in range(channels):
        forward[c+1] = forward[c] * (1 - p[:, c, None])
        forward[c+1, :, 1:] += forward[c, :, :-1] * p[:, c, None]
    for c in reversed(range(channels)):
        backward[c] = backward[c+1] * (1 - p[:, c, None])
        backward[c, :, 1:] += backward[c+1, :, :-1] * p[:, c, None]
    weights = np.array([model['count_weights'].get(int(k), np.ones(channels + 1)) for k in keys])
    if not n:
        return np.empty_like(scores)
    denominator = (forward[-1] * weights).sum(axis=1)
    indices = np.arange(channels + 1)[:, None] + np.arange(channels + 1)[None, :] + 1
    joint = np.where(indices[None] <= channels, weights[:, np.minimum(indices, channels)], 0)
    out = np.empty_like(p)
    for c in range(channels):
        rest = np.einsum('ni,nij,nj->n', forward[c], joint, backward[c+1], optimize=False)
        out[:, c] = p[:, c] * rest / denominator
    return np.where(valid, np.clip(out, 0, 1), np.nan)
