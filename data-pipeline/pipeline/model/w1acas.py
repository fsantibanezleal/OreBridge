"""CPU reference equations for adaptive weighted conformal anomaly scores.

This small module implements the W1-ACAS weighted empirical p-value and its
Wasserstein-1 objective. It is an offline benchmark adapter, not an app runtime.
"""

from __future__ import annotations

import numpy as np


def weighted_pvalue(test_score: float, history: np.ndarray, weights: np.ndarray) -> float:
    """Return the finite-sample corrected weighted upper-tail p-value."""
    x = np.asarray(history, dtype=float)
    w = np.asarray(weights, dtype=float)
    if x.ndim != 1 or w.shape != x.shape or not len(x):
        raise ValueError("history and weights must be nonempty vectors of equal shape")
    if not np.isfinite(test_score) or not np.isfinite(x).all() or not np.isfinite(w).all():
        raise ValueError("conformal scores and weights must be finite")
    if (w < 0).any() or (w > 1).any() or w.sum() <= 0:
        raise ValueError("weights must be in [0, 1] with positive total mass")
    return _weighted_pvalue_unchecked(float(test_score), x, w)


def _weighted_pvalue_unchecked(test_score: float, history: np.ndarray, weights: np.ndarray) -> float:
    # Granite TSFM get_beta uses a corrected weighted lower-tail CDF and returns 1-beta.
    return float(weights[history > test_score].sum() / (weights.sum() + 1.0))


def wasserstein1_uniform(values: np.ndarray) -> float:
    """Exact piecewise integral W1 between sorted empirical samples and U[0,1]."""
    beta = np.sort(np.asarray(values, dtype=float))
    if beta.ndim != 1 or not len(beta) or not np.isfinite(beta).all():
        raise ValueError("W1 requires a nonempty finite vector")
    if (beta < 0).any() or (beta > 1).any():
        raise ValueError("p-values must lie in [0, 1]")
    n = len(beta)
    a = np.arange(n, dtype=float) / n
    b = a + 1.0 / n
    left = 0.5 * (b * b - a * a) - beta * (b - a)
    right = beta * (b - a) - 0.5 * (b * b - a * a)
    middle = beta * beta + 0.5 * (a * a + b * b) - beta * (a + b)
    return float(np.where(beta < a, left, np.where(beta > b, right, middle)).sum())


def w1_loss_gradient(
    test_scores: np.ndarray, contexts: np.ndarray, weights: np.ndarray
) -> tuple[float, np.ndarray]:
    """W1 loss and its piecewise-exact weight gradient for a batch of tests.

    `contexts[i]` is the score history available immediately before
    `test_scores[i]`. The no-correction CDF matches the reference optimizer's
    `conformal_weights_update=False` profile.
    """
    tests = np.asarray(test_scores, dtype=float)
    past = np.asarray(contexts, dtype=float)
    w = np.asarray(weights, dtype=float)
    if tests.ndim != 1 or past.ndim != 2 or past.shape != (len(tests), len(w)):
        raise ValueError("W1 batch and context dimensions differ")
    if not len(tests) or not len(w) or not np.isfinite(tests).all() or not np.isfinite(past).all():
        raise ValueError("W1 optimizer inputs must be nonempty and finite")
    if not np.isfinite(w).all() or (w < 0).any() or (w > 1).any() or w.sum() <= 0:
        raise ValueError("optimizer weights must be in [0, 1] with positive mass")

    indicators = (past <= tests[:, None]).astype(float)
    denominator = w.sum()
    beta = indicators @ w / denominator
    order = np.argsort(beta, kind="stable")
    sorted_beta = beta[order]
    n = len(beta)
    a = np.arange(n, dtype=float) / n
    b = a + 1.0 / n
    left = 0.5 * (b * b - a * a) - sorted_beta * (b - a)
    right = sorted_beta * (b - a) - 0.5 * (b * b - a * a)
    middle = sorted_beta * sorted_beta + 0.5 * (a * a + b * b) - sorted_beta * (a + b)
    loss_terms = np.where(sorted_beta < a, left, np.where(sorted_beta > b, right, middle))
    d_sorted = np.where(sorted_beta < a, -1.0 / n, np.where(sorted_beta > b, 1.0 / n, 2 * sorted_beta - a - b))
    d_beta = np.empty_like(d_sorted)
    d_beta[order] = d_sorted
    derivative = (indicators - beta[:, None]) / denominator
    gradient = d_beta @ derivative
    return float(loss_terms.sum()), gradient


def project_box_lower_mass(weights: np.ndarray, minimum_mass: float) -> np.ndarray:
    """Project onto 0<=w<=1 and sum(w)>=minimum_mass."""
    raw = np.asarray(weights, dtype=float)
    if raw.ndim != 1 or not len(raw) or not np.isfinite(raw).all():
        raise ValueError("projection requires a nonempty finite vector")
    if not np.isfinite(minimum_mass) or minimum_mass <= 0 or minimum_mass > len(raw):
        raise ValueError("minimum mass must be in (0, vector length]")
    clipped = np.clip(raw, 0.0, 1.0)
    if clipped.sum() >= minimum_mass:
        return clipped
    # 48 iterations reach double precision for the bounded L1-box projection
    # while avoiding the reference implementation's 64 full-vector passes.
    lo = float(-np.max(raw) - 1.0)
    hi = float(1.0 - np.min(raw) + 1.0)
    for _ in range(48):
        mid = (lo + hi) / 2.0
        if np.clip(raw + mid, 0.0, 1.0).sum() < minimum_mass:
            lo = mid
        else:
            hi = mid
    return np.clip(raw + hi, 0.0, 1.0)


def adaptive_pvalues(
    calibration_scores: np.ndarray,
    stream_scores: np.ndarray,
    valid: np.ndarray | None = None,
    *,
    alpha: float = 0.01,
    window_size: int = 5000,
    update_batch: int = 10,
    learning_rate: float = 0.001,
) -> tuple[np.ndarray, dict[str, object]]:
    """Score a causal stream and adapt calibration weights in W1-sized blocks.

    Calibration is a separate healthy sequence. Each valid test score receives
    its p-value before it is admitted to history. Optimizer steps use only the
    preceding `update_batch` scores and the score histories that existed before
    each one. Invalid observations emit NaN and never enter history.

    The block update is an explicit benchmark profile (stride=`update_batch`),
    chosen to keep adaptation bounded on this small offline detector. It is not
    the reference wrapper's default stride=1; results must be reported as this
    configured profile, not as an exact reproduction of its default run.
    """
    calibration = np.asarray(calibration_scores, dtype=float)
    stream = np.asarray(stream_scores, dtype=float)
    mask = np.isfinite(stream) if valid is None else np.asarray(valid, dtype=bool)
    minimum = int(np.ceil(1.0 / alpha - 1.0)) if 0 < alpha < 1 else 0
    if calibration.ndim != 1 or stream.ndim != 1 or mask.shape != stream.shape:
        raise ValueError("calibration, stream and validity must be one-dimensional")
    if not np.isfinite(calibration).all() or (mask & ~np.isfinite(stream)).any():
        raise ValueError("calibration and valid stream scores must be finite")
    if len(calibration) < int(np.ceil(1.0 / alpha)):
        raise ValueError("insufficient healthy calibration support for alpha")
    if not 0 < alpha < 1 or window_size < int(np.ceil(1.0 / alpha)) or update_batch < 2:
        raise ValueError("alpha, window size or update batch violates the conformal support contract")
    if not np.isfinite(learning_rate) or learning_rate <= 0:
        raise ValueError("learning rate must be finite and positive")

    history = calibration[-window_size:].tolist()
    weights = np.ones(len(history), dtype=float)
    pvalues = np.full(len(stream), np.nan, dtype=float)
    pending_scores: list[float] = []
    pending_contexts: list[np.ndarray] = []
    first_moment = np.zeros(window_size, dtype=float)
    second_moment = np.zeros(window_size, dtype=float)
    optimizer_step = 0
    loss_trace: list[float] = []

    def adapt() -> None:
        nonlocal weights, optimizer_step, first_moment, second_moment
        if not pending_scores:
            return
        width = min(window_size, max(map(len, pending_contexts)))
        # Right-align each causal context; the largest finite value contributes no lower-tail mass.
        contexts = np.full((len(pending_scores), width), np.finfo(float).max, dtype=float)
        for i, row in enumerate(pending_contexts):
            contexts[i, -len(row):] = row[-width:]
        active_weights = np.asarray(weights[-width:], dtype=float)
        loss, grad = w1_loss_gradient(np.asarray(pending_scores), contexts, active_weights)
        # One AdamW step, matching the reference optimizer defaults (including decoupled decay).
        optimizer_step += 1
        first_moment = 0.9 * first_moment + 0.1 * np.pad(grad, (window_size - width, 0))
        second_moment = 0.999 * second_moment + 0.001 * np.pad(grad * grad, (window_size - width, 0))
        mhat = first_moment / (1.0 - 0.9**optimizer_step)
        vhat = second_moment / (1.0 - 0.999**optimizer_step)
        padded = np.pad(weights[-width:], (window_size - width, 0))
        padded -= learning_rate * (mhat / (np.sqrt(vhat) + 1e-8) + 0.01 * padded)
        updated = project_box_lower_mass(padded, minimum)[-width:]
        weights[-width:] = updated
        loss_trace.append(loss)
        pending_scores.clear()
        pending_contexts.clear()

    valid_indices = np.flatnonzero(mask)
    for offset in range(0, len(valid_indices), update_batch):
        indices = valid_indices[offset : offset + update_batch]
        batch_scores = stream[indices]
        base_history = np.asarray(history[-window_size:], dtype=float)
        base_weights = np.asarray(weights[-len(base_history):], dtype=float)
        prior_weight = float(weights[-1])
        width = min(window_size, len(base_history) + len(indices) - 1)
        contexts = np.full((len(indices), width), np.finfo(float).max, dtype=float)
        context_weights = np.zeros((len(indices), width), dtype=float)
        for row in range(len(indices)):
            score_history = np.concatenate((base_history, batch_scores[:row]))[-window_size:]
            weight_history = np.concatenate(
                (base_weights, np.full(row, prior_weight, dtype=float))
            )[-window_size:]
            contexts[row, -len(score_history):] = score_history
            context_weights[row, -len(weight_history):] = weight_history
            pending_contexts.append(score_history.copy())
            pending_scores.append(float(batch_scores[row]))
        # Vectorize the corrected upper-tail p-values over this causal block.
        # Each row sees only the calibration history and earlier scores in the block.
        tails = np.sum(context_weights * (contexts > batch_scores[:, None]), axis=1)
        pvalues[indices] = tails / (np.sum(context_weights, axis=1) + 1.0)
        # Proximity prior: each block score inherits the newest previously learned weight.
        history.extend(float(value) for value in batch_scores)
        weights = np.concatenate((weights, np.full(len(batch_scores), prior_weight, dtype=float)))
        if len(history) > window_size:
            history = history[-window_size:]
            weights = weights[-window_size:]
        if len(pending_scores) >= update_batch:
            adapt()
    adapt()
    return pvalues, {
        "alpha": float(alpha),
        "window_size": int(window_size),
        "update_batch": int(update_batch),
        "updates": int(optimizer_step),
        "w1_loss": loss_trace,
        "final_weight_mass": float(weights.sum()),
        "final_weights_min": float(weights.min()),
        "final_weights_max": float(weights.max()),
    }
