"""Explicit, read-only execution checks for site-local commissioning."""

import asyncio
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


async def _execute(model, config, reader):
    if model.startswith('flotation_'):
        records = await reader.read()
        asset = 'FL1' if model == 'flotation_rougher' else 'FL2'
        wls = await asyncio.to_thread(live_reconciliation.flotation_wls, records, asset=asset)
        huber = await asyncio.to_thread(live_reconciliation.flotation_huber, records, asset=asset)
        if wls.get('state') != 'available' or huber.get('state') != 'available':
            return []
        return [_provenance(wls, 'orebridge.reference.weighted_reconcile', live_reconciliation.VERSION),
                _provenance(huber, 'orebridge.reference.robust_reconcile', live_reconciliation.VERSION)]
    if model == 'bedblend_rom':
        settings = live_bedblend.load_config(config.bedblend_config_path)
        result = await live_bedblend.execute(reader, settings)
        return [_provenance(result, 'bedblend', live_bedblend.VERSION)]
    if model == 'milldem_sag':
        geometry = live_milldem.load_geometry(config.milldem_config_path)
        records = await reader.read()
        result = await live_milldem.execute(records, geometry)
        return [_provenance(result, 'milldem', live_milldem.VERSION)]
    if model == 'minehaul_trk':
        settings = live_minehaul.load_config(config.minehaul_config_path)
        result = await live_minehaul.execute(await reader.read(), settings)
        return [_provenance(result, 'minehaulsim', live_minehaul.VERSION)]
    raise ValueError('unknown_model')


async def check_models(config, reader, requested):
    """Return only bounded status information, never site values or exception text."""
    if len(set(requested)) != len(requested) or any(model not in MODEL_IDS for model in requested):
        raise ValueError('invalid_model_selection')
    results = {}
    for model in requested:
        try:
            engines = await asyncio.wait_for(_execute(model, config, reader), TIMEOUTS[model])
            results[model] = {'state': 'passed' if engines else 'refused', 'engines': engines}
        except asyncio.TimeoutError:
            results[model] = {'state': 'timeout', 'engines': []}
        except (ValueError, OSError, TypeError):
            results[model] = {'state': 'refused', 'engines': []}
        except Exception:
            results[model] = {'state': 'unavailable', 'engines': []}
    return results
