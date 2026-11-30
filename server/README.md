# Recommendation selector

Small Node service that orders the app's recommendations with a model on **Azure OpenAI**. The
rule engine (`src/data/recommend.ts`) decides which clinician-reviewed suggestions apply; this
service only picks today's focus, orders the rest and picks a tip step. The response schema
(strict structured outputs) accepts only the candidate ids it was sent, and the app re-checks
the answer and falls back to the fixed rule order if anything is wrong or the service is
unreachable.

The API key lives here, never in the app. The app sends derived numbers only (no raw sensor
data, names or free-text notes); see `buildSelectorInput` in `src/data/selector.ts`.

## Run it

Needs Node 22.18+ (runs the `.ts` files directly).

```bash
cd server
npm install
cp .env.example .env                # then fill in .env (gitignored)
npm start                           # http://localhost:8787
```

Without Azure access, `npm run mock` answers with a simple stand-in (strongest personal pattern
first), which is enough to work on the app.

### Filling in `.env` (team resource group DATA890-Team3)

1. Azure portal → resource group **DATA890-Team3** → the **Azure OpenAI** (or Azure AI services /
   Foundry) resource → **Resource Management → Keys and Endpoint**.
   - **Endpoint** → `AZURE_OPENAI_ENDPOINT` (e.g. `https://<resource>.openai.azure.com/openai/v1`;
     the service uses Azure's v1 API, so no `api-version` is needed)
   - **KEY 1** → `AZURE_OPENAI_API_KEY`
2. On the resource's Overview, **Go to Foundry portal** → **Deployments** (or **Models +
   endpoints**). The **Name** of a chat model deployment → `AZURE_OPENAI_DEPLOYMENT`.
   The model must support structured outputs: gpt-4o (2024-08-06 or later), gpt-4.1, the gpt-5
   family or an o-series model. If there's no deployment, **+ Deploy model** and pick one.

`GET /health` reports the deployment in use.

Point the app at the service with a `.env.local` in the repo root, then restart `npm run web`:

```
EXPO_PUBLIC_SELECTOR_URL=http://localhost:8787
```

Coach → Why shows who ordered today's suggestions, the selector's reason, and any problems
found in its answer.

## Try one input without the app

```bash
npm run try                         # fixtures/demo-input.json: demo user + a full day of check-ins
npm run try -- path/to/input.json
```

## API

| Route | Body | Response |
|---|---|---|
| `POST /select` | `SelectorInput` (`src/data/selector.ts`) | `{ output: { focusId, ranking, steps, explanation, auditNote }, model }` |
| `GET /health` | | `{ ok, provider, model }` |

Env (see `.env.example`): `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_KEY`,
`AZURE_OPENAI_DEPLOYMENT`, `PORT` (8787), `ALLOWED_ORIGIN` (CORS, `*`),
`SELECTOR_MOCK=1`.

A refusal, an Azure content-filter block or a malformed answer returns an error; the app then
shows the rule order. Every selection is appended to `logs/selections.jsonl` (input, output,
model, token usage, time) for evaluating the selector against the rule baseline. `logs/` is
gitignored.
