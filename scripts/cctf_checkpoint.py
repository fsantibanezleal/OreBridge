"""Read the bounded tensor metadata in the frozen CCTF PyTorch checkpoint.

Only the storage types and tensor rebuild operation used by this checkpoint
are accepted. This is a verification reader, not a general model loader.
Callers must verify the pinned checkpoint digest before opening it.
"""
from __future__ import annotations

from collections import OrderedDict
import io
import math
import pickle
import zipfile

import numpy as np


class _FloatStorage:
    dtype = np.dtype("<f4")


class _BoolStorage:
    dtype = np.dtype("?")


def _rebuild_tensor(storage, offset, size, stride, requires_grad, hooks, metadata=None):
    if not isinstance(storage, np.ndarray) or not isinstance(offset, int) or offset < 0:
        raise ValueError("invalid tensor storage or offset")
    if not isinstance(size, tuple) or not isinstance(stride, tuple) or len(size) != len(stride):
        raise ValueError("invalid tensor dimensions")
    if len(size) > 8 or any(type(n) is not int or n < 0 for n in (*size, *stride)):
        raise ValueError("invalid tensor shape or stride")
    count = math.prod(size)
    last = offset + sum((n - 1) * s for n, s in zip(size, stride, strict=True)) if count else offset
    if count > 1_000_000 or last >= storage.size:
        raise ValueError("tensor exceeds storage bounds")
    return np.ndarray(size, dtype=storage.dtype, buffer=storage,
                      offset=offset * storage.itemsize,
                      strides=tuple(s * storage.itemsize for s in stride))


class _CheckpointReader(pickle.Unpickler):
    def __init__(self, data, archive, prefix):
        super().__init__(io.BytesIO(data))
        self.archive = archive
        self.prefix = prefix
        self.storages = {}

    def find_class(self, module, name):
        allowed = {
            ("collections", "OrderedDict"): OrderedDict,
            ("torch", "FloatStorage"): _FloatStorage,
            ("torch", "BoolStorage"): _BoolStorage,
            ("torch._utils", "_rebuild_tensor_v2"): _rebuild_tensor,
        }
        if (module, name) not in allowed:
            raise ValueError("unsupported checkpoint global")
        return allowed[module, name]

    def persistent_load(self, reference):
        if not isinstance(reference, tuple) or len(reference) != 5:
            raise ValueError("invalid storage reference")
        kind, storage_type, key, location, count = reference
        if (kind != "storage" or storage_type not in (_FloatStorage, _BoolStorage)
                or not isinstance(key, str) or not key.isdecimal() or location != "cpu"
                or type(count) is not int or not 0 < count <= 1_000_000):
            raise ValueError("unsupported storage reference")
        if key in self.storages:
            storage = self.storages[key]
            if storage.dtype != storage_type.dtype or storage.size != count:
                raise ValueError("inconsistent storage reference")
            return storage
        raw = self.archive.read(f"{self.prefix}data/{key}")
        if len(raw) != count * storage_type.dtype.itemsize:
            raise ValueError("storage size differs from its declaration")
        storage = np.frombuffer(raw, dtype=storage_type.dtype)
        self.storages[key] = storage
        return storage


def read_checkpoint(path):
    """Read only the bounded, little-endian CPU checkpoint format used here."""
    with zipfile.ZipFile(path) as archive:
        entries = archive.infolist()
        names = [entry.filename for entry in entries]
        if len(set(names)) != len(names) or sum(e.file_size for e in entries) > 4 * 1024**2:
            raise ValueError("duplicate or oversized checkpoint entries")
        pickles = [name for name in names if name.endswith("/data.pkl")]
        if len(pickles) != 1:
            raise ValueError("expected exactly one checkpoint pickle")
        prefix = pickles[0][:-len("data.pkl")]
        if archive.read(prefix + "byteorder") != b"little":
            raise ValueError("unsupported checkpoint byte order")
        data = archive.read(pickles[0])
        if len(data) > 64 * 1024:
            raise ValueError("oversized checkpoint metadata")
        return _CheckpointReader(data, archive, prefix).load()
