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
| `accuracy` | number 0-1 | `(pointsScored + f x judgePoints) / (pointsAvailable + judgePoints)`, f = mean of `total/max` over judges (0 when none) |
| `checks` | array | `checks` from "Benchm8 Result" |
| `output` | string | `output` from "Benchm8 Result" |
| `subjectCalls` | integer | number of "Subject Model" runs in the execution |
| `promptTokens` | integer or null | sum over "Subject Model" runs of `tokenUsage.promptTokens` (or `tokenUsageEstimate`); null if no run reported usage |
| `completionTokens` | integer or null | same for completion tokens |
| `secs` | number | sum of "Subject Model" `executionTime` over its runs, in seconds (tool time excluded) |
| `costUsd` | number or null | `promptTokens x promptPrice + completionTokens x completionPrice`; null when tokens are null |
| `promptPrice` | number | USD per prompt token used (from config/models.json) |
| `completionPrice` | number | USD per completion token used |
| `recordedAt` | string | ISO timestamp |

Judges: a subject from Anthropic, OpenAI or Google is judged by the two judges from the other two vendors; any other vendor gets all three (`judgesFor()` in `src/judges.ts`).

`buildRunRecord()` in `src/record.ts` builds this object from a `get_workflow_execution` payload (with `includeData: true` and `nodeNames: ["Benchm8 Result", "Subject Model"]`) and the judge scores. An external runner in this repo can call it directly:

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

Written by `benchm8 score`: `{ suite, generatedAt, anchors, rows }`. Each row: `rank, model, benchm8, accuracy, costPerTaskUsd, secsPerTask, C, S, E, runs, tests, categories` (category -> accuracy). Every category weighs the same, however many tests or runs it has. Per model: `accuracy` is the mean of the category accuracies, each category accuracy (in `categories`) being the mean over its tests of each test's mean run accuracy; `costPerTaskUsd` is the mean of the category mean `costUsd` per run; `secsPerTask` is the mean of the category median `secs` per run.
