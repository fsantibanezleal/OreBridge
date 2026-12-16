"""Small regularized Gaussian fault likelihoods over causal graph features."""
import numpy as np
from scipy.special import expit

from ..model.scenarios import conservation_matrix


def features(values, valid, probabilities, center, scale):
    y, valid, p = np.asarray(values, float), np.asarray(valid, bool), np.asarray(probabilities, float)
    center, scale = np.asarray(center, float), np.asarray(scale, float)
    if (y.ndim != 2 or y.shape != valid.shape or y.shape != p.shape or y.shape[1] != 16
            or center.shape != (16,) or scale.shape != (16,) or not np.isfinite(center).all()
            or not np.isfinite(scale).all() or np.any(scale <= 0)
            or np.any(valid & (~np.isfinite(y) | ~np.isfinite(p) | (p < 0) | (p > 1)))):
        raise ValueError("invalid likelihood inputs")
    z = np.where(valid, (np.where(valid, y, center) - center) / scale, 0.)
    logits = np.log(np.clip(np.where(valid, p, .5), 1e-6, 1-1e-6))
    logits -= np.log1p(-np.clip(np.where(valid, p, .5), 1e-6, 1-1e-6))
    x = np.zeros((*y.shape, 8))
    x[:, :, 0], x[:, :, 3] = z, logits
    for lag, col in ((1, 1), (4, 2)):
        if len(y) > lag:
            x[lag:, :, col] = np.where(valid[lag:] & valid[:-lag], z[lag:] - z[:-lag], 0.)
    if len(y) > 1:
        x[1:, :, 4] = np.where(valid[1:] & valid[:-1], logits[:-1], 0.)
    matrix = conservation_matrix()
    for channel in range(16):
        for slot, row in enumerate(np.flatnonzero(matrix[:, channel])[:3]):
            members = matrix[row] != 0
            complete = valid[:, members].all(axis=1)
            x[:, channel, 5+slot] = np.where(complete, z @ matrix[row], 0.)
    return x


class Moments:
    def __init__(self, supported):
        self.supported = np.asarray(supported, bool)
        if self.supported.shape != (16,):
            raise ValueError("invalid supported channels")
        self.n = np.zeros((16, 2, 2))
        self.total = np.zeros((16, 2, 2, 8))
        self.outer = np.zeros((16, 2, 2, 8, 8))

    def add(self, x, valid, labels):
        x, valid, labels = np.asarray(x), np.asarray(valid, bool), np.asarray(labels, bool)
        if x.shape != (*valid.shape, 8) or labels.shape != valid.shape or not np.isfinite(x).all():
            raise ValueError("invalid training evidence")
        for c in range(16):
            for state in range(2):
                for sign in range(2):
                    a = x[valid[:, c] & (labels[:, c] == state) & ((x[:, c, 0] >= 0) == sign), c]
                    self.n[c, state, sign] += len(a)
                    self.total[c, state, sign] += a.sum(axis=0)
                    self.outer[c, state, sign] += a.T @ a

    def model(self):
        if np.any(self.n[self.supported].sum(axis=2) < 2):
            raise ValueError("insufficient likelihood class support")
        # Twenty pooled state observations regularize sparse sign regimes.
        state_n = np.maximum(self.n.sum(axis=2, keepdims=True), 1)
        state_sum = self.total.sum(axis=2, keepdims=True) / state_n[..., None]
        state_outer = self.outer.sum(axis=2, keepdims=True) / state_n[..., None, None]
        count = self.n + 20
        mean = (self.total + 20*state_sum) / count[..., None]
        cov = (self.outer + 20*state_outer) / count[..., None, None] - mean[..., :, None] * mean[..., None, :]
        pooled = (cov * self.n[..., None, None]).sum(axis=(1, 2)) / np.maximum(self.n.sum(axis=(1, 2)), 1)[:, None, None]
        precision, normalizer = np.zeros_like(cov), np.zeros_like(self.n)
        for c in np.flatnonzero(self.supported):
            diagonal = np.diag(np.maximum(np.diag(pooled[c]), 1e-6))
            for state in range(2):
                for sign in range(2):
                    regular = .6*cov[c, state, sign] + .3*pooled[c] + .1*diagonal + 1e-6*diagonal
                    precision[c, state, sign] = np.linalg.inv(regular)
                    direction, logdet = np.linalg.slogdet(regular)
                    if direction <= 0:
                        raise ValueError("nonpositive covariance")
                    normalizer[c, state, sign] = np.log(count[c, state, sign] / count[c].sum()) - .5*logdet
        return mean, precision, normalizer


def score(x, valid, model):
    mean, precision, normalizer = model
    x, valid = np.asarray(x, float), np.asarray(valid, bool)
    if x.shape != (*valid.shape, 8) or valid.shape[1] != 16 or not np.isfinite(x).all():
        raise ValueError("invalid likelihood features")
    out = np.empty(valid.shape)
    for c in range(16):
        sign = (x[:, c, 0] >= 0).astype(int)
        likelihood = []
        for state in range(2):
            delta = x[:, c] - mean[c, state, sign]
            quadratic = np.einsum("ni,nij,nj->n", delta, precision[c, state, sign], delta)
            likelihood.append(normalizer[c, state, sign] - .5*quadratic)
        out[:, c] = expit(likelihood[1] - likelihood[0])
    return np.where(valid, out, np.nan)
