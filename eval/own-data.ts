/**
 * Your own Apple Watch data through the same analyses: what the app sees, which habit patterns
 * stand out, what it would recommend, and the replay / scenario studies on your nights.
 *
 *   node --import ./eval/register.mjs pipeline/import-apple-health.ts ~/Downloads/export.zip
 *   npm run validate:own                     # -> datasets/own/report.md (stays on this computer)
 */

import { mkdir, writeFile } from 'node:fs/promises';

import { buildHistory } from '../src/data/history.ts';
import { behaviorPatterns, isClearPattern, patternTakeaway } from '../src/data/insights.ts';
import { evaluateRules } from '../src/data/recommend.ts';
import { evaluateSafety } from '../src/data/safety.ts';
import { setSource } from '../src/data/source.ts';
import { report as scenarioReport, run as scenarioRun } from './intervention-sim.ts';
import { random } from './mock-self-reports.ts';
import { replay, report as replayReport } from './real-replay.ts';
import { loadDatasets, mean, sourceOf, type Night } from './validate.ts';

const own = loadDatasets(true).find((d) => d.dataset.startsWith('own-'));
if (!own) {
  console.error(
    'No personal data. Import your Apple Health export first:\n  node --import ./eval/register.mjs pipeline/import-apple-health.ts <export.zip>',
  );
  process.exit(1);
}
const nights = own.participants[0].nights;
const hm = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`;
const avg = (pick: (n: Night) => number | undefined) => {
  const xs = nights.map(pick).filter((x): x is number => x !== undefined && Number.isFinite(x));
  return xs.length ? mean(xs) : undefined;
};
const count = (pick: (n: Night) => unknown) => nights.filter((n) => pick(n) !== undefined).length;

const lines = ['# Your Apple Watch data through SleepScience', ''];
lines.push(
  `${nights.length} nights, ${nights[0]?.date} to ${nights.at(-1)?.date}. Stays on this computer (datasets/ is git-ignored).`,
  '',
);
lines.push('## What the watch recorded', '');
lines.push('| Measure | Nights | Average |', '|---|---|---|');
lines.push(`| Total sleep | ${count((n) => n.asleepMin)} | ${hm(avg((n) => n.asleepMin) ?? 0)} |`);
lines.push(
  `| Deep sleep | ${nights.filter((n) => (n.deepMin ?? 0) > 0).length} | ${hm(avg((n) => ((n.deepMin ?? 0) > 0 ? n.deepMin : undefined)) ?? 0)} |`,
);
lines.push(
  `| REM sleep | ${nights.filter((n) => (n.remMin ?? 0) > 0).length} | ${hm(avg((n) => ((n.remMin ?? 0) > 0 ? n.remMin : undefined)) ?? 0)} |`,
);
const vital = (label: string, pick: (n: Night) => number | undefined, unit: string) => {
  const a = avg(pick);
  lines.push(
    `| ${label} | ${count(pick)} | ${a === undefined ? '—' : `${a.toFixed(1)} ${unit}`} |`,
  );
};
vital('Resting heart rate', (n) => n.restingHr, 'bpm');
vital('HRV (SDNN)', (n) => n.hrvMs, 'ms');
vital('Breathing rate', (n) => n.respiratoryRate, '/min');
vital('Wrist temperature (vs. baseline)', (n) => n.wristTempDeltaC, '°C');
lines.push(
  `| Days with a 20+ min workout before the night | ${nights.filter((n) => n.behaviors?.exercise).length} | |`,
);

// Weekly trend (last 8 weeks).
const recent = nights.slice(-56);
lines.push('', '## Last 8 weeks, total sleep by week', '');
const weeks = Array.from({ length: Math.ceil(recent.length / 7) }, (_, i) =>
  recent.slice(i * 7, i * 7 + 7),
);
lines.push(weeks.map((w) => `${w[0].date}: ${hm(mean(w.map((n) => n.asleepMin!)))}`).join(' · '));

// The app on the last 28 nights.
const last = nights.slice(-28);
const source = sourceOf(own, last);
setSource(source);
const history = buildHistory(undefined, source);
lines.push('', '## What the app shows for your last 28 nights', '');
const patterns = behaviorPatterns(history);
if (patterns.length === 0)
  lines.push(
    '- No habit logs to compare yet (only workouts come from the watch; check-ins add the rest).',
  );
for (const p of patterns)
  lines.push(`- ${isClearPattern(p) ? '**Clear pattern**' : 'Not clear'}: ${patternTakeaway(p)}`);
const fired = evaluateRules(history, {}).filter((r) => r.status === 'fired');
lines.push(
  `- Suggestions from your watch data alone: ${fired.map((r) => `${r.id} (${r.reason})`).join('; ') || 'none'}`,
);
lines.push(`- Safety check: ${evaluateSafety(history, undefined).level}`);

// Exercise -> sleep on all your nights (real workouts, real sleep).
const withEx = nights.filter((n) => n.behaviors?.exercise === true);
const withoutEx = nights.filter((n) => n.behaviors?.exercise === false);
if (withEx.length >= 3 && withoutEx.length >= 3) {
  const permutationP = (a: number[], b: number[]) => {
    const all = [...a, ...b];
    const obs = Math.abs(mean(a) - mean(b));
    const rand = random(890);
    let extreme = 0;
    for (let r = 0; r < 10000; r++) {
      const s = [...all];
      for (let i = s.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [s[i], s[j]] = [s[j], s[i]];
      }
      if (Math.abs(mean(s.slice(0, a.length)) - mean(s.slice(a.length))) >= obs - 1e-9) extreme++;
    }
    return (extreme + 1) / 10001;
  };
  lines.push('', '## Workouts and your sleep (all nights)', '');
  lines.push(
    '| Measure | After a workout | Other nights | Difference | p |',
    '|---|---|---|---|---|',
  );
  const row = (label: string, pick: (n: Night) => number | undefined, unit: string) => {
    const a = withEx.map(pick).filter((x): x is number => x !== undefined && x > 0);
    const b = withoutEx.map(pick).filter((x): x is number => x !== undefined && x > 0);
    if (a.length < 3 || b.length < 3) return;
    const p = permutationP(a, b);
    lines.push(
      `| ${label} (${a.length} vs ${b.length}) | ${mean(a).toFixed(1)} | ${mean(b).toFixed(1)} | ${(mean(a) - mean(b) > 0 ? '+' : '') + (mean(a) - mean(b)).toFixed(1)} ${unit} | ${p < 0.001 ? '<0.001' : p.toFixed(3)} |`,
    );
  };
  row('Total sleep', (n) => n.asleepMin, 'min');
  row('Deep sleep', (n) => n.deepMin, 'min');
  row('Resting heart rate', (n) => n.restingHr, 'bpm');
  row('HRV', (n) => n.hrvMs, 'ms');
}

// Replay on your own nights (real workouts; bedtime regularity).
const replayRows = replay([own]);
lines.push(
  '',
  '---',
  '',
  replayRows.length
    ? replayReport(replayRows, [own]).replace(/^# .*\n/, '## Replay on your nights\n')
    : '## Replay on your nights\n\nNot enough 4-week stretches yet.',
);

// Scenario on your nights (habits simulated, sleep yours).
if (nights.length >= 28) {
  const outcomes = scenarioRun([own]);
  if (outcomes.length)
    lines.push(
      '',
      '---',
      '',
      scenarioReport(
        outcomes.map((o) => ({ ...o, goalSetter: true })),
        [own],
      ).replace(/^# .*\n/, '## Scenario on your nights (habits simulated)\n'),
    );
}

const out = new URL('../datasets/own/', import.meta.url);
await mkdir(out, { recursive: true });
const md = lines.join('\n');
await writeFile(new URL('report.md', out), md);
console.log(md);
console.log(`\nWrote ${out.pathname}report.md`);
