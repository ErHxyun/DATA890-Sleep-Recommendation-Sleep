"""Your own Apple Watch data: trends, and what a goal would likely do (a projection).

    npm run import:health -- apple_health_export/export.xml     # nights, as the app assembles them
    pipeline/.venv/bin/python pipeline/own_trends_prediction.py [apple_health_export/export.xml]

Reads datasets/processed/own-apple-health.json (nights) and export.xml (daily exercise minutes,
steps, daylight, workouts). Writes datasets/own/figures/05-08 (05-sleep-trends, 06-activity, 07-goal-prediction, 08-goal-kg) and datasets/own/prediction.md.
Everything stays in datasets/ (git-ignored); nothing here is shared.

Prediction, in three steps:
1. Population prior. In PMData and LifeSnaps (real watch nights, 75 people), each person's own
   effect of (a) going to bed later on total sleep (minutes of sleep per minute later), and
   (b) a 20+ min exercise day on that night's sleep. Their mean and between-person spread
   (method of moments) are the prior for a new person.
2. Personal update. Your own nights give your estimate and its standard error; the two combine
   by precision (normal-normal). With few nights the prior dominates; it shifts toward your data
   as nights accumulate.
3. Projection. 4,000 simulated 4-week futures per scenario: your usual bedtimes and exercise
   days, changed on the nights you follow the goal (80% of nights), sleep = your usual sleep +
   effect x change + your night-to-night noise, with the effect drawn from step 2. Reported: the
   week-4 average and the chance it reaches the target. A projection under stated assumptions,
   not a guarantee.
"""

import json
import os
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import date, datetime, timedelta

import matplotlib

matplotlib.use("Agg")
import matplotlib.patches  # noqa: E402
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

from eda_figures import AQUA, BLUE, GRAY, GRID, ORANGE, TEXT, TEXT2, YELLOW, header, save  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
PROCESSED = os.path.join(ROOT, "datasets", "processed")
OUT = os.path.join(ROOT, "datasets", "own", "figures")
REPORT = os.path.join(ROOT, "datasets", "own", "prediction.md")
EXPORT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "apple_health_export", "export.xml")

TARGET_MIN = 7.5 * 60  # the goal in the scenarios: 7 h 30 min on average
ADHERENCE = 0.8
WEEKS = 4
SIMS = 4000
EXERCISE_DAYS_GOAL = 4  # per week
MIN_EXERCISE = 20  # minutes; habit-definitions.ts MIN_EXERCISE_MINUTES
rng = np.random.default_rng(890)


def clock(minutes):
    """Minutes after midnight (negative: before) -> '1:30 AM'."""
    m = int(round(minutes)) % (24 * 60)
    h, mm = divmod(m, 60)
    return f"{(h % 12) or 12}:{mm:02d} {'AM' if h < 12 else 'PM'}"


def hm(minutes):
    return f"{int(minutes // 60)}h{int(round(minutes % 60)):02d}"


# ---------- data ----------

def load_nights():
    with open(os.path.join(PROCESSED, "own-apple-health.json"), encoding="utf-8") as f:
        nights = json.load(f)["participants"][0]["nights"]
    for n in nights:
        n["day"] = date.fromisoformat(n["date"])
    return nights


def load_daily():
    """Per calendar day: exercise minutes, steps, daylight minutes; and workouts."""
    daily = defaultdict(lambda: {"exercise": 0.0, "steps": 0.0, "daylight": 0.0})
    workouts = []
    keep = {
        "HKQuantityTypeIdentifierAppleExerciseTime": "exercise",
        "HKQuantityTypeIdentifierStepCount": "steps",
        "HKQuantityTypeIdentifierTimeInDaylight": "daylight",
    }
    for _, el in ET.iterparse(EXPORT, events=("end",)):
        if el.tag == "Record":
            field = keep.get(el.get("type"))
            if field:
                day = el.get("startDate")[:10]
                try:
                    daily[day][field] += float(el.get("value"))
                except (TypeError, ValueError):
                    pass
            el.clear()
        elif el.tag == "Workout":
            workouts.append({
                "day": el.get("startDate")[:10],
                "minutes": float(el.get("duration") or 0),
                "type": (el.get("workoutActivityType") or "").replace("HKWorkoutActivityType", ""),
            })
            el.clear()
    return daily, workouts


# ---------- step 1: population prior ----------

def person_effects(name):
    with open(os.path.join(PROCESSED, f"{name}.json"), encoding="utf-8") as f:
        people = json.load(f)["participants"]
    exercise, bed = [], []
    for p in people:
        ns = [n for n in p["nights"] if n.get("asleepMin")]
        w = [n["asleepMin"] for n in ns if (n.get("behaviors") or {}).get("exercise") is True]
        o = [n["asleepMin"] for n in ns if (n.get("behaviors") or {}).get("exercise") is False]
        if len(w) >= 5 and len(o) >= 5:
            exercise.append((np.mean(w) - np.mean(o),
                             np.sqrt(np.var(w, ddof=1) / len(w) + np.var(o, ddof=1) / len(o))))
        if len(ns) >= 10:
            b, se = slope([n["bedMin"] for n in ns], [n["asleepMin"] for n in ns])
            if se is not None:
                bed.append((b, se))
    return exercise, bed


def slope(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float)
    if len(x) < 4 or x.std() < 5:
        return None, None
    coef = np.polyfit(x, y, 1)
    resid = y - np.polyval(coef, x)
    se = np.sqrt(resid.var(ddof=2) / ((x - x.mean()) ** 2).sum())
    return coef[0], se


def random_effects(estimates, floor=0.0):
    """Random-effects mean and between-person SD (tau), at least `floor`."""
    d = np.array([e for e, s in estimates if s > 0])
    v = np.array([s for _, s in estimates if s > 0]) ** 2
    # Method of moments: spread of the people's estimates beyond their own sampling noise.
    tau2 = max(0.0, d.var(ddof=1) - v.mean(), floor ** 2)
    w_re = 1 / (v + tau2)
    mu = (w_re * d).sum() / w_re.sum()
    return mu, np.sqrt(tau2), np.sqrt(1 / w_re.sum()), len(d)


def population_prior():
    ex, bed = [], []
    for name in ("pmdata", "lifesnaps"):
        e, b = person_effects(name)
        ex += e
        bed += b
    # People can differ in how exercise affects them even when the datasets cannot resolve it:
    # allow at least 10 min of between-person spread.
    return random_effects(ex, floor=10.0), random_effects(bed)


def combine(prior_mu, prior_sd, est, se):
    """Normal-normal update; returns posterior mean and SD (personal = None -> the prior)."""
    if est is None:
        return prior_mu, prior_sd
    w0, w1 = 1 / prior_sd ** 2, 1 / se ** 2
    return (w0 * prior_mu + w1 * est) / (w0 + w1), np.sqrt(1 / (w0 + w1))


# ---------- figures ----------

def rolling(days, values, window=7, min_n=3):
    out = []
    for d in days:
        xs = [v for dd, v in zip(days, values) if 0 <= (d - dd).days < window]
        out.append(np.mean(xs) if len(xs) >= min_n else np.nan)
    return out


def figure_sleep_trends(nights):
    days = [n["day"] for n in nights]
    first = days[0]
    x = np.array([(d - first).days for d in days])
    asleep = np.array([n["asleepMin"] for n in nights], float)

    fig = plt.figure(figsize=(13.33, 8.6))
    header(fig, "Your sleep trends: 13 nights from your Apple Watch",
           f"{days[0]:%b %d} – {days[-1]:%b %d}. Gaps are nights without the watch. Stages and times as the app assembles them.")
    gs = fig.add_gridspec(2, 3, height_ratios=[1.35, 1], hspace=0.5, wspace=0.28, top=0.84, bottom=0.1, left=0.07, right=0.97)

    # A. Stages per night + 7-day average + linear trend.
    ax = fig.add_subplot(gs[0, :])
    bottom = np.zeros(len(nights))
    for key, label, color in [("deepMin", "Deep", BLUE), ("coreMin", "Core (light)", "#9cc3ee"), ("remMin", "REM", AQUA)]:
        vals = np.array([n.get(key) or 0 for n in nights], float) / 60
        ax.bar(x, vals, bottom=bottom, width=0.75, color=color, label=label, edgecolor="white", linewidth=1)
        bottom += vals
    roll = rolling(days, asleep)
    ax.plot(x, np.array(roll) / 60, color=TEXT, lw=2.2, marker="o", ms=4, label="7-day average")
    b, se = slope(x, asleep)
    fit = np.polyval(np.polyfit(x, asleep, 1), x)
    ax.plot(x, fit / 60, color=ORANGE, lw=1.8, ls=(0, (4, 3)), label="Linear trend")
    ax.axhline(TARGET_MIN / 60, color=TEXT2, lw=1, ls=(0, (2, 2)))
    ax.text(x[-1] + 0.6, TARGET_MIN / 60, "7 h 30", va="center", fontsize=11, color=TEXT2)
    ax.set_xticks(x)
    ax.set_xticklabels([f"{d:%b %d}" for d in days], fontsize=10.5)
    ax.set_ylabel("Hours")
    ax.set_ylim(0, 10.6)
    ax.set_xlim(-0.8, x[-1] + 1.6)
    ax.legend(loc="upper left", ncols=5, fontsize=11)
    ax.set_title(
        f"Total sleep: average {hm(asleep.mean())}, trend {b * 7:+.0f} min/week (95% CI {b * 7 - 1.96 * se * 7:+.0f} to {b * 7 + 1.96 * se * 7:+.0f})",
        fontsize=13.5, loc="left")

    # B. Bed and wake times.
    ax = fig.add_subplot(gs[1, 0])
    bed = np.array([n["bedMin"] for n in nights]) / 60
    out = np.array([n["outMin"] for n in nights]) / 60
    ax.vlines(x, bed, out, color="#9cc3ee", lw=7)
    ax.scatter(x, bed, color=BLUE, s=22, zorder=3, label="In bed")
    ax.scatter(x, out, color=ORANGE, s=22, zorder=3, label="Out of bed")
    ax.axhline(np.median(bed), color=BLUE, lw=1, ls=(0, (2, 2)))
    ax.axhline(np.median(out), color=ORANGE, lw=1, ls=(0, (2, 2)))
    ax.invert_yaxis()
    ticks = np.arange(np.floor(bed.min()), np.ceil(out.max()) + 1, 2)
    ax.set_yticks(ticks)
    ax.set_yticklabels([clock(t * 60) for t in ticks], fontsize=10)
    ax.set_xticks([])
    ax.set_title(f"Sleep window\nmedian bed {clock(np.median(bed) * 60)} · up {clock(np.median(out) * 60)}", fontsize=12.5, loc="left")
    ax.legend(loc="upper center", bbox_to_anchor=(0.5, -0.02), fontsize=10, ncols=2)

    # C. Resting heart rate, D. HRV (separate charts, no dual axis).
    for col, key, label, unit, color in [(1, "restingHr", "Resting heart rate", "bpm", ORANGE), (2, "hrvMs", "HRV (SDNN)", "ms", BLUE)]:
        ax = fig.add_subplot(gs[1, col])
        pts = [(xi, n[key]) for xi, n in zip(x, nights) if n.get(key)]
        xs, ys = zip(*pts)
        ax.plot(xs, ys, color=color, lw=2, marker="o", ms=5)
        ax.axhline(np.mean(ys), color=TEXT2, lw=1, ls=(0, (2, 2)))
        b2, se2 = slope(xs, ys)
        trend = f"\ntrend {b2 * 7:+.1f} {unit}/week" if b2 is not None else ""
        ax.set_title(f"{label}: average {np.mean(ys):.0f} {unit}{trend}", fontsize=12.5, loc="left")
        ax.set_xticks([xs[0], xs[-1]])
        ax.set_xticklabels([f"{days[list(x).index(xs[0])]:%b %d}", f"{days[list(x).index(xs[-1])]:%b %d}"], fontsize=10)
    save(fig, OUT, "05-sleep-trends.png")
    return {"slope_per_week": b * 7, "slope_se_week": se * 7}


def figure_activity(daily, workouts, nights):
    """Daytime activity on the days the export has it (days without any record are left blank)."""
    days = sorted(date.fromisoformat(d) for d, v in daily.items() if v["steps"] > 0)
    # The export can hold a stray record weeks earlier; start at the first run of recorded days.
    days = [d for d in days if d >= nights[0]["day"] - timedelta(days=2)]
    span = [days[0] + timedelta(days=i) for i in range((days[-1] - days[0]).days + 1)]
    weeks = len(span) / 7
    fig, axes = plt.subplots(3, 1, figsize=(13.33, 7.6), sharex=True)
    header(fig, f"Your daytime activity: {weeks:.0f} weeks from your iPhone and Watch",
           "Bars: each recorded day (blank: nothing recorded). Line: 7-day average of recorded days. "
           "Triangles: workouts. Shaded: nights with sleep data.")
    fig.subplots_adjust(top=0.8, bottom=0.08, left=0.08, right=0.95, hspace=0.45)
    sleep_days = {n["day"] - timedelta(days=1) for n in nights}  # the evening before each night
    summary = {}
    for ax, (key, label, unit, color) in zip(axes, [
        ("exercise", "Exercise minutes", "min", BLUE),
        ("steps", "Steps", "", AQUA),
        ("daylight", "Time in daylight", "min", YELLOW),
    ]):
        recorded = [d for d in span if daily.get(d.isoformat(), {}).get(key, 0) > 0]
        vals = [daily[d.isoformat()][key] for d in recorded]
        for d in span:
            if d in sleep_days:
                ax.axvspan(d - timedelta(hours=12), d + timedelta(hours=12), color="#f6f3ef", zorder=0)
        ax.bar(recorded, vals, color=color, width=0.75, zorder=2)
        avg = [np.mean([v for dd, v in zip(recorded, vals) if 0 <= (d - dd).days < 7]) if len(
            [1 for dd in recorded if 0 <= (d - dd).days < 7]) >= 3 else np.nan for d in recorded]
        ax.plot(recorded, avg, color=TEXT, lw=2, zorder=3)
        if key == "exercise":
            ax.axhline(MIN_EXERCISE, color=TEXT2, lw=1, ls=(0, (2, 2)), zorder=3)
            ax.text(span[0] - timedelta(days=0.4), MIN_EXERCISE + 3, "20 min", fontsize=10, color=TEXT2, va="bottom")
            top = max(vals) * 1.18
            ax.set_ylim(0, top * 1.06)
            for wk in workouts:
                d = date.fromisoformat(wk["day"])
                if d >= span[0]:
                    ax.scatter([d], [top], marker="v", s=40, color=ORANGE, zorder=4)
        first = [v for d, v in zip(recorded, vals) if (d - span[0]).days < 7]
        last = [v for d, v in zip(recorded, vals) if (span[-1] - d).days < 7]
        summary[key] = (np.mean(first) if first else np.nan, np.mean(last) if last else np.nan)
        fmt = (lambda v: f"{v:,.0f}") if key == "steps" else (lambda v: f"{v:.0f} {unit}")
        ax.set_title(f"{label} ({len(recorded)} days recorded): {fmt(summary[key][0])}/day in the first week → "
                     f"{fmt(summary[key][1])}/day in the last", fontsize=12.5, loc="left")
    axes[-1].xaxis.set_major_formatter(matplotlib.dates.DateFormatter("%b %d"))
    save(fig, OUT, "06-activity.png")
    return summary


def exercise_rate(nights):
    return np.mean([bool((n.get("behaviors") or {}).get("exercise")) for n in nights])


def simulate(nights, daily, effects, scenario):
    """Weekly average sleep over WEEKS weeks, SIMS futures. Returns array (SIMS, WEEKS)."""
    bed = np.array([n["bedMin"] for n in nights], float)
    asleep = np.array([n["asleepMin"] for n in nights], float)
    ex_rate = exercise_rate(nights)
    (bed_mu, bed_sd), (ex_mu, ex_sd) = effects
    # Night-to-night noise after removing the bedtime relation.
    resid = asleep - np.polyval(np.polyfit(bed, asleep, 1), bed)
    sigma = resid.std(ddof=2)
    n = WEEKS * 7
    out = np.empty((SIMS, WEEKS))
    for s in range(SIMS):
        b_eff = rng.normal(bed_mu, bed_sd)
        e_eff = rng.normal(ex_mu, ex_sd)
        usual_bed = rng.choice(bed, n)
        new_bed = usual_bed.copy()
        follow = rng.random(n) < ADHERENCE
        if scenario.get("bed_by") is not None:
            new_bed = np.where(follow, np.minimum(usual_bed, scenario["bed_by"]), usual_bed)
        usual_ex = rng.random(n) < ex_rate
        new_ex = usual_ex.copy()
        if scenario.get("exercise_days"):
            target = scenario["exercise_days"] / 7
            extra = max(0.0, (target - ex_rate) / (1 - ex_rate))
            new_ex = usual_ex | (follow & (rng.random(n) < extra))
        night = asleep.mean() + b_eff * (new_bed - bed.mean()) + e_eff * (new_ex.astype(float) - ex_rate)
        night = night + rng.normal(0, sigma, n)
        out[s] = night.reshape(WEEKS, 7).mean(axis=1)
    return out


def figure_prediction(nights, daily, prior, personal, posterior, scenarios, results):
    fig = plt.figure(figsize=(13.33, 7.8))
    header(fig, f"If you set a goal of {hm(TARGET_MIN)} a night: what each plan would likely do",
           f"Projection for the next {WEEKS} weeks, following the plan on {ADHERENCE:.0%} of nights. Effects: 75 people in PMData and LifeSnaps,\n"
           f"updated with your own {len(nights)} nights. Bands: 80% of {SIMS:,} simulated futures.")
    gs = fig.add_gridspec(2, 2, width_ratios=[1, 1.75], height_ratios=[1, 1], hspace=0.7, wspace=0.42,
                          top=0.76, bottom=0.1, left=0.17, right=0.97)

    # Left: effect estimates (prior, you, combined).
    for row, (key, title, unit, scale, note) in enumerate([
        ("bed", "Bed 1 h earlier", "min of sleep", -60, ""),
        ("exercise", "Exercise day (20+ min)", "min of sleep", 1, ""),
    ]):
        ax = fig.add_subplot(gs[row, 0])
        rows = [("Population (75 people)", prior[key]), ("Your nights alone", personal[key]), ("Combined: used below", posterior[key])]
        for i, (label, (mu, sd)) in enumerate(rows):
            y = len(rows) - 1 - i
            if mu is None:
                ax.text(0, y, "not enough nights", va="center", fontsize=10.5, color=TEXT2)
            else:
                m, lo, hi = mu * scale, (mu - 1.96 * sd) * scale, (mu + 1.96 * sd) * scale
                lo, hi = min(lo, hi), max(lo, hi)
                color = TEXT if i == 2 else GRAY
                ax.plot([lo, hi], [y, y], color=color, lw=2.4, solid_capstyle="round")
                ax.scatter([m], [y], color=BLUE if i == 2 else color, s=70, zorder=3)
                ax.text(hi + 2, y, f"{m:+.0f}", va="center", fontsize=11, color=TEXT, fontweight="bold" if i == 2 else "normal")
            ax.text(-0.02, y, label, transform=ax.get_yaxis_transform(), ha="right", va="center", fontsize=10.5, color=TEXT)
        ax.axvline(0, color=TEXT2, lw=1)
        ax.set_yticks([])
        ax.set_ylim(-0.6, len(rows) - 0.4)
        ax.set_title(f"{title} → {unit}{note}", fontsize=12.5, loc="left")
        ax.grid(axis="x", color=GRID)
        ax.grid(axis="y", visible=False)
    ax.set_xlabel("Minutes (95% interval)")

    # Right: projected weekly average per scenario.
    ax = fig.add_subplot(gs[:, 1])
    baseline = np.mean([n["asleepMin"] for n in nights])
    colors = [GRAY, AQUA, BLUE, ORANGE]
    weeks = np.arange(0, WEEKS + 1)
    labels = []
    for k, ((name, _), res, color) in enumerate(zip(scenarios, results, colors)):
        med = np.concatenate([[baseline], np.median(res, axis=0)])
        lo = np.concatenate([[baseline], np.percentile(res, 10, axis=0)])
        hi = np.concatenate([[baseline], np.percentile(res, 90, axis=0)])
        if k in (0, len(scenarios) - 1):  # bands for "no change" and the strongest plan only
            ax.fill_between(weeks, lo / 60, hi / 60, color=color, alpha=0.13, lw=0)
        ax.plot(weeks, med / 60, color=color, lw=2.6, marker="o", ms=5)
        p = (res[:, -1] >= TARGET_MIN).mean()
        labels.append([med[-1] / 60, f"{name}\n{hm(med[-1])} · {p:.0%} reach the goal", color])
    # Keep the end labels apart.
    labels.sort(key=lambda item: item[0])
    for i in range(1, len(labels)):
        labels[i][0] = max(labels[i][0], labels[i - 1][0] + 0.13)
    for y, text, color in labels:
        ax.text(WEEKS + 0.15, y, text, va="center", fontsize=10.5, color=TEXT,
                bbox=dict(boxstyle="square,pad=0.1", fc="white", ec="none"))
        ax.plot([WEEKS + 0.02, WEEKS + 0.12], [y, y], color=color, lw=2.6)
    ax.axhline(TARGET_MIN / 60, color=TEXT, lw=1.2, ls=(0, (2, 2)))
    ax.text(0.05, TARGET_MIN / 60 + 0.04, f"Goal {hm(TARGET_MIN)}", fontsize=11, color=TEXT)
    ax.set_xticks(weeks)
    ax.set_xticklabels(["Now"] + [f"Week {w}" for w in weeks[1:]])
    ax.set_xlim(-0.2, WEEKS + 1.75)
    ax.set_ylabel("Weekly average sleep (hours)")
    ax.set_title("Projected weekly average", fontsize=13, loc="left")
    ax.spines["right"].set_visible(False)
    save(fig, OUT, "07-goal-prediction.png")


# ---------- the goal on the knowledge graph ----------

with open(os.path.join(ROOT, "src", "data", "kg.json"), encoding="utf-8") as _f:
    KG = json.load(_f)
KG_NODES = {n["id"]: n["label"] for n in KG["nodes"]}
KG_RECS = {r["id"]: r["recommendation"] for r in KG["recommendations"]}


def figure_goal_kg(nights, daily, posterior, scenarios, results):
    """The goal drawn on the knowledge graph: your data -> habits -> mechanisms -> sleep, with the
    edges the projection runs through and the suggestions each habit node carries."""
    fig, ax = plt.subplots(figsize=(13.33, 7.0))
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")
    fig.subplots_adjust(top=0.99, bottom=0.02, left=0.01, right=0.99)

    bed = np.array([n["bedMin"] for n in nights], float)
    daylight = [v["daylight"] for v in daily.values() if v["daylight"] > 0]
    deep = np.mean([n["deepMin"] for n in nights])
    asleep = np.mean([n["asleepMin"] for n in nights])
    bed_eff = -posterior["bed"][0] * 60
    ex_eff = posterior["exercise"][0]
    week4 = {name: (np.median(r[:, -1]), (r[:, -1] >= TARGET_MIN).mean()) for (name, _), r in zip(scenarios, results)}

    X = {"data": 0.085, "behavior": 0.335, "mechanism": 0.6, "outcome": 0.865}
    pos = {
        "data_bed": (X["data"], 0.8), "data_ex": (X["data"], 0.55), "data_day": (X["data"], 0.3),
        "routine_consistency": (X["behavior"], 0.8), "exercise": (X["behavior"], 0.55),
        "sunlight_blue_light": (X["behavior"], 0.3),
        "circadian_rhythm": (X["mechanism"], 0.86), "melatonin": (X["mechanism"], 0.66),
        "sleep_drive": (X["mechanism"], 0.46), "adenosine": (X["mechanism"], 0.28),
        "sleep": (X["outcome"], 0.66), "sleep_stages": (X["outcome"], 0.3),
    }
    # The direct routine -> sleep edge (e20) stays gray: drawn across the mechanism column it would
    # read as passing through melatonin.
    focus_edges = {("routine_consistency", "circadian_rhythm"), ("circadian_rhythm", "sleep")}

    def edge(a, b, color=GRID, lw=1.4, rad=0.0, label=None, z=1):
        (x0, y0), (x1, y1) = pos[a], pos[b]
        ax.annotate("", xy=(x1 - 0.075, y1), xytext=(x0 + 0.075, y0),
                    arrowprops=dict(arrowstyle="-|>", color=color, lw=lw, mutation_scale=14,
                                    connectionstyle=f"arc3,rad={rad}", shrinkA=0, shrinkB=0), zorder=z)
        if label:
            ax.text((x0 + x1) / 2, (y0 + y1) / 2 + 0.025, label, ha="center", va="bottom", fontsize=9.5,
                    color=TEXT2, zorder=5, bbox=dict(boxstyle="round,pad=0.12", fc="white", ec="none"))

    # Knowledge-graph edges among the nodes shown.
    for e in KG["edges"]:
        a, b = e["source"], e["target"]
        if a not in pos or b not in pos or pos[a][0] >= pos[b][0]:  # e.g. sleep measured_by stages
            continue
        on_focus = (a, b) in focus_edges
        skip = pos[b][0] - pos[a][0] > 0.4  # a habit straight to sleep: curve around the mechanisms
        rad = (-0.18 if pos[b][1] >= pos[a][1] else 0.18) if skip else 0.0
        edge(a, b, color=ORANGE if on_focus else ("#b9b9b9" if a == "exercise" else GRID),
             lw=3.2 if on_focus else 1.4, rad=rad, z=3 if on_focus else 1,
             label=e["relation"].replace("_", " ") if on_focus else None)
    edge("data_bed", "routine_consistency", color=ORANGE, lw=3.2, z=3)
    edge("data_ex", "exercise", color="#b9b9b9", lw=1.6)
    edge("data_day", "sunlight_blue_light", color=GRID, lw=1.6)

    def node(key, title, sub=None, fc="white", ec=GRID, tc=TEXT, bold=False, w=0.15):
        x, y = pos[key]
        ax.add_patch(matplotlib.patches.FancyBboxPatch(
            (x - w / 2, y - 0.045), w, 0.09, boxstyle="round,pad=0.006,rounding_size=0.015",
            fc=fc, ec=ec, lw=1.6, zorder=6))
        ax.text(x, y + (0.013 if sub else 0), title, ha="center", va="center", fontsize=11.5, color=tc,
                fontweight="bold" if bold else "normal", zorder=7)
        if sub:
            ax.text(x, y - 0.022, sub, ha="center", va="center", fontsize=9.5,
                    color=tc if fc not in ("white", "#f6f3ef") else TEXT2, zorder=7)

    # Column headings.
    for x, label in [(X["data"], "Your data"), (X["behavior"], "Habit (behavior node)"),
                     (X["mechanism"], "Mechanism"), (X["outcome"], "Outcome")]:
        ax.text(x, 0.975, label, ha="center", va="center", fontsize=12, color=TEXT2, fontweight="bold")

    node("data_bed", "Bedtime", f"median {clock(np.median(bed))}", fc="#f6f3ef", ec="#f6f3ef")
    node("data_ex", "Workouts 20+ min", f"{exercise_rate(nights) * 7:.1f} days a week", fc="#f6f3ef", ec="#f6f3ef")
    node("data_day", "Daylight", f"{np.mean(daylight):.0f} min a day ({len(daylight)} days)" if daylight else "no data",
         fc="#f6f3ef", ec="#f6f3ef")
    node("routine_consistency", KG_NODES["routine_consistency"], f"bed 1 h earlier: {bed_eff:+.0f} min",
         fc=ORANGE, ec=ORANGE, tc="white", bold=True, w=0.17)
    node("exercise", KG_NODES["exercise"], f"exercise day: {ex_eff:+.0f} min", ec=TEXT2, w=0.17)
    node("sunlight_blue_light", KG_NODES["sunlight_blue_light"], "not estimated yet", ec=TEXT2, w=0.17)
    for key in ("circadian_rhythm", "melatonin", "sleep_drive", "adenosine"):
        node(key, KG_NODES[key], ec=TEXT2, w=0.14)
    node("sleep", "Total sleep", f"now {hm(asleep)} · goal {hm(TARGET_MIN)}", fc=TEXT, ec=TEXT, tc="white",
         bold=True, w=0.19)
    node("sleep_stages", KG_NODES["sleep_stages"], f"deep {deep:.0f} min a night", ec=TEXT2, w=0.19)

    # Habits the watch can't see: no data until the evening check-in.
    gray = ["caffeine", "alcohol", "naps", "screens"]
    for i, key in enumerate(gray):
        x = 0.06 + i * 0.105
        ax.text(x, 0.115, KG_NODES[key].replace(" before bed", ""), ha="center", va="center", fontsize=10,
                color=GRAY, zorder=6, bbox=dict(boxstyle="round,pad=0.35", fc="white", ec=GRID, ls="--"))
    ax.text(0.06 - 0.045, 0.165, "Also in the graph, need the evening check-in:", fontsize=10.5, color=TEXT2, va="center")

    # Suggestions attached to the habit nodes (kg.json recommendations).
    def tag(x, y, text, fc, tc, ec=None):
        ax.text(x, y, text, ha="center", va="center", fontsize=9.8, color=tc, zorder=8,
                bbox=dict(boxstyle="round,pad=0.3", fc=fc, ec=ec or fc, lw=1.2))
    tag(X["behavior"] - 0.01, 0.8 + 0.095, "★ Top suggestion: keep bed and wake times steady", ORANGE, "white")
    tag(X["behavior"], 0.55 + 0.08, f"Exercise regularly, well before bed · lower priority ({ex_eff:+.0f} min)", "white", TEXT2, GRID)
    tag(X["behavior"], 0.3 + 0.08, "Get morning daylight; dim screens at night", "white", TEXT2, GRID)

    # Projection box under the outcome column.
    names = [n for n, _ in scenarios]
    lines = [f"{n}: {hm(week4[n][0])} · {week4[n][1]:.0%}" for n in [names[3], names[2], names[1], names[0]]]
    ax.text(0.73, 0.17, "Week-4 projection (80% of nights followed)\n" + "\n".join(lines),
            ha="left", va="center", fontsize=10.5, color=TEXT, linespacing=1.5,
            bbox=dict(boxstyle="round,pad=0.5", fc="#f6f3ef", ec="none"))
    save(fig, OUT, "08-goal-kg.png")


def main():
    nights = load_nights()
    daily, workouts = load_daily()
    trends = figure_sleep_trends(nights)
    activity = figure_activity(daily, workouts, nights)

    (ex_mu, ex_tau, ex_se_mu, ex_n), (bed_mu, bed_tau, bed_se_mu, bed_n) = population_prior()
    # A new person's effect: population mean, spread by between-person tau and the mean's own SE.
    prior = {"bed": (bed_mu, np.hypot(bed_tau, bed_se_mu)), "exercise": (ex_mu, np.hypot(ex_tau, ex_se_mu))}

    bed = [n["bedMin"] for n in nights]
    asleep = [n["asleepMin"] for n in nights]
    my_bed = slope(bed, asleep)
    # Exercise as the app counts it (a 20+ min workout that day; habit-definitions.ts).
    w = [n["asleepMin"] for n in nights if (n.get("behaviors") or {}).get("exercise")]
    o = [n["asleepMin"] for n in nights if not (n.get("behaviors") or {}).get("exercise")]
    my_ex = (np.mean(w) - np.mean(o), np.sqrt(np.var(w, ddof=1) / len(w) + np.var(o, ddof=1) / len(o))) \
        if len(w) >= 2 and len(o) >= 2 else (None, None)
    personal = {"bed": my_bed, "exercise": my_ex}
    posterior = {"bed": combine(*prior["bed"], *my_bed), "exercise": combine(*prior["exercise"], *my_ex)}

    median_bed = float(np.median(bed))
    bed_target = round((median_bed - 60) / 30) * 30  # an hour earlier, to the half hour
    ex_rate = exercise_rate(nights)
    scenarios = [
        ("Keep current habits", {}),
        (f"Exercise {EXERCISE_DAYS_GOAL} days a week", {"exercise_days": EXERCISE_DAYS_GOAL}),
        (f"In bed by {clock(bed_target)}", {"bed_by": bed_target}),
        (f"In bed by {clock(bed_target - 30)}", {"bed_by": bed_target - 30}),
    ]
    effects = (posterior["bed"], posterior["exercise"])
    results = [simulate(nights, daily, effects, s) for _, s in scenarios]
    figure_prediction(nights, daily, prior, personal, posterior, scenarios, results)
    figure_goal_kg(nights, daily, posterior, scenarios, results)

    lines = [
        "# Your trends and a goal projection",
        "",
        f"{len(nights)} nights ({nights[0]['date']} to {nights[-1]['date']}). "
        "Stays on this computer (datasets/ is git-ignored).",
        "",
        "## Trends",
        "",
        f"- Total sleep: average {hm(np.mean(asleep))}, trend {trends['slope_per_week']:+.0f} min/week "
        f"(95% CI {trends['slope_per_week'] - 1.96 * trends['slope_se_week']:+.0f} to {trends['slope_per_week'] + 1.96 * trends['slope_se_week']:+.0f}).",
        f"- Median bedtime {clock(median_bed)}, median out of bed {clock(float(np.median([n['outMin'] for n in nights])))}.",
        f"- A {MIN_EXERCISE}+ min workout before {ex_rate:.0%} of the nights ({ex_rate * 7:.1f} days a week).",
        "- Activity, first vs last week with data: "
        + "; ".join(f"{k} {a:,.0f} -> {b:,.0f} per day" for k, (a, b) in activity.items()) + ".",
        f"- Workouts recorded: {len(workouts)}.",
        "",
        "## Effects (minutes of total sleep)",
        "",
        "| | Population | Your nights | Combined |",
        "|---|---|---|---|",
    ]
    for key, label, scale in [("bed", "Bed 1 h earlier", -60), ("exercise", "20+ min exercise day", 1)]:
        cells = []
        for est in (prior[key], personal[key], posterior[key]):
            mu, sd = est
            cells.append("n/a" if mu is None else f"{mu * scale:+.0f} (±{1.96 * sd * abs(scale):.0f})")
        lines.append(f"| {label} | {' | '.join(cells)} |")
    lines += [
        "",
        f"Population: bedtime slope from {bed_n} people, exercise from {ex_n} people (PMData, LifeSnaps), "
        "random-effects mean with between-person spread (exercise: at least 10 min).",
        "",
        f"## Projection: goal {hm(TARGET_MIN)}, {ADHERENCE:.0%} of nights followed, week {WEEKS}",
        "",
        "| Plan | Week-4 average (80% range) | Chance of reaching the goal |",
        "|---|---|---|",
    ]
    for (name, _), res in zip(scenarios, results):
        last = res[:, -1]
        lines.append(f"| {name} | {hm(np.median(last))} ({hm(np.percentile(last, 10))}–{hm(np.percentile(last, 90))}) "
                     f"| {(last >= TARGET_MIN).mean():.0%} |")
    lines += ["", "A projection under the stated assumptions (see pipeline/own_trends_prediction.py), not a guarantee."]
    with open(REPORT, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
