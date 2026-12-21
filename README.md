<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/benchm8-logo-dark.svg">
    <img src="docs/images/benchm8-logo-light.svg" alt="Benchm8" height="48">
  </picture>
</h1>

Benchm8 is an n8n benchmark for new LLMs. It answers one question for an n8n customer: how will new model X from company Y improve the business processes I run in n8n?

The headline is the Benchm8 score, from 0 to 1000 - higher is better. The [white paper](docs/whitepaper.md) has the full method and the results.

## How it works

![How Benchm8 works: the CLI triggers an n8n test workflow, which calls the model; checks and a judge panel score the answer into a raw run record, which is scored and published](docs/images/how-it-works.svg)

Every test is an n8n workflow on [tdr.app.n8n.cloud](https://tdr.app.n8n.cloud), triggered by a webhook. The workflow calls the model under test, then deterministic checks score the answer, with a panel of judge models for what checks can't score. Each run is saved as a raw record in `results/v1/runs.jsonl`. `score` turns those records into a leaderboard, and `publish` writes it to the results Google Sheet.

The tests cover three categories - data analysis, multi-step tool use and Bongard visual puzzles. The [white paper](docs/whitepaper.md) describes each test.

## Score

The Benchm8 score runs from 0 to 1000, and higher is better:

- 1000: every case right, at no token cost
- 0: every case wrong

Every test is split into business cases, such as one refund or one invoice. For each case, Benchm8 adds up a penalty:

- What the model's tokens cost to handle the case, in USD
- A failure weight if the model got it wrong: 5 for a data or tool use case, 1 for a Bongard puzzle

The failure weights are made-up numbers. They say how much a failure matters next to a dollar of token spend, and a data or tool use failure matters five times as much as a missed puzzle. They aren't measured costs, so the score isn't a dollar figure.

The score is `1000 × (1 − K / K_fail)`. K is the model's mean penalty per case, with the three categories counting equally. K_fail is the penalty of a model that fails every case for free, which is the mean of the weights, (5 + 5 + 1) / 3. Both ends of the scale are fixed, so a model's score depends only on its own runs, and adding a model never moves anyone else's. A model whose token cost is extreme can score below 0.

Token cost per case is reported in its own column, in USD. Because `score` works from the raw records, a change to the formula or the weights never needs a re-run. The [white paper](docs/whitepaper.md) has the maths, the 95% intervals, and the perception gap between visual and text Bongard puzzles.

## CLI

Needs Node 22.18 or later, which runs the TypeScript sources directly.

```sh
npm install
npx benchm8 --help
```

| Command | What it does | Needs the MCP token |
| --- | --- | --- |
| `freeze --suite v2 --from-suite v1` | Uses the workflow IDs in the v1 manifest to snapshot live workflows into a new directory. Never overwrites an existing suite. | Yes |
| `run --suite v1 --model <id>` | Runs each test for the model and appends to `results/v1/runs.jsonl` | Yes |
| `score --suite v1` | Rebuilds `results/v1/leaderboard.json` from the raw records | No |
| `publish --suite v1` | Sends the leaderboard and runs to the results sheet | No |

`freeze` and `run` call the n8n MCP (Model Context Protocol) server on tdr. They need the instance's MCP access token, which the CLI sends as `Authorization: Bearer <token>`. Pass it as an environment variable:

```sh
N8N_MCP_TOKEN=<token> npx benchm8 run --model <id>
```

`run` options:

- `--model`: repeat it for several models. Without it, `run` covers every subject in `config/models.json`.
- `--runs`: runs per test (default 3). `--concurrency`: parallel executions (default 4).
- `--tests 'bongard-*,data-orders'`: limits a run to some tests.
- `run` is resume-safe: it skips runs already recorded and retries the ones in `errors.jsonl`. Run the same command again after a failure.

Switch on "Available in MCP" for each workflow and publish it, or the MCP calls fail. `N8N_MCP_URL` and `BENCHM8_PUBLISH_URL` override the tdr defaults in `src/config.ts`.

## Release day

When a vendor ships a new model:

1. Add it to `config/models.json` with its OpenRouter id, vendor and per-token prices. If you skip this, `run` takes them from OpenRouter's public model list.
2. Run it, score it and publish:

```sh
N8N_MCP_TOKEN=<token> npx benchm8 run --suite v1 --model <id>
npx benchm8 score --suite v1
npx benchm8 publish --suite v1
```

To change a test, freeze a new suite (`--suite v2`) rather than editing v1.

## How LLMs were used

Oli Morris built Benchm8 at an n8n hackathon with Claude Code. Claude Opus 5.5 acted as the orchestrator and ran sub-agents that:

- Built the n8n test workflows through the n8n MCP server
- Wrote the CLI
- Generated the Bongard problem pool
- Designed the harder challenge tests (a Claude Fable 5.2 sub-agent)
- Researched the literature and drafted the white paper

Oli set the design - the scoring, the test categories and the judge rules - and reviewed everything.

Inside the benchmark, models run through OpenRouter:

- Subjects: `anthropic/claude-haiku-5.5`, `openai/gpt-6-luna`, `google/gemini-3.8-flash`, `google/gemini-3.5-flash-lite`, `deepseek/deepseek-v4.1-flash`, `qwen/qwen4-35b-a3b`, `google/gemini-4-neon`
- Judges: `anthropic/claude-opus-5.5`, `openai/gpt-6.2-sol`, `google/gemini-4-carbon`

## Repo map

| Path | Contents |
| --- | --- |
| `src/cli.ts`, `src/commands/` | The `benchm8` CLI and its four commands |
| `src/scoring.ts` | The scoring formulas |
| `src/mcp.ts` | The only file that knows the n8n MCP tool names and response shapes |
| `config/models.json` | Subject models with per-token prices, the judge models and the scoring settings |
| `config/cases.json` | Which checks form each business case in the data tests |
| `suites/` | Frozen test workflows and fingerprints, one folder per suite version, written by `freeze` |
| `results/` | Raw run records, errors and `leaderboard.json` per suite version, written by `run` and `score` |
| `docs/whitepaper.md` | The method and results. `docs/build-whitepaper.sh` builds the PDF |
| `docs/run-record.md` | The suite manifest and run record formats |
| `tools/bongard-logo/` | The Bongard puzzle generator and the pool manifest (no answers) |
| `test/` | Unit tests for scoring, fingerprints and run records |

## Development

```sh
npm run typecheck
npm test
```
