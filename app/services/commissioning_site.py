"""Optional, bounded site-layout and alarm commissioning evidence."""

import asyncio
import hashlib
import json

ALARM_CHECK_TIMEOUT = 20
ALARM_POLL_SECONDS = 0.25


def check_layout(config, graph):
    """Validate the configured overlay without disclosing paths or site labels."""
    if not config.site_layout_path:
        return {'state': 'not_configured'}
    try:
        layout = config.load_layout(graph)
        identity = {key: layout[key] for key in ('schema', 'graph_id', 'graph_revision', 'provenance', 'assets')}
        digest = hashlib.sha256(json.dumps(identity, sort_keys=True, separators=(',', ':'),
                                           allow_nan=False).encode()).hexdigest()
        return {'state': 'validated_unverified', 'asset_count': len(layout['assets']),
                'graph_revision': layout['graph_revision'], 'provenance': layout['provenance'],
                'geometry_sha256': digest}
    except (OSError, ValueError, TypeError, KeyError):
        return {'state': 'invalid'}


async def check_alarms(config, reader):
    """Wait for a complete retained-condition refresh, excluding event contents."""
    if not config.alarm_sources:
        return {'state': 'not_configured'}

    async def poll():
        while True:
            snapshot = await reader.read_alarms()
            if snapshot.get('state') == 'degraded' or snapshot.get('refresh') == 'unavailable':
                return {'state': 'incomplete'}
            if (snapshot.get('state') == 'observing' and snapshot.get('refresh') == 'complete'
                    and snapshot.get('incomplete') is False):
                return {'state': 'passed', 'configured_sources': len(config.alarm_sources),
                        'retained_conditions': len(snapshot.get('events', []))}
            await asyncio.sleep(ALARM_POLL_SECONDS)

    try:
        return await asyncio.wait_for(poll(), ALARM_CHECK_TIMEOUT)
    except asyncio.TimeoutError:
        return {'state': 'timeout'}
    except Exception:
        return {'state': 'unavailable'}
