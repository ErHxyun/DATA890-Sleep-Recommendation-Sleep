/**
 * Runs one saved selector input through the model and prints the result, without the app.
 *   npm run try                      # fixtures/demo-input.json
 *   npm run try -- path/to/input.json
 *   SELECTOR_MOCK=1 npm run try      # no API call
 */

import { readFile } from 'node:fs/promises';

import { checkInput, makeClient, MODEL, mockSelect, PROVIDER, select } from './selector.ts';

const path = process.argv[2] ?? new URL('./fixtures/demo-input.json', import.meta.url);
const input = checkInput(JSON.parse(await readFile(path, 'utf8')));

console.log(`Candidates (rule order): ${input.ruleOrder.join(', ')}`);
if (process.env.SELECTOR_MOCK === '1') {
  console.log(JSON.stringify(mockSelect(input), null, 2));
} else {
  const started = Date.now();
  console.log(`Calling ${PROVIDER}, model ${MODEL}…`);
  const result = await select(makeClient(), input);
  console.log(JSON.stringify(result.output, null, 2));
  console.log(`\n${result.model}, ${Date.now() - started} ms, usage:`, result.usage);
}
