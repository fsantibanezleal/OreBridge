"""Bounded MineHaul worker. The scenario is supplied by the site operator."""
import hashlib
import importlib.metadata
import json
import math
from pathlib import Path
import sys

from .live_minehaul import MAX_CONFIG, VERSION, config_value


def simulate(spec):
    config_value({"spec": spec, "same_truck_route_confirmed": True})
    if importlib.metadata.version("minehaulsim") != VERSION:
        raise ValueError("incompatible_package")
    import minehaulsim as mh
    from minehaulsim.equipment.catalog import TRUCKS

    scenario = mh.MineSpec.from_json(json.dumps(spec, allow_nan=False))
    report = mh.validate_spec(scenario, smoke=False)
    # A single-truck scenario can deliberately underutilize its loader. All other
    # structural checks must pass. The throughput sanity result is exposed.
    if any(not check.ok for check in report.checks if check.name != "throughput_sane"):
        raise ValueError("invalid_scenario")
    throughput_ok = next(check.ok for check in report.checks if check.name == "throughput_sane")
    truck = TRUCKS[spec["trucks"][0]["unit_name"]]
    nominal = float(truck.payload_mean_t)
    if not math.isfinite(nominal) or not 1 <= nominal <= 400:
        raise ValueError("invalid_truck")
    result = scenario.run(seed=7, until_s=3600, fast_mode=True)
    metrics = {"tonnes": float(result.tonnes), "cycles": int(result.cycles),
               "truck_wait_s": float(result.truck_wait_s), "events_executed": int(result.events_executed),
               "throughput_sanity_passed": bool(throughput_ok)}
    if (not all(math.isfinite(v) and v >= 0 for v in metrics.values())
            or metrics["events_executed"] > 100000):
        raise ValueError("invalid_result")
    root = Path(mh.__file__).resolve().parent
    source = hashlib.sha256()
    for path in sorted(root.rglob("*.py")):
        source.update(path.relative_to(root).as_posix().encode() + b"\0")
        source.update(path.read_bytes() + b"\0")
    return {"nominal_payload_t": nominal, "metrics": metrics,
            "engine": {"id": "minehaulsim", "version": VERSION, "source_sha256": source.hexdigest(),
                       "seed": 7, "duration_s": 3600}}


if __name__ == "__main__":
    raw = sys.stdin.buffer.read(MAX_CONFIG + 1)
    if len(raw) > MAX_CONFIG:
        raise SystemExit(1)
    print(json.dumps(simulate(json.loads(raw)), allow_nan=False, separators=(",", ":")))

