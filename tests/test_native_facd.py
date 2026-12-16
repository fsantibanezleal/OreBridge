import os

import numpy as np
import pytest
from sklearn.ensemble import HistGradientBoostingClassifier
from threadpoolctl import threadpool_limits

from pipeline.stages.native_facd import NativeFACD


@pytest.mark.skipif(not os.environ.get('OREBRIDGE_FACD_LIBRARY'), reason='native library not supplied')
def test_native_matches_sklearn_numeric_trees():
    rng = np.random.default_rng(64)
    x = rng.normal(size=(128, 5))
    with threadpool_limits(limits=1):
        model = HistGradientBoostingClassifier(max_iter=4, min_samples_leaf=3, random_state=1)
        model.fit(x, (x[:, 0] + x[:, 1] > 0).astype(int))
        native = NativeFACD([model, None, model], os.environ['OREBRIDGE_FACD_LIBRARY'])
        actual = native.predict(x)
        expected = model.predict_proba(x)[:, 1]
    np.testing.assert_allclose(actual[:, 0], expected, atol=1e-12, rtol=1e-12)
    np.testing.assert_array_equal(actual[:, 1], 0)
    np.testing.assert_allclose(actual[:, 2], expected, atol=1e-12, rtol=1e-12)
    with pytest.raises(ValueError):
        native.predict([[float('nan')] * 5])
