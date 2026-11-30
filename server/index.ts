/**
 * Selector service for the app. The API key stays here, never in the app.
 *
 *   POST /select   body: SelectorInput (src/data/selector.ts)  ->  { output: SelectorOutput }
 *   GET  /health
 *
 * Env (put them in server/.env, see .env.example): Azure OpenAI via AZURE_OPENAI_ENDPOINT,
 * AZURE_OPENAI_API_KEY and AZURE_OPENAI_DEPLOYMENT; PORT (default 8787),
 * ALLOWED_ORIGIN (CORS, default *), SELECTOR_MOCK=1 to answer without calling the API.
 * Every selection is appended to logs/selections.jsonl for evaluation; the input holds derived
 * numbers only.
 */

import OpenAI from 'openai';
import { appendFile, mkdir } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import {
  checkInput,
  makeClient,
  MODEL,
  mockSelect,
  PROVIDER,
  select,
  SelectorError,
} from './selector.ts';

const PORT = Number(process.env.PORT ?? 8787);
const ORIGIN = process.env.ALLOWED_ORIGIN ?? '*';
const MOCK = process.env.SELECTOR_MOCK === '1';
const MAX_BODY_BYTES = 200_000;
const LOG_DIR = new URL('./logs/', import.meta.url);

const client = MOCK ? null : makeClient();

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': ORIGIN,
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage) {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new SelectorError('request too large', 413);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new SelectorError('body is not valid JSON', 400);
  }
}

async function log(entry: unknown) {
  await mkdir(LOG_DIR, { recursive: true });
  await appendFile(new URL('selections.jsonl', LOG_DIR), JSON.stringify(entry) + '\n');
}

async function handleSelect(req: IncomingMessage, res: ServerResponse) {
  const started = Date.now();
  const input = checkInput(await readJson(req));
  const result =
    MOCK || !client
      ? { output: mockSelect(input), model: 'mock', usage: null }
      : await select(client, input);
  await log({
    at: new Date().toISOString(),
    ms: Date.now() - started,
    model: result.model,
    usage: result.usage,
    input,
    output: result.output,
  });
  send(res, 200, { output: result.output, model: result.model });
}

const server = createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') return send(res, 204, null);
    if (req.method === 'GET' && req.url === '/health') {
      return send(res, 200, {
        ok: true,
        provider: MOCK ? 'mock' : PROVIDER,
        model: MOCK ? 'mock' : MODEL,
      });
    }
    if (req.method === 'POST' && req.url === '/select') return await handleSelect(req, res);
    send(res, 404, { error: 'not found' });
  } catch (error) {
    if (error instanceof SelectorError) return send(res, error.status, { error: error.message });
    if (error instanceof OpenAI.RateLimitError) {
      return send(res, 503, { error: 'rate limited, try again shortly' });
    }
    if (error instanceof OpenAI.AuthenticationError) {
      console.error(`${PROVIDER} authentication failed: check the API key in server/.env`);
      return send(res, 500, { error: 'selector is not configured' });
    }
    if (error instanceof OpenAI.APIError) {
      console.error(`Azure OpenAI error ${error.status}:`, error.message);
      return send(res, 502, { error: 'model request failed' });
    }
    console.error(error);
    send(res, 500, { error: 'internal error' });
  }
});

server.listen(PORT, () => {
  const mode = MOCK ? 'mock mode' : `${PROVIDER}, model ${MODEL}`;
  console.log(`Selector on http://localhost:${PORT} (${mode})`);
});
