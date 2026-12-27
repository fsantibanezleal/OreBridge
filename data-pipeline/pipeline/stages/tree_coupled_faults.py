"""Exact per-frame tree inference over causal marginal fault evidence."""

import numpy as np

CHANNELS = 16


def fit(blocks, supported):
    supported = np.asarray(supported, bool)
    if supported.shape != (CHANNELS,) or not supported.any():
        raise ValueError("supported channels required")
    total = np.zeros((CHANNELS, CHANNELS), dtype=np.int64)
    ones = np.zeros_like(total)
    both = np.zeros_like(total)
    for valid, labels in blocks:
        valid, labels = np.asarray(valid, bool), np.asarray(labels, bool)
        if valid.ndim != 2 or valid.shape != labels.shape or valid.shape[1] != CHANNELS:
            raise ValueError("invalid tree training block")
        v = (valid & supported[None, :]).astype(np.int64)
        y = (labels & valid & supported[None, :]).astype(np.int64)
        total += v.T @ v
        ones += y.T @ v
        both += y.T @ y
    joint = np.empty((CHANNELS, CHANNELS, 2, 2))
    joint[:, :, 1, 1] = both
    joint[:, :, 1, 0] = ones - both
    joint[:, :, 0, 1] = ones.T - both
    joint[:, :, 0, 0] = total - ones - ones.T + both
    joint += 1
    joint /= joint.sum(axis=(2, 3), keepdims=True)
    independent = joint.sum(axis=3, keepdims=True) * joint.sum(axis=2, keepdims=True)
    information = (joint * np.log(joint / independent)).sum(axis=(2, 3))
    nodes = [int(c) for c in np.flatnonzero(supported)]
    order, edges = [nodes[0]], []
    remaining = set(nodes[1:])
    while remaining:
        _, parent, child = max((information[p, c], -p, -c) for p in order for c in remaining)
        parent, child = -parent, -child
        conditional = joint[parent, child] / joint[parent, child].sum(axis=1, keepdims=True)
        edges.append((parent, child, conditional))
        order.append(child)
        remaining.remove(child)
    root = nodes[0]
    prior = np.array([total[root, root] - ones[root, root] + 1, ones[root, root] + 1], float)
    prior /= prior.sum()
    return {"order": order, "edges": edges, "root_prior": prior}


def _normalize(a):
    return a / a.sum(axis=-1, keepdims=True)


def score(model, probabilities, valid, reference_prior):
    p, valid = np.asarray(probabilities, float), np.asarray(valid, bool)
    prior = np.asarray(reference_prior, float)
    if p.ndim != 2 or p.shape != valid.shape or p.shape[1] != CHANNELS or prior.shape != (CHANNELS, 2):
        raise ValueError("invalid tree evidence shape")
    if np.any(valid & (~np.isfinite(p) | (p < 0) | (p > 1))) or not np.isfinite(prior).all() or np.any(prior <= 0):
        raise ValueError("invalid admitted tree evidence")
    p = np.clip(np.where(valid, p, .5), 1e-8, 1 - 1e-8)
    unary = np.stack((1 - p, p), axis=-1) / prior[None, :, :]
    unary = np.where(valid[:, :, None], _normalize(unary), 1.)
    order, edges = model["order"], model["edges"]
    subtree = {c: unary[:, c, :].copy() for c in order}
    messages = {}
    for parent, child, conditional in reversed(edges):
        message = _normalize(subtree[child] @ conditional.T)
        messages[child] = message
        subtree[parent] = _normalize(subtree[parent] * message)
    outside = {order[0]: np.broadcast_to(model["root_prior"], (len(p), 2))}
    for parent, child, conditional in edges:
        context = _normalize(outside[parent] * subtree[parent] / messages[child])
        outside[child] = _normalize(context @ conditional)
    result = np.full_like(p, np.nan)
    for c in order:
        result[:, c] = _normalize(outside[c] * subtree[c])[:, 1]
    return np.where(valid, result, np.nan)
