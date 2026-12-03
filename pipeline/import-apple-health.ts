/**
 * Imports an Apple Health export (iPhone: Health app -> your picture -> Export All Health Data)
 * into the validation format, using the app's own night assembly (src/data/healthkit-nights.ts),
 * so nights here are exactly the nights the app shows on the phone.
 *
 *   node --import ./eval/register.mjs pipeline/import-apple-health.ts <export.zip | export.xml>
 *
 * Writes datasets/processed/own-apple-health.json. Files named own-* are personal: they stay in
 * datasets/ (git-ignored), are left out of the shared reports (eval/validate.ts loadDatasets), and
 * are analysed by eval/own-data.ts into datasets/own/.
 *
 * export.xml can be gigabytes, so it is read line by line; only sleep, the four nightly vitals and
 * workouts are kept.
 */

import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';

import { isLightWorkoutName } from '../src/data/habit-definitions.ts';
import { assembleNights, SLEEP_VALUE, type RawHealthData } from '../src/data/healthkit-nights.ts';

const input = process.argv[2];
if (!input) {
  console.error('Usage: node --import ./eval/register.mjs pipeline/import-apple-health.ts <export.zip | export.xml>');
  process.exit(1);
}

const SLEEP_VALUES: Record<string, number> = {
  HKCategoryValueSleepAnalysisInBed: SLEEP_VALUE.inBed,
  HKCategoryValueSleepAnalysisAsleep: SLEEP_VALUE.asleepUnspecified,
  HKCategoryValueSleepAnalysisAsleepUnspecified: SLEEP_VALUE.asleepUnspecified,
  HKCategoryValueSleepAnalysisAwake: SLEEP_VALUE.awake,
  HKCategoryValueSleepAnalysisAsleepCore: SLEEP_VALUE.asleepCore,
  HKCategoryValueSleepAnalysisAsleepDeep: SLEEP_VALUE.asleepDeep,
  HKCategoryValueSleepAnalysisAsleepREM: SLEEP_VALUE.asleepREM,
};
const QUANTITIES: Record<string, keyof Omit<RawHealthData, 'sleep' | 'workouts'>> = {
  HKQuantityTypeIdentifierHeartRateVariabilitySDNN: 'hrvMs',
  HKQuantityTypeIdentifierRestingHeartRate: 'restingHr',
  HKQuantityTypeIdentifierRespiratoryRate: 'respiratoryRate',
  HKQuantityTypeIdentifierAppleSleepingWristTemperature: 'wristTempC',
};

/** "2024-05-01 23:10:00 -0400" -> Date */
const parseDate = (s: string) => new Date(s.replace(' ', 'T').replace(/ ([+-]\d\d)(\d\d)$/, '$1:$2'));
const attrs = (line: string) => Object.fromEntries([...line.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));

function lines() {
  if (input.endsWith('.zip')) {
    // The archive holds apple_health_export/export.xml (plus export_cda.xml, which we skip).
    const unzip = spawn('unzip', ['-p', input, 'apple_health_export/export.xml']);
    return createInterface({ input: unzip.stdout, crlfDelay: Infinity });
  }
  return createInterface({ input: createReadStream(input), crlfDelay: Infinity });
}

const raw: RawHealthData = { sleep: [], hrvMs: [], restingHr: [], respiratoryRate: [], wristTempC: [], workouts: [] };
let read = 0;
for await (const line of lines()) {
  read++;
  if (read % 2_000_000 === 0) console.log(`  ${(read / 1e6).toFixed(0)}M lines…`);
  if (line.includes('<Workout ')) {
    const a = attrs(line);
    raw.workouts.push({ start: parseDate(a.startDate), end: parseDate(a.endDate), light: isLightWorkoutName(a.workoutActivityType) });
    continue;
  }
  if (!line.includes('<Record ')) continue;
  const type = /type="([^"]+)"/.exec(line)?.[1];
  if (!type) continue;
  if (type === 'HKCategoryTypeIdentifierSleepAnalysis') {
    const a = attrs(line);
    const value = SLEEP_VALUES[a.value];
    if (value === undefined) continue;
    raw.sleep.push({ start: parseDate(a.startDate), end: parseDate(a.endDate), value, source: a.sourceName ?? '' });
  } else if (QUANTITIES[type]) {
    const a = attrs(line);
    const value = Number(a.value);
    if (Number.isFinite(value)) raw[QUANTITIES[type]].push({ start: parseDate(a.startDate), end: parseDate(a.endDate), value });
  }
}

const { nights } = assembleNights(raw, 100_000);
const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const minutesFrom = (from: Date, to: Date) => Math.round(((to.getTime() - from.getTime()) / 60_000) * 10) / 10;

const processed = nights.map(({ summary: s, behaviors, estimated }) => {
  const midnight = new Date(s.wakeDate);
  midnight.setHours(0, 0, 0, 0);
  const stage = (name: string) =>
    Math.round(s.segments.filter((g) => g.stage === name).reduce((sum, g) => sum + minutesFrom(g.start, g.end), 0));
  const asleep = s.segments.filter((g) => g.stage !== 'awake');
  // Measured values only; nights the app filled with the person's average are left empty.
  const measured = (field: 'hrvMs' | 'restingHr' | 'respiratoryRate' | 'wristTempDeltaC') =>
    estimated.includes(field) || !Number.isFinite(s[field]) ? undefined : Math.round(s[field] * 100) / 100;
  return {
    date: dayKey(s.wakeDate),
    bedMin: minutesFrom(midnight, s.inBedStart),
    outMin: minutesFrom(midnight, s.inBedEnd),
    segments: s.segments.map((g) => [g.stage, minutesFrom(s.inBedStart, g.start), minutesFrom(g.start, g.end)]),
    asleepMin: stage('core') + stage('deep') + stage('rem'),
    deepMin: stage('deep'),
    remMin: stage('rem'),
    coreMin: stage('core'),
    awakeMin: s.awakeMinutes,
    wakings: s.wakings,
    latencyMin: asleep.length ? minutesFrom(s.inBedStart, asleep[0].start) : undefined,
    restingHr: measured('restingHr'),
    hrvMs: measured('hrvMs'),
    respiratoryRate: measured('respiratoryRate'),
    wristTempDeltaC: measured('wristTempDeltaC'),
    behaviors: behaviors ?? undefined,
  };
});

const out = new URL('../datasets/processed/', import.meta.url);
await mkdir(out, { recursive: true });
await writeFile(
  new URL('own-apple-health.json', out),
  JSON.stringify({
    dataset: 'own-apple-health',
    label: 'Your Apple Watch',
    brand: 'Apple',
    device: 'Apple Watch',
    hrvMetric: 'SDNN',
    citation: 'Your own Apple Health export (stays on this computer)',
    participants: [{ id: 'you', nights: processed }],
  }),
);
const staged = processed.filter((n) => n.deepMin > 0).length;
console.log(
  `${raw.sleep.length} sleep records, ${raw.workouts.length} workouts -> ${processed.length} nights (${staged} with sleep stages), ${processed[0]?.date ?? '—'} to ${processed.at(-1)?.date ?? '—'}`,
);
console.log('Wrote datasets/processed/own-apple-health.json');
