"""Causal two-state filtering with score-dependent categorical emissions."""
import numpy as np

BOUNDARIES = np.array([.01, .03, .07, .15, .3, .5, .7, .85, .93, .97, .99])
K = len(BOUNDARIES) + 1


def _prepare(probabilities, valid):
    p, valid = np.asarray(probabilities, float), np.asarray(valid, bool)
    if p.ndim != 2 or p.shape != valid.shape:
        raise ValueError('matching time/channel matrices required')
    if np.any(valid & (~np.isfinite(p) | (p < 0) | (p > 1))):
        raise ValueError('invalid admitted probability')
    return np.searchsorted(BOUNDARIES, np.where(valid, p, 0)), valid


class Counts:
    def __init__(self, channels):
        self.state = np.zeros((channels, 2))
        self.transitions = np.zeros((channels, 2, 2))
        self.emissions = np.zeros((channels, 2, K))
        self.conditional = np.zeros((channels, 2, K, K))

    def add(self, probabilities, valid, labels):
        bins, valid = _prepare(probabilities, valid)
        labels = np.asarray(labels, bool)
        if labels.shape != valid.shape or valid.shape[1] != len(self.state):
            raise ValueError('label or channel shape mismatch')
        t, c = np.nonzero(valid)
        z = labels[t, c].astype(int)
        np.add.at(self.state, (c, z), 1)
        np.add.at(self.emissions, (c, z, bins[t, c]), 1)
        adjacent = valid[1:] & valid[:-1]
        t, c = np.nonzero(adjacent)
        t = t + 1
        z, previous = labels[t, c].astype(int), labels[t - 1, c].astype(int)
        np.add.at(self.transitions, (c, previous, z), 1)
        np.add.at(self.conditional, (c, z, bins[t - 1, c], bins[t, c]), 1)

    def model(self):
        def normalize(a):
            return a / a.sum(axis=-1, keepdims=True)

        emissions = normalize(self.emissions + 1)
        return {'prior': normalize(self.state + 1), 'transitions': normalize(self.transitions + 1),
                'emissions': emissions,
                'conditional': normalize(self.conditional + 10 * emissions[:, :, None, :])}


def score_serial(model, probabilities, valid, *, independent=False):
    bins, valid = _prepare(probabilities, valid)
    n, channels = valid.shape
    if channels != len(model['prior']):
        raise ValueError('model channel count mismatch')
    out = np.full((n, channels), np.nan)
    posterior = model['prior'].copy()
    previous_valid = np.zeros(channels, bool)
    channel = np.arange(channels)
    states = np.arange(2)[None, :]
    for t in range(n):
        current = valid[t]
        if not current.any():
            previous_valid = current
            continue
        predicted = np.einsum('ci,cij->cj', posterior, model['transitions'])
        predicted = np.where(previous_valid[:, None], predicted, model['prior'])
        emission = model['emissions'][channel[:, None], states, bins[t, :, None]]
        if t and not independent:
            conditional = model['conditional'][channel[:, None], states, bins[t-1, :, None], bins[t, :, None]]
            emission = np.where(previous_valid[:, None], conditional, emission)
        posterior = predicted * emission
        posterior /= posterior.sum(axis=1, keepdims=True)
        out[t] = np.where(current, posterior[:, 1], np.nan)
        previous_valid = current
    return out


def score(model, probabilities, valid, *, independent=False):
    """Evaluate the same forward recursion with normalized matrix prefix products."""
    bins, valid = _prepare(probabilities, valid)
    n, channels = valid.shape
    if channels != len(model['prior']):
        raise ValueError('model channel count mismatch')
    if not n:
        return np.empty((0, channels))
    c = np.arange(channels)[None, :, None]
    z = np.arange(2)[None, None, :]
    emission = model['emissions'][c, z, bins[:, :, None]]
    adjacent = np.zeros_like(valid)
    adjacent[1:] = valid[1:] & valid[:-1]
    if not independent and n > 1:
        conditional = model['conditional'][c, z, bins[:-1, :, None], bins[1:, :, None]]
        emission[1:] = np.where(adjacent[1:, :, None], conditional, emission[1:])
    # Matrix rows are previous states and columns are current states. A gap
    # resets both rows to the initial distribution, eliminating earlier history.
    matrices = model['transitions'][None, :, :, :] * emission[:, :, None, :]
    reset = model['prior'][None, :, None, :] * emission[:, :, None, :]
    matrices = np.where(adjacent[:, :, None, None], matrices, reset)
    matrices = np.broadcast_to(matrices, (n, channels, 2, 2)).copy()
    offset = 1
    while offset < n:
        joined = matrices[:-offset] @ matrices[offset:]
        joined /= joined.sum(axis=(-2, -1), keepdims=True)
        matrices[offset:] = joined
        offset *= 2
    posterior = matrices[:, :, 0, 1] / matrices[:, :, 0, :].sum(axis=-1)
    return np.where(valid, posterior, np.nan)
