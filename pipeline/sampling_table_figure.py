"""Data processing tables for slides (16:9).

    pipeline/.venv/bin/python pipeline/sampling_table_figure.py
    -> eval/figures/16-sampling-table.png         (A only)
    -> eval/figures/17-data-integration-tables.png (A: sampling and per-night alignment,
                                                    B: multimodal integration), + .svg

A follows pipeline/build_validation_data.py (datasets) and src/data/healthkit-nights.ts (app).
B follows src/data/alignment.ts, src/data/habit-definitions.ts, src/data/insights.ts,
src/data/recommend.ts and src/data/safety.ts.
"""

import os

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import Rectangle  # noqa: E402

from eda_figures import AQUA, BLUE, GRAY, ORANGE, TEXT, TEXT2  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "eval", "figures")
ROW_H = 0.46
GAP = 0.15

SAMPLING = {
    "title": "A  Sampling rates and per-night alignment",
    "cols": [("Source", 0.0), ("Signal", 2.75), ("Raw sampling", 7.05), ("Per-night feature", 10.15)],
    "bold": 2,
    "groups": [
        ("Our app", "Apple Watch + check-ins", BLUE, [
            ("Sleep stages", "State intervals (~12 min)", "Stage minutes, total sleep, wakings"),
            ("HRV · breathing rate", "Every 5 · 10 min, asleep", "Mean while in bed"),
            ("Resting HR · wrist temp", "Once a day · once a night", "Wake-day value · change from baseline"),
            ("Workouts", "Events (start, end)", "20+ min that day; ended 3+ h before bed"),
            ("Check-ins", "Twice a day", "Evening → next night; morning → last night"),
        ]),
        ("LifeSnaps", "Fitbit Sense", AQUA, [
            ("Sleep stages", "30-s epochs", "Stage minutes, total sleep, wakings"),
            ("HRV · breathing · temp · resting HR", "Once a night", "Used as is"),
            ("Active minutes · steps · stress", "Once a day", "Previous day's value"),
        ]),
        ("PMData", "Fitbit Versa 2", AQUA, [
            ("Sleep stages", "30-s epochs", "Stage minutes, total sleep, wakings"),
            ("Workouts", "Events (UTC → local)", "20+ min; ended 3+ h before bed"),
            ("Resting HR · wellness · alcohol", "Once a day", "Wake-day value; self-reported habits"),
        ]),
        ("Samsung", "Galaxy Active 2", ORANGE, [
            ("HR · HRV · steps", "5-min slices", "HRV mean asleep; resting HR = lowest 5-min HR"),
            ("Sleep diary · questionnaires", "Once a day · once", "Bed/wake, total sleep · person traits"),
        ]),
        ("BIDSleep", "Apple Watch + lab EEG", BLUE, [
            ("Heart rate", "Every 5 s (0.2 Hz)", "Resting HR = lowest 5-min mean asleep"),
            ("EEG sleep stages", "30-s epochs", "Mapped to deep / core / REM / awake"),
        ]),
    ],
    "note": "All signals are aggregated to one record per night over their natural window (in bed, wake day, or day "
            "before). HRV: SDNN (Apple) vs RMSSD (Fitbit, Samsung), compared within person only.",
}

INTEGRATION = {
    "title": "B  Multimodal integration: self-report + sensing",
    "cols": [("Level", 0.0), ("Case", 2.75), ("How it's handled", 7.05)],
    "bold": None,
    "groups": [
        ("Temporal", "align in time", GRAY, [
            ("All signals", "One record per night; evening check-in → next night, morning → last night"),
        ]),
        ("Fusion", "combine per night", BLUE, [
            ("Both measure it (bed/wake, sleep, wakings)", "Compared within tolerance (±15 min, ±30 min, ±1); disagreements kept"),
            ("Only one measures it", "Merged: physiology from the watch, habits from check-ins"),
            ("Both report exercise", "Check-in first; late exercise if either source; watch fills gaps"),
            ("Missing vital", "Personal mean, flagged as estimated"),
        ]),
        ("Reasoning", "use both together", AQUA, [
            ("Personal patterns", "Self-reported habit vs. sensed sleep and physiology (Welch's t ≥ 2.5)"),
            ("Rule triggers", "e.g., alcohol logged + lower deep sleep or HRV on those nights → alcohol rule"),
            ("Safety", "Reported symptoms + vitals vs. personal baseline"),
            ("Feel vs. data", "Perceived and measured sleep shown side by side"),
        ]),
    ],
    "note": "Sensing tells us what happened; self-report tells us why. The two are linked night by night.",
}


def height_of(table):
    rows = sum(len(r) for *_, r in table["groups"])
    return 0.55 + ROW_H * (rows + 1) + GAP * len(table["groups"]) + 0.55


def draw(ax, table, y):
    """Draws one table with its title starting at height y; returns the y below it."""
    ax.text(0.0, y - 0.22, table["title"], fontsize=14.5, fontweight="bold", color=TEXT, va="center")
    y -= 0.55
    cols = table["cols"]
    ax.add_patch(Rectangle((0, y - ROW_H), 16, ROW_H, color=TEXT, lw=0))
    for label, x in cols:
        ax.text(x + 0.15, y - ROW_H / 2, label, va="center", fontsize=12.5, fontweight="bold", color="white")
    y -= ROW_H + 0.08
    for name, sub, color, rows in table["groups"]:
        top = y
        for i, cells in enumerate(rows):
            if i % 2 == 1:
                ax.add_patch(Rectangle((2.75, y - ROW_H), 13.25, ROW_H, color="#f6f3ef", lw=0, zorder=0))
            for j, text in enumerate(cells, start=1):
                ax.text(cols[j][1] + 0.15, y - ROW_H / 2, text, va="center", fontsize=11.3, color=TEXT,
                        fontweight="bold" if table["bold"] == j else "normal")
            y -= ROW_H
        ax.add_patch(Rectangle((0, y), 0.09, top - y, color=color, lw=0))
        mid = (top + y) / 2
        if top - y > 0.7:
            ax.text(0.3, mid + 0.12, name, va="center", fontsize=12.3, fontweight="bold", color=TEXT)
            ax.text(0.3, mid - 0.17, sub, va="center", fontsize=10.3, color=TEXT2)
        else:
            ax.text(0.3, mid, f"{name}", va="center", fontsize=12.3, fontweight="bold", color=TEXT)
        ax.plot([0, 16], [y, y], color="#d6d6d6", lw=1)
        y -= GAP
    ax.text(0.0, y - 0.18, table["note"], fontsize=10.3, color=TEXT2, va="center")
    return y - 0.55


def render(tables, name):
    total = sum(height_of(t) for t in tables) + 0.3 * (len(tables) - 1) + 0.2
    fig, ax = plt.subplots(figsize=(16, total * 0.62))
    fig.subplots_adjust(0.02, 0.02, 0.98, 0.98)
    ax.set_xlim(0, 16)
    ax.set_ylim(0, total)
    ax.axis("off")
    y = total - 0.1
    for i, t in enumerate(tables):
        if i:
            ax.plot([0, 16], [y + 0.1, y + 0.1], color=TEXT2, lw=1.2, ls=(0, (4, 3)))
            y -= 0.3
        y = draw(ax, t, y)
    os.makedirs(OUT, exist_ok=True)
    for ext in ("png", "svg"):
        fig.savefig(os.path.join(OUT, f"{name}.{ext}"), dpi=150, facecolor="white")
    plt.close(fig)
    print(f"   eval/figures/{name}.png (+ .svg)")


if __name__ == "__main__":
    render([SAMPLING], "16-sampling-table")
    render([SAMPLING, INTEGRATION], "17-data-integration-tables")
