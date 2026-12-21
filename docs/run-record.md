# Run record and suite manifest format

`benchm8 score` and `benchm8 publish` read only files. Anything that writes these files in this format can stand in for `benchm8 freeze` and `benchm8 run`, for example Claude Code driving tdr through its own n8n MCP connection.

## suites/<suite>/

One file per test, `<testId>.json`, holding the workflow as `get_workflow_details` returned it, cut to `id, name, description, nodes, connections, settings, tags`.

`manifest.json`:

```json
{
  "suite": "v1",
  "projectId": "sTv6IPgwxoLsefuW",
  "frozenAt": "2026-12-17T13:00:00.000Z",
  "tests": [
    { "testId": "data-orders", "workflowId": "AbC123", "name": "Benchm8 · data · orders", "category": "data", "fingerprint": "sha256:<64 hex>" }
  ]
}
```

- `testId`: the "Benchm8 Trigger" webhook path with the leading `benchm8/` removed.
- `category`: the part of `testId` before the first `-`.
- `tests` is sorted by `testId`.
- `previousFingerprints` (optional, per test): fingerprints from earlier freezes whose runs still score. Add one only when a test changed without changing what it asks or how it scores, for example new model routing.
- `fingerprintHistory` (optional): `{ frozenAt, change }` per freeze, oldest first, saying why each re-freeze happened.

### How the fingerprint is computed

`fingerprint()` in `src/fingerprint.ts`:

1. Take `workflow.nodes`. From each node drop `position` and `id`; keep everything else (`name`, `type`, `typeVersion`, `parameters`, `credentials`, ...).
2. Sort the nodes by `name` (`localeCompare`).
3. Build `{ "nodes": <sorted nodes>, "connections": <workflow.connections or {}> }`.
4. Serialise as JSON with object keys sorted at every depth, no whitespace (array order is kept).
5. `"sha256:" + hex(sha256(utf8 text))`.

Moving nodes on the canvas keeps the fingerprint. Editing a prompt, an expected answer, a node setting or the wiring changes it, and `benchm8 run` then refuses to run.

## results/<suite>/runs.jsonl

One JSON object per line, one line per (model, test, run). A run is written only when the test execution reached "Benchm8 Result" and every judge returned a usable "Benchm8 Judge Result"; failures go to `errors.jsonl` and are retried on the next `run`. `(model, testId, run)` is the resume key: a line with that key means the run is done.

| field | type | meaning |
|---|---|---|
| `suite` | string | suite name, e.g. `v1` |
| `runId` | string | `<suite>:<model>:<testId>:r<run>`, also sent to the workflow as `runId` |
| `model` | string | OpenRouter model id under test |
| `vendor` | string | model vendor (the part of the id before `/`) |
| `testId` | string | from "Benchm8 Result" |
| `category` | string | `bongard`, `data` or `tooluse`, from "Benchm8 Result" |
| `run` | integer | 1-based run number |
| `fingerprint` | string | the test's fingerprint from the manifest |
| `temperature` | number or null | sent to the workflow: `0`, or `null` when the model doesn't support temperature |
| `workflowId` | string | test workflow id |
| `executionId` | string | test execution id |
| `executionUrl` | string | `https://tdr.app.n8n.cloud/workflow/<workflowId>/executions/<executionId>` |
| `pointsScored` | number | from "Benchm8 Result" |
| `pointsAvailable` | number | from "Benchm8 Result" |
| `judgePoints` | number or null | `judge.points` from "Benchm8 Result", `null` when `judge` is null |
| `judgeScores` | array | one `{ judgeModel, total, max, scores?, executionId? }` per judge, from "Benchm8 Judge Result"; `[]` when no judge block |
| `accuracy` | number 0-1 | v1 run accuracy, `(pointsScored + f x judgePoints) / (pointsAvailable + judgePoints)`, f = mean of `total/max` over judges (0 when none); kept for reference, scoring v2 recomputes per case from `checks` |
| `checks` | array | `checks` from "Benchm8 Result" |
| `output` | string | `output` from "Benchm8 Result" |
| `subjectCalls` | integer | number of subject model runs in the execution, over "Subject Model" (OpenRouter) and the native "Subject Model (Anthropic)" and "Subject Model (OpenAI)" nodes the "Subject Model Router" can pick instead |
| `promptTokens` | integer or null | sum over subject model runs of `tokenUsage.promptTokens` (or `tokenUsageEstimate`); null if no run reported usage |
| `completionTokens` | integer or null | same for completion tokens |
| `secs` | number | sum of subject model `executionTime` over its runs, in seconds (tool time excluded) |
| `costUsd` | number or null | `promptTokens x promptPrice + completionTokens x completionPrice`; null when tokens are null |
| `promptPrice` | number | USD per prompt token used (from config/models.json) |
| `completionPrice` | number | USD per completion token used |
| `recordedAt` | string | ISO timestamp |

Judges: a subject from Anthropic, OpenAI or Google is judged by the two judges from the other two vendors; any other vendor gets all three (`judgesFor()` in `src/judges.ts`).

`buildRunRecord()` in `src/record.ts` builds this object from a `get_workflow_execution` payload (with `includeData: true` and `nodeNames: ["Benchm8 Result", ...SUBJECT_NODES]`) and the judge scores. An external runner in this repo can call it directly:

```ts
import { buildRunRecord } from './src/record.ts';
import { appendJsonl } from './src/runs.ts';
appendJsonl('results/v1/runs.jsonl', buildRunRecord({ suite, model, run, fingerprint, workflowId, executionId, executionUrl, execution, judgeScores }));
```

Example record (pretty-printed here; in the file it is one line):

```json
{
  "suite": "v1",
  "runId": "v1:deepseek/deepseek-v4.1-flash:data-orders:r1",
  "model": "deepseek/deepseek-v4.1-flash",
  "vendor": "deepseek",
  "testId": "data-orders",
  "category": "data",
  "run": 1,
  "fingerprint": "sha256:3f1c...",
  "temperature": 0,
  "workflowId": "AbC123",
  "executionId": "901",
  "executionUrl": "https://tdr.app.n8n.cloud/workflow/AbC123/executions/901",
  "pointsScored": 6,
  "pointsAvailable": 7,
  "judgePoints": 3,
  "judgeScores": [
    {
      "judgeModel": "anthropic/claude-opus-5.5",
      "total": 6,
      "max": 9,
      "scores": [
        {
          "criterion": "clarity",
          "score": 2,
          "reason": "..."
        }
      ],
      "executionId": "902"
    },
    {
      "judgeModel": "openai/gpt-6.2-sol",
      "total": 9,
      "max": 9,
      "executionId": "903"
    },
    {
      "judgeModel": "google/gemini-4-carbon",
      "total": 9,
      "max": 9,
      "executionId": "904"
    }
  ],
  "accuracy": 0.8666666666666666,
  "checks": [
    {
      "name": "total",
      "passed": true,
      "points": 4
    },
    {
      "name": "flagged",
      "passed": true,
      "points": 2
    },
    {
      "name": "currency",
      "passed": false,
      "points": 1
    }
  ],
  "output": "Total is 1234.50",
  "subjectCalls": 2,
  "promptTokens": 2500,
  "completionTokens": 300,
  "secs": 2,
  "costUsd": 0.000269,
  "promptPrice": 5e-8,
  "completionPrice": 4.8e-7,
  "recordedAt": "2026-12-17T14:00:00.000Z"
}
```

## results/<suite>/leaderboard.json

Written by `benchm8 score` from `runs.jsonl`, `config/models.json` (prices and the `scoring` section) and `config/cases.json`. The raw runs are never changed, so changing a price, a failure weight, λ or a case map and scoring again re-scores everything.

`{ suite, generatedAt, method, constants, strictDataCases, excludedRuns, rows }`

- `method`: `benchm8-score-v3`, the Benchm8 score on a fixed 0-1000 scale.
- `constants`: the `scoring` section used (failure weight per category, λ, runs per test, bootstrap resamples, seed and interval). The failure weights are made-up, unitless numbers for how much one failed case matters next to $1 of token cost, not measured costs.
- `strictDataCases`: true when every data test has a case map.
- `excludedRuns`: runs left out, with the reason: their fingerprint is neither the test's `fingerprint` nor one of its `previousFingerprints` in the suite manifest, or they were recorded before their model's `supersededBefore.at` in `config/models.json`. A model gets `supersededBefore` when how it is called changes its results or cost (for example a new route); `benchm8 run` then runs its superseded runs again and the old records stay in `runs.jsonl`. `benchm8 publish` sends only the runs the leaderboard scored.

Each row, ranked by `score` descending:

| field | meaning |
|---|---|
| `score`, `scoreCI` | the Benchm8 score, `1000 × (1 − K / K_fail)`, and its 95% interval; K is the mean per-case penalty (token cost + failure weight × (1 − accuracy)) over the categories, K_fail the mean of their failure weights. 1000 = every case right at zero cost, 0 = every case wrong, below 0 when token cost is extreme. Full precision here; the CLI and the sheet round to whole numbers. Null when a category has no costed run |
| `accuracy`, `accuracyCI` | mean case accuracy over the three categories, and its 95% interval |
| `costPerCaseUsd` | mean token cost per case (run cost / cases in the test), averaged over categories |
| `secsPerCase`, `medianRunSecs` | median model seconds per case and per run, averaged over categories |
| `pass3` | share of cases that pass in all three runs, averaged over categories |
| `categories` | per category: `accuracy, costPerCaseUsd, secsPerCase, medianRunSecs, score, pass3, tests, cases, failureWeight`, where `score` is `1000 × (1 − K / w)` for the category alone; bongard adds `groups.visual` and `groups.text` (`accuracy, costPerCaseUsd, score, pass3, tests, cases`), which count half each |
| `representationGap`, `representationGapCI` | Visual minus text blended accuracy and paired 95% interval, null without both. Legacy JSON aliases: `perceptionGap` and `perceptionGapCI`. |
| `labelGap`, `ruleGap` | Visual minus text raw share of labels correct and mean judged rule fraction respectively. Each has a matching CI field. The visual and text groups expose `labelAccuracy` and `ruleScore` alongside the blend, each with a CI. Missing usable judges count as zero per pilot convention. |
| `runs`, `tests`, `cases` | counts behind the row |
| `runsMissing` | tests with fewer runs than `runsPerTest`; the row is still scored |
| `costIncomplete` | some run had no token usage, so its cost is left out of the mean |

Intervals resample tests with replacement within each category (a test's runs stay together), 10,000 times with a fixed seed. In Bongard a visual problem and its text twin resample together, so the gap's interval is paired by problem.
