// Converts the knowledge-graph tables (edited by the clinical lead) into JSON the app imports:
//   tips.csv            -> src/data/tips.json
//   nodes.csv, edges.csv, recommendations.csv -> src/data/kg.json (used by the selector)
// Run after editing any of them:  npm run knowledge
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const table = (name) => {
  const [header, ...rows] = parseCsv(readFileSync(join(root, 'knowledge-graph', name), 'utf8'));
  return rows.map((values, index) => {
    if (values.length !== header.length) {
      throw new Error(`${name} row ${index + 2} has ${values.length} columns, expected ${header.length}`);
    }
    return Object.fromEntries(header.map((key, i) => [key, values[i].trim()]));
  });
};

/** RFC 4180 CSV: quoted fields may contain commas, newlines and doubled quotes. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows.filter((r) => r.some((value) => value.trim() !== ''));
}

const list = (value) =>
  value
    .split(';')
    .map((v) => v.trim())
    .filter(Boolean);

const tips = table('tips.csv').map((r) => {
  if (!['tip', 'flag', 'advanced'].includes(r.kind)) {
    throw new Error(`tips.csv ${r.id}: unknown kind "${r.kind}"`);
  }
  return {
    id: r.id,
    topic: r.topic,
    aspect: r.aspect || 'general',
    step: r.step ? Number(r.step) : null,
    listType: r.list_type || null,
    kind: r.kind,
    text: r.text,
    nodeId: r.node_id,
    recommendationIds: list(r.recommendation_id),
    confirmed: r.confirmed === 'yes',
  };
});

const nodes = table('nodes.csv').map((r) => ({ id: r.id, label: r.label, type: r.type }));
const ids = new Set(nodes.map((n) => n.id));
// Proposed edges are suggestions not in the clinical map, so the selector doesn't use them.
const edges = table('edges.csv')
  .filter((r) => r.in_draft !== 'proposed')
  .map((r) => {
    for (const end of [r.source, r.target]) {
      if (!ids.has(end)) throw new Error(`edges.csv ${r.id}: unknown node "${end}"`);
    }
    return {
      id: r.id,
      source: r.source,
      target: r.target,
      relation: r.relation || r.suggested_relation,
      confirmed: r.confirmed === 'yes',
      strength: r.strength || 'normal',
    };
  });

const recommendations = table('recommendations.csv').map((r) => {
  const targets = list(r.target_nodes);
  for (const node of targets) {
    if (!ids.has(node)) throw new Error(`recommendations.csv ${r.id}: unknown node "${node}"`);
  }
  // The trigger text is the contract for when a rule fires; src/data/triggers.ts holds the
  // matching thresholds and eval/check-kg.ts checks the two agree.
  return {
    id: r.id,
    recommendation: r.recommendation,
    level: r.level,
    targetNodes: targets,
    trigger: r.trigger || r.suggested_trigger,
  };
});

const write = (file, data, label) => {
  const target = join(root, 'src', 'data', file);
  writeFileSync(target, JSON.stringify(data, null, 2) + '\n');
  console.log(`Wrote ${label} to src/data/${file}`);
};
write('tips.json', tips, `${tips.length} tips`);
write(
  'kg.json',
  { nodes, edges, recommendations },
  `${nodes.length} nodes, ${edges.length} edges, ${recommendations.length} recommendations`,
);
