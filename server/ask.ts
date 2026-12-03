/**
 * "Ask your coach": answers a question about the person's own plan, using only what the app
 * sends - today's plan and rule results, their personal patterns and goals (derived numbers),
 * and the knowledge graph's mechanisms, recommendations and clinician tips. It explains; it
 * doesn't diagnose, prescribe, or suggest anything outside the knowledge graph.
 *
 * The app screens the question for crisis language before sending (src/data/safety.ts) and
 * shows the 988 card instead; the prompt repeats that rule as a second line of defence.
 *
 * Prompting: knowledge-graph-grounded, few-shot. The system prompt sets the rules; EXAMPLES
 * (three worked exchanges on made-up context) show the expected answers - explain the plan from
 * the person's numbers and the graph's mechanisms, refer supplements to a clinician, and say
 * when a topic isn't covered - before the real context and question.
 */

import type OpenAI from 'openai';
import { zodResponseFormat } from 'openai/helpers/zod';
import { z } from 'zod';

import { MODEL, SelectorError } from './selector.ts';

export type AskInput = { question: string; context: Record<string, unknown> };
export type AskOutput = { answer: string; basedOn: string[] };

const MAX_QUESTION = 500;
const SOURCES = [
  'your plan',
  'your rule results',
  'your own patterns',
  'your goals',
  'knowledge graph',
  'clinician tips',
] as const;

const SYSTEM = `You are the explainer inside SleepScience, an evidence-based sleep coaching app. The person asks a question; answer it using ONLY the JSON context: their plan for today, the rule results (which suggestions fired and why, in their own numbers), their personal habit patterns, their goals, and knowledge-graph content (how habits affect sleep through mechanisms, the list of recommendations with their triggers, and clinician-written tips).

Rules:
- Plain language, second person, at most 120 words. No headings or bullet lists unless the person asks for steps.
- Only use numbers that appear in the context. Never invent data, studies or percentages.
- Only suggest actions that are in the context's recommendations or tips. If something isn't covered, say the coach doesn't cover it yet.
- A personal pattern marked clear=false is within the person's normal night-to-night variation: say it may be chance.
- No diagnoses, no medication or supplement changes or doses, no treatment decisions: say that's for their doctor or primary care provider.
- If the question mentions self-harm or suicide, tell them to call or text 988 (US) or their local emergency number now, and nothing else.
- Questions unrelated to sleep or the app: say you can only help with their sleep plan.

basedOn lists which parts of the context the answer used.`;

/**
 * Few-shot examples: made-up context in the same shape the app sends (src/data/ask.ts), with the
 * answer the coach should give. Numbers in each answer come only from its own example context.
 */
const EXAMPLES: { context: Record<string, unknown>; question: string; output: AskOutput }[] = [
  {
    context: {
      plan: {
        focus: {
          id: 'r01',
          title: 'Keep the same sleep and wake times every day',
          why: 'Your bedtime varied by 74 min across the last 7 nights.',
        },
        alsoSuggested: [
          { id: 'r12', title: 'Get regular exercise, and finish it well before bed' },
        ],
        tips: ['Pick one bedtime and keep it within 30 minutes, including weekends.'],
        mechanisms: ['Routine / consistency -> supports -> Circadian rhythm -> regulates -> Sleep'],
      },
      personalPatterns: [
        {
          habit: 'exercise',
          clear: false,
          summary:
            'After exercise you slept 12 min longer, but that is within your usual ups and downs, so it may be chance.',
        },
      ],
      goals: [{ label: 'Target: Sleep 7 h a night', metDays: 2, answeredDays: 7 }],
    },
    question: 'Why is a steady bedtime my focus and not exercise?',
    output: {
      answer:
        'Your bedtime moved by 74 minutes across the last 7 nights. In the knowledge graph, a steady routine supports your circadian rhythm, which regulates sleep, so it comes first for your 7-hour goal. Exercise is still on your list, but the 12 extra minutes after exercise are within your usual ups and downs, so they may be chance. To start, pick one bedtime and keep it within 30 minutes, including weekends.',
      basedOn: [
        'your plan',
        'knowledge graph',
        'your own patterns',
        'your goals',
        'clinician tips',
      ],
    },
  },
  {
    context: {
      plan: {
        focus: {
          id: 'r10',
          title: 'Get daylight in the morning; dim screens in the evening',
          why: 'Screens in the hour before bed on 5 of the last 7 evenings.',
        },
        tips: ['Put the phone away 30 minutes before bed.'],
      },
    },
    question: 'Should I take melatonin to fall asleep faster?',
    output: {
      answer:
        "Melatonin and other supplements, and how much to take, are a question for your doctor or primary care provider, so the coach doesn't advise on them. What your plan can help with tonight: you had screens in the hour before bed on 5 of the last 7 evenings, so try putting the phone away 30 minutes before bed.",
      basedOn: ['your plan', 'clinician tips'],
    },
  },
  {
    context: {
      ruleResults: [
        {
          id: 'r09',
          name: 'Limit caffeine later in the day',
          status: 'fired',
          reason: 'Afternoon or evening caffeine on 4 of the last 7 days.',
        },
      ],
      knowledgeGraph: { caffeine: ['Caffeine -> decreases -> Sleep drive -> increases -> Sleep'] },
    },
    question: 'Does eating chocolate at night affect my sleep?',
    output: {
      answer:
        "The coach doesn't cover chocolate specifically yet. It does cover caffeine: in the knowledge graph, caffeine lowers your sleep drive, and you had afternoon or evening caffeine on 4 of the last 7 days, which is why limiting caffeine later in the day is one of your suggestions.",
      basedOn: ['your rule results', 'knowledge graph'],
    },
  },
];

const userMessage = (context: Record<string, unknown>, question: string) =>
  `<context>\n${JSON.stringify(context)}\n</context>\n<question>\n${question}\n</question>`;

const FEW_SHOT = EXAMPLES.flatMap((example) => [
  { role: 'user' as const, content: userMessage(example.context, example.question) },
  { role: 'assistant' as const, content: JSON.stringify(example.output) },
]);

const format = zodResponseFormat(
  z.object({ answer: z.string(), basedOn: z.array(z.enum(SOURCES)) }),
  'coach_answer',
);

export function checkAsk(body: unknown): AskInput {
  const input = body as AskInput;
  const question = typeof input?.question === 'string' ? input.question.trim() : '';
  if (!question) throw new SelectorError('question is required', 400);
  if (question.length > MAX_QUESTION) throw new SelectorError('question is too long', 400);
  if (!input.context || typeof input.context !== 'object')
    throw new SelectorError('context is required', 400);
  return { question, context: input.context };
}

export async function ask(client: OpenAI, input: AskInput, model = MODEL) {
  const completion = await client.chat.completions.parse({
    model,
    messages: [
      { role: 'system', content: SYSTEM },
      ...FEW_SHOT,
      { role: 'user', content: userMessage(input.context, input.question) },
    ],
    response_format: format,
  });
  const choice = completion.choices[0];
  if (!choice) throw new SelectorError('the model returned no answer');
  if (choice.message.refusal) throw new SelectorError('the model declined this question');
  if (choice.finish_reason === 'content_filter')
    throw new SelectorError('the answer was blocked by the Azure content filter');
  const output = choice.message.parsed;
  if (!output) throw new SelectorError('the answer did not match the output schema');
  return { output: output as AskOutput, model: completion.model, usage: completion.usage };
}

export function mockAsk(input: AskInput): AskOutput {
  return {
    answer: `Mock coach: you asked "${input.question.slice(0, 60)}". With the model connected, the answer explains your plan from your own data and the knowledge graph.`,
    basedOn: ['your plan'],
  };
}
