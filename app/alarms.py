"""Read-only OPC UA alarm notifications and condition-state synchronization."""

from datetime import UTC, datetime, timedelta
from hashlib import sha256
import time


class AlarmMonitor:
    def __init__(self, sources):
        self.sources = {item["node_id"]: item["asset_id"] for item in sources}
        self.events = {}
        self.subscription = None
        self.started = datetime.now(UTC)
        self.degraded = False
        self.refresh = "pending"
        self._needs_refresh = True
        self._last_refresh = float("-inf")
        self._seen = None
        self.subscription_lost = False
        self._last_restart = float("-inf")

    @classmethod
    async def start(cls, client, sources):
        from asyncua import ua

        monitor = cls(sources)
        monitor.subscription = await client.create_subscription(250, monitor)
        try:
            await monitor.subscription.subscribe_events(evtypes=[ua.ObjectIds.AlarmConditionType,
                ua.ObjectIds.RefreshStartEventType, ua.ObjectIds.RefreshEndEventType,
                ua.ObjectIds.RefreshRequiredEventType], queuesize=100)
        except BaseException:
            await monitor.subscription.delete()
            raise
        return monitor

    @staticmethod
    def unconfigured():
        return {"schema": "orebridge.alarms/v1", "source": "site-opc-ua", "state": "unconfigured",
                "since": None, "events": [], "incomplete": True, "refresh": "unconfigured"}

    async def refresh_if_needed(self, client):
        """Request only the standard server-side, read-only ConditionRefresh service."""
        from asyncua import ua

        if self.subscription_lost:
            return
        now = time.monotonic()
        if self.refresh == "pending" and now - self._last_refresh > 30 and self._last_refresh != float("-inf"):
            self.refresh = "unavailable"
            self._needs_refresh = True
        if not self._needs_refresh or now - self._last_refresh < 30:
            return
        self._needs_refresh = False
        self._last_refresh = now
        self.refresh = "pending"
        try:
            condition_type = client.get_node(ua.NodeId(ua.ObjectIds.ConditionType))
            await condition_type.call_method(ua.NodeId(ua.ObjectIds.ConditionType_ConditionRefresh),
                                             ua.Variant(self.subscription.subscription_id, ua.VariantType.UInt32))
        except Exception:
            # Some servers do not implement A&C refresh. Events remain usable.
            self.refresh = "unavailable"
            self._seen = None
            self._needs_refresh = True

    def event_notification(self, event):
        from asyncua import ua

        event_type = getattr(event, "EventType", None)
        if event_type == ua.NodeId(ua.ObjectIds.RefreshStartEventType):
            self._seen = set()
            self.refresh = "pending"
            self.degraded = False
            return
        if event_type == ua.NodeId(ua.ObjectIds.RefreshEndEventType):
            if self._seen is not None and not self.degraded:
                self.events = {key: event for key, event in self.events.items() if key in self._seen}
                self.refresh = "complete"
            else:
                self.refresh = "unavailable"
                self._needs_refresh = True
            self._seen = None
            return
        if event_type == ua.NodeId(ua.ObjectIds.RefreshRequiredEventType):
            self.degraded = True
            self.refresh = "unavailable"
            self._needs_refresh = True
            return
        if event_type == ua.NodeId(ua.ObjectIds.EventQueueOverflowEventType):
            self.degraded = True
            self.refresh = "unavailable"
            self._needs_refresh = True
            return
        source = getattr(event, "SourceNode", None)
        source_id = source.to_string() if hasattr(source, "to_string") else None
        if source_id not in self.sources:
            return
        condition = getattr(event, "NodeId", None)
        branch = getattr(event, "BranchId", None)
        active = getattr(event, "ActiveState/Id", None)
        stamp = getattr(event, "Time", None)
        severity = getattr(event, "Severity", None)
        if (condition is None or not hasattr(condition, "to_string") or not isinstance(active, bool)
                or not isinstance(stamp, datetime) or stamp.tzinfo is None or stamp > datetime.now(UTC) + timedelta(seconds=2)
                or not isinstance(severity, int) or isinstance(severity, bool) or not 0 <= severity <= 1000):
            self.degraded = True
            self.refresh = "unavailable"
            self._needs_refresh = True
            return
        key = sha256(f"{source_id}|{condition.to_string()}|{branch}".encode()).hexdigest()
        if self._seen is not None:
            self._seen.add(key)
        stamp = stamp.astimezone(UTC).isoformat()
        if key in self.events and self.events[key]["time"] >= stamp:
            return
        message = getattr(event, "Message", None)
        message = getattr(message, "Text", "") or ""
        quality = getattr(event, "Quality", None)
        quality = ("good" if quality.is_good() else "bad") if quality is not None and hasattr(quality, "is_good") else "unknown"
        self.events[key] = {"id": key, "asset_id": self.sources[source_id], "time": stamp,
                            "active": active, "severity": severity, "quality": quality, "message": str(message)[:512]}
        if len(self.events) > 256:
            oldest = min(self.events, key=lambda k: self.events[k]["time"])
            del self.events[oldest]
            self.degraded = True
            self.refresh = "unavailable"
            self._needs_refresh = True
            self.refresh = "unavailable"
            self._needs_refresh = True

    def status_change_notification(self, status):
        self.degraded = True
        self.refresh = "unavailable"
        self._needs_refresh = True
        self.subscription_lost = True

    async def recover_if_lost(self, client):
        if not self.subscription_lost or time.monotonic() - self._last_restart < 30:
            return self
        self._last_restart = time.monotonic()
        try:
            await self.subscription.delete()
        except Exception:
            pass
        try:
            return await self.start(client, [{"node_id": node, "asset_id": asset} for node, asset in self.sources.items()])
        except Exception:
            return self

    def snapshot(self):
        return {"schema": "orebridge.alarms/v1", "source": "site-opc-ua",
                "state": "degraded" if self.degraded else "observing", "since": self.started.isoformat(),
                "events": sorted(self.events.values(), key=lambda item: item["time"], reverse=True),
                "incomplete": self.refresh != "complete" or self.degraded, "refresh": self.refresh}
