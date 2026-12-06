#!/usr/bin/env python3
"""Build vector manuscript figures from the committed plant and benchmark artifacts."""
from __future__ import annotations

import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent
plt.rcParams.update({"font.size": 9, "axes.titlesize": 10, "savefig.dpi": 220,
                     "font.family": "DejaVu Sans", "pdf.fonttype": 42})


def read(path: str):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


def save(fig, name: str):
    fig.savefig(OUT / f"{name}.pdf", bbox_inches="tight", metadata={"Creator": "OreBridge artifact figure builder"})
    plt.close(fig)


def area_modes():
    areas = ["mine-extraction", "crushing-stockpiling", "grinding", "flotation", "leach-sx-ew",
             "thickening-filtration", "water-balance", "tailings", "utilities"]
    labels = ["Mine / extraction", "Crushing / stockpiling", "Grinding", "Flotation", "Leach / SX / EW",
              "Thickening / filtration", "Water balance", "Tailings", "Utilities"]
    modes = ["Global overview", "2D site plan", "Process schematic", "3D plant", "Trends", "CAOS engines"]
    # The matrix records the required scope-to-mode contract in the reviewed plant-workbench SDD.
    matrix = np.ones((len(areas), len(modes)), dtype=float)
    fig, ax = plt.subplots(figsize=(8.2, 4.5), layout="constrained")
    ax.imshow(matrix, cmap=plt.matplotlib.colors.ListedColormap(["#d5e8e2"]), aspect="auto", vmin=0, vmax=1)
    for row, area in enumerate(areas):
        for col, mode in enumerate(modes):
            ax.text(col, row, "required", ha="center", va="center", fontsize=7.2, color="#173d37")
    ax.set_xticks(range(len(modes)), modes, rotation=24, ha="right")
    ax.set_yticks(range(len(labels)), labels)
    ax.set_title("Required area-mode coverage (design contract)", loc="left", weight="bold")
    ax.set_xlabel("Each selection preserves one area scope across its evidence and process view")
    ax.tick_params(length=0)
    for spine in ax.spines.values():
        spine.set_visible(False)
    save(fig, "area-mode-coverage")


def family_recall():
    data = read("data/derived/benchmark.json")
    methods = ["threshold", "wls", "robust-aligned", "forecast", "tasc", "tasc-no-timing",
               "tasc-no-engine", "tasc-no-topology"]
    labels = ["Threshold", "WLS", "Aligned Huber", "Causal HGB", "TASC", "No timing", "No prior", "No topology"]
    families = list(dict.fromkeys(row["family"] for row in data["rows"]))
    values = np.full((len(methods), len(families)), np.nan)
    for i, method in enumerate(methods):
        for j, family in enumerate(families):
            rows = [row["numeric"] for row in data["rows"] if row["method"] == method and row["family"] == family]
            tp, fn = sum(row["tp"] for row in rows), sum(row["fn"] for row in rows)
            if tp + fn:
                values[i, j] = tp / (tp + fn)
    fig, ax = plt.subplots(figsize=(10.0, 4.4), layout="constrained")
    image = ax.imshow(values, cmap="viridis", vmin=0, vmax=1, aspect="auto")
    ax.set_yticks(range(len(labels)), labels)
    ax.set_xticks(range(len(families)), [name.replace("_", " ") for name in families], rotation=34, ha="right")
    ax.set_title("Pointwise recall by authored fault family", loc="left", weight="bold")
    ax.set_xlabel("Rows without positive-label support are intentionally blank")
    ax.tick_params(length=0)
    cb = fig.colorbar(image, ax=ax, shrink=.88, pad=.02)
    cb.set_label("Recall")
    save(fig, "family-method-recall")


def family_tradeoff():
    """Plot per-family recall/false-alert tradeoffs from the immutable benchmark rows."""
    analysis = read("data/derived/benchmark-analysis.json")
    chosen = ["robust-aligned", "forecast", "tasc", "tasc-no-timing", "tasc-no-topology"]
    labels = {"robust-aligned": "Aligned Huber", "forecast": "Causal HGB", "tasc": "TASC",
              "tasc-no-timing": "No timing", "tasc-no-topology": "No topology"}
    colors = {"robust-aligned": "#386cb0", "forecast": "#f0027f", "tasc": "#1b9e77",
              "tasc-no-timing": "#7570b3", "tasc-no-topology": "#d95f02"}
    fig, ax = plt.subplots(figsize=(7.5, 5.1), layout="constrained")
    for method in chosen:
        rows = [row for row in analysis["by_family"] if row["method"] == method]
        recall = [row["ratios"][1] for row in rows]
        fpr = [row["ratios"][2] for row in rows]
        ax.scatter(fpr, recall, label=labels[method], color=colors[method], s=31, alpha=.88,
                   edgecolors="white", linewidths=.45)
    ax.set(xlabel="False-positive rate within authored fault/control family",
           ylabel="Pointwise recall within authored fault family", xlim=(-.001, .06), ylim=(-.04, 1.04))
    ax.set_title("Localization tradeoff varies by disturbance family", loc="left", weight="bold")
    ax.grid(True, color="#d7dee5", linewidth=.55, alpha=.8)
    ax.legend(frameon=False, ncol=2, loc="lower right")
    save(fig, "family-error-tradeoff")


def pipeline_architecture():
    stages = ["Inputs\n& locked sources", "Bake graph, cases\n& engine evidence", "Preprocess\n& admit data",
              "Train / infer\n& calibrate", "Evaluate\n& compare", "Export\ncontracts + hashes", "Workbench\n6 modes + Focus"]
    fig, ax = plt.subplots(figsize=(11.0, 2.6), layout="constrained")
    ax.set_xlim(0, 7); ax.set_ylim(0, 2.4); ax.axis("off")
    for i, label in enumerate(stages):
        x = i + .5
        color = "#e9f0f4" if i < 6 else "#d5e8e2"
        box = plt.matplotlib.patches.FancyBboxPatch((x-.43, .84), .86, .75,
            boxstyle="round,pad=0.05,rounding_size=0.07", facecolor=color, edgecolor="#526674", linewidth=.9)
        ax.add_patch(box)
        ax.text(x, 1.21, label, ha="center", va="center", fontsize=7.3)
        if i < len(stages)-1:
            ax.annotate("", xy=(x+.48, 1.21), xytext=(x+.40, 1.21),
                        arrowprops={"arrowstyle": "->", "color": "#455a64", "lw": 1.0})
    ax.text(3.5, 2.05, "Offline numerical pipeline and static visual client", ha="center", weight="bold", fontsize=10)
    ax.text(3.5, .38, "Optional read-only gateway is a separate runtime boundary; no credentials enter the public artifact set.",
            ha="center", fontsize=7.5, color="#475569")
    ax.plot([.5, 6.5], [.67, .67], color="#7c8c95", linewidth=.6)
    save(fig, "pipeline-architecture")


def main():
    area_modes()
    family_recall()
    family_tradeoff()
    pipeline_architecture()
    print("Built three vector figures from the committed area contract and benchmark artifacts.")


if __name__ == "__main__":
    main()
