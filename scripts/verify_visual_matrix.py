"""Verify a committed production visual matrix without opening a browser."""
import hashlib
import json
import struct
import sys
from pathlib import Path


def verify(root: Path) -> None:
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
    coverage = manifest["coverage"]
    expected = {("global", view) for view in coverage["global"]}
    expected.update((area, view) for area in coverage["area_scopes"] for view in coverage["area_views"])
    actual = set()
    for entry in manifest["screenshots"]:
        key = (entry["area"], entry["view"])
        if key in actual:
            raise ValueError(f"Duplicate route {key}")
        actual.add(key)
        name = entry["file"]
        if Path(name).name != name:
            raise ValueError(f"Invalid file name {name}")
        data = (root / name).read_bytes()
        if len(data) != entry["bytes"] or hashlib.sha256(data).hexdigest() != entry["sha256"]:
            raise ValueError(f"Hash or size mismatch: {name}")
        if data[:8] != b"\x89PNG\r\n\x1a\n" or struct.unpack(">II", data[16:24]) != (
            manifest["viewport"]["width"], manifest["viewport"]["height"]
        ):
            raise ValueError(f"Invalid image dimensions: {name}")
    if actual != expected or coverage["captured"] != len(expected) or coverage["expected"] != len(expected):
        raise ValueError("Route coverage mismatch")
    if manifest["page_errors"]:
        raise ValueError("Browser reported page errors")
    print(f"Verified {len(actual)} images for {manifest['build_sha']}")


if __name__ == "__main__":
    verify(Path(sys.argv[1]))
