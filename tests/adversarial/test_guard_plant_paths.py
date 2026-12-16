"""The cheap CI plant suite runs when, and only when, a watched gate changes."""

from pathlib import Path
import sys

import pytest
from adversarial_fixtures import sandbox_ignore

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))

from guard_plant_paths import changed_paths, guard_plants_relevant  # noqa: E402


@pytest.mark.parametrize(
    "path",
    [
        "scripts/check_sdd.py",
        "scripts/check_ci_budget.py",
        "scripts/guard_plant_paths.py",
        "scripts/check_new_unclassified_guard.py",
        "scripts/instantiate.py",
        "tests/adversarial/test_check_sdd.py",
        ".template-version",
        ".github/workflows/ci.yml",
        "frontend/scripts/gate.mjs",
    ],
)
def test_guard_plants_run_for_watched_gate_paths(path: str) -> None:
    assert guard_plants_relevant([path])


@pytest.mark.parametrize(
    "path",
    [
        "frontend/scripts/measure-plant-capacity.mjs",
        "frontend/scripts/cpu-accounting.mjs",
        "frontend/scripts/inspect-plant.mjs",
        "frontend/scripts/check-plant-ui.mjs",
        "frontend/scripts/check_visual_modes.mjs",
        "frontend/scripts/check_story_mode.mjs",
        "scripts/measure_facd_score_profiles.py",
        "scripts/verify_live_wls_parity.py",
        "scripts/check_live_browser_journey.py",
        "docs/architecture/09_browser-capacity.md",
    ],
)
def test_guard_plants_skip_unrelated_tools_and_docs(path: str) -> None:
    assert not guard_plants_relevant([path])


def test_local_journey_does_not_mask_a_guard_change() -> None:
    assert guard_plants_relevant(["./scripts/check_live_browser_journey.py", "scripts/check_sdd.py"])


def test_workflow_delegates_path_selection_to_tested_helper() -> None:
    root = Path(__file__).resolve().parents[2]
    workflow = (root / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
    assert "python scripts/guard_plant_paths.py" in workflow
    assert "scripts/*|" not in workflow
    assert "frontend/scripts/*" not in workflow


def test_unresolvable_base_fails_closed() -> None:
    assert changed_paths("missing-base-commit-for-guard-path-test", "HEAD") is None


def test_sandbox_omits_only_production_capture_images() -> None:
    names = ["capture.png", "manifest.json", "REVIEW.md", "__pycache__"]
    assert sandbox_ignore("docs/research/results/production-visual-example", names) == {"capture.png", "__pycache__"}
    assert sandbox_ignore("docs/design", names) == {"__pycache__"}
