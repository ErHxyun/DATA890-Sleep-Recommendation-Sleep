/**
 * In-app rule engine (first version). Every recommendation in
 * knowledge-graph/recommendations.csv is evaluated against the user's nights and today's
 * check-ins, and each one reports whether it fired and why. The "why" is always computed
 * from the data, never written in. Thresholds are placeholders pending clinical review.
 *
 * Each recommendation's action is step 1 of its topic in the clinical tips list
 * (knowledge-graph/tips.csv); the card shows the full list of steps and doctor flags.
 */

import type { NightRecord } from './history';
import { behaviorPatterns, MIN_EFFECT, OUTCOMES } from './insights';
import type { Answer } from './journal-questions';
import { clockMinutes, formatClock, formatDuration } from './sleep-math';
import { tipById, type Tip } from './tips';
import type { Evidence, Recommendation } from './types';

/** fired: the data supports it; notNeeded: data says no; needsData: nothing to judge by yet. */
export type RuleStatus = 'fired' | 'notNeeded' | 'needsData';

export type RuleEvaluation = {
  id: string;
  /** Short name of the rule, as in the knowledge-graph table. */
  name: string;
  status: RuleStatus;
  /** Why it fired or not, in the user's own numbers where possible. */
  reason: string;
  level: 'coach' | 'clinician';
  recommendation?: Recommendation;
};

export type CheckInAnswers = {
  morning?: Record<string, Answer>;
  evening?: Record<string, Answer>;
};

/** Bedtime spread (SD, minutes) above which a schedule counts as irregular. */
const IRREGULAR_SD_MINUTES = 45;
/** Largest night-to-night bedtime move that still counts as gradual. */
const MAX_SHIFT_MINUTES = 60;
const MAX_NAP_MINUTES = 20;
const RECENT_NIGHTS = 7;
/** Tips: about 2 regular cups of coffee a day is the first limit. */
const MAX_CAFFEINE_DRINKS = 2;
/** Tips: stop caffeine at least 6–8 hours before bed; the cut-off uses the 8-hour end. */
const CAFFEINE_CUTOFF_HOURS = 8;
/** Tips: regular moderate exercise on 3–6 days a week. */
const MIN_EXERCISE_DAYS = 3;

const minutesFromMidnight = (night: NightRecord) => clockMinutes(night.watch.bedtime, night.date);

function sd(values: number[]) {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Clock label for minutes from midnight (negative = the evening before), e.g. -540 -> 3:00 PM. */
function clockLabel(minutes: number) {
  const date = new Date();
  const normalized = ((Math.round(minutes) % 1440) + 1440) % 1440;
  date.setHours(0, normalized, 0, 0);
  return formatClock(date);
}

const picked = (answers: Record<string, Answer> | undefined, id: string) =>
  Array.isArray(answers?.[id]) ? (answers[id] as string[]) : [];

function recommendation(
  fields: Omit<Recommendation, 'clinicalReview' | 'evidence'> & { evidence?: Evidence[] },
): Recommendation {
  return { evidence: [], clinicalReview: 'pending', ...fields };
}

const REGULARITY_EVIDENCE: Evidence[] = [
  {
    citation: 'Phillips et al., 2017, Scientific Reports',
    finding:
      'Students with irregular sleep and wake times had a later body clock than regular sleepers, even when they slept a similar amount.',
  },
];

// ── Rules ──────────────────────────────────────────────────────────────────────

/** r01: irregular bedtimes this week, or a steady week after an irregular stretch. */
function regularity(nights: NightRecord[]): RuleEvaluation {
  const recent = nights.slice(-RECENT_NIGHTS);
  const earlier = nights.slice(0, -RECENT_NIGHTS);
  const recentSd = sd(recent.map(minutesFromMidnight));
  const range = (list: NightRecord[]) => {
    const sorted = [...list].sort((a, b) => minutesFromMidnight(a) - minutesFromMidnight(b));
    return `${formatClock(sorted[0].watch.bedtime)} to ${formatClock(sorted[sorted.length - 1].watch.bedtime)}`;
  };
  const base = { id: 'r01', name: 'Keep the same sleep and wake times', level: 'coach' as const };

  if (recentSd > IRREGULAR_SD_MINUTES) {
    const reason = `Over the last ${recent.length} nights you went to bed anywhere from ${range(recent)}.`;
    return {
      ...base,
      status: 'fired',
      reason,
      recommendation: recommendation({
        id: 'r01',
        title: 'Keep the same bedtime every night',
        action: 'This week, aim to get into bed within 30 minutes of the same time each night.',
        why: `${reason} Shifting bedtimes make it harder for your body clock to know when to get sleepy.`,
        sources: ['watch'],
        evidence: REGULARITY_EVIDENCE,
        learnTopic: 'circadian_rhythm',
      }),
    };
  }
  if (
    earlier.length >= RECENT_NIGHTS &&
    sd(earlier.map(minutesFromMidnight)) > IRREGULAR_SD_MINUTES
  ) {
    const reason = `Your bedtime has stayed within about ${Math.round(recentSd)} minutes over the last ${recent.length} nights. Earlier this month it ranged from ${range(earlier)}.`;
    return {
      ...base,
      status: 'fired',
      reason,
      recommendation: recommendation({
        id: 'r01',
        title: 'Keep your steady bedtime going',
        action: 'You’ve kept a regular bedtime this week. Try to hold it, including on weekends.',
        why: reason,
        sources: ['watch'],
        evidence: REGULARITY_EVIDENCE,
        learnTopic: 'circadian_rhythm',
      }),
    };
  }
  return {
    ...base,
    status: 'notNeeded',
    reason: `Your bedtime has been steady: within about ${Math.round(recentSd)} minutes over the last ${recent.length} nights.`,
  };
}

/** r04: a night-to-night bedtime jump of more than an hour this week. */
function gradualShifts(nights: NightRecord[]): RuleEvaluation {
  const recent = nights.slice(-RECENT_NIGHTS);
  let biggest = { minutes: 0, from: recent[0], to: recent[0] };
  for (let i = 1; i < recent.length; i++) {
    const move = Math.abs(minutesFromMidnight(recent[i]) - minutesFromMidnight(recent[i - 1]));
    if (move > biggest.minutes) biggest = { minutes: move, from: recent[i - 1], to: recent[i] };
  }
  const base = {
    id: 'r04',
    name: 'Shift your schedule by no more than 1 hour at a time',
    level: 'coach' as const,
  };
  if (biggest.minutes <= MAX_SHIFT_MINUTES) {
    return {
      ...base,
      status: 'notNeeded',
      reason: `Your bedtime moved at most ${formatDuration(Math.round(biggest.minutes))} from one night to the next this week.`,
    };
  }
  const reason = `Your bedtime jumped by ${formatDuration(Math.round(biggest.minutes))}, from ${formatClock(biggest.from.watch.bedtime)} to ${formatClock(biggest.to.watch.bedtime)}.`;
  return {
    ...base,
    status: 'fired',
    reason,
    recommendation: recommendation({
      id: 'r04',
      title: 'Move your bedtime gradually',
      action: 'If you need a new schedule, shift your bedtime by an hour or less per night.',
      why: `${reason} Big jumps work like jet lag for your body clock.`,
      sources: ['watch'],
      learnTopic: 'circadian_rhythm',
    }),
  };
}

/** r06: alcohol last evening, and alcohol nights are worse in this user's own data. */
function alcohol(nights: NightRecord[]): RuleEvaluation {
  const base = { id: 'r06', name: 'Avoid alcohol near bedtime', level: 'coach' as const };
  const pattern = behaviorPatterns(nights).find((p) => p.behavior === 'alcohol');
  if (!pattern) {
    return {
      ...base,
      status: 'needsData',
      reason: 'No evenings with and without alcohol logged yet.',
    };
  }
  if (!nights[nights.length - 1].behaviors?.alcohol) {
    return { ...base, status: 'notNeeded', reason: 'No alcohol logged last evening.' };
  }
  const sleepOutcomes = pattern.outcomes.filter(
    (o) => o.outcome === 'deep' || o.outcome === 'asleep',
  );
  const worse = sleepOutcomes.filter((o) => o.relative <= -MIN_EFFECT);
  const describe = (list: typeof sleepOutcomes) =>
    list
      .map(
        (o) =>
          `${OUTCOMES[o.outcome].label.toLowerCase()} ${o.difference >= 0 ? '+' : '−'}${formatDuration(Math.abs(Math.round(o.difference)))}`,
      )
      .join(', ');
  if (pattern.early || worse.length === 0) {
    return {
      ...base,
      status: 'notNeeded',
      reason: pattern.early
        ? `Too few nights to compare yet (${pattern.nightsWith} with alcohol, ${pattern.nightsWithout} without).`
        : `You logged alcohol last evening, but in your data nights after alcohol weren’t worse (${describe(sleepOutcomes)} over ${pattern.nightsWith} nights). We don’t recommend changes your own data doesn’t support.`,
    };
  }
  const reason = `On the ${pattern.nightsWith} nights after you logged alcohol: ${describe(worse)} versus the ${pattern.nightsWithout} nights without.`;
  return {
    ...base,
    status: 'fired',
    reason,
    recommendation: recommendation({
      id: 'r06',
      title: 'Give alcohol a buffer before bed',
      action:
        'If you drink tonight, finish at least 1 hour before bed and keep it to 1–2 drinks.',
      why: reason,
      sources: ['journal', 'watch'],
      evidence: [
        {
          citation: 'Strüven et al., 2025, Nutrients',
          finding:
            'Evening alcohol was associated with a dose-dependent rise in nocturnal resting heart rate measured by smartwatch.',
        },
        {
          citation: 'De Rosa et al., 2025, Int. J. Psychophysiology',
          finding:
            'Alcohol use days were linked to changes in wearable-measured sleep and heart rate in young adults.',
        },
      ],
      learnTopic: 'alcohol',
    }),
  };
}

/** Step 1 of the cool / dark / quiet tips, for the first disturbance reported. */
const ENVIRONMENT_ACTIONS: Record<string, string> = {
  noise: 'Tonight, turn off the TV and other noisy appliances in the bedroom.',
  light: 'Tonight, make sure all lights are out in and next to the bedroom, night lights too.',
  temperature: 'Tonight, try setting the thermostat no higher than 72 °F.',
};

/** r07: noise, light or temperature disturbed last night's sleep. */
function environment(answers: CheckInAnswers): RuleEvaluation {
  const base = {
    id: 'r07',
    name: 'Keep the bedroom cool, dark, and quiet',
    level: 'coach' as const,
  };
  if (!answers.morning) {
    return {
      ...base,
      status: 'needsData',
      reason: 'Do the morning check-in to tell us what disturbed your sleep.',
    };
  }
  const labels: Record<string, string> = {
    noise: 'noise',
    light: 'light',
    temperature: 'temperature',
  };
  const hits = picked(answers.morning, 'disturbances').filter((d) => d in labels);
  if (hits.length === 0) {
    return {
      ...base,
      status: 'notNeeded',
      reason: 'You didn’t report noise, light or temperature disturbing you.',
    };
  }
  const reason = `You said ${hits.map((h) => labels[h]).join(' and ')} disturbed your sleep last night.`;
  return {
    ...base,
    status: 'fired',
    reason,
    recommendation: recommendation({
      id: 'r07',
      title: 'Make your bedroom cooler, darker and quieter',
      action: ENVIRONMENT_ACTIONS[hits[0]],
      why: reason,
      sources: ['journal'],
      learnTopic: 'environment',
    }),
  };
}

/** r09: caffeine in the afternoon or evening. The cut-off is set from the usual bedtime. */
function caffeine(nights: NightRecord[], answers: CheckInAnswers): RuleEvaluation {
  const base = { id: 'r09', name: 'Limit caffeine later in the day', level: 'coach' as const };
  if (!answers.evening) {
    return {
      ...base,
      status: 'needsData',
      reason: 'Caffeine isn’t in your past data; the evening check-in asks about it.',
    };
  }
  const late =
    picked(answers.evening, 'caffeineTiming').some((t) => t === 'afternoon' || t === 'evening') ||
    picked(answers.evening, 'beforeBed').includes('caffeine');
  if (!late) {
    return {
      ...base,
      status: 'notNeeded',
      reason: 'No afternoon or evening caffeine logged today.',
    };
  }
  const reason = 'You had caffeine in the afternoon or evening today.';
  const bedtime = median(nights.slice(-RECENT_NIGHTS).map(minutesFromMidnight));
  // Rounded down to the quarter hour so the cut-off is a time people can remember.
  const cutoff = clockLabel(Math.floor((bedtime - CAFFEINE_CUTOFF_HOURS * 60) / 15) * 15);
  return {
    ...base,
    status: 'fired',
    reason,
    recommendation: recommendation({
      id: 'r09',
      title: 'Stop caffeine 6–8 hours before bed',
      action: `Tomorrow, have your last caffeine by about ${cutoff}, at least 8 hours before your usual ${clockLabel(bedtime)} bedtime.`,
      why: `${reason} Caffeine blocks the “sleep pressure” signal for hours after you drink it.`,
      sources: ['journal', 'watch'],
      learnTopic: 'caffeine',
      tipAspect: 'timing',
    }),
  };
}

/** r10: screens in the hour before bed. */
function screens(answers: CheckInAnswers): RuleEvaluation {
  const base = {
    id: 'r10',
    name: 'Morning daylight; dim screens in the evening',
    level: 'coach' as const,
  };
  if (!answers.evening) {
    return {
      ...base,
      status: 'needsData',
      reason: 'Screen use isn’t in your past data; the evening check-in asks about it.',
    };
  }
  if (!picked(answers.evening, 'routine').includes('screens')) {
    return {
      ...base,
      status: 'notNeeded',
      reason: 'No phone or TV planned for the hour before bed.',
    };
  }
  const reason = 'You plan to use your phone or TV in the hour before bed.';
  return {
    ...base,
    status: 'fired',
    reason,
    recommendation: recommendation({
      id: 'r10',
      title: 'Dim screens in the last hour',
      action: 'Tonight, limit light and screens during the hour before bed.',
      why: `${reason} Evening light can push back the time your body starts releasing melatonin.`,
      sources: ['journal'],
      learnTopic: 'sunlight_blue_light',
    }),
  };
}

/** r05: a nap longer than 20 minutes. */
function naps(answers: CheckInAnswers): RuleEvaluation {
  const base = { id: 'r05', name: 'Keep naps to 20 minutes or less', level: 'coach' as const };
  const nap = (answers.evening?.nap as Record<string, number> | undefined)?.minutes;
  if (nap === undefined) {
    return {
      ...base,
      status: 'needsData',
      reason: 'Naps aren’t in your past data; the evening check-in asks about them.',
    };
  }
  if (nap <= MAX_NAP_MINUTES) {
    return {
      ...base,
      status: 'notNeeded',
      reason: nap === 0 ? 'No nap today.' : `Today’s nap was ${nap} minutes.`,
    };
  }
  const reason = `You napped for ${formatDuration(nap)} today.`;
  return {
    ...base,
    status: 'fired',
    reason,
    recommendation: recommendation({
      id: 'r05',
      title: 'Keep naps short',
      action: 'If you nap, set an alarm for 20 minutes or less, and nap no later than 3 PM.',
      why: `${reason} Long naps use up the sleep pressure you need at night.`,
      sources: ['journal'],
      learnTopic: 'naps',
    }),
  };
}

/** r02: work or study in the hour before bed. */
function bedtimeRoutine(answers: CheckInAnswers): RuleEvaluation {
  const base = { id: 'r02', name: 'Build a relaxing bedtime routine', level: 'coach' as const };
  if (!answers.evening) {
    return {
      ...base,
      status: 'needsData',
      reason: 'The evening check-in asks what you do before bed.',
    };
  }
  if (!picked(answers.evening, 'routine').includes('work')) {
    return {
      ...base,
      status: 'notNeeded',
      reason: 'Your plan for the hour before bed doesn’t include work or study.',
    };
  }
  const reason = 'You plan to work or study in the hour before bed.';
  return {
    ...base,
    status: 'fired',
    reason,
    recommendation: recommendation({
      id: 'r02',
      title: 'Give yourself a wind-down hour',
      action:
        'Stop work an hour before bed and switch to something calm, like reading or a shower.',
      why: reason,
      sources: ['journal'],
      learnTopic: 'routine_consistency',
    }),
  };
}

/** r03: trouble falling asleep, where stimulus control helps. */
function bedAssociation(answers: CheckInAnswers): RuleEvaluation {
  const base = { id: 'r03', name: 'Use the bed only for sleep and sex', level: 'coach' as const };
  if (!answers.morning) {
    return {
      ...base,
      status: 'needsData',
      reason: 'The morning check-in asks how falling asleep went.',
    };
  }
  if (answers.morning.fellAsleep !== 'withDifficulty') {
    return { ...base, status: 'notNeeded', reason: 'Falling asleep wasn’t difficult last night.' };
  }
  const reason = 'You said falling asleep was difficult last night.';
  return {
    ...base,
    status: 'fired',
    reason,
    recommendation: recommendation({
      id: 'r03',
      title: 'If you can’t sleep, get up',
      action:
        'If you’re still awake after about 20 minutes, get up and do something calm in dim light, then return when sleepy.',
      why: `${reason} This keeps your bed linked with sleep rather than lying awake.`,
      sources: ['journal'],
      learnTopic: 'bed_association',
    }),
  };
}

/** r17: more caffeinated drinks today than the first limit in the tips. */
function caffeineDose(answers: CheckInAnswers): RuleEvaluation {
  const base = { id: 'r17', name: 'Keep caffeine within a daily limit', level: 'coach' as const };
  const drinks = (answers.evening?.caffeineAmount as Record<string, number> | undefined)?.drinks;
  if (drinks === undefined) {
    return {
      ...base,
      status: 'needsData',
      reason: 'The evening check-in asks how many caffeinated drinks you had.',
    };
  }
  if (drinks <= MAX_CAFFEINE_DRINKS) {
    return {
      ...base,
      status: 'notNeeded',
      reason: `${drinks} caffeinated drink${drinks === 1 ? '' : 's'} today, within the first limit of ${MAX_CAFFEINE_DRINKS}.`,
    };
  }
  const reason = `You had ${drinks} caffeinated drinks today.`;
  return {
    ...base,
    status: 'fired',
    reason,
    recommendation: recommendation({
      id: 'r17',
      title: 'Cut back on caffeine',
      action: 'Tomorrow, try keeping to 2 regular-size cups of coffee or fewer.',
      why: `${reason} The more caffeine, the longer it keeps blocking sleep pressure.`,
      sources: ['journal'],
      learnTopic: 'caffeine',
      tipAspect: 'dose',
    }),
  };
}

/** r11: an uncomfortable bed or devices in the bedroom disturbed last night's sleep. */
function sanctuary(answers: CheckInAnswers): RuleEvaluation {
  const base = {
    id: 'r11',
    name: 'Keep the bed comfortable and the bedroom free of distractions',
    level: 'coach' as const,
  };
  if (!answers.morning) {
    return {
      ...base,
      status: 'needsData',
      reason: 'Do the morning check-in to tell us what disturbed your sleep.',
    };
  }
  const hits = picked(answers.morning, 'disturbances');
  const bed = hits.includes('bed');
  const devices = hits.includes('devices');
  if (!bed && !devices) {
    return {
      ...base,
      status: 'notNeeded',
      reason: 'You didn’t report your bed or devices disturbing you.',
    };
  }
  const reason = `You said ${[bed && 'an uncomfortable bed or pillow', devices && 'phones, TV or other devices'].filter(Boolean).join(' and ')} disturbed your sleep last night.`;
  return {
    ...base,
    status: 'fired',
    reason,
    recommendation: recommendation({
      id: 'r11',
      title: 'Make your bedroom a sleep sanctuary',
      action: devices
        ? 'Move the TV, laptop and other non-sleep activities out of the bedroom, or as far from the bed as you can.'
        : 'Check that your mattress and pillow are comfortable and supportive; a memory-foam topper or pillow is an inexpensive upgrade.',
      why: reason,
      sources: ['journal'],
      learnTopic: 'environment',
    }),
  };
}

/** r12: hard exercise close to bed tonight, or fewer than 3 exercise days this week. */
function exercise(nights: NightRecord[], answers: CheckInAnswers): RuleEvaluation {
  const base = {
    id: 'r12',
    name: 'Get regular exercise, and finish it well before bed',
    level: 'coach' as const,
  };
  if (picked(answers.evening, 'beforeBed').includes('exercise')) {
    const reason = 'You did hard exercise in the 2–3 hours before bed.';
    return {
      ...base,
      status: 'fired',
      reason,
      recommendation: recommendation({
        id: 'r12',
        title: 'Finish workouts earlier',
        action:
          'Next time, stop strenuous exercise at least 3 hours before bed, and light exercise at least 1 hour before.',
        why: `${reason} Hard exercise raises heart rate and body temperature, which can make it harder to fall asleep.`,
        sources: ['journal'],
        learnTopic: 'exercise',
        tipAspect: 'timing',
      }),
    };
  }
  const logged = nights.slice(-RECENT_NIGHTS).filter((n) => n.behaviors?.exercise !== undefined);
  if (logged.length < 5) {
    return {
      ...base,
      status: 'needsData',
      reason: 'Not enough days with exercise logged this week to judge.',
    };
  }
  const days = logged.filter((n) => n.behaviors?.exercise).length;
  if (days >= MIN_EXERCISE_DAYS) {
    return {
      ...base,
      status: 'notNeeded',
      reason: `You exercised on ${days} of the last ${logged.length} days logged.`,
    };
  }
  const reason = `You exercised on ${days} of the last ${logged.length} days logged.`;
  return {
    ...base,
    status: 'fired',
    reason,
    recommendation: recommendation({
      id: 'r12',
      title: 'Move more during the day',
      action: 'Aim for regular moderate exercise on 3–6 days a week.',
      why: `${reason} Daytime activity builds sleep pressure for the night.`,
      sources: ['journal'],
      learnTopic: 'exercise',
      tipAspect: 'dose',
    }),
  };
}

/** r13: a heavy meal close to bed, or meals at irregular times today. */
function meals(answers: CheckInAnswers): RuleEvaluation {
  const base = {
    id: 'r13',
    name: 'Keep meals regular, and avoid heavy meals before bed',
    level: 'coach' as const,
  };
  if (!answers.evening) {
    return { ...base, status: 'needsData', reason: 'The evening check-in asks about meals.' };
  }
  const heavy = picked(answers.evening, 'beforeBed').includes('heavyMeal');
  const irregular = answers.evening.mealTimes === 'irregular';
  if (!heavy && !irregular) {
    return {
      ...base,
      status: 'notNeeded',
      reason: 'Meals at your usual times, and no heavy meal close to bed.',
    };
  }
  const reason = heavy
    ? 'You had a heavy meal in the 2–3 hours before bed.'
    : 'You ate at irregular times or skipped meals today.';
  return {
    ...base,
    status: 'fired',
    reason,
    recommendation: recommendation({
      id: 'r13',
      title: heavy ? 'Finish heavy meals earlier' : 'Eat at regular times',
      action: heavy
        ? 'Tomorrow, finish heavy meals at least 2 to 3 hours before bed.'
        : 'Try to eat regular meals at about the same times each day.',
      why: `${reason} Meal timing is one of the signals your body clock follows.`,
      sources: ['journal'],
      learnTopic: 'meals_diet',
    }),
  };
}

/** r14: nicotine used today. */
function nicotine(answers: CheckInAnswers): RuleEvaluation {
  const base = { id: 'r14', name: 'Cut down on nicotine', level: 'coach' as const };
  const answer = answers.evening?.nicotine;
  if (answer === undefined) {
    return { ...base, status: 'needsData', reason: 'The evening check-in asks about nicotine.' };
  }
  if (answer === 'no') {
    return { ...base, status: 'notNeeded', reason: 'No nicotine logged today.' };
  }
  const reason =
    answer === 'evening'
      ? 'You used nicotine in the evening today.'
      : 'You used nicotine earlier today.';
  return {
    ...base,
    status: 'fired',
    reason,
    recommendation: recommendation({
      id: 'r14',
      title: 'Cut down on nicotine',
      action:
        'Try reducing your nicotine use, and don’t smoke or vape in your bedroom. A doctor or pharmacist can help with medicines to quit.',
      why: `${reason} Nicotine is a stimulant and can make it harder to fall and stay asleep.`,
      sources: ['journal'],
      learnTopic: 'nicotine_substances',
    }),
  };
}

/** r15: a stressful day, or stress kept the user up last night. */
function stress(answers: CheckInAnswers): RuleEvaluation {
  const base = { id: 'r15', name: 'Wind down stress before bed', level: 'coach' as const };
  if (!answers.evening && !answers.morning) {
    return { ...base, status: 'needsData', reason: 'The check-ins ask about stress.' };
  }
  const level = answers.evening?.stress;
  const stressedDay = level === 'quite' || level === 'very';
  const stressedNight = picked(answers.morning, 'disturbances').includes('stress');
  if (!stressedDay && !stressedNight) {
    return { ...base, status: 'notNeeded', reason: 'No high stress logged today.' };
  }
  const reason = stressedDay
    ? `You said you felt ${level === 'very' ? 'very' : 'quite'} stressed today.`
    : 'You said stress or worry disturbed your sleep last night.';
  return {
    ...base,
    status: 'fired',
    reason,
    recommendation: recommendation({
      id: 'r15',
      title: 'Calm your mind before bed',
      action:
        'Tonight, try a calming bedtime routine with a few minutes of meditation or slow breathing.',
      why: `${reason} Stress keeps the body alert, which makes it harder to fall asleep.`,
      sources: ['journal'],
      learnTopic: 'stress_mood',
    }),
  };
}

/** r16: checked the clock or phone while awake in the night. */
function clockWatching(answers: CheckInAnswers): RuleEvaluation {
  const base = { id: 'r16', name: 'Stop clock-watching at night', level: 'coach' as const };
  const answer = answers.morning?.clockChecking;
  if (answer === undefined) {
    return {
      ...base,
      status: 'needsData',
      reason: 'The morning check-in asks whether you checked the time at night.',
    };
  }
  if (answer !== 'clock' && answer !== 'phone') {
    return { ...base, status: 'notNeeded', reason: 'You didn’t check the time last night.' };
  }
  const phone = answer === 'phone';
  const reason = phone
    ? 'You picked up your phone when you were awake last night.'
    : 'You looked at the clock when you were awake last night.';
  return {
    ...base,
    status: 'fired',
    reason,
    recommendation: recommendation({
      id: 'r16',
      title: 'Stop checking the time at night',
      action: phone
        ? 'Tonight, try leaving your phone outside the bedroom while you sleep.'
        : 'Use an alarm clock with dim red or amber numbers, and try not to check it during the night.',
      why: `${reason} Watching the minutes go by makes it harder to relax back to sleep.`,
      sources: ['journal'],
      learnTopic: 'additional_habits',
    }),
  };
}

/** The tips list's shift-work note, when the user reported a night shift or caregiving. */
export function scheduleNote(answers: CheckInAnswers): Tip | null {
  return picked(answers.morning, 'disturbances').includes('shiftWork')
    ? tipById('other_flag_2')
    : null;
}

/** r08: medications are a prescriber question, never coached in the app. */
function medications(answers: CheckInAnswers): RuleEvaluation {
  const base = {
    id: 'r08',
    name: 'Check medication timing with your clinician',
    level: 'clinician' as const,
  };
  const text =
    typeof answers.evening?.medications === 'string' ? answers.evening.medications.trim() : '';
  if (!answers.evening) {
    return { ...base, status: 'needsData', reason: 'The evening check-in asks about medications.' };
  }
  if (!text) return { ...base, status: 'notNeeded', reason: 'No medications logged today.' };
  return {
    ...base,
    status: 'fired',
    reason:
      'You logged a medication or supplement. Timing questions go to your prescriber, not the app.',
  };
}

// ── Engine ─────────────────────────────────────────────────────────────────────

/** All rules, evaluated. Order here is the display order on the Coach screen. */
export function evaluateRules(nights: NightRecord[], answers: CheckInAnswers): RuleEvaluation[] {
  return [
    alcohol(nights),
    regularity(nights),
    gradualShifts(nights),
    environment(answers),
    sanctuary(answers),
    stress(answers),
    caffeine(nights, answers),
    caffeineDose(answers),
    screens(answers),
    exercise(nights, answers),
    meals(answers),
    nicotine(answers),
    clockWatching(answers),
    naps(answers),
    bedtimeRoutine(answers),
    bedAssociation(answers),
    medications(answers),
  ];
}

/**
 * Priority for today's focus: patterns across many nights first (they are more reliable
 * than one evening's answers), a positive "keep it up" next, then single-day triggers.
 */
const PRIORITY = [
  'r06',
  'r01-improve',
  'r04',
  'r01-keep',
  'r07',
  'r11',
  'r15',
  'r09',
  'r17',
  'r10',
  'r16',
  'r12',
  'r13',
  'r14',
  'r05',
  'r02',
  'r03',
];

const priorityKey = (e: RuleEvaluation) =>
  e.id === 'r01'
    ? e.recommendation?.title.startsWith('Keep your steady')
      ? 'r01-keep'
      : 'r01-improve'
    : e.id;

const FALLBACK: Recommendation = recommendation({
  id: 'none',
  title: 'Keep logging your nights',
  action: 'Do your morning and evening check-ins so your coach can spot what helps you sleep.',
  why: 'Nothing in your recent nights stands out yet. A few more check-ins will make patterns clearer.',
  sources: ['journal'],
});

/** Today's focus and the other coach-level suggestions that also fired. */
export function rankRecommendations(evaluations: RuleEvaluation[]) {
  const fired = evaluations
    .filter((e) => e.status === 'fired' && e.level === 'coach' && e.recommendation)
    .sort((a, b) => PRIORITY.indexOf(priorityKey(a)) - PRIORITY.indexOf(priorityKey(b)));
  return {
    focus: fired[0]?.recommendation ?? FALLBACK,
    others: fired.slice(1).map((e) => e.recommendation as Recommendation),
  };
}

export function todaysRecommendation(nights: NightRecord[], answers: CheckInAnswers = {}) {
  return rankRecommendations(evaluateRules(nights, answers)).focus;
}
