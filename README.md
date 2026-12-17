# Benchm8

Benchm8 is an n8n benchmark for new LLMs. It answers one question for an n8n customer: as a customer, how will new model X from company Y improve the business processes I run in n8n?

The headline score, K, is the all-in cost per 1,000 business outcomes, in USD. Lower is better. It adds what the model's tokens cost to the expected cost of a person fixing what the model gets wrong. The [white paper](docs/whitepaper.md) has the full method.

## How it works

Every test is an n8n workflow in the **Benchm8** project on [tdr.app.n8n.cloud](https://tdr.app.n8n.cloud). The project has these folders:

| Folder | What's in it |
| --- | --- |
| Tests / Data | Data execution and analysis tests |
| Tests / Tool use | Multi-step tool use tests |
| Tests / Bongard | Visual rule induction tests (Bongard problems) |
| Tools | Sub-workflows the tool use tests call as tools |
| Judging and publishing | The judge workflow and the workflow that writes the results sheet |

A test run goes like this:

1. A webhook triggers the test with `{model, temperature, runId}`.
2. An OpenRouter node named "Subject Model" calls the model under test. Cost and speed come from this node only, so tool time doesn't count against the model.
3. Deterministic checks score the answer first. The workflow ends in a "Benchm8 Result" node.
4. Where a test needs judgment, a judge panel scores it against a rubric. Judges never score a model from their own vendor, and judge points are at most 30% of a test's points.
5. `publish` sends the scores to a webhook that writes the results Google Sheet.

Two n8n Variables point the workflows at Google Drive: `BENCHM8_BONGARD_FOLDER_ID` (the Bongard problem pool) and `BENCHM8_RESULTS_SHEET_ID` (the results sheet).

The Bongard problems are new ones generated with NVIDIA's Bongard-LOGO library ([`tools/bongard-logo`](tools/bongard-logo/README.md)) and stored in Drive. Their answers never go in this repo.

### Score

Every test is split into business cases: one refund or one invoice in tool use, one deliverable (such as the list of SLA breaches) in data, and the whole problem in Bongard. For each case:

```
K = token cost per case + (1 - A) x h
```

- **Token cost per case**: the run's cost (Subject Model tokens times the prices in `config/models.json`) divided by the number of cases in the test.
- **A**: case accuracy. A data case passes only if every check in it passes. `config/cases.json` says which checks form each case.
- **h**: the cost of a person fixing one failed case: $5 for data and tool use, $1 for a Bongard problem.

The three categories count equally, whatever the number of tests in each. Every visual Bongard problem has a text twin that describes the same shapes in words. The perception gap is visual minus text accuracy: how much worse the model does when it has to see the shapes rather than read them. `leaderboard.json` also reports accuracy per category, cost per case, median model seconds per run, and 95% intervals on K and A. K depends only on a model's own runs, so adding a model never moves anyone else's score.

h and the bootstrap settings live under `scoring` in `config/models.json`. Edit them and run `score` again - no re-run needed. `src/scoring.ts` has the formulas.

### Suites and raw run records

`freeze` snapshots every test workflow into `suites/<version>/` with a sha256 fingerprint each. `run` refuses to start if a live test differs from its fingerprint, so a suite's results always come from the same tests.

`run` saves every run as a raw record in `results/<version>/runs.jsonl` ([format](docs/run-record.md)). `score` recomputes the leaderboard from those records, so a change to the formula never needs a re-run.

## Repo map

| Path | Contents |
| --- | --- |
| `src/cli.ts`, `src/commands/` | The `benchm8` CLI and its four commands |
| `src/scoring.ts` | Case accuracy, cost per case, K, the perception gap and the 95% intervals |
| `src/mcp.ts` | The only file that knows the n8n MCP tool names and response shapes |
| `config/models.json` | Subject models with per-token prices, the judge models and the scoring settings |
| `config/cases.json` | Which checks form each business case in the data tests |
| `suites/` | Frozen test workflows and fingerprints, one folder per suite version |
| `results/` | Raw run records, errors and `leaderboard.json` per suite version |
| `docs/whitepaper.md` | The method: tests, judging, scoring and its rationale |
| `docs/run-record.md` | The suite manifest and run record formats |
| `tools/bongard-logo/` | The Bongard problem generator and the pool manifest (no answers) |
| `test/` | Unit tests for scoring, fingerprints and run records |

## CLI

Needs Node 22.18 or later, which runs the TypeScript sources directly.

```sh
npm install
npx benchm8 --help
```

| Command | What it does | Needs the MCP token |
| --- | --- | --- |
| `freeze --suite v1` | Snapshots every workflow tagged `benchm8-test` into `suites/v1/` | Yes |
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

- Subjects: `anthropic/claude-haiku-5.5`, `openai/gpt-6-luna`, `google/gemini-3.8-flash`, `google/gemini-3.5-flash-lite`, `deepseek/deepseek-v4.1-flash`, `qwen/qwen4-35b-a3b`
- Judges: `anthropic/claude-opus-5.5`, `openai/gpt-6.2-sol`, `google/gemini-4-carbon`

## Development

```sh
npm run typecheck
npm test
```