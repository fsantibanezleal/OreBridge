"""Decide when CI's planted-defect suite covers the changed gate code."""

from __future__ import annotations

import argparse
from fnmatch import fnmatchcase
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
WATCHED_PATHS = (
    "scripts/check_*.py",
    "scripts/guard_plant_paths.py",
    "scripts/instantiate.py",
    "tests/adversarial/*",
    ".template-version",
    ".github/workflows/*",
    "frontend/scripts/gate.mjs",
)
# These run product journeys locally and do not implement CI guards.
# Unknown check scripts still trigger the full suite.
LOCAL_ONLY_CHECKS = frozenset({"scripts/check_live_browser_journey.py"})


def guard_plants_relevant(paths: list[str]) -> bool:
    """Return whether a changed path has a planted-defect regression in CI."""
    normalized = [path.replace("\\", "/").removeprefix("./") for path in paths]
    return any(path not in LOCAL_ONLY_CHECKS and fnmatchcase(path, pattern)
               for path in normalized for pattern in WATCHED_PATHS)


def changed_paths(base: str, head: str) -> list[str] | None:
    """Read changed paths, returning None if git cannot establish the comparison."""
    valid = subprocess.run(
        ["git", "cat-file", "-e", f"{base}^{{commit}}"],
        cwd=ROOT,
        capture_output=True,
        check=False,
    )
    if valid.returncode:
        return None
    result = subprocess.run(
        ["git", "diff", "--name-only", base, head],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode:
        return None
    return result.stdout.splitlines()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", required=True, help="base commit from the push event")
    parser.add_argument("--head", default="HEAD", help="head commit to inspect")
    args = parser.parse_args()
    paths = changed_paths(args.base, args.head)
    # Unknown history must fail closed so guard changes are never silently skipped.
    run_plants = paths is None or guard_plants_relevant(paths)
    print(f"run={str(run_plants).lower()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
