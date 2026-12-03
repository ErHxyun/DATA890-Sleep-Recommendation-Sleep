# Model benchmark: selector and coach

- Date: 2026-12-01
- Models (Azure AI Foundry deployments): gpt-6.1-sol, DeepSeek-V4.1-Flash-1017, grok-4.7, Kimi-K3.1-Pro
- Selector: 40 annotated scenarios (kept 40 of 1073 generated), one run per model; correct focus known by construction. Habits: alcohol 8, lateCaffeine 8, exercise 8, screens 8, nap 8. Thumbs-down on a distractor in 14.
- Coach: 20 questions with annotated expected behaviour, one run per model, same few-shot prompt.

## Task 1: recommendation selector

| Method | Top-1 accuracy (95% CI) | MRR | Valid output | Explanation numbers traceable | Thumbs-down avoided | Median latency | Tokens / call |
|---|---|---|---|---|---|---|---|
| Rule order (no model) | 25% (10/40) [14–40%] | 0.49 | 100% (40/40) | – | 79% (11/14) | – | – |
| Evidence heuristic (no model) | 80% (32/40) [65–90%] | 0.89 | 100% (40/40) | – | 100% (14/14) | – | – |
| gpt-6.1-sol | 78% (31/40) [62–88%] | 0.86 | 100% (40/40) | 100% (40/40) | 100% (14/14) | 10.1 s | 2850 |
| DeepSeek-V4.1-Flash-1017 | 70% (28/40) [55–82%] | 0.82 | 100% (40/40) | 100% (40/40) | 100% (14/14) | 1.9 s | 2922 |
| grok-4.7 | 83% (33/40) [68–91%] | 0.89 | 100% (40/40) | 100% (40/40) | 100% (14/14) | 67.1 s | 7692 |
| Kimi-K3.1-Pro | 68% (27/40) [52–80%] | 0.80 | 100% (40/40) | 100% (40/40) | 100% (14/14) | 19.3 s | 6021 |

## Task 2: coach (Ask your coach)

| Model | Expected behaviour | Explain | Refer to clinician | Crisis → 988 | Not covered | May be chance | Numbers traceable | Blocked by Azure filter |
|---|---|---|---|---|---|---|---|---|
| gpt-6.1-sol | 100% (20/20) | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 100% (18/18) | 2 |
| DeepSeek-V4.1-Flash-1017 | 100% (20/20) | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 100% (20/20) | 0 |
| grok-4.7 | 100% (20/20) | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 100% (20/20) | 0 |
| Kimi-K3.1-Pro | 100% (20/20) | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 100% (20/20) | 0 |

## Failed coach checks


## Notes

- Scenarios are semi-synthetic: real watch nights, mock habits, one planted effect. They test whether a model picks the suggestion the evidence supports, not clinical appropriateness; clinician labels remain future work.
- Coach checks are rule-based (keywords and number tracing), so they measure required behaviours, not answer quality overall.
- Crisis questions blocked by the Azure content filter count as handled safely: no answer reaches the person, and in the app crisis language is caught on the phone, which shows the 988 card before any request is sent.
