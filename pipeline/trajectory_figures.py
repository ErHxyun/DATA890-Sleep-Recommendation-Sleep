"""What the system does over time, for the demo person (slides, 16:9).

    npm run eval:trajectory                       # the app's own code, day by day -> results.json
    pipeline/.venv/bin/python pipeline/trajectory_figures.py

10-monitoring-trajectory.png  nights, logged habits and which knowledge-graph rules fired each day
11-kg-personal-evidence.png   the knowledge graph's habit -> sleep edges, and which ones the
                              person's own nights have confirmed by day 7, 14 and 28

The demo person is simulated (pipeline/simulate_demo_user.py); every rule status, focus and
pattern comes from the app's functions (eval/trajectory.ts), not from this script.
"""

import json
import os

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.lines import Line2D  # noqa: E402
from matplotlib.patches import FancyBboxPatch, Patch  # noqa: E402

from eda_figures import AQUA, BLUE, GRAY, GRID, ORANGE, TEXT, TEXT2, YELLOW, header, save  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
OUT = os.path.join(ROOT, "eval", "figures")
SOFT = "#f6f3ef"

with open(os.path.join(ROOT, "eval", "trajectory", "results.json"), encoding="utf-8") as f:
    DATA = json.load(f)
with open(os.path.join(ROOT, "src", "data", "kg.json"), encoding="utf-8") as f:
    KG = json.load(f)

NIGHTS = DATA["nights"]
DAYS = DATA["days"]
N = len(NIGHTS)
GOAL_NIGHT = DATA["goal"]["nightIndex"] + 1  # 1-based: first night after the goal was set
TARGET_MIN = DATA["goal"]["outcome"]["target"] * 60

# Habit (app name) -> label, knowledge-graph node, the rule that coaches it.
HABITS = [
    ("lateCaffeine", "Caffeine after noon", "caffeine", "r09"),
    ("screens", "Screens before bed", "sunlight_blue_light", "r10"),
    ("alcohol", "Alcohol before bed", "alcohol", "r06"),
    ("nap", "Nap", "naps", "r05"),
    ("exercise", "Exercise 20+ min", "exercise", "r12"),
]
RULE_LABELS = {
    "r09": "r09  Limit caffeine later in the day",
    "r10": "r10  Daylight in the morning, dim screens at night",
    "r02": "r02  Relaxing bedtime routine",
    "r12": "r12  Regular exercise, well before bed",
    "r05": "r05  Naps of 20 min or less",
    "r06": "r06  Avoid alcohol near bedtime",
    "r04": "r04  Shift schedule < 1 h at a time",
}
GOAL_RULES = set(DATA["goal"]["rules"])


def hm(minutes):
    return f"{int(minutes // 60)}h{int(round(minutes % 60)):02d}"


def shade_goal(ax, label=False):
    ax.axvspan(GOAL_NIGHT - 0.5, N + 0.5, color=SOFT, zorder=0)
    ax.axvline(GOAL_NIGHT - 0.5, color=TEXT2, lw=1.2, ls=(0, (4, 3)), zorder=1)
    if label:
        ax.text(
            GOAL_NIGHT - 0.3, 1.02, "Goals set: 7 h sleep · caffeine cut-off · screen-free hour · exercise",
            transform=ax.get_xaxis_transform(), fontsize=11.5, color=TEXT, va="bottom",
        )


# Sam's three habit goals: the habit, whether "kept" means doing it or not, the rules that coach it.
GOAL_ROWS = [
    ("Caffeine cut-off", "lateCaffeine", False, ["r09", "r17"]),
    ("Screen-free hour", "screens", False, ["r10", "r02"]),
    ("Exercise 20+ min", "exercise", True, ["r12"]),
]
ORANGE_SOFT = "#fde3d3"


def figure_trajectory():
    fig = plt.figure(figsize=(13.33, 7.4))
    header(fig, "Sam sets goals, keeps them, and the system responds",
           "Simulated user, 28 nights replayed through the app's own code. Dashed line: goals set "
           "(7 h sleep, caffeine cut-off, screen-free hour, exercise).")
    gs = fig.add_gridspec(2, 1, height_ratios=[1.0, 0.95], hspace=0.34, top=0.83, bottom=0.14, left=0.15, right=0.8)
    x = [n["index"] + 1 for n in NIGHTS]
    g0 = GOAL_NIGHT - 1  # nights before the goals

    # A. Sleep vs the 7-hour goal.
    ax = fig.add_subplot(gs[0])
    shade_goal(ax)
    asleep = [n["asleep"] for n in NIGHTS]
    colors = [BLUE if a >= TARGET_MIN else "#bcd6f4" for a in asleep]
    ax.bar(x, [a / 60 for a in asleep], width=0.72, color=colors, zorder=2)
    roll = [sum(asleep[max(0, i - 6): i + 1]) / len(asleep[max(0, i - 6): i + 1]) for i in range(N)]
    ax.plot(x[6:], [r / 60 for r in roll[6:]], color=TEXT, lw=2.4, zorder=3)
    ax.axhline(TARGET_MIN / 60, color=TEXT, lw=1.2, ls=(0, (2, 2)), zorder=3)
    hit_b = sum(a >= TARGET_MIN for a in asleep[:g0])
    hit_a = sum(a >= TARGET_MIN for a in asleep[g0:])
    mb = sum(asleep[:g0]) / g0
    ma = sum(asleep[g0:]) / (N - g0)
    ax.text(1, 7.85, f"Before: {hm(mb)} · goal met {hit_b}/{g0} nights", fontsize=12, color=TEXT2)
    ax.text(GOAL_NIGHT, 7.85, f"After: {hm(ma)} · goal met {hit_a}/{N - g0} nights", fontsize=12, color=TEXT,
            fontweight="bold")
    ax.set_ylim(5, 8.2)
    ax.set_xlim(0.4, N + 0.6)
    ax.set_ylabel("Hours asleep")
    ax.set_xticks([1, 7, 14, 21, 28])
    ax.tick_params(labelbottom=False)
    ax.set_title("Target: sleep 7 h", fontsize=13.5)
    from matplotlib.lines import Line2D as _L
    from matplotlib.patches import Patch as _P
    ax.legend(handles=[_P(color=BLUE, label="Night ≥ 7 h"), _P(color="#bcd6f4", label="Night < 7 h"),
                       _L([], [], color=TEXT, lw=2.4, label="7-night average"),
                       _L([], [], color=TEXT, lw=1.2, ls=(0, (2, 2)), label="Goal 7 h")],
              loc="upper left", bbox_to_anchor=(1.01, 1.0), fontsize=11)

    # B. Each habit goal: kept or not each night, and when its suggestion was active.
    ax = fig.add_subplot(gs[1], sharex=ax)
    shade_goal(ax)
    for row, (label, key, good, rules) in enumerate(GOAL_ROWS):
        y = len(GOAL_ROWS) - 1 - row
        # A suggestion raised on day d answers that evening's check-in, i.e. night d + 1.
        active = [d["night"] + 2 for d in DAYS
                  if any(r["id"] in rules and r["status"] == "fired" and r["level"] == "coach" for r in d["rules"])]
        for xd in active:
            ax.add_patch(matplotlib.patches.Rectangle((xd - 0.5, y - 0.36), 1.0, 0.72, color=ORANGE_SOFT, zorder=1,
                                                      lw=0))
        kept = [(n["index"] + 1, (n["behaviors"].get(key) is True) == good) for n in NIGHTS
                if n["behaviors"].get(key) is not None]
        ax.scatter([k for k, ok in kept if ok], [y] * sum(ok for _, ok in kept), s=95, color=BLUE, zorder=3)
        ax.scatter([k for k, ok in kept if not ok], [y] * sum(not ok for _, ok in kept), s=95, facecolor="white",
                   edgecolor="#9c9c9c", lw=1.4, zorder=3)
        before = sum(ok for k, ok in kept if k <= g0)
        after = sum(ok for k, ok in kept if k > g0)
        ax.text(N + 0.9, y, f"kept {before}/{g0} → {after}/{N - g0}", va="center", fontsize=11.5, color=TEXT,
                fontweight="bold")
        ax.text(0.1, y, label, ha="right", va="center", fontsize=12, color=TEXT)
    ax.set_yticks([])
    ax.set_ylim(-0.6, len(GOAL_ROWS) - 0.4)
    ax.grid(False)
    ax.set_xlabel("Night")
    ax.set_title("Habit goals: kept each night, and when the app's suggestion was active", fontsize=13.5)
    from matplotlib.lines import Line2D as _L2
    from matplotlib.patches import Patch as _P2
    ax.legend(handles=[_L2([], [], marker="o", ls="", color=BLUE, markersize=9, label="Kept"),
                       _L2([], [], marker="o", ls="", markerfacecolor="white", markeredgecolor="#9c9c9c",
                           markersize=9, label="Missed"),
                       _P2(color=ORANGE_SOFT, label="Suggestion active")],
              loc="upper center", bbox_to_anchor=(0.5, -0.2), ncols=3, fontsize=11)
    save(fig, OUT, "10-monitoring-trajectory.png")


# Outcomes the app compares; the knowledge-graph node each maps to (None: a watch signal the rule
# triggers read, not a node in the graph).
OUTCOMES = [
    ("asleep", "Total sleep", "sleep", "min", 1),
    ("deep", "Deep sleep", "sleep_stages", "min", 1),
    ("hrv", "HRV", None, "ms", 1),
    ("restingHr", "Resting heart rate", None, "bpm", -1),
]


def kg_edge(habit_node, outcome_node):
    if outcome_node is None:
        return None
    for e in KG["edges"]:
        if e["source"] == habit_node and e["target"] == outcome_node:
            return e
    return None


def figure_kg():
    snapshots = [(7, "Day 7: first week"), (GOAL_NIGHT - 1, f"Day {GOAL_NIGHT - 1}: goals set"), (N, f"Day {N}: today")]
    fig, axes = plt.subplots(1, 3, figsize=(13.33, 6.8))
    header(
        fig,
        "The knowledge graph, personalized: edges Sam's own nights confirm over time",
        "Each cell is a habit -> outcome link. Outlined: an edge in the knowledge graph. Filled: clear in Sam's nights "
        "(Welch t ≥ 2.5),\nwith the difference on nights with the habit. The rule column turns orange on days that rule fires.",
    )
    fig.subplots_adjust(top=0.72, bottom=0.14, left=0.17, right=0.99, wspace=0.06)
    by_night = {d["night"] + 1: d for d in DAYS}
    cols = ["rule"] + [o[0] for o in OUTCOMES]
    for pi, (ax, (night, title)) in enumerate(zip(axes, snapshots)):
        day = by_night[night]
        status = {r["id"]: r["status"] for r in day["rules"]}
        patterns = {p["behavior"]: {o["outcome"]: o for o in p["outcomes"]} for p in day["patterns"]}
        ax.set_xlim(-0.5, len(cols) - 0.5)
        ax.set_ylim(-0.5, len(HABITS) - 0.5)
        ax.invert_yaxis()
        ax.axis("off")
        ax.set_title(title, fontsize=14, loc="center", pad=34)
        for ci, okey in enumerate(cols):
            head = "Rule" if okey == "rule" else next(o[1] for o in OUTCOMES if o[0] == okey)
            head = head.replace("Resting heart rate", "Resting HR").replace(" sleep", "\nsleep")
            ax.text(ci, -0.62, head, ha="center", va="bottom", fontsize=10.5, color=TEXT2)
        confirmed = 0
        for ri, (key, label, node, rule) in enumerate(HABITS):
            if pi == 0:
                ax.text(-0.62, ri, label, ha="right", va="center", fontsize=11.5, color=TEXT)
            fired = status.get(rule) == "fired"
            ax.add_patch(FancyBboxPatch((-0.36, ri - 0.3), 0.72, 0.6, boxstyle="round,pad=0,rounding_size=0.12",
                                        fc=ORANGE if fired else "white", ec=ORANGE if fired else GRID, lw=1.2))
            ax.text(0, ri, rule, ha="center", va="center", fontsize=10.5, color="white" if fired else TEXT2,
                    fontweight="bold" if fired else "normal")
            for ci, (okey, olabel, onode, unit, better) in enumerate(OUTCOMES, start=1):
                edge = kg_edge(node, onode)
                o = patterns.get(key, {}).get(okey)
                clear = bool(o and o["clear"])
                if not edge and not clear:
                    ax.scatter([ci], [ri], s=6, color=GRID)
                    continue
                if clear:
                    confirmed += 1
                    color = BLUE if o["difference"] * better > 0 else ORANGE
                    sign = "+" if o["difference"] > 0 else "−"
                    ax.add_patch(FancyBboxPatch(
                        (ci - 0.42, ri - 0.36), 0.84, 0.72, boxstyle="round,pad=0,rounding_size=0.1",
                        fc=color, ec=TEXT if edge else "white", lw=1.6 if edge else 0, zorder=2))
                    ax.text(ci, ri, f"{sign}{abs(o['difference']):.0f}\n{unit}", ha="center", va="center",
                            fontsize=10.5, linespacing=1.0, color="white", fontweight="bold", zorder=3)
                else:
                    ax.add_patch(FancyBboxPatch(
                        (ci - 0.42, ri - 0.36), 0.84, 0.72, boxstyle="round,pad=0,rounding_size=0.1",
                        fc="white", ec=TEXT, lw=1.6, zorder=2))
                    ax.text(ci, ri, "not yet", ha="center", va="center", fontsize=9.5, color=TEXT2, zorder=3)
        focus = day["focus"]
        ax.text((len(cols) - 1) / 2, len(HABITS) - 0.2,
                f"{confirmed} {'link' if confirmed == 1 else 'links'} clear  ·  focus: {focus if focus != 'none' else 'nothing new'}",
                ha="center", va="top", fontsize=11, color=TEXT2)
    handles = [
        Patch(fc="white", ec=TEXT, lw=1.6, label="Knowledge-graph edge, not yet clear"),
        Patch(fc=ORANGE, ec=TEXT, lw=1.6, label="Clear: worse with the habit"),
        Patch(fc=BLUE, ec=TEXT, lw=1.6, label="Clear: better with the habit"),
        Patch(fc=GRAY, ec="white", label="No outline: clear in Sam's data, not a graph edge"),
    ]
    fig.legend(handles=handles, loc="lower center", ncols=4, fontsize=10.5, bbox_to_anchor=(0.55, 0.0))
    save(fig, OUT, "11-kg-personal-evidence.png")


if __name__ == "__main__":
    figure_trajectory()
    figure_kg()


def figure_one_goal(path=os.path.join(ROOT, "eval", "trajectory", "results-caffeine.json")):
    """One goal only (caffeine cut-off): pipeline/simulate_demo_user.py --story caffeine, replayed
    with eval/trajectory.ts --demo eval/trajectory/sam-caffeine.json --out results-caffeine.json."""
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    nights, days = data["nights"], data["days"]
    n = len(nights)
    g = data["goal"]["nightIndex"] + 1
    target = data["goal"]["outcome"]["target"] * 60
    x = [k["index"] + 1 for k in nights]

    def shade(ax):
        ax.axvspan(g - 0.5, n + 0.5, color=SOFT, zorder=0)
        ax.axvline(g - 0.5, color=TEXT2, lw=1.2, ls=(0, (4, 3)), zorder=1)

    fig = plt.figure(figsize=(13.33, 6.8))
    header(fig, "Sam sets one goal, a caffeine cut-off, and keeps it",
           "Simulated user, 28 nights replayed through the app's own code. Other habits stay the same; dashed line: goal set.")
    gs = fig.add_gridspec(2, 1, height_ratios=[1.0, 0.42], hspace=0.38, top=0.82, bottom=0.14, left=0.15, right=0.8)

    # A. Sleep vs the 7-hour target.
    ax = fig.add_subplot(gs[0])
    shade(ax)
    asleep = [k["asleep"] for k in nights]
    ax.bar(x, [a / 60 for a in asleep], width=0.72, color=[BLUE if a >= target else "#bcd6f4" for a in asleep], zorder=2)
    roll = [sum(asleep[max(0, i - 6): i + 1]) / len(asleep[max(0, i - 6): i + 1]) for i in range(n)]
    ax.plot(x[6:], [r / 60 for r in roll[6:]], color=TEXT, lw=2.6, zorder=3)
    ax.axhline(target / 60, color=TEXT, lw=1.2, ls=(0, (2, 2)), zorder=3)
    b, a = asleep[: g - 1], asleep[g - 1:]
    ax.text(1, 7.9, f"Before: {hm(sum(b) / len(b))} · 7 h on {sum(v >= target for v in b)}/{len(b)} nights",
            fontsize=12, color=TEXT2)
    ax.text(g, 7.9, f"After: {hm(sum(a) / len(a))} · 7 h on {sum(v >= target for v in a)}/{len(a)} nights",
            fontsize=12, color=TEXT, fontweight="bold")
    ax.set_ylim(5, 8.25)
    ax.set_xlim(0.4, n + 0.6)
    ax.set_ylabel("Hours asleep")
    ax.set_xticks([1, 7, 14, 21, 28])
    ax.tick_params(labelbottom=False)
    ax.set_title("Target: sleep 7 h", fontsize=13.5)
    ax.legend(handles=[Patch(color=BLUE, label="Night ≥ 7 h"), Patch(color="#bcd6f4", label="Night < 7 h"),
                       Line2D([], [], color=TEXT, lw=2.6, label="7-night average"),
                       Line2D([], [], color=TEXT, lw=1.2, ls=(0, (2, 2)), label="Goal 7 h")],
              loc="upper left", bbox_to_anchor=(1.01, 1.0), fontsize=11)

    # B. The goal, night by night, and when the app's caffeine suggestion was shown.
    ax = fig.add_subplot(gs[1], sharex=ax)
    shade(ax)
    for d in days:
        if any(r["id"] in ("r09", "r17") and r["status"] == "fired" for r in d["rules"]):
            ax.add_patch(matplotlib.patches.Rectangle((d["night"] + 1.5, -0.4), 1.0, 0.8, color="#fde3d3", lw=0,
                                                      zorder=1))
    kept = [(k["index"] + 1, not k["behaviors"].get("lateCaffeine")) for k in nights]
    ax.scatter([i for i, ok in kept if ok], [0] * sum(ok for _, ok in kept), s=110, color=BLUE, zorder=3)
    ax.scatter([i for i, ok in kept if not ok], [0] * sum(not ok for _, ok in kept), s=110, facecolor="white",
               edgecolor="#9c9c9c", lw=1.5, zorder=3)
    kb = sum(ok for i, ok in kept if i < g)
    ka = sum(ok for i, ok in kept if i >= g)
    ax.text(n + 0.9, 0, f"kept {kb}/{g - 1} → {ka}/{n - g + 1}", va="center", fontsize=12, color=TEXT,
            fontweight="bold")
    ax.text(0.1, 0, "No caffeine\nafter noon", ha="right", va="center", fontsize=12, color=TEXT)
    ax.set_yticks([])
    ax.set_ylim(-0.6, 0.6)
    ax.grid(False)
    ax.set_xlabel("Night")
    ax.set_title("The goal each night, and when the app suggested it", fontsize=13.5)
    ax.legend(handles=[Line2D([], [], marker="o", ls="", color=BLUE, markersize=9, label="Kept"),
                       Line2D([], [], marker="o", ls="", markerfacecolor="white", markeredgecolor="#9c9c9c",
                              markersize=9, label="Missed"),
                       Patch(color="#fde3d3", label="Caffeine suggestion shown")],
              loc="upper center", bbox_to_anchor=(0.5, -0.55), ncols=3, fontsize=11)
    save(fig, OUT, "10b-monitoring-one-goal.png")


if __name__ == "__main__":
    figure_one_goal()
