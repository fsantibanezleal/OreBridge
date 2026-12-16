"""Conditional fault filtering with leave-target-out peer score context."""
import numpy as np

from . import conditional_state_filter as base


def context(probabilities, valid):
    p, valid = np.asarray(probabilities, float), np.asarray(valid, bool)
    base._prepare(p, valid)
    elevated = valid & (p >= .5)
    return np.minimum(elevated.sum(axis=1, keepdims=True) - elevated.astype(int), 2)


class Counts(base.Counts):
    def __init__(self, channels):
        super().__init__(channels)
        self.contextual = np.zeros((channels, 2, base.K, base.K, 3))

    def add(self, probabilities, valid, labels):
        super().add(probabilities, valid, labels)
        bins, valid = base._prepare(probabilities, valid)
        labels = np.asarray(labels, bool)
        ctx = context(probabilities, valid)
        t, c = np.nonzero(valid[1:] & valid[:-1])
        t += 1
        np.add.at(self.contextual, (c, labels[t, c].astype(int), bins[t-1, c], bins[t, c], ctx[t, c]), 1)

    def model(self):
        result = super().model()
        prior = result['conditional'][:, :, :, :, None]
        counts = self.contextual.transpose(0, 1, 2, 4, 3)
        conditional = counts + 20 * prior.transpose(0, 1, 2, 4, 3)
        conditional /= conditional.sum(axis=-1, keepdims=True)
        result['contextual'] = conditional.transpose(0, 1, 2, 4, 3)
        return result


def score(model, probabilities, valid):
    bins, valid = base._prepare(probabilities, valid)
    n, channels = valid.shape
    if channels != len(model['prior']):
        raise ValueError('model channel count mismatch')
    if not n:
        return np.empty((0, channels))
    ctx = context(probabilities, valid)
    c = np.arange(channels)[None, :, None]
    z = np.arange(2)[None, None, :]
    emission = model['emissions'][c, z, bins[:, :, None]]
    adjacent = np.zeros_like(valid)
    adjacent[1:] = valid[1:] & valid[:-1]
    if n > 1:
        conditional = model['contextual'][c, z, bins[:-1, :, None], bins[1:, :, None], ctx[1:, :, None]]
        emission[1:] = np.where(adjacent[1:, :, None], conditional, emission[1:])
    matrices = model['transitions'][None] * emission[:, :, None, :]
    reset = model['prior'][None, :, None, :] * emission[:, :, None, :]
    matrices = np.where(adjacent[:, :, None, None], matrices, reset)
    matrices = np.broadcast_to(matrices, (n, channels, 2, 2)).copy()
    offset = 1
    while offset < n:
        joined = matrices[:-offset] @ matrices[offset:]
        joined /= joined.sum(axis=(-2, -1), keepdims=True)
        matrices[offset:] = joined
        offset *= 2
    mass = matrices[:, :, 0, :]
    return np.where(valid, mass[:, :, 1] / mass.sum(axis=-1), np.nan)
