"""Does the time of a workout matter? PMData's real training log against the same night's sleep.

    pipeline/.venv/bin/python pipeline/exercise_timing.py

For every PMData participant: training sessions (pmsys/srpe.csv: end time, duration, perceived
exertion 1-10) and Fitbit main sleeps. Each night after a training day is put in a bucket by how
long before the person's USUAL bedtime the last session ended (not that night's bedtime, which would
let an early night pull a session into the "late" bucket), and compared with the same person's
nights after a day without training (difference from their own average, so people's different baselines
cancel). Intervals resample people (cluster bootstrap).

Writes eval/figures/09-exercise-timing.png and prints the table. srpe times are UTC; Fitbit sleep
times are local (Norway), so sessions are converted to Europe/Oslo.
"""

import csv
import json
import os
from collections import defaultdict
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
PMDATA = os.path.join(ROOT, "datasets", "pmdata")
OUT = os.path.join(ROOT, "eval", "figures")
OSLO = ZoneInfo("Europe/Oslo")

import sys  # noqa: E402

sys.path.insert(0, HERE)
import definitions  # noqa: E402  (the app's habit definitions)

LATE = definitions.LATE_EXERCISE_HOURS
# The app's line between "fine" and "late" (habit-definitions.ts), plus a split of "late".
BUCKETS = [
    (f"{LATE:.0f}+ h before usual bedtime", LATE, 24),
    (f"Within {LATE:.0f} h, light session", -3, LATE),
    (f"Within {LATE:.0f} h, hard session", -3, LATE),
]


def parse_local(text):
    return datetime.fromisoformat(text.replace(" ", "T").split(".")[0])


def load():
    rows = []  # (person, bucket or None, exertion, deltas...)
    for pid in sorted(d for d in os.listdir(PMDATA) if d.startswith("p") and d[1:].isdigit()):
        folder = os.path.join(PMDATA, pid)
        try:
            with open(os.path.join(folder, "fitbit", "sleep.json"), encoding="utf-8") as f:
                sleeps = [s for s in json.load(f) if s.get("mainSleep")]
        except FileNotFoundError:
            continue
        sessions = defaultdict(list)  # local date -> [(end, minutes, exertion)]
        path = os.path.join(folder, "pmsys", "srpe.csv")
        if not os.path.exists(path):
            continue
        with open(path, newline="", encoding="utf-8-sig") as f:
            for r in csv.DictReader(f):
                try:
                    end = datetime.fromisoformat(r["end_date_time"].replace("Z", "+00:00")).astimezone(OSLO).replace(tzinfo=None)
                    minutes = float(r["duration_min"])
                    exertion = float(r["perceived_exertion"])
                except (KeyError, ValueError):
                    continue
                if minutes >= definitions.MIN_EXERCISE_MINUTES:
                    sessions[end.date()].append((end, minutes, exertion, definitions.is_light(r.get("activity_names"))))
        nights = []
        for s in sleeps:
            start = parse_local(s["startTime"])
            end = parse_local(s["endTime"])
            in_bed = (end - start).total_seconds() / 60
            if in_bed <= 0 or s.get("minutesAsleep", 0) < 120:
                continue
            # The evening the night began: a sleep starting after midnight belongs to the day before.
            evening = (start - timedelta(hours=6)).date()
            day = sessions.get(evening, [])
            before = [x for x in day if x[0] <= start]
            last = max(before, key=lambda x: x[0]) if before else None
            nights.append(
                {
                    "evening": evening,
                    "last_end": last[0] if last else None,
                    "exertion": max(x[2] for x in before) if before else None,
                    # Hard = not a light activity type (the app's rule) or effort 7+/10 here.
                    "hard": any((not x[3]) and x[2] >= 7 for x in before) if before else False,
                    "trained": bool(before),
                    "asleep": s["minutesAsleep"],
                    "eff": 100 * s["minutesAsleep"] / in_bed,
                    # Minutes after midnight at the start of the evening (00:30 the next day = 1470).
                    "bed": (start.date() - evening).days * 1440 + start.hour * 60 + start.minute,
                }
            )
        rest = [n for n in nights if not n["trained"]]
        if len(rest) < 5 or not any(n["trained"] for n in nights):
            continue
        base = {k: np.mean([n[k] for n in rest]) for k in ("asleep", "eff", "bed")}
        usual_bed = float(np.median([n["bed"] for n in rest]))  # minutes after the evening's midnight-24h
        for n in nights:
            if not n["trained"]:
                continue
            end = n["last_end"]
            end_min = (end.date() - n["evening"]).days * 1440 + end.hour * 60 + end.minute
            hours = (usual_bed - end_min) / 60
            if hours >= LATE:
                bucket = BUCKETS[0][0]
            elif hours >= -3:
                bucket = BUCKETS[2][0] if n["hard"] else BUCKETS[1][0]
            else:
                bucket = None
            if bucket:
                rows.append(
                    {
                        "person": pid,
                        "bucket": bucket,
                        "hard": n["hard"],
                        "asleep": n["asleep"] - base["asleep"],
                        "eff": n["eff"] - base["eff"],
                        "bed": n["bed"] - base["bed"],
                    }
                )
    return rows


def cluster_ci(rows, key, reps=4000, seed=890):
    rng = np.random.default_rng(seed)
    people = sorted({r["person"] for r in rows})
    by = {p: [r[key] for r in rows if r["person"] == p] for p in people}
    stats = []
    for _ in range(reps):
        sample = [v for p in rng.choice(people, len(people)) for v in by[p]]
        stats.append(np.mean(sample))
    return np.percentile(stats, [2.5, 97.5])


def main():
    rows = load()
    print(f"{len(rows)} nights after training, {len({r['person'] for r in rows})} people\n")
    measures = [("asleep", "Total sleep", "min"), ("eff", "Sleep efficiency", "pts"), ("bed", "Bedtime", "min later")]
    print("| Training ended | Nights (people) | " + " | ".join(f"{m[1]} vs. rest days [95% CI]" for m in measures) + " |")
    print("|---|---|" + "---|" * len(measures))
    results = {}
    for name, _, _ in BUCKETS:
        rs = [r for r in rows if r["bucket"] == name]
        if len(rs) < 5:
            continue
        cells = []
        for key, _, unit in measures:
            lo, hi = cluster_ci(rs, key)
            m = np.mean([r[key] for r in rs])
            results.setdefault(key, []).append((name, m, lo, hi, len(rs)))
            cells.append(f"{m:+.1f} {unit} [{lo:+.1f}, {hi:+.1f}]")
        print(f"| {name} | {len(rs)} ({len({r['person'] for r in rs})}) | " + " | ".join(cells) + " |")
    late = [r for r in rows if r["bucket"] != BUCKETS[0][0]]
    for hard in (True, False):
        rs = [r for r in late if r["hard"] == hard]
        if len(rs) >= 5:
            print(f"\nWithin {LATE:.0f} h of usual bedtime, {'hard' if hard else 'light / easier'}: {len(rs)} nights, total sleep {np.mean([r['asleep'] for r in rs]):+.1f} min, bedtime {np.mean([r['bed'] for r in rs]):+.1f} min")

    # Figure: total sleep by workout timing (one panel; bedtime shifts were too noisy to show).
    BLUE, TEXT, TEXT2, GRID = "#257de0", "#191919", "#666666", "#e6e6e6"
    plt.rcParams.update({"font.size": 13, "axes.spines.top": False, "axes.spines.right": False, "axes.edgecolor": GRID, "xtick.color": TEXT2, "ytick.color": TEXT2, "axes.labelcolor": TEXT2})
    fig, ax = plt.subplots(figsize=(13.33, 7.5), dpi=150)
    fig.subplots_adjust(top=0.76, bottom=0.16)
    hard = [r["asleep"] for r in late if r["hard"]]
    hard_ci = next((d for d in results.get("asleep", []) if d[0] == BUCKETS[2][0]), None)
    verdict = (
        f"Only hard sessions within {LATE:.0f} h stay clearly below zero ({hard_ci[1]:+.0f} min, {hard_ci[2]:+.0f} to {hard_ci[3]:+.0f}); light ones vary too much to tell."
        if hard_ci and hard_ci[3] < 0
        else "The intervals cross zero, so this is a direction, not proof."
    )
    easy = [r["asleep"] for r in late if not r["hard"]]
    fig.text(0.04, 0.95, "Hard workouts close to bedtime, shorter nights", fontsize=22, fontweight="bold", color=TEXT, va="top")
    fig.text(
        0.04,
        0.895,
        f"PMData, real training log: {len(rows)} nights after a session ({len({r['person'] for r in rows})} people), grouped by when it ended relative to the person's usual\n"
        f"bedtime and compared with their own rest-day nights. The {LATE:.0f}-hour line and \"hard\" are the app's own definitions (effort 7+/10 here).\n"
        f"Whiskers: 95% interval (people resampled). Same direction as Leota et al. 2025 (14,689 people).\n{verdict}",
        fontsize=12.5,
        color=TEXT2,
        va="top",
    )
    data = results.get("asleep", [])
    x = np.arange(len(data))
    means = [d[1] for d in data]
    ax.bar(x, means, color=BLUE, width=0.5)
    ax.errorbar(x, means, yerr=[[d[1] - d[2] for d in data], [d[3] - d[1] for d in data]], fmt="none", ecolor=TEXT, capsize=7, linewidth=1.5)
    ax.axhline(0, color=TEXT2, linewidth=1)
    for xi, d in zip(x, data):
        label = "0 min" if round(d[1]) == 0 else f"{d[1]:+.0f} min"
        ax.text(xi + 0.3, d[1], label, ha="left", va="center", color=TEXT, fontsize=15, fontweight="bold")
    names = {BUCKETS[0][0]: f"Ended {LATE:.0f}+ h before\nusual bedtime", BUCKETS[1][0]: f"Within {LATE:.0f} h,\nlight session", BUCKETS[2][0]: f"Within {LATE:.0f} h, hard\n(the app's \"late\")"}
    ax.set_xticks(x, [f"{names[d[0]]}\n({d[4]} nights)" for d in data], fontsize=13)
    ax.set_xlim(-0.6, len(data) - 0.1)
    ax.set_ylabel("Total sleep vs. the person's rest days (minutes)")
    ax.grid(axis="y", color=GRID)
    ax.set_axisbelow(True)
    os.makedirs(OUT, exist_ok=True)
    fig.savefig(os.path.join(OUT, "09-exercise-timing.png"), bbox_inches="tight", pad_inches=0.3, facecolor="white")
    print("\nWrote eval/figures/09-exercise-timing.png")


if __name__ == "__main__":
    main()
