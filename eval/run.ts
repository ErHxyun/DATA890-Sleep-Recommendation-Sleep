/**
 * Selector evaluation: rules vs evidence heuristic vs the model, on generated scenarios.
 *
 *   npm run eval -- --scenarios 24 --runs 3        # calls Azure OpenAI (server/.env)
 *   npm run eval -- --scenarios 5 --mock           # no model calls
 *
 * Writes eval/results/<timestamp>/: report.md, results.json, scenarios.json and
 * clinician-sheet.csv (blinded; for the clinical lead to pick the best focus per scenario,
 * then scored with score-clinician.ts).
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

import { applySelection, type SelectorOutput } from '../src/data/selector.ts';
import { makeClient, MODEL, mockSelect, select } from '../server/selector.ts';
import { heuristicOrder, kendallTau, mean, pairs, unsupportedNumbers } from './metrics.ts';
import { makeScenarios, random, type Scenario } from './scenarios.ts';

const { values: args } = parseArgs({
  options: {
    scenarios: { type: 'string', default: '24' },
    runs: { type: 'string', default: '3' },
    seed: { type: 'string', default: '890' },
    concurrency: { type: 'string', default: '4' },
    mock: { type: 'boolean', default: false },
  },
});
const N = Number(args.scenarios);
const RUNS = Number(args.runs);
const SEED = Number(args.seed);
const CONCURRENCY = Number(args.concurrency);
const MOCK = args.mock;

type Run = {
  scenario: string;
  run: number;
  ok: boolean;
  error?: string;
  order?: string[];
  output?: SelectorOutput;
  problems: string[];
  unsupported: number[];
  ms: number;
  promptTokens?: number;
  completionTokens?: number;
};

async function pool<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>) {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await work(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

async function runSelector(
  scenario: Scenario,
  run: number,
  client: ReturnType<typeof makeClient> | null,
): Promise<Run> {
  const started = Date.now();
  const base = {
    scenario: scenario.id,
    run,
    problems: [] as string[],
    unsupported: [] as number[],
  };
  try {
    let output: SelectorOutput;
    let promptTokens: number | undefined;
    let completionTokens: number | undefined;
    if (client) {
      const result = await select(client, scenario.input);
      output = result.output;
      promptTokens = result.usage?.prompt_tokens;
      completionTokens = result.usage?.completion_tokens;
    } else {
      output = mockSelect(scenario.input);
    }
    const plan = applySelection(scenario.evaluations, output);
    const order = [plan.focus, ...plan.others].map((r) => r.id);
    process.stdout.write('.');
    return {
      ...base,
      ok: plan.source === 'selector',
      order,
      output,
      problems: plan.problems ?? [],
      unsupported: unsupportedNumbers(output.explanation, scenario.input),
      ms: Date.now() - started,
      promptTokens,
      completionTokens,
    };
  } catch (error) {
    process.stdout.write('x');
    return { ...base, ok: false, error: (error as Error).message, ms: Date.now() - started };
  }
}

const pct = (part: number, whole: number) =>
  whole === 0 ? 'n/a' : `${Math.round((part / whole) * 100)}% (${part}/${whole})`;
const fixed = (n: number, digits = 2) => (Number.isNaN(n) ? 'n/a' : n.toFixed(digits));
const quantile = (values: number[], q: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
};

function csvCell(value: string | number) {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Blinded sheet: context and candidates (shuffled), no method outputs. */
function clinicianSheet(scenarios: Scenario[]) {
  const rand = random(SEED + 1);
  const rows = [['scenario', 'context', 'candidates', 'best_focus', 'top3', 'notes']];
  for (const s of scenarios) {
    const { lastWeek, goal, todaysCheckIns } = s.input.context;
    const context = [
      `${s.nights} nights tracked. Last week: ${lastWeek.averageSleepMinutes} min asleep, ${lastWeek.averageDeepMinutes} min deep, bedtime spread ${lastWeek.bedtimeSpreadMinutes} min.`,
      `Goal "${goal.title}": ${goal.nightsOnTarget}/${goal.ofNights} nights on target.`,
      `Today: ${
        Object.entries(todaysCheckIns)
          .map(([k, v]) => `${k}=${v}`)
          .join(', ') || 'no check-in answers'
      }.`,
    ].join('\n');
    const shuffled = [...s.input.candidates].sort(() => rand() - 0.5);
    const candidates = shuffled
      .map(
        (c) =>
          `${c.id}: ${c.title}. ${c.why}${c.feedback ? ` [user feedback: ${c.feedback}]` : ''}`,
      )
      .join('\n');
    rows.push([s.id, context, candidates, '', '', '']);
  }
  return rows.map((row) => row.map(csvCell).join(',')).join('\n') + '\n';
}

// ── Run ────────────────────────────────────────────────────────────────────────

const scenarios = makeScenarios(N, SEED);
const client = MOCK ? null : makeClient();
const model = MOCK ? 'mock' : MODEL;
console.log(
  `${scenarios.length} scenarios × ${RUNS} runs with ${model} (concurrency ${CONCURRENCY})`,
);

const jobs = scenarios.flatMap((s) => Array.from({ length: RUNS }, (_, run) => ({ s, run })));
const started = Date.now();
const runs = await pool(jobs, CONCURRENCY, ({ s, run }) => runSelector(s, run, client));
console.log(`\ndone in ${Math.round((Date.now() - started) / 1000)} s`);

// ── Metrics ────────────────────────────────────────────────────────────────────

const rows = scenarios.map((s) => {
  const rules = s.input.ruleOrder;
  const heuristic = heuristicOrder(s.input);
  const modelRuns = runs.filter((r) => r.scenario === s.id && r.ok && r.order) as (Run & {
    order: string[];
  })[];
  const down = new Set(
    Object.entries(s.feedback)
      .filter(([, v]) => v === 'down')
      .map(([id]) => id),
  );
  return { s, rules, heuristic, modelRuns, down };
});

const okRuns = runs.filter((r) => r.ok);
const grounded = okRuns.filter((r) => r.unsupported.length === 0);
const stabilityRows = rows.filter((r) => r.modelRuns.length >= 2);
const stableTop1 = stabilityRows.filter(
  (r) => new Set(r.modelRuns.map((m) => m.order[0])).size === 1,
);
const pairTaus = stabilityRows.flatMap((r) =>
  pairs(r.modelRuns).map(([a, b]) => kendallTau(a.order, b.order)),
);
const withDown = rows.filter((r) => r.down.size > 0);
const latencies = okRuns.map((r) => r.ms);
const tokensIn = okRuns.flatMap((r) => (r.promptTokens ? [r.promptTokens] : []));
const tokensOut = okRuns.flatMap((r) => (r.completionTokens ? [r.completionTokens] : []));

const methodSummary = (label: string, orderOf: (r: (typeof rows)[number]) => string[][]) => {
  const orders = rows.flatMap((r) => orderOf(r).map((order) => ({ r, order })));
  const sameTop1AsRules = orders.filter(({ r, order }) => order[0] === r.rules[0]).length;
  const tauRules = mean(orders.map(({ r, order }) => kendallTau(order, r.rules)));
  const tauHeuristic = mean(orders.map(({ r, order }) => kendallTau(order, r.heuristic)));
  const downOrders = orders.filter(({ r }) => r.down.size > 0);
  const downFocus = downOrders.filter(({ r, order }) => r.down.has(order[0])).length;
  return `| ${label} | ${pct(sameTop1AsRules, orders.length)} | ${fixed(tauRules)} | ${fixed(tauHeuristic)} | ${pct(downFocus, downOrders.length)} |`;
};

const examples = okRuns.filter((r) => r.run === 0).slice(0, 3);
const failures = runs.filter((r) => !r.ok);
const report = `# Selector evaluation

- Date: ${new Date().toISOString().slice(0, 10)}
- Model: ${model}
- Scenarios: ${scenarios.length} (seed ${SEED}; demo user nights + generated check-ins and feedback)
- Model runs per scenario: ${RUNS}
- Candidates per scenario: mean ${fixed(mean(scenarios.map((s) => s.input.candidates.length)), 1)}, range ${Math.min(...scenarios.map((s) => s.input.candidates.length))}-${Math.max(...scenarios.map((s) => s.input.candidates.length))}

No clinician labels yet, so these compare the methods with each other and check the model's
answers for validity, faithfulness and stability. Agreement with the clinical lead's choices
comes from \`clinician-sheet.csv\` and \`score-clinician.ts\`.

## Methods compared

| Method | Same focus as rules | Kendall τ vs rules | Kendall τ vs heuristic | 👎 item chosen as focus |
|---|---|---|---|---|
${methodSummary('(a) Rules (fixed priority)', (r) => [r.rules])}
${methodSummary('(b) Evidence heuristic', (r) => [r.heuristic])}
${methodSummary(`(c) Model (${model})`, (r) => r.modelRuns.map((m) => m.order))}

τ = 1 means the same order, 0 unrelated, −1 reversed. The last column counts only scenarios
where the user had given a 👎 to one of the candidates.

## Model answers

| Check | Result |
|---|---|
| Valid answers (used by the app, not a fallback) | ${pct(okRuns.length, runs.length)} |
| Answers with at least one corrected problem | ${pct(okRuns.filter((r) => r.problems.length > 0).length, okRuns.length)} |
| Explanations whose numbers all appear in the input | ${pct(grounded.length, okRuns.length)} |
| Same focus in every run of a scenario | ${pct(stableTop1.length, stabilityRows.length)} |
| Mean Kendall τ between runs of the same scenario | ${fixed(mean(pairTaus))} |
| Latency, mean / p90 | ${fixed(mean(latencies) / 1000, 1)} s / ${latencies.length ? fixed(quantile(latencies, 0.9) / 1000, 1) : 'n/a'} s |
| Tokens per call, mean in / out | ${fixed(mean(tokensIn), 0)} / ${fixed(mean(tokensOut), 0)} |

${failures.length ? `### Failed runs\n\n${failures.map((f) => `- ${f.scenario} run ${f.run + 1}: ${f.error ?? f.problems.join('; ')}`).join('\n')}\n` : ''}
## Per scenario

| Scenario | Nights | Candidates | Rules focus | Heuristic focus | Model focus (each run) | Unsupported numbers |
|---|---|---|---|---|---|---|
${rows
  .map((r) => {
    const unsupported = [...new Set(r.modelRuns.flatMap((m) => m.unsupported))];
    return `| ${r.s.id} | ${r.s.nights} | ${r.s.input.candidates.length} | ${r.rules[0]} | ${r.heuristic[0]} | ${r.modelRuns.map((m) => m.order[0]).join(', ') || '—'} | ${unsupported.join(', ') || '—'} |`;
  })
  .join('\n')}

## Example explanations

${examples.map((r) => `**${r.scenario}** (focus ${r.order![0]}): ${r.output!.explanation}\n\n> Audit note: ${r.output!.auditNote}`).join('\n\n')}
`;

const dir = new URL(
  `./results/${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}${MOCK ? '-mock' : ''}/`,
  import.meta.url,
);
await mkdir(dir, { recursive: true });
await writeFile(new URL('report.md', dir), report);
await writeFile(
  new URL('results.json', dir),
  JSON.stringify(
    {
      model,
      seed: SEED,
      runs: RUNS,
      results: runs,
      orders: rows.map((r) => ({ scenario: r.s.id, rules: r.rules, heuristic: r.heuristic })),
    },
    null,
    2,
  ),
);
await writeFile(
  new URL('scenarios.json', dir),
  JSON.stringify(
    scenarios.map((s) => ({
      id: s.id,
      nights: s.nights,
      answers: s.answers,
      feedback: s.feedback,
      input: s.input,
    })),
    null,
    2,
  ),
);
await writeFile(new URL('clinician-sheet.csv', dir), clinicianSheet(scenarios));
console.log(`Report: ${new URL('report.md', dir).pathname}`);
