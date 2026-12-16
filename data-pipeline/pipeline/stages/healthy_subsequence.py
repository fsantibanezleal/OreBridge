"""Bounded, causal healthy-reference joins for a preregistered experiment."""
import numpy as np
from scipy.spatial.distance import cdist

from . import facd_experiment as facd

WINDOW = 12
REFERENCES = 64


def windows(case, center, scale):
    values = np.asarray(case.observed, dtype=float)
    valid = np.asarray(case.valid, dtype=bool)
    if values.shape != valid.shape or values.ndim != 2 or values.shape[1] != facd.CHANNELS:
        raise ValueError('Expected matching time-by-channel arrays')
    if np.any(valid & ~np.isfinite(values)) or np.any(scale <= 0):
        raise ValueError('Invalid observations or scale')
    if len(values) < WINDOW:
        return np.empty((0, facd.CHANNELS, WINDOW)), np.empty((0, facd.CHANNELS), bool)
    z = (np.where(valid, values, center) - center) / scale
    return (np.lib.stride_tricks.sliding_window_view(z, WINDOW, axis=0),
            np.lib.stride_tricks.sliding_window_view(valid, WINDOW, axis=0).all(axis=-1))


def distances(case, center, scale, bank):
    win, valid = windows(case, center, scale)
    out = np.full(case.valid.shape, np.nan)
    if not len(win):
        return out
    for channel in range(facd.CHANNELS):
        admitted = valid[:, channel]
        if admitted.any():
            d = cdist(win[admitted, channel], bank[channel], metric='sqeuclidean')
            out[WINDOW - 1:, channel][admitted] = d.min(axis=1) / WINDOW
    return out


def tail_evidence(values, sorted_reference):
    if not len(sorted_reference):
        raise ValueError('Empty calibration reference')
    index = np.searchsorted(sorted_reference, values, side='left')
    return -np.log((len(sorted_reference) - index + 1) / (len(sorted_reference) + 1))


def score(case, bundle, facd_bundle):
    distance = distances(case, bundle['center'], bundle['scale'], bundle['bank'])
    probability, _ = facd.score(facd_bundle, case)
    out = np.full(distance.shape, np.nan)
    for channel, refs in enumerate(bundle['ranks']):
        if refs is None:
            continue
        mask = np.isfinite(distance[:, channel]) & case.valid[:, channel]
        mask[:facd.WARMUP] = False
        if mask.any():
            a = tail_evidence(distance[mask, channel], refs[0])
            b = tail_evidence(probability[mask, channel], refs[1])
            out[mask, channel] = np.maximum(a, b)
    return out, np.isfinite(out)
