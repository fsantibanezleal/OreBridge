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
from app.services.commissioning import engine_input_coverage  # noqa: E402
from app.services.commissioning_models import MODEL_IDS, check_models  # noqa: E402
from app.services.commissioning_site import check_alarms, check_layout  # noqa: E402
from pipeline.model.observations import validate_observation  # noqa: E402


def binding_fingerprint(config, bindings) -> str:
    """Identify the configured source and mapping without emitting their contents."""
    fields = ("tag_id", "asset_id", "unit", "node_id", "source_unit",
              "minimum", "maximum", "freshness_basis")
    manifest = {
        "schema": "orebridge.binding-manifest/v1",
        "endpoint": config.endpoint,
        "max_age_s": config.max_age_s,
        "bindings": [
            {**{key: row.get(key) for key in fields},
             "source_unit": row.get("source_unit", row["unit"])}
            for row in sorted(bindings, key=lambda row: row["tag_id"])
        ],
    }
    encoded = json.dumps(manifest, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def compare_binding_baseline(report, baseline) -> str:
    """Compare configuration identity only. Samples and model results may change."""
    if not isinstance(baseline, dict) or baseline.get("schema") != report["schema"]:
        return "invalid_baseline"
    for field in ("plant_graph_sha256", "binding_manifest_sha256"):
        value = baseline.get(field)
        if not isinstance(value, str) or len(value) != 64 or any(c not in "0123456789abcdef" for c in value):
            return "invalid_baseline"
    if baseline["plant_graph_sha256"] != report["plant_graph_sha256"]:
        return "graph_changed"
    if baseline["binding_manifest_sha256"] != report["binding_manifest_sha256"]:
        return "bindings_changed"
    return "matching_configuration"


async def collect(config: GatewayConfig, reader, samples: int, interval: float, models=(), site_checks=()) -> dict:
    """Read configured nodes only. Omit values, credentials and source addresses."""
    if not 1 <= samples <= 30 or not 0.2 <= interval <= 10:
        raise ValueError("invalid_collection_bounds")
    if len(set(site_checks)) != len(site_checks) or any(check not in ('layout', 'alarms') for check in site_checks):
        raise ValueError('invalid_site_checks')
    bindings = {b["tag_id"]: b for b in config.validate()}
    expected = set(bindings)
    previous = {}
    graph = config.plant_graph()
    graph_bytes = (json.dumps(graph, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")
                   if config.site_graph_path else (ROOT / "data/derived/plant.json").read_bytes())
    graph_hash = hashlib.sha256(graph_bytes).hexdigest()
    report = {"schema": "orebridge.gateway-commissioning/v1", "started_at": datetime.now(UTC).isoformat(),
              "plant_graph_sha256": graph_hash, "expected_tags": sorted(expected),
              "binding_manifest_sha256": binding_fingerprint(config, bindings.values()),
              "engine_input_coverage": engine_input_coverage(config, bindings.values()),
              "coverage_scope": "declared mappings and local configuration only; not engine execution or site acceptance",
              "model_checks": {}, "site_checks": {}, "samples": [], "state": "passed"}
    try:
        for index in range(samples):
            try:
                records, timings = await asyncio.wait_for(reader.read_profiled(), timeout=15)
            except Exception:
                report["state"] = "source_unavailable"
                break  # Do not include exception text, which can contain site details.
            now = datetime.now(UTC).isoformat()
            rows = []
            for record in records:
                tag = record.get("tag_id")
                verdict = (validate_observation(record, bindings[tag], now, previous.get(tag),
                                                max_age_s=config.max_age_s) if tag in bindings else None)
                accepted = bool(verdict and verdict.accepted and not record.get("rejection_reason")
                                and record.get("freshness_basis") == bindings[tag]["freshness_basis"])
                if accepted:
                    previous[tag] = record
                rows.append({"tag_id": tag, "asset_id": record.get("asset_id"), "unit": record.get("unit"),
                             "quality": record.get("quality"), "sequence": record.get("sequence"),
                             "source_time": record.get("source_time"), "server_time": record.get("server_time"),
                             "freshness_basis": record.get("freshness_basis"), "accepted": accepted,
                             "validation_state": verdict.state if verdict else "unmapped",
                             "rejection_reason": record.get("rejection_reason")})
            ids = [r["tag_id"] for r in rows]
            complete = len(ids) == len(expected) and set(ids) == expected
            coherent = complete and len({r["sequence"] for r in rows}) == 1
            valid = coherent and all(r["accepted"] for r in rows)
            if not valid:
                report["state"] = "observations_rejected"
            report["samples"].append({"index": index, "complete": complete, "coherent": coherent, "valid": valid,
                                      "timings_ms": timings, "tags": rows})
            if index + 1 < samples:
                await asyncio.sleep(interval)
        if models:
            report['model_checks'] = await check_models(config, reader, models)
        if 'layout' in site_checks:
            graph = config.plant_graph()
            report['site_checks']['layout'] = check_layout(config, graph)
        if 'alarms' in site_checks:
            report['site_checks']['alarms'] = await check_alarms(config, reader)
        models_passed = all(item['state'] == 'passed' for item in report['model_checks'].values())
        site_passed = all(item['state'] == ('validated_unverified' if name == 'layout' else 'passed')
                          for name, item in report['site_checks'].items())
        report['requested_checks_state'] = ('passed' if report['state'] == 'passed' and models_passed and site_passed
                                             else 'incomplete')
    finally:
        await reader.close()
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True, type=Path, help="New report file in the local data root")
    parser.add_argument("--samples", type=int, default=3, choices=range(1, 31), metavar="1..30")
    parser.add_argument("--interval", type=float, default=1.0, help="Seconds between reads, 0.2 to 10")
    parser.add_argument('--model', action='append', choices=MODEL_IDS, default=[],
                        help='Execute this read-only model check; repeat to select more. MillDEM runs a bounded simulation.')
    parser.add_argument('--check-layout', action='store_true', help='Validate the operator-supplied geometry overlay.')
    parser.add_argument('--check-alarms', action='store_true', help='Wait for a bounded retained-alarm refresh.')
    parser.add_argument('--binding-baseline', type=Path,
                        help='Compare graph and source-binding identity with a previous local commissioning report.')
    args = parser.parse_args()
    if len(set(args.model)) != len(args.model):
        parser.error('each model may be requested only once')
    if not 0.2 <= args.interval <= 10:
        parser.error("interval must be between 0.2 and 10 seconds")
    output = args.output.resolve()
    if output.is_relative_to(ROOT) or output.exists() or not output.parent.is_dir():
        parser.error("output must be a new file in an existing directory outside the repository")
    baseline = None
    if args.binding_baseline:
        try:
            with args.binding_baseline.open("rb") as source:
                raw = source.read(32 * 1024 * 1024 + 1)
            if len(raw) > 32 * 1024 * 1024:
                raise ValueError("baseline_too_large")
            baseline = json.loads(raw)
        except (OSError, ValueError, UnicodeError):
            parser.error("binding baseline must be a readable JSON report within 32 MiB")
        if not isinstance(baseline, dict):
            parser.error("binding baseline must be a JSON report object")
    try:
        config = GatewayConfig.from_env().snapshot_graph()
        config.validate()
        reader = OPCReader(config)
    except (ValueError, OSError, KeyError, TypeError):
        print("Gateway configuration invalid or unavailable. Check the local configuration.", file=sys.stderr)
        return 2
    site_checks = [name for name, requested in (('layout', args.check_layout), ('alarms', args.check_alarms)) if requested]
    report = asyncio.run(collect(config, reader, args.samples, args.interval, args.model, site_checks))
    if baseline is not None:
        report["binding_baseline_state"] = compare_binding_baseline(report, baseline)
        if report["binding_baseline_state"] != "matching_configuration":
            report["requested_checks_state"] = "incomplete"
    with output.open("x", encoding="utf-8") as f:
        json.dump(report, f, indent=2, allow_nan=False)
        f.write("\n")
    print(f"Commissioning evidence: {report['state']}; {len(report['samples'])} samples")
    return 0 if report['requested_checks_state'] == 'passed' else 1


if __name__ == "__main__":
    sys.exit(main())
