"""Read-only, allow-listed OPC UA observation adapter for a site-local gateway."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import math
import os
import sys
import time
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "data-pipeline") not in sys.path:
    sys.path.insert(0, str(ROOT / "data-pipeline"))
from pipeline.model.observations import canonical, validate_observation  # noqa: E402 (explicit local script import root)


@dataclass(frozen=True)
class GatewayConfig:
    endpoint: str | None = None
    token: str | None = None
    bindings: tuple[dict, ...] = ()
    origins: tuple[str, ...] = ("http://localhost:5173",)
    security_string: str | None = None
    allow_local_test: bool = False
    max_age_s: float = 15
    alarm_sources: tuple[dict, ...] = ()
    site_layout_path: str | None = None
    configuration_invalid: bool = False
    milldem_config_path: str | None = None
    bedblend_config_path: str | None = None
    minehaul_config_path: str | None = None
    site_graph_path: str | None = None
    engine_bindings_path: str | None = None
    engine_asset_configs_path: str | None = None
    site_graph_data: dict | None = field(default=None, repr=False, compare=False)

    @classmethod
    def from_env(cls):
        binding_file = os.environ.get("OREBRIDGE_TAG_MAP")
        alarm_file = os.environ.get("OREBRIDGE_ALARM_MAP")
        def read_map(path):
            if not path:
                return ()
            with Path(path).open("rb") as source:
                raw = source.read(4 * 1024 * 1024 + 1)
            if len(raw) > 4 * 1024 * 1024:
                raise ValueError("map_too_large")
            rows = json.loads(raw.decode("utf-8"))
            if not isinstance(rows, list) or any(not isinstance(row, dict) for row in rows):
                raise ValueError("invalid_map")
            return tuple(rows)

        try:
            bindings, alarms = read_map(binding_file), read_map(alarm_file)
            invalid = False
        except (OSError, ValueError):
            # Keep health and authenticated refusal routes available without
            # disclosing paths, node identifiers or file contents.
            bindings, alarms, invalid = (), (), True
        return cls(
            endpoint=os.environ.get("OREBRIDGE_OPC_ENDPOINT"),
            token=os.environ.get("OREBRIDGE_GATEWAY_TOKEN"),
            bindings=bindings,
            origins=tuple(
                x.strip()
                for x in os.environ.get("OREBRIDGE_ORIGINS", "http://localhost:5173").split(",")
                if x.strip()
            ),
            security_string=os.environ.get("OREBRIDGE_OPC_SECURITY"),
            allow_local_test=os.environ.get("OREBRIDGE_ALLOW_LOCAL_TEST") == "1",
            alarm_sources=alarms,
            site_layout_path=os.environ.get("OREBRIDGE_SITE_LAYOUT"),
            configuration_invalid=invalid,
            milldem_config_path=os.environ.get("OREBRIDGE_MILLDEM_CONFIG"),
            bedblend_config_path=os.environ.get("OREBRIDGE_BEDBLEND_CONFIG"),
            minehaul_config_path=os.environ.get("OREBRIDGE_MINEHAUL_CONFIG"),
            site_graph_path=os.environ.get("OREBRIDGE_SITE_GRAPH"),
            engine_bindings_path=os.environ.get("OREBRIDGE_ENGINE_BINDINGS"),
            engine_asset_configs_path=os.environ.get("OREBRIDGE_ENGINE_ASSET_CONFIGS"),
        )

    def plant_graph(self):
        from .site_graph import load_site_graph, reference_graph
        if self.site_graph_data is not None:
            return self.site_graph_data
        return load_site_graph(self.site_graph_path) if self.site_graph_path else reference_graph()

    def snapshot_graph(self):
        """Freeze the configured graph for the lifetime of this gateway."""
        return replace(self, site_graph_data=self.plant_graph()) if self.site_graph_path else self

    def load_layout(self, graph):
        if not self.site_layout_path:
            return None
        from .site_layout import load_site_layout
        return load_site_layout(self.site_layout_path, graph)

    def validate(self):
        if self.configuration_invalid:
            raise ValueError("invalid_site_map")
        if not self.endpoint or not self.bindings:
            raise ValueError("source_not_configured")
        if not self.token or len(self.token) < 24:
            raise ValueError("gateway_token_too_short")
        host = urlparse(self.endpoint).hostname
        if urlparse(self.endpoint).scheme != "opc.tcp":
            raise ValueError("unsupported_opc_transport")
        local = host in ("localhost", "127.0.0.1", "::1")
        security = [part.strip() for part in (self.security_string or "").split(",")]
        secure = (
            len(security) == 5
            and all(security)
            and security[:2] in [
                ["Basic256Sha256", "SignAndEncrypt"],
                ["Aes128Sha256RsaOaep", "SignAndEncrypt"],
                ["Aes256Sha256RsaPss", "SignAndEncrypt"],
            ]
        )
        # asyncua discovers the server certificate over an unsecured connection
        # when the fifth field is missing. Never allow that for a configured policy.
        if self.security_string and not secure:
            raise ValueError("explicit_server_certificate_required")
        if not secure and not (local and self.allow_local_test):
            raise ValueError("signed_encrypted_source_required")
        if len(self.bindings) > 2000:
            raise ValueError("tag_budget_exceeded")
        if not math.isfinite(self.max_age_s) or not 0 < self.max_age_s <= 15:
            raise ValueError("invalid_freshness_window")
        ids = [r["tag_id"] for r in self.bindings]
        if len(set(ids)) != len(ids):
            raise ValueError("duplicate_tag_binding")
        nodes = [r.get("node_id") for r in self.bindings]
        if any(not isinstance(node, str) or not node.strip() or node != node.strip() for node in nodes):
            raise ValueError("invalid_node_binding")
        if len(set(nodes)) != len(nodes):
            raise ValueError("duplicate_node_binding")
        if "*" in self.origins:
            raise ValueError("wildcard_gateway_origin_forbidden")
        graph = self.plant_graph()
        self.load_layout(graph)
        tags = {t["tag_id"]: t for t in graph["tags"]}
        assets = {a["id"] for a in graph["assets"]}
        alarm_nodes = [a.get("node_id") for a in self.alarm_sources]
        if (len(alarm_nodes) > 2000 or len(set(alarm_nodes)) != len(alarm_nodes)
                or any(not isinstance(n, str) or not n.strip() or n != n.strip() for n in alarm_nodes)
                or any(a.get("asset_id") not in assets for a in self.alarm_sources)):
            raise ValueError("invalid_alarm_source_binding")
        validated = []
        for r in self.bindings:
            if not r.get("node_id") or not r.get("unit") or not r.get("asset_id"):
                raise ValueError("incomplete_tag_binding")
            tag = tags.get(r["tag_id"])
            if not tag or any(r[k] != tag[k] for k in ("asset_id", "unit")):
                raise ValueError("unknown_semantic_tag_binding")
            canonical(1, r.get("source_unit", r["unit"]), tag["unit"])
            if any(isinstance(r[k], bool) or not isinstance(r[k], (int, float)) or not math.isfinite(r[k])
                   for k in ("minimum", "maximum") if k in r):
                raise ValueError("nonfinite_engineering_bound")
            minimum = r.get("minimum", tag["minimum"])
            maximum = r.get("maximum", tag.get("maximum"))
            if (minimum < tag["minimum"] or (maximum is not None and maximum < minimum)
                    or (tag.get("maximum") is not None and maximum > tag["maximum"])):
                raise ValueError("bound_outside_plant_domain")
            if r.get("freshness_basis") not in ("source", "server"):
                raise ValueError("explicit_freshness_policy_required")
            validated.append({**r, "minimum": minimum, "maximum": maximum})
        return tuple(validated)


class OPCReader:
    def __init__(self, config: GatewayConfig):
        self.bindings = config.validate()
        self.config = config
        self.sequence = 0
        self.previous = {}
        self._client = None
        self._history_client = None
        self._alarm_monitor = None
        self._session_lock = asyncio.Lock()
        self._history_lock = asyncio.Lock()
        self.last_timings_ms = {"connect": 0.0, "read": 0.0, "validate": 0.0, "total": 0.0}

    def _next_sequence(self):
        """UTC microseconds preserve ordering across normal gateway restarts."""
        sequence = max(self.sequence + 1, time.time_ns() // 1_000)
        if not 0 < sequence < 2**53:
            raise ValueError("sequence_outside_browser_integer_range")
        self.sequence = sequence

    async def read(self):
        records, _ = await self.read_profiled()
        return records

    def _new_client(self):
        from asyncua import Client
        return Client(url=self.config.endpoint, timeout=5)

    async def _disconnect(self):
        self._alarm_monitor = None
        client, self._client = self._client, None
        if client is not None:
            try:
                await client.disconnect()
            except Exception:
                # A lost transport may already be closed.
                pass

    async def close(self):
        """Close the session after in-flight reads have finished."""
        async with self._session_lock:
            await self._disconnect()
        async with self._history_lock:
            await self._disconnect_history()

    async def _disconnect_history(self):
        client, self._history_client = self._history_client, None
        if client is not None:
            try:
                await client.disconnect()
            except Exception:
                pass

    async def _connected_history_client(self):
        # History can be slow. Its session must never hold the live-read lock.
        if self._history_client is None:
            client = self._new_client()
            try:
                if self.config.security_string:
                    await client.set_security_string(self.config.security_string)
                await client.connect(auto_reconnect=False)
            except BaseException:
                self._history_client = client
                await self._disconnect_history()
                raise
            self._history_client = client
        return self._history_client

    async def _connected_client(self):
        if self._client is None:
            client = self._new_client()
            try:
                if self.config.security_string:
                    await client.set_security_string(self.config.security_string)
                await client.connect(auto_reconnect=False)
            except BaseException:
                self._client = client
                await self._disconnect()
                raise
            self._client = client
        return self._client

    async def read_history(self, tag_id, start, end, limit, *, strict=False):
        """Read one allow-listed node with a bounded OPC UA history request."""
        from asyncua import ua

        binding = next((b for b in self.bindings if b['tag_id'] == tag_id), None)
        if (binding is None or not 1 <= limit <= 500 or start.tzinfo is None or end.tzinfo is None
                or not timedelta(0) < end - start <= timedelta(hours=1) or end > datetime.now(UTC)):
            raise ValueError('invalid_history_request')
        details = ua.ReadRawModifiedDetails()
        details.IsReadModified = False
        details.StartTime, details.EndTime = start, end
        details.NumValuesPerNode = limit + 1
        details.ReturnBounds = False
        async with self._history_lock:
            try:
                client = await self._connected_history_client()
                node = client.get_node(binding['node_id'])
                result = await node.history_read(details)
                result.StatusCode.check()
                values = result.HistoryData.DataValues
                truncated = bool(result.ContinuationPoint) or len(values) > limit
                if result.ContinuationPoint:
                    params = ua.HistoryReadParameters()
                    params.HistoryReadDetails = details
                    params.TimestampsToReturn = ua.TimestampsToReturn.Both
                    params.ReleaseContinuationPoints = True
                    item = ua.HistoryReadValueId()
                    item.NodeId, item.ContinuationPoint = node.nodeid, result.ContinuationPoint
                    params.NodesToRead = [item]
                    released = await node.session.history_read(params)
                    released[0].StatusCode.check()
            except BaseException:
                await self._disconnect_history()
                raise
        samples = []
        for dv in values[:limit]:
            stamp = dv.ServerTimestamp if binding['freshness_basis'] == 'server' else dv.SourceTimestamp
            if stamp is None:
                if strict:
                    raise ValueError('missing_history_timestamp')
                continue
            stamp = stamp.replace(tzinfo=UTC) if stamp.tzinfo is None else stamp.astimezone(UTC)
            if not start <= stamp <= end:
                if strict:
                    raise ValueError('outside_history_window')
                continue
            value = None
            if dv.StatusCode is not None and dv.StatusCode.is_good() and dv.Value is not None:
                try:
                    candidate = canonical(dv.Value.Value, binding.get('source_unit', binding['unit']), binding['unit'])
                    if candidate >= binding['minimum'] and (binding['maximum'] is None or candidate <= binding['maximum']):
                        value = candidate
                except (TypeError, ValueError, ArithmeticError):
                    pass
            samples.append({'time': stamp.isoformat(), 'value': value, 'quality': 'good' if value is not None else 'bad'})
        samples.sort(key=lambda sample: sample['time'])
        return {'schema': 'orebridge.history/v1', 'source': 'site-opc-ua', 'tag_id': tag_id,
                'asset_id': binding['asset_id'], 'unit': binding['unit'], 'freshness_basis': binding['freshness_basis'],
                'start': start.isoformat(), 'end': end.isoformat(), 'truncated': truncated, 'samples': samples}

    async def read_alarms(self):
        from .alarms import AlarmMonitor

        async with self._session_lock:
            if not self.config.alarm_sources:
                return AlarmMonitor.unconfigured()
            client = await self._connected_client()
            if self._alarm_monitor is None:
                self._alarm_monitor = await AlarmMonitor.start(client, self.config.alarm_sources)
            self._alarm_monitor = await self._alarm_monitor.recover_if_lost(client)
            await self._alarm_monitor.refresh_if_needed(client)
            return self._alarm_monitor.snapshot()

    async def read_selected(self, tag_ids):
        """Read only explicitly allow-listed tags for a site engine snapshot."""
        records, _ = await self.read_profiled(tag_ids)
        return records

    async def read_profiled(self, tag_ids=None):
        """Read one allow-listed batch over a serialized, reusable session."""
        selected = self.bindings
        if tag_ids is not None:
            ids = set(tag_ids)
            selected = [b for b in self.bindings if b["tag_id"] in ids]
            if not ids or len(selected) != len(ids):
                raise ValueError("invalid_read_selection")
        async with self._session_lock:
            total_started = time.perf_counter()
            connect_started = time.perf_counter()
            try:
                client = await self._connected_client()
                connected = time.perf_counter()
                self._next_sequence()
                nodes = [client.get_node(binding["node_id"]) for binding in selected]
                values = await client.read_attributes(nodes)
                read_finished = time.perf_counter()
            except BaseException:
                await self._disconnect()
                raise
            records = []
            for binding, dv in zip(selected, values, strict=True):
                now = datetime.now(UTC).isoformat()
                source = dv.SourceTimestamp
                record = {
                    "tag_id": binding["tag_id"],
                    "asset_id": binding["asset_id"],
                    "value": dv.Value.Value if dv.Value is not None else None,
                    "unit": binding.get("source_unit", binding["unit"]),
                    "source_time": source.isoformat() if source else None,
                    "server_time": dv.ServerTimestamp.isoformat() if dv.ServerTimestamp else None,
                    "freshness_basis": binding["freshness_basis"],
                    "receipt_time": now,
                    "sequence": self.sequence,
                    "quality": "good" if dv.StatusCode is not None and dv.StatusCode.is_good() else "uncertain",
                }
                verdict = validate_observation(
                    record,
                    {"minimum": 0, **binding},
                    now,
                    self.previous.get(binding["tag_id"]),
                    max_age_s=self.config.max_age_s,
                )
                if verdict.accepted:
                    record = {**record, "value": verdict.value, "unit": binding["unit"]}
                    self.previous[binding["tag_id"]] = record
                else:
                    reason = "invalid_observation"
                    if ((binding["freshness_basis"] == "source" and source is None)
                            or (binding["freshness_basis"] == "server" and not dv.ServerTimestamp)):
                        reason = "timestamp_missing"
                    elif verdict.state == "uncertain":
                        reason = "source_quality"
                    elif verdict.state == "stale":
                        reason = "stale"
                    elif verdict.state == "out_of_order":
                        reason = "out_of_order"
                    elif any(r in ("below_engineering_domain", "above_engineering_domain") for r in verdict.reasons):
                        reason = "engineering_domain"
                    record = {**record, "value": None, "unit": binding["unit"], "quality": "bad", "rejection_reason": reason}
                records.append(record)

            mapped = time.perf_counter()
            timings = {
                "connect": (connected - connect_started) * 1000.0,
                "read": (read_finished - connected) * 1000.0,
                "validate": (mapped - read_finished) * 1000.0,
                "total": (mapped - total_started) * 1000.0,
            }
            self.last_timings_ms = timings
            return records, timings


def token_matches(provided: str | None, expected: str | None):
    if not provided or not expected:
        return False
    return hmac.compare_digest(
        hashlib.sha256(provided.encode()).digest(), hashlib.sha256(expected.encode()).digest()
    )
