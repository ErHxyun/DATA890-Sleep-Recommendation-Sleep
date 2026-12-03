"""The knowledge graph as a slide figure (16:9), drawn straight from src/data/kg.json.

    pipeline/.venv/bin/python pipeline/kg_figure.py
    -> eval/figures/13-knowledge-graph.png (+ .svg, editable)

Every node and edge comes from kg.json; only the positions are chosen here. Edge color follows
the relation (raises / lowers / regulates / associated); a star with a count marks nodes that
clinician-reviewed recommendations target.
"""

import json
import os
from collections import Counter

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.lines import Line2D  # noqa: E402
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch  # noqa: E402

from eda_figures import BLUE, ORANGE, TEXT, TEXT2  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
OUT = os.path.join(ROOT, "eval", "figures")

with open(os.path.join(ROOT, "src", "data", "kg.json"), encoding="utf-8") as f:
    KG = json.load(f)
NODES = {n["id"]: n for n in KG["nodes"]}
RECS = Counter(t for r in KG["recommendations"] for t in r["targetNodes"])

# Layout: what you do (left) -> how the body responds (middle) -> sleep (right).
POS = {
    # behaviors that act through another behavior
    "bed_association": (1.55, 6.3),
    "sleep_sanctuary": (1.55, 4.6),
    "screens": (1.55, 7.15),
    # behaviors, traits and states
    "individual_factors": (4.9, 8.1),
    "sunlight_blue_light": (4.9, 7.15),
    "routine_consistency": (4.9, 6.3),
    "environment": (4.9, 4.6),
    "caffeine": (4.9, 3.5),
    "exercise": (4.9, 2.5),
    "alcohol": (4.9, 1.5),
    "naps": (4.9, 0.5),
    # mechanisms
    "circadian_rhythm": (9.3, 7.15),
    "melatonin": (9.3, 5.6),
    "sleep_drive": (9.3, 3.0),
    "adenosine": (9.3, 1.6),
    "atp": (9.3, 0.3),
    # outcome side
    "sleep": (13.95, 4.6),
    "sleep_stages": (13.95, 6.3),
    "hypnogram": (13.95, 7.85),
    # factors linked to sleep directly (drawn as one group)
    "stress_mood": (12.75, 2.45),
    "medications": (15.05, 2.45),
    "meals_diet": (12.75, 1.55),
    "nicotine_substances": (15.05, 1.55),
    "additional_habits": (12.75, 0.65),
}
DIRECT_GROUP = {"stress_mood", "medications", "meals_diet", "nicotine_substances", "additional_habits"}
BEHAVIOR_COLS = {"bed_association", "sleep_sanctuary", "screens", "individual_factors", "sunlight_blue_light",
                 "routine_consistency", "environment", "caffeine", "exercise", "alcohol", "naps"}
SHORT = {
    "individual_factors": "Individual factors",
    "additional_habits": "Clock watching",
    "nicotine_substances": "Nicotine",
    "sunlight_blue_light": "Sunlight / blue light",
    "routine_consistency": "Routine / consistency",
    "stress_mood": "Stress",
    "meals_diet": "Meals / diet",
}

STYLE = {  # node type -> (face, edge, text)
    "behavior": ("#ddf5ef", "#00b894", TEXT),
    "state": ("#ddf5ef", "#00b894", TEXT),
    "concept": ("white", "#00b894", TEXT),
    "trait": ("#eeeeee", "#9c9c9c", TEXT),
    "mechanism": ("#e3eefb", BLUE, TEXT),
    "outcome": (TEXT, TEXT, "white"),
    "measurement": ("white", TEXT, TEXT),
    "visualization": ("white", "#9c9c9c", TEXT2),
}
RELATION = {  # relation -> (color, line style, width)
    "increases": (BLUE, "-", 1.9),
    "supports": (BLUE, "-", 1.9),
    "decreases": (ORANGE, "-", 1.9),
    "disrupts": (ORANGE, "-", 1.9),
    "regulates": ("#555555", "-", 1.7),
    "associated_with": ("#b5b5b5", (0, (4, 3)), 1.3),
    "measured_by": ("#888888", (0, (1, 2)), 1.5),
    "visualized_by": ("#888888", (0, (1, 2)), 1.5),
}
# Curve a few edges so they don't run through other nodes.
BEND = {
    ("exercise", "environment"): -1.45,
    ("sunlight_blue_light", "environment"): 1.25,
    ("caffeine", "adenosine"): -0.12,
    ("circadian_rhythm", "sleep"): 0.0,
    ("individual_factors", "sleep"): -0.12,
    ("alcohol", "sleep_drive"): 0.0,
    ("naps", "sleep"): 0.12,
    ("alcohol", "sleep"): 0.1,
    ("exercise", "sleep"): 0.08,
    ("caffeine", "sleep"): 0.06,
    ("environment", "sleep_stages"): 0.08,
    ("sunlight_blue_light", "sleep_stages"): -0.08,
    ("circadian_rhythm", "sleep_stages"): -0.15,
    ("melatonin", "sleep_stages"): -0.05,
    ("exercise", "sleep_stages"): 0.1,
    ("alcohol", "sleep_stages"): 0.12,
}

fig, ax = plt.subplots(figsize=(16, 9))
fig.subplots_adjust(0, 0, 1, 1)
ax.set_xlim(0, 16.4)
ax.set_ylim(-0.75, 9.25)
ax.axis("off")

W, H = 2.55, 0.62
patches = {}
for nid, (x, y) in POS.items():
    node = NODES[nid]
    face, edge, tcolor = STYLE[node["type"]]
    w = 2.05 if nid in DIRECT_GROUP else W + (0.3 if nid == "sleep" else 0)
    p = FancyBboxPatch((x - w / 2, y - H / 2), w, H, boxstyle="round,pad=0,rounding_size=0.16",
                       fc=face, ec=edge, lw=1.6, zorder=3,
                       ls=(0, (3, 2)) if node["type"] == "concept" else "-")
    ax.add_patch(p)
    patches[nid] = p
    label = SHORT.get(nid, node["label"])
    ax.text(x, y, label, ha="center", va="center", fontsize=11.5 if nid != "sleep" else 13,
            color=tcolor, fontweight="bold" if node["type"] in ("outcome", "mechanism") else "normal", zorder=4)
    if RECS.get(nid):
        ax.text(x + w / 2 - 0.05, y + H / 2 - 0.02, f"★{RECS[nid]}", ha="center", va="center", fontsize=9.5,
                color="white", fontweight="bold", zorder=5,
                bbox=dict(boxstyle="round,pad=0.18", fc=ORANGE, ec="white", lw=1))

skipped = 0
for e in KG["edges"]:
    a, b = e["source"], e["target"]
    if a not in POS or b not in POS:
        continue
    if a in DIRECT_GROUP or (a in BEHAVIOR_COLS and b in ("sleep", "sleep_stages")):
        skipped += a not in DIRECT_GROUP
        continue
    color, ls, lw = RELATION[e["relation"]]
    if e["strength"] == "strong":
        lw += 1.2
    rad = BEND.get((a, b), 0.0)
    arrow = FancyArrowPatch(POS[a], POS[b], patchA=patches[a], patchB=patches[b],
                            arrowstyle="-|>", mutation_scale=13, color=color, lw=lw, ls=ls,
                            connectionstyle=f"arc3,rad={rad}", zorder=2, shrinkA=2, shrinkB=2,
                            alpha=0.6 if e["strength"] == "uncertain" else 1)
    ax.add_patch(arrow)

# The direct-to-sleep group: one box, one arrow.
group = FancyBboxPatch((11.5, 0.05), 4.8, 3.05, boxstyle="round,pad=0,rounding_size=0.2", fc="#f6f3ef",
                       ec="none", zorder=1)
ax.add_patch(group)
ax.text(13.9, 2.92, "Also affect sleep directly", ha="center", va="center", fontsize=11, color=TEXT2,
        fontweight="bold")
ax.add_patch(FancyArrowPatch((13.95, 3.1), POS["sleep"], patchB=patches["sleep"], arrowstyle="-|>",
                             mutation_scale=15, color="#555555", lw=2.4, zorder=2, shrinkA=0, shrinkB=2))
# Screens sits with sunlight / blue light (same recommendation); no edge of its own in the graph.
ax.plot([POS["screens"][0] + W / 2, POS["sunlight_blue_light"][0] - W / 2], [7.15, 7.15], color="#cccccc",
        lw=1.2, ls=(0, (1, 2)), zorder=1)
ax.text(1.55, 0.05, f"Not drawn for clarity: {skipped} direct links\nfrom habits to sleep / sleep stages",
        ha="center", va="bottom", fontsize=9.5, color=TEXT2, style="italic")

# Column headings.
for x, label in [(3.2, "What you do"), (9.3, "How the body responds"), (13.95, "Sleep")]:
    ax.text(x, 9.0, label, ha="center", va="center", fontsize=14, fontweight="bold", color=TEXT2)

# Legend.
handles = [
    Line2D([], [], color=BLUE, lw=2, label="increases / supports"),
    Line2D([], [], color=ORANGE, lw=2, label="decreases / disrupts"),
    Line2D([], [], color="#555555", lw=2, label="regulates"),
    Line2D([], [], color="#b5b5b5", lw=1.4, ls=(0, (4, 3)), label="associated with"),
    Line2D([], [], color=TEXT, lw=3.2, label="strong evidence"),
    Line2D([], [], marker="s", ls="", markersize=11, markerfacecolor=ORANGE, markeredgecolor=ORANGE,
           label="★n  clinician recommendations"),
]
ax.legend(handles=handles, loc="lower center", bbox_to_anchor=(0.5, 0.0), ncols=6, fontsize=11, frameon=False,
          handlelength=2.2)
ax.text(16.2, -0.15, f"{len(KG['nodes'])} nodes · {len(KG['edges'])} edges · {len(KG['recommendations'])} recommendations",
        ha="right", va="center", fontsize=10, color=TEXT2)

os.makedirs(OUT, exist_ok=True)
for ext in ("png", "svg"):
    fig.savefig(os.path.join(OUT, f"13-knowledge-graph.{ext}"), dpi=150, facecolor="white")
print("   eval/figures/13-knowledge-graph.png (+ .svg)")
