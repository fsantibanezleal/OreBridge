"""Commissioning fingerprints bind inputs and outputs without disclosing values."""
import pytest

from app.services.commissioning_models import _evidence


def test_fingerprints_bind_actual_inputs_outputs_and_engine():
    result = {'engine': {'id': 'test', 'version': '1', 'source_sha256': 'a' * 64},
              'measured': [10.25], 'estimate': [12.75]}
    first = _evidence(result, ('measured',), ('estimate',))
    assert set(first) == {'engine_id', 'input_sha256', 'result_sha256'}
    assert '10.25' not in str(first) and '12.75' not in str(first)
    assert first == _evidence(result, ('measured',), ('estimate',))
    changed_input = _evidence({**result, 'measured': [11]}, ('measured',), ('estimate',))
    assert changed_input['input_sha256'] != first['input_sha256']
    assert changed_input['result_sha256'] != first['result_sha256']
    changed_output = _evidence({**result, 'estimate': [13]}, ('measured',), ('estimate',))
    assert changed_output['input_sha256'] == first['input_sha256']
    assert changed_output['result_sha256'] != first['result_sha256']
    changed_engine = _evidence({**result, 'engine': {**result['engine'], 'version': '2'}},
                               ('measured',), ('estimate',))
    assert changed_engine['result_sha256'] != first['result_sha256']


def test_nonfinite_evidence_refused():
    with pytest.raises(ValueError):
        _evidence({'engine': {'id': 'test'}, 'measured': [float('nan')], 'estimate': []},
                  ('measured',), ('estimate',))
