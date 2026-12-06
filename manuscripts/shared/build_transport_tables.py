#!/usr/bin/env python3
"""Build transport-coherence paper tables from committed benchmark artifacts."""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent


def read(path: str):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


def rate(value):
    return "--" if value is None else f"{value:.4f}"


def ablation():
    rows = {row["method"]: row for row in read("data/derived/benchmark.json")["aggregate"]}
    chosen = [
        ("tasc", "TASC (all components)"),
        ("robust-aligned", "Aligned Huber (no prior)"),
        ("tasc-no-timing", "TASC without alignment"),
        ("tasc-no-topology", "TASC without equality factors"),
    ]
    lines = []
    for key, label in chosen:
        row = rows[key]
        lines.append(
            f"{label} & {row['tp']} & {row['fp']} & {row['fn']} & "
            f"{rate(row['precision'])} & {rate(row['recall'])} & "
            f"{rate(row['false_positive_rate'])} & {row['unscorable_points']} \\\\"
        )
    content = "\\begin{tabular}{lrrrrrrr}\\toprule\n"
    content += "Variant & TP & FP & FN & Precision & Recall & FPR & Withheld \\\\\\midrule\n"
    content += "\n".join(lines) + "\n\\bottomrule\\end{tabular}\n"
    (OUT / "ablation-table.tex").write_text(content, encoding="utf-8")


def family():
    data = read("data/derived/benchmark-analysis.json")
    keys = ("tasc", "forecast", "tasc-no-topology")
    labels = {"tasc": "TASC", "forecast": "Causal HGB", "tasc-no-topology": "No topology"}
    index = {(row["family"], row["method"]): row for row in data["by_family"]}
    families = list(dict.fromkeys(row["family"] for row in data["by_family"]))
    lines = []
    for family_name in families:
        values = [rate(index[(family_name, key)]["ratios"][1]) for key in keys]
        lines.append(f"{family_name.replace('-', ' ').title()} & " + " & ".join(values) + " \\\\")
    content = "\\begin{tabular}{lrrr}\\toprule\n"
    content += "Authored family & " + " & ".join(labels[k] for k in keys) + " \\\\\\midrule\n"
    content += "\n".join(lines) + "\n\\bottomrule\\end{tabular}\n"
    (OUT / "family-recall-table.tex").write_text(content, encoding="utf-8")


def protocol():
    data = read("data/derived/benchmark.json")["protocol"]
    rows = [
        ("Process channels", str(data["channels"]), "Homogeneous dry-solids or water features"),
        ("Samples per sequence", str(data["steps"]), "Fourteen initial rows removed for maximum delay"),
        ("Train seeds", f"{min(data['train_seeds'])}--{max(data['train_seeds'])}", "Predictor fit only"),
        ("State calibration", f"{min(data['state_calibration_seeds'])}--{max(data['state_calibration_seeds'])}", "State-score 99.5th percentile"),
        ("Forecast calibration", f"{min(data['forecast_calibration_seeds'])}--{max(data['forecast_calibration_seeds'])}", "Causal predictor 99.5th percentile"),
        ("Test seeds", f"{min(data['test_seeds'])}--{max(data['test_seeds'])}", "Sixteen paired blocks"),
        ("Severity slots", ", ".join(str(v) for v in data["severity"]), "Four slots; control/rejection cases repeat"),
    ]
    lines = [f"{a} & {b} & {c} \\\\" for a, b, c in rows]
    content = "\\begin{tabular}{p{.25\\linewidth}p{.22\\linewidth}p{.45\\linewidth}}\\toprule\n"
    content += "Design axis & Values & Interpretation \\\\\\midrule\n" + "\n".join(lines)
    content += "\n\\bottomrule\\end{tabular}\n"
    (OUT / "protocol-table.tex").write_text(content, encoding="utf-8")


if __name__ == "__main__":
    ablation()
    family()
    protocol()
    print("Built manuscript comparison tables from the committed benchmark artifacts.")
