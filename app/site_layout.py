"""Validate an operator-supplied geometry overlay for the canonical asset graph."""

import json
import math
from pathlib import Path


def load_site_layout(path: str, graph: dict) -> dict:
    layout = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(layout, dict) or set(layout) != {
        "schema", "graph_id", "graph_revision", "site_label", "provenance", "assets"
    }:
        raise ValueError("invalid_layout_fields")
    if (layout["schema"] != "orebridge.site-layout/v1"
            or layout["graph_id"] != graph["id"] or layout["graph_revision"] != graph["revision"]
            or layout["provenance"] != "operator_supplied_unverified"
            or not isinstance(layout["site_label"], str)
            or not 1 <= len(layout["site_label"].strip()) <= 120):
        raise ValueError("invalid_layout_identity")
    assets = layout["assets"]
    if not isinstance(assets, list) or len(assets) != len(graph["assets"]):
        raise ValueError("incomplete_layout")
    expected = {asset["id"] for asset in graph["assets"]}
    seen = set()
    for asset in assets:
        if not isinstance(asset, dict) or set(asset) != {"id", "position", "size"}:
            raise ValueError("invalid_layout_asset")
        identity = asset["id"]
        if not isinstance(identity, str) or identity not in expected or identity in seen:
            raise ValueError("invalid_layout_asset_identity")
        seen.add(identity)
        for key in ("position", "size"):
            vector = asset[key]
            if (not isinstance(vector, list) or len(vector) != 3
                    or any(isinstance(v, bool) or not isinstance(v, (int, float))
                           or not math.isfinite(v) or abs(v) > 1_000_000
                           or (key == "size" and v <= 0) for v in vector)):
                raise ValueError("invalid_layout_geometry")
    return layout
