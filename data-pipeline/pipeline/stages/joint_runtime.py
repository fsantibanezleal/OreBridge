"""Portable inference for the exported, synthetic-only joint fault detector."""
import numpy as np
from scipy.special import expit
from . import conditional_state_filter as state_filter, facd_experiment as facd, joint_fault_patterns as joint


def score(model, observed, valid, *, details=False):
    """Score a causal prefix; return NaN for unsupported or missing observations."""
    if model.get("schema") != "orebridge.joint-runtime/v1":
        raise ValueError("unsupported joint model")
    y, valid = np.asarray(observed, float), np.asarray(valid, bool)
    if y.ndim != 2 or y.shape != valid.shape or y.shape[1] != 16 or np.any(valid & ~np.isfinite(y)):
        raise ValueError("matching finite admitted observations with 16 channels required")
    values = facd.finite_history(np.where(valid, y, np.nan))
    x = facd.features(values, valid, model["center"], model["scale"])
    probabilities = np.zeros(valid.shape)
    supported = np.zeros(16, bool)
    for channel, forest in enumerate(model["forest"]):
        if forest is None:
            continue
        supported[channel] = True
        logits = np.full(len(x), forest["baseline"])
        for tree in forest["trees"]:
            for i, row in enumerate(x):
                index = 0
                while len(tree[index]) != 1:
                    feature, threshold, left, right = tree[index]
                    index = left if row[feature] <= threshold else right
                logits[i] += tree[index][0]
        probabilities[:, channel] = expit(logits)
    admitted = valid & supported[None, :]
    admitted[:model["warmup"]] = False
    state = {k: np.asarray(v) for k, v in model["state"].items()}
    mixture = {k: np.asarray(v) for k, v in model["mixture"].items()}
    conditional = state_filter.score(state, probabilities, admitted)
    scores = joint.score(mixture, model["coefficients"], model["intercept"], admitted, conditional)
    if details:
        marginal = joint.marginal(mixture, conditional, admitted)
        return {"scores": scores, "conditional": conditional, "marginal": marginal,
                "probabilities": probabilities, "admitted": admitted}
    return scores
