"""Independent algebra and causality checks for parity reconstruction."""
from copy import deepcopy

import numpy as np

from pipeline.model.scenarios import generate
from pipeline.stages import parity_reconstruction as pr


def test_projection_matches_single_column_least_squares():
    model = pr.fit()
    case = generate(family="bias", seed=123100)
    scores = pr.score(model, case)
    y, valid = pr.aligned(case)
    t, j = 100, 5
    a = model["matrix"]
    keep = np.array([valid[t, row != 0].all() for row in a])
    r = ((a @ np.where(valid[t], y[t], 0)) - model["mean"])[keep] / model["scale"][keep]
    d = model["directions"][keep, j]
    coefficient = np.linalg.lstsq(d[:, None], r, rcond=None)[0][0]
    improvement = np.dot(r, r) - np.dot(r - coefficient * d, r - coefficient * d)
    assert np.isclose(scores[t, j] ** 2, improvement)


def test_future_and_truth_do_not_change_past_scores():
    model = pr.fit()
    case = generate(family="drift", seed=123101)
    modified = deepcopy(case)
    modified.observed[110:] += 100000
    modified.truth[:] = -1000
    modified.fault[:] = ~modified.fault
    np.testing.assert_allclose(pr.score(model, case)[:110], pr.score(model, modified)[:110], equal_nan=True)


def test_missing_factors_are_not_imputed_as_evidence():
    model = pr.fit()
    case = generate(family="healthy", seed=123102)
    case.valid[:] = False
    assert np.isnan(pr.score(model, case)).all()
