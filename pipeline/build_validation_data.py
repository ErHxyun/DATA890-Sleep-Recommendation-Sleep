"""Turn the downloaded datasets into one shared format for the validation runner.

Every participant becomes a list of nights in the same shape as the app's demo nights
(pipeline/build_demo_user.py), dated instead of offset, so eval/validate.ts can run the
app's own code (rules, personal patterns) on them. Measures a dataset doesn't have are
left out (null), never filled in.

    python3 pipeline/build_validation_data.py [datasets_dir]

Reads datasets/<name>/ (see pipeline/download_datasets.sh) and writes
datasets/processed/<name>.json. Only the standard library is used.

Night fields (all optional except date):
    date            the morning the night ended (ISO)
    bedMin, outMin  minutes from that morning's midnight (negative = evening before)
    segments        [[stage, startMin, durationMin], ...] when the device gives a timeline
    asleepMin, deepMin, remMin, coreMin, awakeMin, wakings, latencyMin
    restingHr, hrvMs, respiratoryRate, wristTempDeltaC
    self            morning self-report {totalSleepMin, sleepQuality (1-5)}
    behaviors       the evening before: {alcohol, exercise, nap, lateCaffeine, screens} (bools)
    context         other day-before measures used for validation: {stress (1-5), napMin,
                    activeMin, steps}
"""

import csv
import json
import os
import sys
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import definitions  # noqa: E402  (habit definitions read from the app)

OSLO = ZoneInfo("Europe/Oslo")

STAGE_NAMES = {"wake": "awake", "light": "core", "deep": "deep", "rem": "rem"}
TEMP_BASELINE_NIGHTS = 14


def read_csv(path):
    if not os.path.exists(path):
        return []
    with open(path, newline="", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def parse_time(text):
    return datetime.fromisoformat(text.replace(" ", "T").split(".")[0].rstrip("Z"))


def number(value, zero_is_missing=True):
    try:
        x = float(value)
    except (TypeError, ValueError):
        return None
    if x != x:  # NaN
        return None
    return None if zero_is_missing and x == 0 else x


def clean(night):
    """Drop empty values so the JSON only holds what the dataset measured."""
    out = {}
    for key, value in night.items():
        if value is None or value == {} or value == []:
            continue
        if isinstance(value, dict):
            value = {k: v for k, v in value.items() if v is not None}
            if not value:
                continue
        out[key] = value
    return out


# ── Fitbit sleep log (PMData sleep.json; same shape as the Fitbit Web API) ──────────


def fitbit_sleep(sleep):
    start = parse_time(sleep["startTime"])
    end = parse_time(sleep["endTime"])
    midnight = datetime.combine(end.date(), datetime.min.time())
    night = {
        "bedMin": round((start - midnight).total_seconds() / 60, 1),
        "outMin": round((end - midnight).total_seconds() / 60, 1),
        "asleepMin": sleep.get("minutesAsleep"),
        "latencyMin": sleep.get("minutesToFallAsleep"),
    }
    if sleep.get("type") != "stages":
        return night  # "classic" nights only have asleep / restless / awake

    # "unknown" = the watch lost contact; left out of every stage total.
    long_form = [
        [STAGE_NAMES[item["level"]], (parse_time(item["dateTime"]) - start).total_seconds() / 60,
         item["seconds"] / 60]
        for item in sleep["levels"]["data"]
        if item["level"] in STAGE_NAMES
    ]
    minutes = {stage: 0.0 for stage in STAGE_NAMES.values()}
    for stage, _, length in long_form:
        minutes[stage] += length
    first_sleep = next((i for i, s in enumerate(long_form) if s[0] != "awake"), 0)
    wakes = [s for s in long_form[first_sleep:] if s[0] == "awake"]
    night.update(
        {
            "segments": [[s, round(a, 1), round(b, 1)] for s, a, b in long_form],
            "deepMin": round(minutes["deep"]),
            "remMin": round(minutes["rem"]),
            "coreMin": round(minutes["core"]),
            "wakings": len(wakes),
            "awakeMin": round(sum(length for _, _, length in wakes)),
        }
    )
    return night


# ── PMData ─────────────────────────────────────────────────────────────────────


def pmdata(root):
    base = os.path.join(root, "pmdata")
    # The archive may unpack into pmdata/ or pmdata/pmdata/.
    if not any(name.startswith("p0") or name.startswith("p1") for name in os.listdir(base)):
        nested = [d for d in os.listdir(base) if os.path.isdir(os.path.join(base, d))]
        base = os.path.join(base, nested[0])
    participants = []
    for pid in sorted(d for d in os.listdir(base) if d.startswith("p") and d[1:].isdigit()):
        folder = os.path.join(base, pid)

        def load_json(*parts):
            path = os.path.join(folder, *parts)
            if not os.path.exists(path):
                return []
            with open(path, encoding="utf-8") as f:
                return json.load(f)

        sleeps = load_json("fitbit", "sleep.json")
        main = {date.fromisoformat(s["dateOfSleep"]): s for s in sleeps if s.get("mainSleep")}
        # Naps: other sleep logs. A nap on day D affects the night that ends on D + 1.
        naps = {}
        for s in sleeps:
            if s.get("mainSleep"):
                continue
            day = parse_time(s["startTime"]).date()
            naps[day + timedelta(days=1)] = naps.get(day + timedelta(days=1), 0) + s.get(
                "minutesAsleep", 0
            )
        resting = {
            parse_time(r["dateTime"]).date(): number(r["value"].get("value"))
            for r in load_json("fitbit", "resting_heart_rate.json")
        }
        # Morning wellness report: about the night that just ended (sleep) and, for stress,
        # the day before it.
        wellness = {
            parse_time(row["effective_time_frame"]).date(): row
            for row in read_csv(os.path.join(folder, "pmsys", "wellness.csv"))
        }
        # Daily Google Forms log, filled in the evening: alcohol that day -> the next night.
        alcohol = {}
        for row in read_csv(os.path.join(folder, "googledocs", "reporting.csv")):
            try:
                day = datetime.strptime(row["date"], "%d/%m/%Y").date()
            except (KeyError, ValueError):
                continue
            alcohol[day + timedelta(days=1)] = row.get("alcohol_consumed", "").strip().lower() == "yes"
        # Training sessions (session RPE log). Times are UTC; sleep times are local (Norway).
        # "Exercised" and "late" follow the app's definitions (pipeline/definitions.py).
        workouts = []
        exercise = {}
        for row in read_csv(os.path.join(folder, "pmsys", "srpe.csv")):
            try:
                end = datetime.fromisoformat(row["end_date_time"].replace("Z", "+00:00")).astimezone(OSLO).replace(tzinfo=None)
            except (KeyError, ValueError):
                continue
            minutes = number(row.get("duration_min"), zero_is_missing=False) or 0
            workouts.append((end, minutes, definitions.is_light(row.get("activity_names"))))
            key = end.date() + timedelta(days=1)
            exercise[key] = exercise.get(key, 0) + minutes

        nights = []
        for day in sorted(main):
            report = wellness.get(day)
            habits_logged = day in alcohol
            night = fitbit_sleep(main[day])
            night.update(
                {
                    "date": day.isoformat(),
                    "restingHr": resting.get(day),
                    "self": (
                        {
                            "totalSleepMin": round(float(report["sleep_duration_h"]) * 60)
                            if number(report.get("sleep_duration_h"))
                            else None,
                            "sleepQuality": int(float(report["sleep_quality"]))
                            if number(report.get("sleep_quality"))
                            else None,
                        }
                        if report
                        else None
                    ),
                    # Habits only where the participant filled in that evening's log; exercise
                    # from the training log, which everyone kept, so it is known every night.
                    "behaviors": {
                        "alcohol": alcohol.get(day) if habits_logged else None,
                        **dict(zip(("exercise", "lateExercise"), definitions.exercise_for_night(workouts, parse_time(main[day]["startTime"])))),
                        "nap": naps.get(day, 0) > 0,
                    },
                    "context": {
                        # PMData stress: 1 (very stressed) ... 5 (relaxed); flipped so 5 = most.
                        "stress": 6 - int(float(report["stress"]))
                        if report and number(report.get("stress"))
                        else None,
                        "napMin": naps.get(day, 0),
                        "activeMin": exercise.get(day, 0),
                    },
                }
            )
            nights.append(clean(night))
        if nights:
            participants.append({"id": pid, "nights": nights})
    return {
        "dataset": "pmdata",
        "label": "PMData",
        "brand": "Fitbit",
        "device": "Fitbit Versa 2",
        "hrvMetric": None,
        "citation": "Thambawita et al., PMData: a sports logging dataset, ACM MMSys 2020",
        "participants": participants,
    }


# ── LifeSnaps ──────────────────────────────────────────────────────────────────


def truthy(value):
    n = number(value)
    return n is not None and n > 0


def lifesnaps(root):
    base = os.path.join(root, "lifesnaps")
    sleep_path = os.path.join(base, "sleep_by_user.json")
    if not os.path.exists(sleep_path):
        raise SystemExit(
            "lifesnaps: run pipeline/extract_lifesnaps_sleep.py first (sleep logs from the dump)"
        )
    with open(sleep_path, encoding="utf-8") as f:
        sleep_by_user = json.load(f)

    # Daily rows: nightly measures (HRV, breathing, skin temperature, resting HR) are for the
    # night that ended that day; activity and the SEMA mood check-ins are for the day itself,
    # so they belong to the night after it.
    daily = {}
    for row in read_csv(
        os.path.join(base, "rais_anonymized", "csv_rais_anonymized", "daily_fitbit_sema_df_unprocessed.csv")
    ):
        try:
            daily[(row["id"], date.fromisoformat(row["date"][:10]))] = row
        except ValueError:
            continue

    participants = []
    for uid in sorted(sleep_by_user):
        logs = sleep_by_user[uid]
        main = {}
        naps = {}
        for s in logs:
            try:
                day = date.fromisoformat(s["dateOfSleep"][:10])
            except (KeyError, ValueError):
                continue
            if s.get("mainSleep"):
                # Keep the longest main sleep if a night was logged twice.
                if day not in main or s.get("minutesAsleep", 0) > main[day].get("minutesAsleep", 0):
                    main[day] = s
            else:
                nap_day = parse_time(s["startTime"]).date() + timedelta(days=1)
                naps[nap_day] = naps.get(nap_day, 0) + s.get("minutesAsleep", 0)

        temps = {}
        nights = []
        for day in sorted(main):
            today = daily.get((uid, day), {})
            yesterday = daily.get((uid, day - timedelta(days=1)), {})
            night = fitbit_sleep(main[day])
            temp = number(today.get("nightly_temperature"))
            previous = [t for d, t in sorted(temps.items()) if d < day][-TEMP_BASELINE_NIGHTS:]
            if temp is not None:
                temps[day] = temp
            if yesterday.get("TENSE/ANXIOUS") is not None and truthy(yesterday.get("TENSE/ANXIOUS")):
                stress = 5
            elif truthy(yesterday.get("RESTED/RELAXED")):
                stress = 1
            else:
                stress = None
            very_active = number(yesterday.get("very_active_minutes"), zero_is_missing=False)
            night.update(
                {
                    "date": day.isoformat(),
                    "restingHr": number(today.get("resting_hr")),
                    "hrvMs": number(today.get("rmssd")),
                    "respiratoryRate": number(today.get("full_sleep_breathing_rate")),
                    "wristTempDeltaC": round(temp - sum(previous) / len(previous), 2)
                    if temp is not None and len(previous) >= 7
                    else None,
                    "behaviors": {
                        "exercise": very_active >= definitions.MIN_EXERCISE_MINUTES if very_active is not None else None,
                        "nap": naps.get(day, 0) > 0,
                    },
                    "context": {
                        "stress": stress,
                        "napMin": naps.get(day, 0),
                        "activeMin": very_active,
                        "steps": number(yesterday.get("steps")),
                    },
                }
            )
            nights.append(clean(night))
        if nights:
            participants.append({"id": uid, "nights": nights})
    return {
        "dataset": "lifesnaps",
        "label": "LifeSnaps",
        "brand": "Fitbit",
        "device": "Fitbit Sense",
        "hrvMetric": "RMSSD",
        "citation": "Yfantidou et al., LifeSnaps, Scientific Data 9:663 (2022)",
        "participants": participants,
    }


# ── Samsung Galaxy Active 2: HRV + sleep diaries ───────────────────────────────


def clock_minutes(text, evening_before):
    """'23:30:00' -> minutes from the wake day's midnight; evening times count as the day before."""
    h, m = (int(x) for x in text.split(":")[:2])
    minutes = h * 60 + m
    return minutes - 1440 if evening_before and h >= 12 else minutes


def samsung(root):
    base = os.path.join(root, "samsung-hrv-diary")
    # 5-minute slices from the watch: heart rate, HRV (RMSSD) and steps.
    slices = {}
    for row in read_csv(os.path.join(base, "sensor_hrv.csv")):
        try:
            start = datetime.fromtimestamp(int(row["ts_start"]) / 1000)
        except (KeyError, ValueError):
            continue
        slices.setdefault(row["deviceId"], []).append(
            (start, number(row.get("HR")), number(row.get("rmssd")), number(row.get("steps"), False) or 0)
        )
    for items in slices.values():
        items.sort(key=lambda s: s[0])

    # The diary's date is the morning the night ended (checked against the watch's heart rate).
    diary = {}
    for row in read_csv(os.path.join(base, "sleep_diary.csv")):
        diary.setdefault(row["userId"], []).append(row)

    traits = {}
    for row in read_csv(os.path.join(base, "survey.csv")):
        traits[row["deviceId"]] = {
            key: number(row.get(key), zero_is_missing=False)
            for key in ("MEQ", "GAD7_1", "PHQ9_1", "ISI_1", "coffee", "drinking", "regular", "exercise", "smoking", "age")
        }

    participants = []
    for uid in sorted(diary):
        user_slices = slices.get(uid, [])
        # Daily movement from the watch: minutes in brisk 5-minute slices (>= 500 steps) and steps.
        active = {}
        steps = {}
        for start, _, _, s in user_slices:
            day = start.date()
            steps[day] = steps.get(day, 0) + s
            if s >= 500:
                active[day] = active.get(day, 0) + 5
        nights = []
        for row in sorted(diary[uid], key=lambda r: r["date"]):
            try:
                day = date.fromisoformat(row["date"])
                bed = clock_minutes(row["go2bed"], True)
                asleep_at = clock_minutes(row["asleep"], True)
                out = clock_minutes(row["wakeup"], False)
            except (KeyError, ValueError):
                continue
            midnight = datetime.combine(day, datetime.min.time())
            window = [
                s for s in user_slices
                if midnight + timedelta(minutes=asleep_at) <= s[0] < midnight + timedelta(minutes=out)
            ]
            hrv = [s[2] for s in window if s[2] is not None]
            hr = [s[1] for s in window if s[1] is not None]
            before = day - timedelta(days=1)
            has_watch_day = before in steps
            night = {
                "date": day.isoformat(),
                "bedMin": bed,
                "outMin": out,
                # Diary values are in hours.
                "asleepMin": round(number(row.get("sleep_duration")) * 60) if number(row.get("sleep_duration")) else None,
                "latencyMin": round(float(row["sleep_latency"]) * 60) if number(row.get("sleep_latency"), False) is not None else None,
                # WASO is in minutes (unlike the other durations); wakeup@night is 0/1 (woke or not).
                "awakeMin": min(float(row["waso"]), out - bed) if number(row.get("waso"), False) is not None else None,
                "wakings": int(float(row["wakeup@night"])) if number(row.get("wakeup@night"), False) is not None else None,
                # Overnight HRV and the lowest 5-minute heart rate while asleep (needs 1 h of data).
                "hrvMs": round(sum(hrv) / len(hrv), 1) if len(hrv) >= 12 else None,
                "restingHr": round(min(hr), 1) if len(hr) >= 12 else None,
                # The watch mostly recorded at night (step counts are ~0), so daytime activity
                # isn't known; habits come only from the intake survey (traits).
            }
            nights.append(clean(night))
        if nights:
            participants.append({"id": uid, "nights": nights, "traits": traits.get(uid, {})})
    return {
        "dataset": "samsung",
        "label": "Samsung HRV + diary",
        "brand": "Samsung",
        "device": "Galaxy Active 2",
        "hrvMetric": "RMSSD",
        "sleepSource": "diary",
        "citation": "In-situ wearable-based dataset of continuous heart rate variability monitoring accompanied by sleep diaries, Scientific Data (2025), figshare 10.6084/m9.figshare.28509740",
        "participants": participants,
    }


# ── Apple Watch: BIDSleep ──────────────────────────────────────────────────────

# 30-second epochs: 0 wake, 1 N1, 2 N2, 3 N3, 4 REM, 5 unknown -> the app's (Apple) stages.
BIDSLEEP_STAGES = {0: "awake", 1: "core", 2: "core", 3: "deep", 4: "rem"}
EPOCH_MIN = 0.5


def bidsleep(root):
    try:
        import scipy.io as sio  # only this dataset needs it (labels are MATLAB files)
        from zoneinfo import ZoneInfo
    except ImportError:
        raise SystemExit("bidsleep: run with pipeline/.venv/bin/python (needs scipy)")
    eastern = ZoneInfo("America/New_York")
    base = os.path.join(root, "apple-bidsleep")
    participants = []
    for subject in sorted(d for d in os.listdir(base) if d.startswith("Bidslab")):
        nights = []
        for night_dir in sorted(os.listdir(os.path.join(base, subject)), key=lambda x: int(x) if x.isdigit() else 0):
            folder = os.path.join(base, subject, night_dir)
            labels_path = os.path.join(folder, "labels.mat")
            if not os.path.exists(labels_path):
                continue
            m = sio.loadmat(labels_path)
            stages = [int(x) for x in (m.get("expert_label") if m.get("expert_label") is not None and m["expert_label"].size else m["dreem_label"]).ravel()]
            # recStart is US Eastern clock time; the night is described in that local time.
            start = datetime.fromisoformat(str(m["recStart"].ravel()[0])).replace(tzinfo=eastern)
            end = start + timedelta(minutes=len(stages) * EPOCH_MIN)
            asleep_idx = [i for i, s in enumerate(stages) if s in (1, 2, 3, 4)]
            if len(asleep_idx) * EPOCH_MIN < 120:
                continue  # less than 2 h scored as sleep: a failed recording
            first, last = asleep_idx[0], asleep_idx[-1]

            # Stage timeline (unknown epochs left out) and wake runs after sleep onset.
            segments = []
            for i, s in enumerate(stages):
                if s not in BIDSLEEP_STAGES:
                    continue
                stage = BIDSLEEP_STAGES[s]
                t = i * EPOCH_MIN
                if segments and segments[-1][0] == stage and abs(segments[-1][1] + segments[-1][2] - t) < 1e-6:
                    segments[-1][2] += EPOCH_MIN
                else:
                    segments.append([stage, t, EPOCH_MIN])
            wake_runs = []
            run = 0
            for s in stages[first : last + 1]:
                if s == 0:
                    run += 1
                elif run:
                    wake_runs.append(run)
                    run = 0
            count = lambda *codes: sum(1 for s in stages if s in codes) * EPOCH_MIN

            # Resting heart rate: lowest 5-minute mean of the watch's heart rate while asleep.
            hr = []
            hr_path = os.path.join(folder, "hr.csv")
            if os.path.exists(hr_path):
                with open(hr_path, newline="") as f:
                    for row in csv.reader(f):
                        try:
                            t, bpm = float(row[0]), float(row[1])
                        except (IndexError, ValueError):
                            continue
                        k = int((t - start.timestamp()) // 30)
                        if 0 <= k < len(stages) and stages[k] in (1, 2, 3, 4):
                            hr.append((t, bpm))
            resting = None
            if len(hr) >= 360:  # ~30 min of samples at 0.2 Hz
                window = []
                means = []
                for t, bpm in hr:
                    window.append((t, bpm))
                    while window and t - window[0][0] > 300:
                        window.pop(0)
                    if len(window) >= 30:
                        means.append(sum(b for _, b in window) / len(window))
                resting = round(min(means), 1) if means else None

            wake_day = end.date()
            midnight = datetime.combine(wake_day, datetime.min.time(), tzinfo=eastern)
            nights.append(
                clean(
                    {
                        "date": wake_day.isoformat(),
                        "bedMin": round((start - midnight).total_seconds() / 60, 1),
                        "outMin": round((end - midnight).total_seconds() / 60, 1),
                        "segments": [[s, round(a, 1), round(b, 1)] for s, a, b in segments],
                        "asleepMin": round(count(1, 2, 3, 4)),
                        "deepMin": round(count(3)),
                        "remMin": round(count(4)),
                        "coreMin": round(count(1, 2)),
                        "awakeMin": round(sum(wake_runs) * EPOCH_MIN),
                        # Awakenings of 3 minutes or more, like Fitbit's long-form wakes.
                        "wakings": sum(1 for r in wake_runs if r * EPOCH_MIN >= 3),
                        "latencyMin": round(first * EPOCH_MIN),
                        "restingHr": resting,
                    }
                )
            )
        # Two recordings ending on the same morning: keep the longer one.
        by_day = {}
        for n in nights:
            if n["date"] not in by_day or n["asleepMin"] > by_day[n["date"]]["asleepMin"]:
                by_day[n["date"]] = n
        if by_day:
            participants.append({"id": subject, "nights": [by_day[d] for d in sorted(by_day)]})
    return {
        "dataset": "bidsleep",
        "label": "BIDSleep",
        "brand": "Apple",
        "device": "Apple Watch",
        "hrvMetric": None,
        "sleepSource": "eeg",
        "citation": "BIDSleep: A Multi-Night Instantaneous Heart Rate and Accelerometry Dataset with EEG Sleep Stage Labels v1.0.1, PhysioNet",
        "participants": participants,
    }


# ── Main ───────────────────────────────────────────────────────────────────────

BUILDERS = {"pmdata": pmdata, "lifesnaps": lifesnaps, "samsung": samsung, "bidsleep": bidsleep}
DIRS = {"samsung": "samsung-hrv-diary", "bidsleep": "apple-bidsleep"}


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    root = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, "..", "datasets")
    out_dir = os.path.join(root, "processed")
    os.makedirs(out_dir, exist_ok=True)
    for name, build in BUILDERS.items():
        if not os.path.exists(os.path.join(root, DIRS.get(name, name), ".complete")):
            print(f"{name}: not downloaded, skipped")
            continue
        data = build(root)
        nights = sum(len(p["nights"]) for p in data["participants"])
        with open(os.path.join(out_dir, f"{name}.json"), "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
        print(f"{name}: {len(data['participants'])} participants, {nights} nights")


if __name__ == "__main__":
    main()
