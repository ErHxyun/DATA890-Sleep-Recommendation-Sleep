/**
 * Selector service for the app. The API key stays here, never in the app.
 *
 *   POST /select   body: SelectorInput (src/data/selector.ts)  ->  { output: SelectorOutput }
 *   POST /ask      body: { question, context } ->  { output: { answer, basedOn } }  (Ask your coach)
 *   GET  /health
 *
 * Env (put them in server/.env, see .env.example): Azure OpenAI via AZURE_OPENAI_ENDPOINT,
 * AZURE_OPENAI_API_KEY and AZURE_OPENAI_DEPLOYMENT; PORT (default 8787),
 * ALLOWED_ORIGIN (CORS, default *), SELECTOR_MOCK=1 to answer without calling the API,
 * SELECTOR_ACCESS_KEY (when set, /select needs the header x-selector-key: <key>; set it on any
 * public deployment so strangers can't spend the Azure quota), SELECTOR_LOG_DIR (default ./logs).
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
import { ask, checkAsk, mockAsk } from './ask.ts';

const PORT = Number(process.env.PORT ?? 8787);
const ORIGIN = process.env.ALLOWED_ORIGIN ?? '*';
const MOCK = process.env.SELECTOR_MOCK === '1';
const MAX_BODY_BYTES = 200_000;
const LOG_DIR = process.env.SELECTOR_LOG_DIR
  ? new URL(`file://${process.env.SELECTOR_LOG_DIR.replace(/\/?$/, '/')}`)
  : new URL('./logs/', import.meta.url);
const ACCESS_KEY = process.env.SELECTOR_ACCESS_KEY ?? '';
/** Requests per client address per window, a guard against runaway loops or abuse. */
const RATE_LIMIT = { requests: 60, windowMs: 10 * 60_000 };
const recent = new Map<string, number[]>();

function allowed(req: IncomingMessage) {
  const client = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(
    ',',
  )[0];
  const now = Date.now();
  const times = (recent.get(client) ?? []).filter((t) => now - t < RATE_LIMIT.windowMs);
  times.push(now);
  recent.set(client, times);
  return times.length <= RATE_LIMIT.requests;
}

const client = MOCK ? null : makeClient();

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': ORIGIN,
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-selector-key',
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
  try {
    await mkdir(LOG_DIR, { recursive: true });
    await appendFile(new URL('selections.jsonl', LOG_DIR), JSON.stringify(entry) + '\n');
  } catch (error) {
    // A full or read-only disk must not break the answer.
    console.error('could not write the selection log:', error);
  }
}

async function handleSelect(req: IncomingMessage, res: ServerResponse) {
  if (ACCESS_KEY && req.headers['x-selector-key'] !== ACCESS_KEY) {
    throw new SelectorError('missing or wrong access key', 401);
  }
  if (!allowed(req)) throw new SelectorError('too many requests, try again later', 429);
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

async function handleAsk(req: IncomingMessage, res: ServerResponse) {
  if (ACCESS_KEY && req.headers['x-selector-key'] !== ACCESS_KEY) {
    throw new SelectorError('missing or wrong access key', 401);
  }
  if (!allowed(req)) throw new SelectorError('too many requests, try again later', 429);
  const started = Date.now();
  const input = checkAsk(await readJson(req));
  const result =
    MOCK || !client
      ? { output: mockAsk(input), model: 'mock', usage: null }
      : await ask(client, input);
  // The question is the person's own words: log only its length, never the text.
  await log({
    at: new Date().toISOString(),
    kind: 'ask',
    ms: Date.now() - started,
    model: result.model,
    usage: result.usage,
    questionLength: input.question.length,
    basedOn: result.output.basedOn,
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
    if (req.method === 'POST' && req.url === '/ask') return await handleAsk(req, res);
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
  const mode = `${MOCK ? 'mock mode' : `${PROVIDER}, model ${MODEL}`}${ACCESS_KEY ? ', access key required' : ''}`;
  console.log(`Selector on http://localhost:${PORT} (${mode})`);
});
