"""Simulated demo user whose habits affect sleep the way the knowledge graph says.

The app's real-data demo (pipeline/build_demo_user.py -> src/data/demo/demo-user-real.json) is
honest but noisy: in 28 nights none of its habit differences stands out from the person's own
night-to-night variation, so the demo can't show the knowledge graph at work. This script makes
a fictional person for demos: typical values (bedtime, sleep length, deep sleep, resting heart
rate, HRV, breathing, temperature) are taken from the real demo person, habits are scheduled over
28 evenings, and each habit changes the following night along its knowledge-graph edge:

    alcohol       -> sleep stages (less deep and REM), sleep (more time awake, more wakings),
                     heart (resting HR up, HRV down) and a little warmer
    exercise      -> sleep (longer), sleep stages (more deep), heart (resting HR down, HRV up)
    late caffeine -> sleep drive (later sleep onset, shorter sleep, a little less deep)
    screens       -> circadian rhythm / melatonin (later bedtime, shorter sleep)
    nap           -> sleep drive (later sleep onset, shorter sleep)

It is labelled as simulated everywhere it appears (meta.simulated, DEMO_NOTE in the app). The
effect sizes are set to be visible in four weeks, so the seed is chosen until every habit's main
effect clears the app's bar (Welch |t| >= T_CHECK). Standard library only.

    python3 pipeline/simulate_demo_user.py
"""

import json
import math
import os
import random
from statistics import median

HERE = os.path.dirname(os.path.abspath(__file__))
REAL = os.path.join(HERE, "..", "src", "data", "demo", "demo-user-real.json")
OUT = os.path.join(HERE, "..", "src", "data", "demo", "demo-user.json")

NIGHTS = 28
T_CHECK = 3.0  # a margin over the app's T_CLEAR (2.5)

# The story: weeks 1-2 are the baseline; on day 14 Sam sets the goal "sleep 7 hours" and then
# follows the app's plan one habit at a time: week 3 no caffeine after lunch, week 4 also no
# screens in the last hour and more daytime exercise. Habit evenings per phase:
PHASES = [
    (range(0, 14), {"lateCaffeine": 7, "screens": 10, "exercise": 3, "alcohol": 4, "nap": 3}),
    (range(14, 21), {"lateCaffeine": 1, "screens": 4, "exercise": 3, "alcohol": 2, "nap": 1}),
    (range(21, 28), {"lateCaffeine": 1, "screens": 1, "exercise": 5, "alcohol": 2, "nap": 1}),
]
COUNTS = {h: sum(c[h] for _, c in PHASES) for h in PHASES[0][1]}
GOAL = {
    "outcome": {"id": "sleepHours", "target": 7},
    "habits": [{"id": "caffeineCutoff"}, {"id": "screenFreeHour"}, {"id": "exercise"}],
    # Set on the morning after night 13: offset of that night from last night.
    "setOffset": 13 - 27,
}

# Effects on the night after the habit (minutes, bpm, share of HRV, degrees C).
EFFECTS = {
    "alcohol": {"deep": -18, "rem": -16, "awake": 14, "wakings": 2, "asleep": -12, "rhr": 4.5, "hrv": -0.18, "temp": 0.15},
    "exercise": {"asleep": 30, "deep": 12, "rhr": -1.2, "hrv": 0.07},
    "lateCaffeine": {"latency": 22, "asleep": -34, "deep": -6},
    "screens": {"bed": 25, "asleep": -20},
    "nap": {"latency": 12, "asleep": -26},
}
# Which outcome must stand out for each habit (checked with Welch t).
FORCE_LAST_ALCOHOL = True

# A second story for the slides (not the app's demo): Sam sets ONE goal, a caffeine cut-off, and
# keeps it. Every other habit happens equally often before and after, so any change in sleep
# comes from the caffeine habit alone.  python3 pipeline/simulate_demo_user.py --story caffeine
CAFFEINE_STORY = {
    "phases": [
        (range(0, 14), {"lateCaffeine": 10, "screens": 4, "exercise": 4, "alcohol": 2, "nap": 2}),
        (range(14, 28), {"lateCaffeine": 2, "screens": 4, "exercise": 4, "alcohol": 2, "nap": 2}),
    ],
    "goal": {
        "outcome": {"id": "sleepHours", "target": 7},
        "habits": [{"id": "caffeineCutoff"}],
        "setOffset": 13 - 27,
    },
    "checks": {"lateCaffeine": ["asleep"]},
    "out": os.path.join(HERE, "..", "eval", "trajectory", "sam-caffeine.json"),
}

CHECKS = {
    "alcohol": ["rhr", "deep"],
    "exercise": ["asleep", "deep"],
    "lateCaffeine": ["asleep"],
    "screens": ["asleep"],
    "nap": ["asleep"],
}


def welch(a, b):
    if len(a) < 2 or len(b) < 2:
        return 0.0
    ma, mb = sum(a) / len(a), sum(b) / len(b)
    va = sum((x - ma) ** 2 for x in a) / (len(a) - 1)
    vb = sum((x - mb) ** 2 for x in b) / (len(b) - 1)
    se = math.sqrt(va / len(a) + vb / len(b))
    return (ma - mb) / se if se else 0.0


def typical_values(real):
    nights = real["nights"]
    rem = [sum(s[2] for s in n["segments"] if s[0] == "rem") for n in nights]
    return {
        "bed": median(n["bedMin"] for n in nights),
        # About 7 h on a habit-free night: Sam sleeps ~6.5 h with the baseline habits and gets
        # close to the 7 h goal once the plan's habits change.
        "asleep": max(425, median(n["asleepMin"] for n in nights)),
        "deep": median(n["deepMin"] for n in nights),
        "rem": median(rem),
        "awake": median(n["awakeMin"] for n in nights),
        "wakings": median(n["wakings"] for n in nights),
        "rhr": median(n["restingHr"] for n in nights),
        "hrv": median(n["hrvMs"] for n in nights),
        "rr": median(n["respiratoryRate"] for n in nights),
    }


def schedule(rng):
    """Which evenings each habit happens on (index 0..27, the evening before night i).
    The last evening has alcohol, so today's plan shows the alcohol rule (r06) on Sam's own data."""
    habits = {h: set() for h in COUNTS}
    force = FORCE_LAST_ALCOHOL
    for nights, counts in PHASES:
        for habit, count in counts.items():
            pool = [i for i in nights if not (force and habit == "alcohol" and i == 27)]
            n = count - (1 if force and habit == "alcohol" and 27 in nights else 0)
            habits[habit] |= set(rng.sample(pool, n))
    if force:
        habits["alcohol"].add(27)
    return habits


def hypnogram(latency, asleep, deep, rem, awake, wakings, rng):
    """A plausible stage timeline: ~90-minute cycles, deep sleep early, REM later."""
    cycles = max(3, round(asleep / 90))
    core = max(0, asleep - deep - rem)
    deep_w = [(cycles - i) ** 1.6 for i in range(cycles)]
    rem_w = [i + 1 for i in range(cycles)]
    wake_after = set(rng.sample(range(cycles - 1), min(wakings, cycles - 1))) if wakings else set()
    bout = awake / max(1, len(wake_after))
    t = 0.0
    seg = []

    def add(stage, minutes):
        nonlocal t
        if minutes <= 0.4:
            return
        if seg and seg[-1][0] == stage:
            seg[-1][2] += minutes
        else:
            seg.append([stage, round(t, 1), minutes])
        t += minutes

    add("awake", latency)
    for i in range(cycles):
        c = core / cycles
        add("core", c * 0.55)
        add("deep", deep * deep_w[i] / sum(deep_w))
        add("core", c * 0.45)
        add("rem", rem * rem_w[i] / sum(rem_w))
        if i in wake_after:
            add("awake", bout)
    for s in seg:
        s[2] = round(s[2], 1)
    return seg, t


def simulate(real, seed):
    rng = random.Random(seed)
    base = typical_values(real)
    habits = schedule(rng)
    nights = []
    for i in range(NIGHTS):
        had = {h: i in days for h, days in habits.items()}
        g = lambda sd: rng.gauss(0, sd)
        bed = base["bed"] + g(14)
        latency = max(3.0, 10 + g(4))
        asleep = base["asleep"] + g(14)
        deep = base["deep"] + g(5)
        rem = base["rem"] + g(6)
        awake = max(0.0, base["awake"] + g(4))
        wakings = max(0, round(base["wakings"] + g(0.6)))
        rhr = base["rhr"] + g(0.8)
        hrv = base["hrv"] * (1 + g(0.06))
        temp = g(0.08)
        for habit, present in had.items():
            if not present:
                continue
            e = EFFECTS[habit]
            bed += e.get("bed", 0)
            latency += e.get("latency", 0)
            asleep += e.get("asleep", 0)
            deep += e.get("deep", 0)
            rem += e.get("rem", 0)
            awake += e.get("awake", 0)
            wakings += e.get("wakings", 0)
            rhr += e.get("rhr", 0)
            hrv *= 1 + e.get("hrv", 0)
            temp += e.get("temp", 0)
        deep, rem = max(15.0, deep), max(30.0, rem)
        segments, in_bed = hypnogram(latency, asleep, deep, rem, awake, wakings, rng)
        # Morning report: the person's own estimate (a little short, as poor sleepers often are).
        perceived = round((asleep - 15 + g(18)) / 15) * 15
        quality = max(1, min(5, round(3 + (asleep - base["asleep"]) / 30 - (1 if had["alcohol"] else 0) + g(0.5))))
        nights.append(
            {
                "offset": i - (NIGHTS - 1),
                "bedMin": round(bed, 1),
                "outMin": round(bed + in_bed, 1),
                "segments": segments,
                "asleepMin": round(sum(s[2] for s in segments if s[0] != "awake")),
                "deepMin": round(sum(s[2] for s in segments if s[0] == "deep")),
                "wakings": wakings,
                "awakeMin": round(sum(s[2] for s in segments[1:] if s[0] == "awake")),
                "restingHr": round(rhr, 1),
                "hrvMs": round(hrv, 1),
                "respiratoryRate": round(base["rr"] + g(0.3) + (0.4 if had["alcohol"] else 0), 1),
                "wristTempDeltaC": round(temp, 2),
                # About one morning in seven skipped, like a real journal.
                "self": None if rng.random() < 0.14 else {"totalSleepMin": perceived, "sleepQuality": quality},
                "behaviors": had,
            }
        )
    return nights


def strong_enough(nights):
    measure = {
        "asleep": lambda n: n["asleepMin"],
        "deep": lambda n: n["deepMin"],
        "rhr": lambda n: n["restingHr"],
    }
    for habit, outcomes in CHECKS.items():
        with_h = [n for n in nights if n["behaviors"][habit]]
        without = [n for n in nights if not n["behaviors"][habit]]
        for o in outcomes:
            t = welch([measure[o](n) for n in with_h], [measure[o](n) for n in without])
            if abs(t) < T_CHECK:
                return False
    return True


def use_story(name):
    """Switches the module settings to another story (see CAFFEINE_STORY)."""
    global PHASES, COUNTS, GOAL, CHECKS, OUT, FORCE_LAST_ALCOHOL
    if name != "caffeine":
        return
    PHASES = CAFFEINE_STORY["phases"]
    COUNTS = {h: sum(c[h] for _, c in PHASES) for h in PHASES[0][1]}
    GOAL = CAFFEINE_STORY["goal"]
    CHECKS = CAFFEINE_STORY["checks"]
    OUT = CAFFEINE_STORY["out"]
    FORCE_LAST_ALCOHOL = False


def main():
    import sys
    if "--story" in sys.argv:
        use_story(sys.argv[sys.argv.index("--story") + 1])
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(REAL, encoding="utf-8") as f:
        real = json.load(f)
    for seed in range(1, 5000):
        nights = simulate(real, seed)
        if strong_enough(nights):
            break
    else:
        raise SystemExit("no seed gave clear effects; loosen T_CHECK or raise the effects")

    real_source = real["meta"]["sources"]["pmdata"]
    demo = {
        "meta": {
            "simulated": True,
            "description": (
                "Simulated demo person. Typical values come from the real demo person "
                f"(PMData {real_source['participant']}, LifeSnaps); habits and their effects are "
                "simulated along the knowledge graph's edges (pipeline/simulate_demo_user.py)."
            ),
            "seed": seed,
            "goal": GOAL,
            "effects": EFFECTS,
            "nights": NIGHTS,
            "hrvMetric": "SDNN",
            "device": "Apple Watch",
            "basedOn": f"typical values of PMData participant {real_source['participant']}",
            # One (simulated) person, so every measure can be linked to every habit.
            "sources": {
                "simulated": {
                    "fields": ["sleep", "restingHr", "self", "behaviors", "hrvMs", "respiratoryRate", "wristTempDeltaC"],
                    "citation": "Simulated for the demo; typical values from PMData (Thambawita et al., 2020) and LifeSnaps (Yfantidou et al., 2022)",
                    "license": "CC BY 4.0",
                }
            },
        },
        "nights": nights,
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(demo, f, ensure_ascii=False, indent=1)
    counts = {h: sum(n["behaviors"][h] for n in nights) for h in COUNTS}
    print(f"seed {seed}: {counts} -> {os.path.relpath(OUT)}")


if __name__ == "__main__":
    main()
