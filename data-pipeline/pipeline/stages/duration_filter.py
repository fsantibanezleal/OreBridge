"""Causal two-phase semi-Markov filter over conditional score emissions."""
import numpy as np

from . import conditional_state_filter as base


class Counts(base.Counts):
    def __init__(self, channels):
        super().__init__(channels)
        self.phase = np.zeros((channels, 2, 2, 2))

    def add(self, probabilities, valid, labels):
        super().add(probabilities, valid, labels)
        valid, labels = np.asarray(valid, bool), np.asarray(labels, bool)
        if len(valid) < 2:
            return
        previous_entry = np.ones_like(valid)
        previous_entry[1:] = ~(valid[1:] & valid[:-1] & (labels[1:] == labels[:-1]))
        t, c = np.nonzero(valid[1:] & valid[:-1])
        np.add.at(self.phase, (c, labels[t, c].astype(int), (~previous_entry[t, c]).astype(int),
                               labels[t + 1, c].astype(int)), 1)

    def model(self):
        result = super().model()
        pooled = result['transitions']
        channels = len(pooled)
        transition = np.zeros((channels, 4, 4))
        for state in range(2):
            other = 1 - state
            hazard = (self.phase[:, state, :, other] + 20 * pooled[:, state, other, None]) / (
                self.phase[:, state].sum(axis=-1) + 20)
            for phase in range(2):
                transition[:, 2 * state + phase, 2 * other] = hazard[:, phase]
                transition[:, 2 * state + phase, 2 * state + 1] = 1 - hazard[:, phase]
        prior = np.zeros((channels, 4))
        prior[:, ::2] = result['prior']
        return {**result, 'duration_transition': transition, 'duration_prior': prior}


def score(model, probabilities, valid):
    bins, valid = base._prepare(probabilities, valid)
    n, channels = valid.shape
    if channels != len(model['duration_prior']):
        raise ValueError('model channel count mismatch')
    if not n:
        return np.empty((0, channels))
    c = np.arange(channels)[None, :, None]
    z = np.arange(2)[None, None, :]
    emission = model['emissions'][c, z, bins[:, :, None]]
    adjacent = np.zeros_like(valid)
    adjacent[1:] = valid[1:] & valid[:-1]
    if n > 1:
        conditional = model['conditional'][c, z, bins[:-1, :, None], bins[1:, :, None]]
        emission[1:] = np.where(adjacent[1:, :, None], conditional, emission[1:])
    emission = np.repeat(emission, 2, axis=-1)
    matrices = model['duration_transition'][None] * emission[:, :, None, :]
    reset = model['duration_prior'][None, :, None, :] * emission[:, :, None, :]
    matrices = np.where(adjacent[:, :, None, None], matrices, reset)
    matrices = np.broadcast_to(matrices, (n, channels, 4, 4)).copy()
    offset = 1
    while offset < n:
        joined = matrices[:-offset] @ matrices[offset:]
        joined /= joined.sum(axis=(-2, -1), keepdims=True)
        matrices[offset:] = joined
        offset *= 2
    mass = matrices[:, :, 0, :]
    posterior = mass[:, :, 2:].sum(axis=-1) / mass.sum(axis=-1)
    return np.where(valid, posterior, np.nan)
