/**
 * The recommendation selector: given the candidates the app's rule engine allowed, a model on
 * Azure OpenAI picks today's focus, orders the rest and picks a tip step. The response schema
 * (strict structured outputs) only accepts the candidate ids from this request, so the model
 * can't name a recommendation outside the set. The app checks the answer again and falls back
 * to its rule order if anything is off.
 */

import OpenAI from 'openai';
import { zodResponseFormat } from 'openai/helpers/zod';
import { z } from 'zod';

/** Name of the model deployment in Azure (e.g. a gpt-4.1 or gpt-4o deployment). */
export const MODEL = process.env.AZURE_OPENAI_DEPLOYMENT ?? '';
export const PROVIDER = 'azure-openai';

/** Shape of the app's request (src/data/selector.ts, SelectorInput). Only what we check here. */
export type SelectorInput = {
  version: number;
  candidates: { id: string; steps: string[] }[];
  ruleOrder: string[];
  [key: string]: unknown;
};

export type SelectorOutput = {
  focusId: string;
  ranking: string[];
  steps: { id: string; step: number }[];
  explanation: string;
  auditNote: string;
};

export class SelectorError extends Error {
  readonly status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

/**
 * Client for Azure OpenAI's v1 API (https://<resource>.openai.azure.com/openai/v1): the standard
 * OpenAI client pointed at Azure, no api-version needed, model = deployment name. Reads
 * AZURE_OPENAI_ENDPOINT and AZURE_OPENAI_API_KEY from the environment (server/.env).
 */
export function makeClient() {
  const endpoint = process.env.AZURE_OPENAI_ENDPOINT;
  if (!endpoint) throw new Error('Set AZURE_OPENAI_ENDPOINT in server/.env');
  if (!MODEL) throw new Error('Set AZURE_OPENAI_DEPLOYMENT in server/.env');
  const root = endpoint.replace(/\/+$/, '').replace(/\/openai(\/v1)?$/, '');
  return new OpenAI({ baseURL: `${root}/openai/v1`, apiKey: process.env.AZURE_OPENAI_API_KEY });
}

const SYSTEM = `You order sleep-coaching suggestions for one person using a sleep app. A rule engine reviewed by a clinician has already decided which suggestions apply today (the candidates). Your job is to choose the one the person should focus on today, order the rest, and choose which step of each suggestion's tip ladder to start from.

How to judge priority:
- Prefer suggestions backed by a clear pattern in the person's own data. In personalPattern, larger differences over more nights are stronger evidence; a difference with beyondUsualVariation false is within the person's normal night-to-night variation and is weak evidence; treat tooFewNights as weak.
- Weigh how directly the habit affects sleep (mechanisms are paths through the clinical knowledge graph) and what happened today (why, todaysCheckIns), alongside the person's goal.
- A suggestion the person marked "down" should rarely be today's focus unless its evidence is clearly stronger than the alternatives'. "up" is a mild plus.
- One focus a day works better than many: prefer something concrete the person can act on tonight or tomorrow.
- context.profile (when present) holds individual factors: chronotype (morning, evening, in between) and usual schedule (regular daytime, night or rotating shifts, varies). Use it to judge which suggestion fits this person (for example a night owl or a shift worker), never to diagnose.
- context.userGoals are goals the person chose: at most one "Target:" (what they want to improve, such as total sleep) and up to three "Rule:" habits from their sleep journal, each with how many of the last days they met it. A candidate's servesGoals lists the goals it helps with; prefer those, especially for goals the person is missing, unless other evidence is clearly stronger.
- ruleOrder is the default order (goal-related suggestions first). Depart from it when the evidence above gives a reason.

Tip steps are ordered mildest first. Use step 1 unless today's data shows the person already meets it (for example, 2 drinks logged when step 1 is "no more than 2"). Give steps only for candidates that have steps.

explanation is shown to the person under "Why this comes first today": one to three short sentences in the second person and plain language. Use only facts and numbers that appear in the input. Do not add medical advice, diagnoses or suggestions that are not among the candidates.

auditNote is for the research team: briefly, why you ordered things this way and what you traded off.

ranking lists every candidate id exactly once, starting with focusId.`;

function responseFormat(ids: [string, ...string[]]) {
  const Id = z.enum(ids);
  return zodResponseFormat(
    z.object({
      focusId: Id,
      ranking: z.array(Id),
      steps: z.array(z.object({ id: Id, step: z.number().int() })),
      explanation: z.string(),
      auditNote: z.string(),
    }),
    'recommendation_order',
  );
}

/** Rejects requests that aren't a selector input before spending a model call on them. */
export function checkInput(body: unknown): SelectorInput {
  const input = body as SelectorInput;
  const ids = Array.isArray(input?.candidates) ? input.candidates.map((c) => c?.id) : [];
  if (ids.length === 0 || ids.some((id) => typeof id !== 'string' || id.length === 0)) {
    throw new SelectorError('candidates must be a non-empty list with string ids', 400);
  }
  if (new Set(ids).size !== ids.length) throw new SelectorError('duplicate candidate ids', 400);
  if (ids.length > 30) throw new SelectorError('too many candidates', 400);
  return input;
}

export async function select(client: OpenAI, input: SelectorInput, model = MODEL) {
  const ids = input.candidates.map((c) => c.id) as [string, ...string[]];
  const completion = await client.chat.completions.parse({
    model,
    messages: [
      { role: 'system', content: SYSTEM },
      {
        role: 'user',
        content: `<selector_input>\n${JSON.stringify(input, null, 2)}\n</selector_input>`,
      },
    ],
    response_format: responseFormat(ids),
  });

  const choice = completion.choices[0];
  if (!choice) throw new SelectorError('the model returned no answer');
  if (choice.message.refusal) throw new SelectorError('the model declined this request');
  if (choice.finish_reason === 'length') throw new SelectorError('the answer was cut off');
  if (choice.finish_reason === 'content_filter') {
    throw new SelectorError('the answer was blocked by the Azure content filter');
  }
  const output = choice.message.parsed;
  if (!output) throw new SelectorError('the answer did not match the output schema');
  return { output: output as SelectorOutput, model: completion.model, usage: completion.usage };
}

/**
 * Stand-in for testing the app without an API key: puts the candidate with the largest personal
 * pattern first and keeps the rule order for the rest.
 */
export function mockSelect(input: SelectorInput): SelectorOutput {
  type Pattern = { differences?: { difference: number }[]; tooFewNights?: boolean } | null;
  const strength = (c: SelectorInput['candidates'][number]) => {
    const pattern = (c as { personalPattern?: Pattern }).personalPattern;
    if (!pattern || pattern.tooFewNights) return 0;
    return Math.max(0, ...(pattern.differences ?? []).map((d) => Math.abs(d.difference)));
  };
  const strongest = [...input.candidates].sort((a, b) => strength(b) - strength(a))[0];
  const focusId = strength(strongest) > 0 ? strongest.id : input.ruleOrder[0];
  return {
    focusId,
    ranking: [focusId, ...input.ruleOrder.filter((id) => id !== focusId)],
    steps: [],
    explanation: 'Mock selector: this suggestion has the strongest pattern in your own data.',
    auditNote: 'mock: largest absolute personal-pattern difference, otherwise rule order',
  };
}
