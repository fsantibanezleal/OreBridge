"""Collect bounded local evidence from the configured read-only OPC UA gateway."""
from __future__ import annotations

import argparse
import asyncio
from datetime import UTC, datetime
import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app.gateway import GatewayConfig, OPCReader  # noqa: E402


async def collect(config: GatewayConfig, reader, samples: int, interval: float) -> dict:
    """Read configured nodes only. Omit values, credentials and source addresses."""
    if not 1 <= samples <= 30 or not 0.2 <= interval <= 10:
        raise ValueError("invalid_collection_bounds")
    config.validate()
    expected = {b["tag_id"] for b in config.bindings}
    graph_hash = hashlib.sha256((ROOT / "data/derived/plant.json").read_bytes()).hexdigest()
    report = {"schema": "orebridge.gateway-commissioning/v1", "started_at": datetime.now(UTC).isoformat(),
              "plant_graph_sha256": graph_hash, "expected_tags": sorted(expected), "samples": [], "state": "passed"}
    try:
        for index in range(samples):
            try:
                records, timings = await asyncio.wait_for(reader.read_profiled(), timeout=15)
            except Exception:
                report["state"] = "source_unavailable"
                break  # Do not include exception text, which can contain site details.
            rows = [{"tag_id": r["tag_id"], "quality": r["quality"],
                     "rejection_reason": r.get("rejection_reason"), "sequence": r["sequence"],
                     "source_time": r["source_time"], "server_time": r["server_time"]} for r in records]
            ids = [r["tag_id"] for r in rows]
            complete = len(ids) == len(expected) and set(ids) == expected
            valid = complete and all(r["quality"] == "good" and r["rejection_reason"] is None for r in rows)
            if not valid:
                report["state"] = "observations_rejected"
            report["samples"].append({"index": index, "complete": complete, "valid": valid,
                                      "timings_ms": timings, "tags": rows})
            if index + 1 < samples:
                await asyncio.sleep(interval)
    finally:
        await reader.close()
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True, type=Path, help="New report file in the local data root")
    parser.add_argument("--samples", type=int, default=3, choices=range(1, 31), metavar="1..30")
    parser.add_argument("--interval", type=float, default=1.0, help="Seconds between reads, 0.2 to 10")
    args = parser.parse_args()
    if not 0.2 <= args.interval <= 10:
        parser.error("interval must be between 0.2 and 10 seconds")
    output = args.output.resolve()
    if output.is_relative_to(ROOT) or output.exists() or not output.parent.is_dir():
        parser.error("output must be a new file in an existing directory outside the repository")
    try:
        config = GatewayConfig.from_env()
        config.validate()
        reader = OPCReader(config)
    except (ValueError, OSError, KeyError, TypeError):
        print("Gateway configuration invalid or unavailable. Check the local configuration.", file=sys.stderr)
        return 2
    report = asyncio.run(collect(config, reader, args.samples, args.interval))
    with output.open("x", encoding="utf-8") as f:
        json.dump(report, f, indent=2, allow_nan=False)
        f.write("\n")
    print(f"Commissioning evidence: {report['state']}; {len(report['samples'])} samples")
    return 0 if report["state"] == "passed" else 1


if __name__ == "__main__":
    sys.exit(main())
