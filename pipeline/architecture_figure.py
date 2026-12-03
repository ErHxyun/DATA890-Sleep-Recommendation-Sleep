"""System architecture diagram (slides, 16:9): sensing + self-report -> alignment -> safety gate ->
knowledge graph -> selector -> back to the person, and the loop back through goals, feedback and
the next nights.

    pipeline/.venv/bin/python pipeline/architecture_figure.py
    -> eval/figures/12-system-architecture.png (+ .svg, editable)

Every box names what the code does (file in brackets in the comments), so the diagram stays true
to the app.
"""

import os

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch  # noqa: E402

from eda_figures import AQUA, BLUE, ORANGE, TEXT, TEXT2  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "eval", "figures")

SOFT = "#f6f3ef"
BLUE_SOFT = "#e3eefb"
AQUA_SOFT = "#ddf5ef"
ORANGE_SOFT = "#fde8dc"
LINE = "#8a8a8a"

fig, ax = plt.subplots(figsize=(16, 9))
fig.subplots_adjust(0, 0, 1, 1)
ax.set_xlim(0, 16)
ax.set_ylim(0, 9)
ax.axis("off")


def box(x0, y0, x1, y1, title, body=None, fc="white", ec=LINE, tc=TEXT, size=12.5, body_size=10.2, lw=1.4,
        ls="-", title_dy=None):
    ax.add_patch(FancyBboxPatch((x0, y0), x1 - x0, y1 - y0, boxstyle="round,pad=0,rounding_size=0.16",
                                fc=fc, ec=ec, lw=lw, ls=ls, zorder=2))
    cx = (x0 + x1) / 2
    if body:
        ty = y1 - (title_dy if title_dy is not None else 0.32)
        ax.text(cx, ty, title, ha="center", va="center", fontsize=size, fontweight="bold", color=tc, zorder=3)
        ax.text(cx, (y0 + ty - 0.2) / 2, body, ha="center", va="center", fontsize=body_size,
                color=tc if fc in (TEXT, BLUE, ORANGE) else TEXT2, zorder=3, linespacing=1.35)
    else:
        ax.text(cx, (y0 + y1) / 2, title, ha="center", va="center", fontsize=size, fontweight="bold",
                color=tc, zorder=3)


def arrow(points, label=None, color=LINE, lw=1.8, label_at=0.5, label_dx=0.0, label_dy=0.14, ha="center"):
    """Polyline with an arrowhead on the last segment."""
    for (xa, ya), (xb, yb) in zip(points[:-2], points[1:-1]):
        ax.plot([xa, xb], [ya, yb], color=color, lw=lw, zorder=1, solid_capstyle="round")
    ax.add_patch(FancyArrowPatch(points[-2], points[-1], arrowstyle="-|>", mutation_scale=16, color=color,
                                 lw=lw, zorder=1, shrinkA=0, shrinkB=0))
    if label:
        (xa, ya), (xb, yb) = points[0], points[-1]
        if len(points) > 2:
            (xa, ya), (xb, yb) = points[1], points[2]
        ax.text(xa + (xb - xa) * label_at + label_dx, ya + (yb - ya) * label_at + label_dy, label, ha=ha,
                va="bottom", fontsize=9.8, color=TEXT2, zorder=4, style="italic",
                bbox=dict(boxstyle="round,pad=0.1", fc="white", ec="none"))


# ---- 1. Inputs ----
ax.text(0.3, 8.62, "1  Inputs", fontsize=13, fontweight="bold", color=TEXT)
box(0.3, 6.55, 2.45, 8.25, "Apple Watch", "sensing:\nsleep stages, heart rate,\nHRV, breathing,\nwrist temp, workouts",
    fc=BLUE_SOFT, ec=BLUE_SOFT)
box(3.0, 6.55, 5.0, 8.25, "iPhone · Health", "Apple Health stores it;\nthe app reads it\n(read-only)",
    fc=BLUE_SOFT, ec=BLUE_SOFT)
arrow([(2.45, 7.4), (3.0, 7.4)], "Bluetooth", label_dy=0.1)
box(0.3, 4.25, 2.45, 5.95, "You", "fill in on the phone,\n~1 min each", fc=AQUA_SOFT, ec=AQUA_SOFT)
box(3.0, 4.25, 5.0, 5.95, "Self-report", "morning + evening\ncheck-in (NSF diary):\nhow you slept, caffeine,\nalcohol, screens, naps",
    fc=AQUA_SOFT, ec=AQUA_SOFT)
arrow([(2.45, 5.1), (3.0, 5.1)])

# ---- 2. Alignment ----
ax.text(5.5, 8.62, "2  Align, per night", fontsize=13, fontweight="bold", color=TEXT)
ax.add_patch(FancyBboxPatch((5.5, 4.05), 2.9, 4.2, boxstyle="round,pad=0,rounding_size=0.16", fc=SOFT, ec=SOFT,
                            zorder=1))
box(5.7, 6.95, 8.2, 8.05, "Agree", "both measured it,\nwithin tolerance", title_dy=0.27, body_size=9.8)
box(5.7, 5.7, 8.2, 6.8, "Conflict", "both measured it, they differ:\nkeep both (\"Feel vs. data\")",
    title_dy=0.27, body_size=9.8)
box(5.7, 4.25, 8.2, 5.55, "Complementary", "only one can measure it:\nwatch → stages, HRV\ndiary → caffeine, alcohol",
    title_dy=0.27, body_size=9.8)
arrow([(5.0, 7.4), (5.5, 7.4)])
arrow([(5.0, 5.1), (5.5, 5.1)])

# ---- 3. Safety gate ----
ax.add_patch(FancyBboxPatch((8.75, 4.05), 0.55, 4.2, boxstyle="round,pad=0,rounding_size=0.12", fc=ORANGE,
                            ec=ORANGE, zorder=2))
ax.text(9.025, 6.15, "Safety gate:  red flags → clinician / 988", rotation=90, ha="center", va="center",
        fontsize=10.5, color="white", fontweight="bold", zorder=3)
arrow([(8.4, 6.15), (8.75, 6.15)])
ax.text(9.025, 3.75, "crisis: coaching\npaused", ha="center", va="top", fontsize=9.2, color=TEXT2)

# ---- 4. Knowledge graph ----
ax.text(9.65, 8.62, "3  Knowledge graph", fontsize=13, fontweight="bold", color=TEXT)
ax.add_patch(FancyBboxPatch((9.65, 4.05), 2.75, 4.2, boxstyle="round,pad=0,rounding_size=0.16", fc=TEXT, ec=TEXT,
                            zorder=1))
ax.text(11.025, 7.85, "24 nodes · 42 edges\n17 clinician-reviewed rules", ha="center", va="center", fontsize=10.2,
        color="white", zorder=3, linespacing=1.35)
box(9.85, 5.75, 12.2, 7.25, "Rule triggers", "which rules apply today\n(e.g. bedtime varies\n> 60 min this week)",
    title_dy=0.27, body_size=9.8)
box(9.85, 4.25, 12.2, 5.6, "Your patterns", "your habit vs your sleep,\nclear when beyond your\nusual ups and downs",
    title_dy=0.27, body_size=9.8)
arrow([(9.3, 6.15), (9.65, 6.15)])

# ---- 5. Selector ----
ax.text(13.0, 8.62, "4  Selector", fontsize=13, fontweight="bold", color=TEXT)
box(13.0, 5.55, 15.75, 8.25, "Recommendation selector",
    "gets only the rules that fired,\nwith your numbers, the graph\npath and your goals;\nLLM picks today's focus and\nwrites \"why\" (else: rule order)",
    fc=BLUE, ec=BLUE, tc="white", title_dy=0.36, body_size=10, size=12)
arrow([(12.4, 6.9), (13.0, 6.9)])

# ---- 6. Back to the person ----
box(13.0, 3.15, 15.75, 4.95, "5  Back to you", "Today's focus\nCoach plan + why\nInsights · Ask your coach",
    fc=AQUA_SOFT, ec=AQUA_SOFT, title_dy=0.34)
arrow([(14.375, 5.55), (14.375, 4.95)])

# ---- 7. The loop: you act, set goals, give feedback, live the next night ----
box(13.0, 0.75, 15.75, 2.45, "You", "follow it (or not)", fc=AQUA_SOFT, ec=AQUA_SOFT, title_dy=0.45)
arrow([(14.375, 3.15), (14.375, 2.45)])
box(9.65, 1.05, 12.4, 2.45, "Set goals · rate tips",
    "a target (e.g. 7 h sleep) and\nup to 3 habit rules;\nthumbs up / down on a tip", fc="white", ec=BLUE, lw=1.8,
    title_dy=0.3, body_size=9.8, size=11.5)
arrow([(13.0, 1.75), (12.4, 1.75)])
# Goals and ratings go back into the selector: goal rules come first, ratings are part of its input.
arrow([(11.025, 2.45), (11.025, 3.0), (12.7, 3.0), (12.7, 5.9), (13.0, 5.9)], color=BLUE, lw=2.2)
ax.text(12.6, 3.07, "goals + ratings re-rank", ha="right", va="bottom", fontsize=9.8, color=BLUE, fontweight="bold")

# New nights and check-ins: the loop closes at the inputs, every day.
box(0.3, 0.75, 8.4, 2.45, "6  Tomorrow's data closes the loop",
    "the habit you changed shows up in the next nights and check-ins:\nrules re-run daily, your patterns and goal progress update,\nand rules that are no longer needed stop firing",
    fc=SOFT, ec=SOFT, title_dy=0.36)
arrow([(14.375, 0.75), (14.375, 0.3), (8.95, 0.3), (8.95, 1.6), (8.4, 1.6)], color=TEXT, lw=2)
ax.text(11.6, 0.36, "next night", ha="center", va="bottom", fontsize=9.8, color=TEXT2, style="italic")
arrow([(1.375, 2.45), (1.375, 4.25)], color=TEXT, lw=2)
arrow([(4.0, 2.45), (4.0, 4.25)], color=TEXT, lw=2)

os.makedirs(OUT, exist_ok=True)
for ext in ("png", "svg"):
    fig.savefig(os.path.join(OUT, f"12-system-architecture.{ext}"), dpi=150, facecolor="white")
print("   eval/figures/12-system-architecture.png (+ .svg)")
