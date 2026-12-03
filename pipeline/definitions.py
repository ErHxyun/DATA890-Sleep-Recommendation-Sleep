"""Habit definitions for the Python pipeline, read from the app's own source of truth
(src/data/habit-definitions.ts), so the validation data and the app can't drift apart.
"""

import os
import re

_SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "data", "habit-definitions.ts")
with open(_SRC, encoding="utf-8") as _f:
    _TEXT = _f.read()


def _number(name):
    match = re.search(rf"export const {name} = ([\d.]+);", _TEXT)
    if not match:
        raise SystemExit(f"{name} not found in src/data/habit-definitions.ts")
    return float(match.group(1))


MIN_EXERCISE_MINUTES = _number("MIN_EXERCISE_MINUTES")
LATE_EXERCISE_HOURS = _number("LATE_EXERCISE_HOURS")
SHORT_NAP_MINUTES = _number("SHORT_NAP_MINUTES")
DAY_WINDOW_HOURS = float(re.search(r"const DAY_WINDOW_HOURS = ([\d.]+);", _TEXT).group(1))
LIGHT_WORKOUT_NAMES = set(
    re.findall(r"'(\w+)'", re.search(r"LIGHT_WORKOUT_NAMES = new Set\(\[(.*?)\]\)", _TEXT, re.S).group(1))
)

# Activity words in other datasets' logs that mean a light session (PMData srpe activity_names).
_LIGHT_WORDS = {"walk", "walking", "yoga", "stretch", "stretching", "pilates", "taichi", "golf", "fishing", "bowling", "mobility"}


def is_light(activity_text):
    words = set(re.findall(r"[a-z]+", (activity_text or "").lower()))
    return bool(words & (_LIGHT_WORDS | {n.lower() for n in LIGHT_WORKOUT_NAMES}))


def exercise_for_night(workouts, bedtime):
    """workouts: [(end datetime, minutes, light bool)] -> (exercise, late) for the night at bedtime.
    Same rule as exerciseFromWorkouts in habit-definitions.ts."""
    day = [
        w for w in workouts
        if w[0] <= bedtime and (bedtime - w[0]).total_seconds() < DAY_WINDOW_HOURS * 3600 and w[1] >= MIN_EXERCISE_MINUTES
    ]
    late = any(not w[2] and (bedtime - w[0]).total_seconds() <= LATE_EXERCISE_HOURS * 3600 for w in day)
    return bool(day), late
