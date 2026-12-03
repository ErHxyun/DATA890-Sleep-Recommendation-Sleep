"""Exploratory figures from the real data, sized for slides (16:9, 2000 x 1125 px).

    pipeline/.venv/bin/python pipeline/eda_figures.py

Public datasets (datasets/processed/*.json) -> eval/figures/ (shareable).
Your own Apple Watch export (datasets/processed/own-apple-health.json, if present)
-> datasets/own/figures/ (stays on this computer; datasets/ is git-ignored).

Colors: the dataviz reference categorical order (validated: adjacent CVD dE >= 11.8 on white);
the three lighter hues sit below 3:1 on white, so every chart has a legend or direct labels.
"""

import json
import os
from datetime import date

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import matplotlib.ticker  # noqa: E402
import numpy as np  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
PROCESSED = os.path.join(ROOT, "datasets", "processed")
PUBLIC_OUT = os.path.join(ROOT, "eval", "figures")
OWN_OUT = os.path.join(ROOT, "datasets", "own", "figures")

BLUE, ORANGE, AQUA, YELLOW = "#257de0", "#f47230", "#00b894", "#f2a600"
GRAY = "#9c9c9c"
TEXT, TEXT2, GRID = "#191919", "#666666", "#e6e6e6"
STAGES = [("deep", "Deep", BLUE), ("core", "Core (light)", ORANGE), ("rem", "REM", AQUA), ("awake", "Awake", YELLOW)]

plt.rcParams.update(
    {
        "figure.figsize": (13.33, 7.5),
        "figure.dpi": 150,
        "font.size": 13,
        "axes.edgecolor": GRID,
        "axes.labelcolor": TEXT2,
        "axes.titlesize": 15,
        "axes.titleweight": "bold",
        "axes.titlecolor": TEXT,
        "axes.titlelocation": "left",
        "xtick.color": TEXT2,
        "ytick.color": TEXT2,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "axes.grid": True,
        "axes.grid.axis": "y",
        "grid.color": GRID,
        "grid.linewidth": 1,
        "legend.frameon": False,
        "legend.labelcolor": TEXT,
        "savefig.facecolor": "white",
    }
)


def load(name):
    path = os.path.join(PROCESSED, f"{name}.json")
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def header(fig, title, subtitle):
    fig.text(0.04, 0.95, title, fontsize=22, fontweight="bold", color=TEXT, va="top")
    fig.text(0.04, 0.895, subtitle, fontsize=13, color=TEXT2, va="top")


def save(fig, folder, name):
    os.makedirs(folder, exist_ok=True)
    fig.savefig(os.path.join(folder, name), bbox_inches="tight", pad_inches=0.3)
    plt.close(fig)
    print("  ", os.path.relpath(os.path.join(folder, name), ROOT))


def clock(minutes):
    m = int(round(minutes)) % 1440
    h, mm = divmod(m, 60)
    suffix = "AM" if h < 12 else "PM"
    return f"{(h % 12) or 12}:{mm:02d} {suffix}"


def hm(minutes):
    return f"{int(minutes // 60)}h {int(round(minutes % 60)):02d}m"


def perm_p(a, b, reps=10000, seed=890):
    rng = np.random.default_rng(seed)
    a, b = np.asarray(a, float), np.asarray(b, float)
    obs = abs(a.mean() - b.mean())
    pool = np.concatenate([a, b])
    hits = 0
    for _ in range(reps):
        rng.shuffle(pool)
        if abs(pool[: len(a)].mean() - pool[len(a) :].mean()) >= obs - 1e-12:
            hits += 1
    return (hits + 1) / (reps + 1)


def spearman(x, y, reps=10000, seed=890):
    rx = np.argsort(np.argsort(x)).astype(float)
    ry = np.argsort(np.argsort(y)).astype(float)
    rho = np.corrcoef(rx, ry)[0, 1]
    rng = np.random.default_rng(seed)
    hits = sum(abs(np.corrcoef(rx, rng.permutation(ry))[0, 1]) >= abs(rho) - 1e-12 for _ in range(reps))
    return rho, (hits + 1) / (reps + 1)


def fmt_p(p):
    return "p < 0.001" if p < 0.001 else f"p = {p:.3f}"


def short_date(iso):
    d = date.fromisoformat(iso)
    return d.strftime("%b %-d")


# ── Your Apple Watch ───────────────────────────────────────────────────────────


def own_figures(own):
    nights = own["participants"][0]["nights"]
    if not nights:
        return
    labels = [short_date(n["date"]) for n in nights]
    x = np.arange(len(nights))
    workout = [bool(n.get("behaviors", {}).get("exercise")) for n in nights]

    def stage(n, s):
        return sum(seg[2] for seg in n.get("segments", []) if seg[0] == s)

    # 1. Nightly sleep composition.
    fig, ax = plt.subplots()
    fig.subplots_adjust(top=0.8)
    asleep = np.array([n["asleepMin"] / 60 for n in nights])
    header(fig, "Your nights, stage by stage", f"Apple Watch, {len(nights)} nights ({labels[0]} – {labels[-1]}), on average {hm(asleep.mean() * 60)} asleep. Bars stack the stages, then time awake after falling asleep.")
    bottom = np.zeros(len(nights))
    for key, name, color in STAGES:
        h = np.array([stage(n, key) / 60 for n in nights])
        ax.bar(x, h, bottom=bottom, color=color, width=0.72, edgecolor="white", linewidth=1.5, label=name)
        bottom += h
    ax.axhline(7, color=TEXT2, linestyle=(0, (4, 4)), linewidth=1.2)
    ax.text(1.005, 7, "7 h", color=TEXT2, ha="left", va="center", fontsize=12, transform=ax.get_yaxis_transform())
    for i in np.where(workout)[0]:
        ax.plot(i, bottom[i] + 0.25, marker="^", color=TEXT, markersize=8)
    ax.plot([], [], marker="^", color=TEXT, linestyle="none", label="Workout the day before")
    ax.set_xticks(x, labels, rotation=0, fontsize=11)
    ax.set_ylabel("Hours")
    ax.set_ylim(0, max(bottom) + 1)
    handles, names = ax.get_legend_handles_labels()
    order = [names.index(k) for k in ("Deep", "Core (light)", "REM", "Awake", "Workout the day before")]
    ax.legend([handles[i] for i in order], [names[i] for i in order], loc="upper left", ncol=5, bbox_to_anchor=(0, 1.08))
    save(fig, OWN_OUT, "01-nightly-stages.png")

    # 2. When you sleep.
    fig, ax = plt.subplots()
    fig.subplots_adjust(top=0.8)
    beds = np.array([n["bedMin"] for n in nights])
    outs = np.array([n["outMin"] for n in nights])
    header(fig, "When you sleep", f"In bed from {clock(np.median(beds))} to {clock(np.median(outs))} on a typical night (medians). Each bar is one night.")
    y = np.arange(len(nights))[::-1]
    ax.barh(y, outs - beds, left=beds, height=0.6, color=BLUE)
    for i, (b, o) in enumerate(zip(beds, outs)):
        pass
    ax.axvline(np.median(beds), color=TEXT2, linestyle=(0, (4, 4)), linewidth=1)
    ax.axvline(np.median(outs), color=TEXT2, linestyle=(0, (4, 4)), linewidth=1)
    ticks = np.arange(-120, 781, 120)
    ax.set_xticks(ticks, [clock(t) for t in ticks])
    ax.set_xlim(-180, 800)
    ax.set_yticks(y, labels, fontsize=11)
    ax.grid(axis="x", color=GRID)
    ax.grid(axis="y", visible=False)
    save(fig, OWN_OUT, "02-sleep-timing.png")

    # 3. The night after a workout.
    measures = [
        ("Total sleep", lambda n: n["asleepMin"] / 60, "h", lambda d: f"{d * 60:+.0f} min"),
        ("Deep sleep", lambda n: n.get("deepMin"), "min", lambda d: f"{d:+.0f} min"),
        ("Resting heart rate", lambda n: n.get("restingHr"), "bpm", lambda d: f"{d:+.1f} bpm"),
        ("HRV (SDNN)", lambda n: n.get("hrvMs"), "ms", lambda d: f"{d:+.1f} ms"),
    ]
    fig, axes = plt.subplots(1, 4)
    fig.subplots_adjust(top=0.72, wspace=0.5)
    n_w = sum(workout)
    header(fig, "The night after a workout vs. other nights", f"Your real workouts ({n_w} nights after one, {len(nights) - n_w} without). Dots are nights, bars are averages. Permutation test; a few nights, so read as early signs.")
    rng = np.random.default_rng(1)
    for ax, (name, pick, unit, fmt) in zip(axes, measures):
        a = [pick(n) for n, w in zip(nights, workout) if w and pick(n) is not None]
        b = [pick(n) for n, w in zip(nights, workout) if not w and pick(n) is not None]
        for pos, vals, color in ((0, a, BLUE), (1, b, GRAY)):
            ax.scatter(pos + rng.uniform(-0.12, 0.12, len(vals)), vals, s=64, color=color, edgecolor="white", linewidth=1.5, zorder=3)
            if vals:
                ax.hlines(np.mean(vals), pos - 0.28, pos + 0.28, color=TEXT, linewidth=2.5, zorder=4)
        ax.set_xticks([0, 1], ["After\nworkout", "Other\nnights"])
        ax.set_xlim(-0.6, 1.6)
        ax.set_title(name, fontsize=14, pad=34)
        ax.set_ylabel(unit)
        if len(a) >= 2 and len(b) >= 2:
            ax.text(0.0, 1.03, f"{fmt(np.mean(a) - np.mean(b))} · {fmt_p(perm_p(a, b))}", transform=ax.transAxes, ha="left", va="bottom", color=TEXT2, fontsize=12)
    save(fig, OWN_OUT, "03-night-after-workout.png")

    # 4. Heart rate and HRV night by night (two panels, one scale each).
    fig, axes = plt.subplots(2, 1, sharex=True)
    fig.subplots_adjust(top=0.8, hspace=0.35)
    header(fig, "Your heart overnight", "Resting heart rate and HRV per night. Filled dots: nights after a workout.")
    for ax, key, name in ((axes[0], "restingHr", "Resting heart rate (bpm)"), (axes[1], "hrvMs", "HRV, SDNN (ms)")):
        vals = np.array([n.get(key, np.nan) if n.get(key) is not None else np.nan for n in nights], float)
        ax.plot(x, vals, color=BLUE, linewidth=2)
        ax.scatter(x[np.array(workout)], vals[np.array(workout)], s=70, color=BLUE, edgecolor=BLUE, linewidth=2, zorder=3, label="After a workout")
        ax.scatter(x[~np.array(workout)], vals[~np.array(workout)], s=70, color="white", edgecolor=BLUE, linewidth=2, zorder=3, label="Other nights")
        ax.set_title(name, fontsize=14)
    axes[0].legend(loc="upper right", ncol=2)
    axes[1].set_xticks(x, labels, fontsize=11)
    save(fig, OWN_OUT, "04-heart-overnight.png")


# ── Public datasets ────────────────────────────────────────────────────────────


def public_figures(sets):
    sets = [s for s in sets if s]
    if not sets:
        return
    # 1. What the data covers.
    fig, ax = plt.subplots()
    fig.subplots_adjust(top=0.8, left=0.28)
    header(fig, "Real data from three watch brands", "Nights of sleep per public dataset; people in brackets.")
    names = [f"{s['label']}\n{s['brand']} · {s['device']}" for s in sets]
    nights = [sum(len(p["nights"]) for p in s["participants"]) for s in sets]
    y = np.arange(len(sets))[::-1]
    ax.barh(y, nights, color=BLUE, height=0.55)
    for yi, n, s in zip(y, nights, sets):
        ax.text(n + 40, yi, f"{n:,} nights ({len(s['participants'])} people)", va="center", color=TEXT, fontsize=13)
    ax.set_yticks(y, names)
    ax.set_xlim(0, max(nights) * 1.35)
    ax.grid(axis="x", color=GRID)
    ax.grid(axis="y", visible=False)
    ax.set_xlabel("Nights")
    save(fig, PUBLIC_OUT, "01-datasets.png")

    # 2. Sleep differs more between people than the averages suggest.
    fig, ax = plt.subplots()
    fig.subplots_adjust(top=0.8)
    header(fig, "Everyone sleeps differently", "Each dot is one person's average total sleep; the line is the median person. People with at least 7 nights.")
    rng = np.random.default_rng(2)
    for i, s in enumerate(sets):
        means = [np.mean([n["asleepMin"] for n in p["nights"] if "asleepMin" in n]) / 60 for p in s["participants"] if len(p["nights"]) >= 7]
        ax.scatter(i + rng.uniform(-0.18, 0.18, len(means)), means, s=46, color=BLUE, alpha=0.75, edgecolor="white", linewidth=1)
        ax.hlines(np.median(means), i - 0.3, i + 0.3, color=TEXT, linewidth=2.5)
        ax.text(i + 0.33, np.median(means), hm(np.median(means) * 60), va="center", color=TEXT, fontsize=12)
    ax.axhline(7, color=TEXT2, linestyle=(0, (4, 4)), linewidth=1)
    source = {"diary": ", sleep diary", "eeg": ", EEG-scored"}
    ax.set_xticks(range(len(sets)), [f"{s['label']}\n({s['brand']}{source.get(s.get('sleepSource'), '')})" for s in sets])
    ax.set_ylabel("Average total sleep (hours)")
    save(fig, PUBLIC_OUT, "02-sleep-by-person.png")

    # 3. Night-to-night swings within a person.
    fig, ax = plt.subplots()
    fig.subplots_adjust(top=0.8)
    sds = [np.std([n["asleepMin"] for n in p["nights"] if "asleepMin" in n]) for s in sets if s["dataset"] in ("lifesnaps", "pmdata", "samsung") for p in s["participants"] if len(p["nights"]) >= 14]
    header(fig, "One person's sleep swings a lot from night to night", f"Standard deviation of each person's total sleep (people with 14+ nights; median {np.median(sds):.0f} min). This is why patterns need a few weeks of data.")
    ax.hist(sds, bins=np.arange(0, 181, 10), color=BLUE, edgecolor="white", linewidth=2)
    ax.axvline(np.median(sds), color=TEXT, linewidth=2)
    ax.yaxis.set_major_locator(matplotlib.ticker.MaxNLocator(integer=True))
    ax.text(0.98, 0.95, f"Median person: ±{np.median(sds):.0f} min\nfrom one night to the next", transform=ax.transAxes, ha="right", va="top", color=TEXT, fontsize=14)
    ax.set_xlabel("Night-to-night spread of total sleep (minutes, SD)")
    ax.set_ylabel("People")
    save(fig, PUBLIC_OUT, "03-night-to-night.png")

    pm = next((s for s in sets if s["dataset"] == "pmdata"), None)
    if pm:
        # 4. The night after drinking (PMData, real alcohol logs).
        def slope(title, subtitle, pick_group, pick_value, unit, expected_lower, name, fmt=lambda v: f"{v:.0f}"):
            pairs = []
            for p in pm["participants"]:
                w = [pick_value(n) for n in p["nights"] if pick_group(n) is True and pick_value(n) is not None]
                wo = [pick_value(n) for n in p["nights"] if pick_group(n) is False and pick_value(n) is not None]
                if len(w) >= 3 and len(wo) >= 3:
                    pairs.append((np.mean(wo), np.mean(w)))
            if not pairs:
                return
            agree = sum((b < a) == expected_lower for a, b in pairs)
            fig, ax = plt.subplots(figsize=(9, 7.5))
            fig.subplots_adjust(top=0.78)
            header(fig, title, subtitle.format(agree=agree, n=len(pairs)))
            for a, b in pairs:
                good = (b < a) == expected_lower
                ax.plot([0, 1], [a, b], color=BLUE if good else GRAY, linewidth=2.2, marker="o", markersize=8, markeredgecolor="white", zorder=3 if good else 2)
            ax.plot([], [], color=BLUE, linewidth=2.2, label="Changed as the knowledge graph expects")
            ax.plot([], [], color=GRAY, linewidth=2.2, label="Changed the other way")
            ax.legend(loc="lower center", bbox_to_anchor=(0.5, -0.24), ncol=1)
            ax.set_xticks([0, 1], name)
            ax.set_xlim(-0.3, 1.3)
            ax.set_ylabel(unit)
            save(fig, PUBLIC_OUT, f"{'04' if 'drink' in title else '05'}-{'alcohol' if 'drink' in title else 'stress'}-per-person.png")

        slope(
            "REM sleep after drinking",
            "PMData, real evening alcohol logs. Each line is one person: average REM on nights\nwithout alcohol vs. after alcohol. {agree} of {n} people had less REM after drinking.",
            lambda n: n.get("behaviors", {}).get("alcohol"),
            lambda n: n.get("remMin"),
            "REM sleep (minutes)",
            True,
            ["No alcohol", "After alcohol"],
        )

        def eff(n):
            if all(k in n for k in ("asleepMin", "bedMin", "outMin")) and n["outMin"] > n["bedMin"]:
                return 100 * n["asleepMin"] / (n["outMin"] - n["bedMin"])
            return None

        slope(
            "Sleep efficiency after a stressful day",
            "PMData, real daily stress ratings. Each line is one person: calm days vs. stressed days.\n{agree} of {n} people slept less efficiently after a stressful day.",
            lambda n: None if n.get("context", {}).get("stress") is None else (True if n["context"]["stress"] >= 4 else False if n["context"]["stress"] <= 2 else None),
            eff,
            "Sleep efficiency (% of time in bed asleep)",
            True,
            ["Calm day", "Stressed day"],
        )

    sam = next((s for s in sets if s["dataset"] == "samsung"), None)
    if sam:
        # 6-7. Between people (Samsung intake survey).
        def scatter(name, title, trait, value, xlabel, ylabel, yfmt=None):
            pts = []
            for p in sam["participants"]:
                t = (p.get("traits") or {}).get(trait)
                v = value(p["nights"])
                if t is not None and v is not None:
                    pts.append((t, v))
            if len(pts) < 10:
                return
            xs, ys = np.array(pts).T
            rho, p = spearman(xs, ys)
            fig, ax = plt.subplots()
            fig.subplots_adjust(top=0.8)
            header(fig, title, f"Samsung Galaxy Active 2 study, {len(pts)} people. Spearman ρ = {rho:.2f}, {fmt_p(p)} (permutation).")
            jitter = np.random.default_rng(3).uniform(-0.15, 0.15, len(xs)) if len(set(xs)) < 8 else 0
            ax.scatter(xs + jitter, ys, s=70, color=BLUE, edgecolor="white", linewidth=1.5, zorder=3)
            k, c = np.polyfit(xs, ys, 1)
            line = np.linspace(xs.min(), xs.max(), 50)
            ax.plot(line, k * line + c, color=TEXT2, linewidth=1.6, linestyle=(0, (5, 4)))
            ax.set_xlabel(xlabel)
            ax.set_ylabel(ylabel)
            ax.grid(axis="x", color=GRID)
            if yfmt:
                lo, hi = ys.min(), ys.max()
                ticks = np.arange(np.floor(lo / 60) * 60, np.ceil(hi / 60) * 60 + 1, 60)
                ax.set_yticks(ticks, [yfmt(t) for t in ticks])
            save(fig, PUBLIC_OUT, name)

        def median_bed(nights):
            b = [n["bedMin"] for n in nights if "bedMin" in n]
            return float(np.median(b)) if len(b) >= 7 else None

        def mean_eff(nights):
            e = [100 * n["asleepMin"] / (n["outMin"] - n["bedMin"]) for n in nights if all(k in n for k in ("asleepMin", "bedMin", "outMin")) and n["outMin"] > n["bedMin"]]
            return float(np.mean(e)) if len(e) >= 7 else None

        scatter(
            "06-chronotype-bedtime.png",
            "Morning types go to bed earlier",
            "MEQ",
            median_bed,
            "Morningness–eveningness score (MEQ; higher = more of a morning person)",
            "Usual bedtime (median)",
            yfmt=clock,
        )
        scatter(
            "07-insomnia-efficiency.png",
            "More insomnia symptoms, less efficient sleep",
            "ISI_1",
            mean_eff,
            "Insomnia Severity Index at intake (0–28)",
            "Average sleep efficiency (%)",
        )
        scatter(
            "08-anxiety-latency.png",
            "More anxious people take longer to fall asleep",
            "GAD7_1",
            lambda nights: float(np.mean([n["latencyMin"] for n in nights if "latencyMin" in n])) if sum("latencyMin" in n for n in nights) >= 7 else None,
            "Anxiety score at intake (GAD-7, 0–21)",
            "Average time to fall asleep (minutes)",
        )


def main():
    print("Public datasets ->", os.path.relpath(PUBLIC_OUT, ROOT))
    public_figures([load(n) for n in ("lifesnaps", "pmdata", "samsung", "bidsleep")])
    own = load("own-apple-health")
    if own:
        print("Your Apple Watch ->", os.path.relpath(OWN_OUT, ROOT))
        own_figures(own)


if __name__ == "__main__":
    main()
