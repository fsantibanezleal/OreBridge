"""Optional native numeric inference for the hash-pinned FACD checkpoint."""
import ctypes
from pathlib import Path

import numpy as np
from scipy.special import expit


class NativeFACD:
    def __init__(self, estimators, library):
        self.channels = [i for i, model in enumerate(estimators) if model is not None]
        self.channel_count = len(estimators)
        if not self.channels:
            raise ValueError('no supported channels')
        models = [estimators[i] for i in self.channels]
        self.features = models[0].n_features_in_
        trees = len(models[0]._predictors)
        groups = []
        for model in models:
            if (list(model.classes_) != [0, 1] or model.n_features_in_ != self.features
                    or len(model._predictors) != trees or any(len(p) != 1 for p in model._predictors)):
                raise ValueError('incompatible binary histogram model')
            groups.append([p[0].nodes for p in model._predictors])
        if not trees:
            raise ValueError('empty histogram model')
        nodes = max(len(n) for group in groups for n in group)
        shape = (len(models), trees, nodes)
        self.feature = np.zeros(shape, np.int32)
        self.threshold = np.zeros(shape)
        self.left = np.zeros(shape, np.int32)
        self.right = np.zeros(shape, np.int32)
        self.leaf = np.ones(shape, np.uint8)
        self.value = np.zeros(shape)
        self.baseline = np.array([float(m._baseline_prediction[0, 0]) for m in models])
        for c, group in enumerate(groups):
            for t, tree in enumerate(group):
                n = len(tree)
                internal = ~tree['is_leaf'].astype(bool)
                if (tree['is_categorical'].any() or not np.isfinite(tree['value']).all()
                        or not np.isfinite(tree['num_threshold'][internal]).all()
                        or np.any(tree['feature_idx'][internal] >= self.features)
                        or np.any(tree['left'][internal] >= n) or np.any(tree['right'][internal] >= n)
                        or np.any(tree['left'][internal] <= np.flatnonzero(internal))
                        or np.any(tree['right'][internal] <= np.flatnonzero(internal))):
                    raise ValueError('invalid or unsupported tree')
                for target, field in ((self.feature, 'feature_idx'), (self.threshold, 'num_threshold'),
                                      (self.left, 'left'), (self.right, 'right'), (self.leaf, 'is_leaf'),
                                      (self.value, 'value')):
                    target[c, t, :n] = tree[field]
        self.library = ctypes.CDLL(str(Path(library).resolve()))
        self.raw = self.library.facd_raw
        pointer = ctypes.c_void_p
        size = ctypes.c_size_t
        self.raw.argtypes = [pointer, size, size, size, size, size] + [pointer] * 8
        self.raw.restype = None

    def predict(self, features):
        x = np.ascontiguousarray(features, dtype=np.float64)
        if x.ndim != 2 or x.shape[1] != self.features or not np.isfinite(x).all():
            raise ValueError('finite matching feature matrix required')
        channels, trees, nodes = self.feature.shape
        out = np.empty((channels, len(x)))
        arrays = (self.feature, self.threshold, self.left, self.right, self.leaf, self.value, self.baseline, out)
        self.raw(x.ctypes.data, len(x), self.features, channels, trees, nodes, *(a.ctypes.data for a in arrays))
        result = np.zeros((len(x), self.channel_count))
        result[:, self.channels] = expit(out).T
        return result
