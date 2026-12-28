"""Bounded, process-local retention of snapshots already returned to operators."""

from collections import OrderedDict
from time import monotonic


class ObservationSnapshots:
    """Keep immutable copies for snapshot-bound engine requests, with no source reads."""

    def __init__(self, max_age_s, capacity=16, clock=monotonic):
        self.max_age_s = max_age_s
        self.capacity = capacity
        self.clock = clock
        self.entries = OrderedDict()

    def remember(self, records):
        sequences = {r.get("sequence") for r in records}
        if len(sequences) != 1:
            return
        sequence = next(iter(sequences))
        if isinstance(sequence, bool) or not isinstance(sequence, int) or not 0 <= sequence < 2**53:
            return
        self._expire()
        # A sequence must never be reassigned to different evidence.
        if sequence in self.entries:
            return
        self.entries[sequence] = (self.clock(), tuple(dict(r) for r in records))
        while len(self.entries) > self.capacity:
            self.entries.popitem(last=False)

    def _expire(self):
        now = self.clock()
        while self.entries and now - next(iter(self.entries.values()))[0] > self.max_age_s:
            self.entries.popitem(last=False)

    def get(self, sequence):
        self._expire()
        entry = self.entries.get(sequence)
        return [dict(r) for r in entry[1]] if entry else None
