"""Read-only OPC UA alarm notifications. Initial condition state is unknown."""

from datetime import UTC, datetime, timedelta
from hashlib import sha256


class AlarmMonitor:
    def __init__(self, sources):
        self.sources = {item["node_id"]: item["asset_id"] for item in sources}
        self.events = {}
        self.subscription = None
        self.started = datetime.now(UTC)
        self.degraded = False

    @classmethod
    async def start(cls, client, sources):
        from asyncua import ua

        monitor = cls(sources)
        monitor.subscription = await client.create_subscription(250, monitor)
        try:
            await monitor.subscription.subscribe_events(evtypes=ua.ObjectIds.AlarmConditionType, queuesize=100)
        except BaseException:
            await monitor.subscription.delete()
            raise
        return monitor

    @staticmethod
    def unconfigured():
        return {"schema": "orebridge.alarms/v1", "source": "site-opc-ua", "state": "unconfigured",
                "since": None, "events": [], "incomplete": True}

    def event_notification(self, event):
        from asyncua import ua

        event_type = getattr(event, "EventType", None)
        if event_type == ua.NodeId(ua.ObjectIds.EventQueueOverflowEventType):
            self.degraded = True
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
            return
        key = sha256(f"{source_id}|{condition.to_string()}|{branch}".encode()).hexdigest()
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

    def status_change_notification(self, status):
        self.degraded = True

    def snapshot(self):
        return {"schema": "orebridge.alarms/v1", "source": "site-opc-ua",
                "state": "degraded" if self.degraded else "observing", "since": self.started.isoformat(),
                "events": sorted(self.events.values(), key=lambda item: item["time"], reverse=True),
                "incomplete": True}
