"""Explicit, read-only execution checks for site-local commissioning."""

import asyncio
from datetime import UTC, datetime
import hashlib
import json
import re

from . import live_bedblend, live_milldem, live_minehaul, live_reconciliation

MODEL_IDS = ('flotation_rougher', 'flotation_cleaner', 'bedblend_rom', 'milldem_sag', 'minehaul_trk')
TIMEOUTS = {'flotation_rougher': 15, 'flotation_cleaner': 15, 'bedblend_rom': 25, 'milldem_sag': 135, 'minehaul_trk': 35}


def _provenance(result, expected_id, expected_version):
    engine = result.get('engine', {})
    digest = engine.get('source_sha256')
    if (engine.get('id') != expected_id or engine.get('version') != expected_version
            or not isinstance(digest, str) or not re.fullmatch(r'[0-9a-f]{64}', digest)):
        raise ValueError('invalid_engine_provenance')
    return {'id': expected_id, 'version': expected_version, 'source_sha256': digest}


def _digest(value):
    raw = json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False).encode('utf-8')
    return hashlib.sha256(raw).hexdigest()


def _evidence(result, input_fields, output_fields):
    """Fingerprint the actual admitted inputs and result without returning their values."""
    inputs = {key: result[key] for key in input_fields}
    outputs = {key: result[key] for key in output_fields}
    input_hash = _digest(inputs)
    return {'engine_id': result['engine']['id'], 'input_sha256': input_hash,
            'result_sha256': _digest({'engine': result['engine'], 'input_sha256': input_hash,
                                      'outputs': outputs})}


async def _execute(model, config, reader):
    if model.startswith('flotation_'):
        records = await reader.read()
        asset = 'FL1' if model == 'flotation_rougher' else 'FL2'
        now = datetime.now(UTC).isoformat()
        wls = await asyncio.to_thread(live_reconciliation.flotation_wls, records, now=now, asset=asset)
        huber = await asyncio.to_thread(live_reconciliation.flotation_huber, records, now=now, asset=asset)
        if wls.get('state') != 'available' or huber.get('state') != 'available':
            return [], []
        engines = [_provenance(wls, 'orebridge.reference.weighted_reconcile', live_reconciliation.VERSION),
                   _provenance(huber, 'orebridge.reference.robust_reconcile', live_reconciliation.VERSION)]
        common = ('tag_ids', 'sequence', 'times', 'unit', 'measured')
        evidence = [_evidence(wls, common, ('estimates',)),
                    _evidence(huber, common + ('sigma', 'delta'), ('estimates', 'scores', 'iterations', 'converged'))]
        return engines, evidence
    if model == 'bedblend_rom':
        settings = live_bedblend.load_config(config.bedblend_config_path)
        result = await live_bedblend.execute(reader, settings)
        engine = _provenance(result, 'bedblend', live_bedblend.VERSION)
        evidence = _evidence(result, ('histories', 'parcel_tonnes'), ('stats', 'variance_ratio', 'mixing_effect'))
    elif model == 'milldem_sag':
        geometry = live_milldem.load_geometry(config.milldem_config_path)
        records = await reader.read()
        result = await live_milldem.execute(records, geometry)
        engine = _provenance(result, 'milldem', live_milldem.VERSION)
        evidence = _evidence(result, ('inputs', 'observations'), ('metrics', 'interpretation'))
    elif model == 'minehaul_trk':
        settings = live_minehaul.load_config(config.minehaul_config_path)
        result = await live_minehaul.execute(await reader.read(), settings)
        engine = _provenance(result, 'minehaulsim', live_minehaul.VERSION)
        evidence = _evidence(result, ('inputs', 'observations'), ('metrics', 'interpretation'))
    else:
        raise ValueError('unknown_model')
    return [engine], [evidence]


async def check_models(config, reader, requested):
    """Return only bounded status and fingerprints, never site values or exception text."""
    if len(set(requested)) != len(requested) or any(model not in MODEL_IDS for model in requested):
        raise ValueError('invalid_model_selection')
    results = {}
    for model in requested:
        try:
            engines, evidence = await asyncio.wait_for(_execute(model, config, reader), TIMEOUTS[model])
            results[model] = {'state': 'passed' if engines else 'refused', 'engines': engines, 'evidence': evidence}
        except asyncio.TimeoutError:
            results[model] = {'state': 'timeout', 'engines': [], 'evidence': []}
        except (ValueError, OSError, TypeError, KeyError):
            results[model] = {'state': 'refused', 'engines': [], 'evidence': []}
        except Exception:
            results[model] = {'state': 'unavailable', 'engines': [], 'evidence': []}
    return results
