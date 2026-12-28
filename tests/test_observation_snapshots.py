"""Snapshot retention is bounded and cannot substitute newer source evidence."""
from app.observation_snapshots import ObservationSnapshots


def test_retention_copies_expires_and_evicts():
    time = [0.0]
    cache = ObservationSnapshots(15, capacity=2, clock=lambda: time[0])
    rows = [{"sequence": 1, "value": 10}]
    cache.remember(rows)
    rows[0]["value"] = 20
    assert cache.get(1) == [{"sequence": 1, "value": 10}]
    cache.get(1)[0]["value"] = 30
    cache.remember(rows)
    assert cache.get(1)[0]["value"] == 10
    time[0] = 1
    cache.remember([{"sequence": 2}])
    time[0] = 2
    cache.remember([{"sequence": 3}])
    assert cache.get(1) is None
    time[0] = 18
    assert cache.get(2) is None and cache.get(3) is None


def test_mixed_and_invalid_sequences_are_not_retained():
    cache = ObservationSnapshots(15)
    for rows in ([], [{"sequence": 1}, {"sequence": 2}], [{"sequence": True}],
                 [{"sequence": -1}], [{"sequence": 2**53}], [{}]):
        cache.remember(rows)
    assert not cache.entries
