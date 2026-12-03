/**
 * Scores each method against the clinical lead's choices.
 *
 *   npm run eval:score -- eval/results/<run>/
 *
 * Reads clinician-sheet.csv from that folder after best_focus (one candidate id) and top3
 * (up to three ids, separated by spaces or semicolons) are filled in, and results.json from the
 * same run. Scenarios without a best_focus are skipped.
 */

import { readFile, writeFile } from 'node:fs/promises';

import { mean } from './metrics.ts';

const folder = process.argv[2];
if (!folder) throw new Error('Usage: npm run eval:score -- eval/results/<run>/');
const dir = new URL(folder.endsWith('/') ? folder : `${folder}/`, `file://${process.cwd()}/`);

/** RFC 4180 CSV parser (quoted fields may hold commas, quotes and newlines). */
function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') ((field += '"'), i++);
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') (row.push(field), (field = ''));
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      (row.push(field), rows.push(row), (row = []), (field = ''));
    } else field += c;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows;
}

type Results = {
  model: string;
  results: { scenario: string; ok: boolean; order?: string[] }[];
  orders: { scenario: string; rules: string[]; heuristic: string[] }[];
};

const [header, ...rows] = parseCsv(await readFile(new URL('clinician-sheet.csv', dir), 'utf8'));
const col = (name: string) => header.indexOf(name);
const labels = new Map(
  rows
    .filter((r) => r[col('best_focus')]?.trim())
    .map((r) => [
      r[col('scenario')],
      {
        best: r[col('best_focus')].trim(),
        top3: (r[col('top3')] ?? '').split(/[\s;,]+/).filter(Boolean),
      },
    ]),
);
if (labels.size === 0) throw new Error('No best_focus filled in yet in clinician-sheet.csv');

const data = JSON.parse(await readFile(new URL('results.json', dir), 'utf8')) as Results;
const methods: Record<string, { scenario: string; focus: string }[]> = {
  'Rules (fixed priority)': data.orders.map((o) => ({ scenario: o.scenario, focus: o.rules[0] })),
  'Evidence heuristic': data.orders.map((o) => ({ scenario: o.scenario, focus: o.heuristic[0] })),
  [`Model (${data.model}), all runs`]: data.results
    .filter((r) => r.ok && r.order)
    .map((r) => ({ scenario: r.scenario, focus: r.order![0] })),
};

const lines = [
  `# Agreement with the clinical lead (${labels.size} labelled scenarios)`,
  '',
  "| Method | Focus = clinician's best | Focus in clinician's top 3 |",
  '|---|---|---|',
];
for (const [name, picks] of Object.entries(methods)) {
  const scored = picks.filter((p) => labels.has(p.scenario));
  const best = mean(scored.map((p) => (labels.get(p.scenario)!.best === p.focus ? 1 : 0)));
  const top3 = mean(
    scored.map((p) => {
      const label = labels.get(p.scenario)!;
      return [label.best, ...label.top3].includes(p.focus) ? 1 : 0;
    }),
  );
  lines.push(`| ${name} | ${Math.round(best * 100)}% | ${Math.round(top3 * 100)}% |`);
}
const report = lines.join('\n') + '\n';
await writeFile(new URL('clinician-agreement.md', dir), report);
console.log(report);
