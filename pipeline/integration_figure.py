"""Data processing & multimodal integration schematic (slides, 16:9).

    pipeline/.venv/bin/python pipeline/integration_figure.py
    -> eval/figures/15-data-integration.png (+ .svg, editable)

Left: one illustrative day (6 PM to 6 PM) per signal, drawn at its real Apple Watch sampling
interval (measured from an Apple Health export). Middle: how src/data/healthkit-nights.ts turns it
into a per-night value. Right: the per-night record and the fusion rules (src/data/alignment.ts,
src/data/habit-definitions.ts). The timeline is a schematic, not one person's data. Continuous
heart rate is recorded by the watch but not used; the app uses resting HR, HRV and breathing.
"""

import os

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch, Rectangle  # noqa: E402

from eda_figures import AQUA, BLUE, ORANGE, TEXT, TEXT2, YELLOW  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "eval", "figures")
SOFT = "#f6f3ef"
BLUE_SOFT = "#e3eefb"
AQUA_SOFT = "#ddf5ef"

fig, ax = plt.subplots(figsize=(16, 9))
fig.subplots_adjust(0, 0, 1, 1)
ax.set_xlim(0, 16)
ax.set_ylim(0, 9)
ax.axis("off")

# Timeline geometry: hours 18 (6 PM) .. 42 (6 PM next day) mapped to x 2.55 .. 8.25.
T0, T1, X0, X1 = 18, 42, 2.55, 8.25
BED, WAKE = 23, 31  # in bed 11 PM - 7 AM
tx = lambda h: X0 + (h - T0) / (T1 - T0) * (X1 - X0)

ROWS = [
    # label, sampling, rule, kind, color
    ("Sleep stages", "state intervals (~12 min)", "segments merged; main sleep\nsession; < 3 h asleep dropped", "stages", BLUE),
    ("HRV (SDNN)", "every 5 min", "mean of samples in bed", "dots5", BLUE),
    ("Breathing rate", "every 10 min, asleep", "mean of samples in bed", "dots10", BLUE),
    ("Resting HR", "once a day", "value of the wake day", "daily", BLUE),
    ("Wrist temperature", "once a night", "change from personal baseline", "nightly", BLUE),
    ("Workouts", "events (start, end)", "20+ min that day? ended\n3+ h before bed?", "event", AQUA),
    ("Check-ins", "evening + morning", "evening → the night after\nmorning → the night before", "checkin", ORANGE),
]
TOP, STEP = 7.5, 0.98

ax.text(0.25, 8.6, "1  Signals and their sampling", fontsize=14, fontweight="bold", color=TEXT)
ax.text(8.55, 8.6, "2  Aligned to one night", fontsize=14, fontweight="bold", color=TEXT)
ax.text(11.85, 8.6, "3  One record per night", fontsize=14, fontweight="bold", color=TEXT)

# Shared time axis and the in-bed window.
ybot = TOP - STEP * (len(ROWS) - 1) - 0.4
ax.add_patch(Rectangle((tx(BED), ybot), tx(WAKE) - tx(BED), TOP + 0.45 - ybot, color=SOFT, zorder=0))
ax.text((tx(BED) + tx(WAKE)) / 2, TOP + 0.55, "in bed", ha="center", fontsize=10.5, color=TEXT2)
for h, lab in [(18, "6 PM"), (24, "12 AM"), (30, "6 AM"), (36, "12 PM"), (42, "6 PM")]:
    ax.text(tx(h), ybot - 0.22, lab, ha="center", va="top", fontsize=9.5, color=TEXT2)

STAGE_COLORS = {"awake": YELLOW, "core": "#9cc3ee", "deep": BLUE, "rem": AQUA}
HYPNO = [("core", 23.2, 23.9), ("deep", 23.9, 24.8), ("core", 24.8, 25.6), ("rem", 25.6, 26.0), ("awake", 26.0, 26.15),
         ("core", 26.15, 27.0), ("deep", 27.0, 27.5), ("core", 27.5, 28.4), ("rem", 28.4, 29.0), ("core", 29.0, 29.8),
         ("rem", 29.8, 30.5), ("awake", 30.5, 30.65), ("core", 30.65, 30.95)]

for i, (label, rate, rule, kind, color) in enumerate(ROWS):
    y = TOP - STEP * i
    ax.text(0.25, y + 0.08, label, fontsize=12, fontweight="bold", color=TEXT, va="center")
    ax.text(0.25, y - 0.22, rate, fontsize=9.8, color=TEXT2, va="center")
    ax.plot([X0, X1], [y, y], color="#d6d6d6", lw=1, zorder=1)
    if kind == "stages":
        for stage, a, b in HYPNO:
            ax.add_patch(Rectangle((tx(a), y - 0.17), tx(b) - tx(a), 0.34, color=STAGE_COLORS[stage], lw=0, zorder=2))
    elif kind.startswith("dots"):
        step = 5 / 60 if kind == "dots5" else 10 / 60
        h = BED + 0.1
        while h < WAKE:
            ax.plot([tx(h)], [y], marker="|", markersize=11, color=color, mew=1.1, zorder=2)
            h += step
    elif kind == "daily":
        ax.add_patch(Rectangle((tx(31), y - 0.1), tx(42) - tx(31), 0.2, color=color, alpha=0.55, lw=0, zorder=2))
        ax.plot([tx(31)], [y], marker="o", markersize=7, color=color, zorder=3)
    elif kind == "nightly":
        ax.add_patch(Rectangle((tx(BED + 0.2), y - 0.1), tx(WAKE) - tx(BED + 0.2), 0.2, color=color, alpha=0.55, lw=0,
                               zorder=2))
    elif kind == "event":
        ax.add_patch(Rectangle((tx(38.5), y - 0.17), tx(39.25) - tx(38.5), 0.34, color=color, lw=0, zorder=2))
        ax.text(tx(38.9), y + 0.3, "workout", fontsize=9.5, color=TEXT2, ha="center")
    elif kind == "checkin":
        for h, lab in [(21.5, "evening"), (31.5, "morning")]:
            ax.plot([tx(h)], [y], marker="D", markersize=9, color=color, zorder=3)
            ax.text(tx(h), y + 0.26, lab, ha="center", fontsize=9.5, color=TEXT2)
    # Rule and arrow to the record.
    ax.text(8.55, y, rule, fontsize=10.2, color=TEXT, va="center", linespacing=1.25)
    targets = {"event": [5.75], "checkin": [4.35, 5.55]}.get(kind, [7.0 + (i - 2) * 0.15])
    for ty in targets:
        ax.add_patch(FancyArrowPatch((11.15, y), (11.82, ty), arrowstyle="-|>", mutation_scale=11, color="#b5b5b5",
                                     lw=1.1, zorder=1))

# Right: the per-night record.
ax.add_patch(FancyBboxPatch((11.85, 1.0), 3.95, 7.25, boxstyle="round,pad=0,rounding_size=0.18", fc="white", ec=TEXT,
                            lw=1.6, zorder=2))


def group(y_top, height, title, body, fc):
    ax.add_patch(FancyBboxPatch((12.05, y_top - height), 3.55, height, boxstyle="round,pad=0,rounding_size=0.12",
                                fc=fc, ec=fc, zorder=3))
    ax.text(12.2, y_top - 0.22, title, fontsize=11.5, fontweight="bold", color=TEXT, va="top", zorder=4)
    ax.text(12.2, y_top - 0.55, body, fontsize=10, color=TEXT, va="top", zorder=4, linespacing=1.3)


group(8.05, 1.55, "Watch (physiology)", "sleep stages · total sleep · wakings\nHRV · resting HR · breathing\nwrist temperature",
      BLUE_SOFT)
group(6.35, 1.3, "Habits", "exercise · late exercise (watch or diary)\ncaffeine · alcohol · screens · naps", AQUA_SOFT)
group(4.9, 1.05, "Self-report", "perceived sleep · sleep quality\nbed / wake times", "#fde8dc")

ax.text(12.05, 3.6, "Fusion rules", fontsize=11.5, fontweight="bold", color=TEXT, zorder=4)
ax.text(12.05, 3.3,
        "• Overlaps compared within tolerance:\n   bed/wake ±15 min · sleep ±30 min ·\n   wakings ±1 → agree or differ\n"
        "• Disagreements kept, not overwritten\n• Complementary fields merged\n"
        "• Missing vital → personal mean,\n   flagged as estimated",
        fontsize=10, color=TEXT, va="top", linespacing=1.3, zorder=4)

ax.text(0.25, 0.35, "Sampling intervals measured from an Apple Watch export (HealthKit samples; raw sensor streams are not "
        "accessible). Timeline is schematic.", fontsize=9.8, color=TEXT2)

os.makedirs(OUT, exist_ok=True)
for ext in ("png", "svg"):
    fig.savefig(os.path.join(OUT, f"15-data-integration.{ext}"), dpi=150, facecolor="white")
print("   eval/figures/15-data-integration.png (+ .svg)")
