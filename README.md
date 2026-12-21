<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/benchm8-logo-dark.svg">
    <img src="docs/images/benchm8-logo-light.svg" alt="Benchm8" height="48">
  </picture>
</h1>

Benchm8 is an n8n benchmark for new LLMs. It helps n8n customers compare new models on the business processes they already run.

The headline is the Benchm8 score, from 0 to 1000 - higher is better. The [white paper](docs/whitepaper.md) has the full method and the results.

**Unpublished v1 pilot.** The current paper, frozen workflows, and results describe the pilot. See [launch checks and analysis](docs/v1-launch.md) before using the CLI. Don't overwrite the pilot.

## How it works

![How Benchm8 works: the CLI triggers an n8n test workflow, which calls the model; checks and a judge panel score the answer into a raw run record for the leaderboard](docs/images/how-it-works.svg)

Every test is an n8n workflow on [tdr.app.n8n.cloud](https://tdr.app.n8n.cloud), triggered by a webhook. The workflow calls the model under test, then deterministic checks score the answer, with a panel of judge models for what checks can't score. The pilot stored each run in `results/v1/runs.jsonl`. `score` reads those records and displays a leaderboard.

The tests cover three categories - data analysis, multi-step tool use and Bongard visual puzzles. The [white paper](docs/whitepaper.md) describes each test.

## Score

The Benchm8 score runs from 0 to 1000, and higher is better:

- 1000: every case right, at no token cost
- 0: every case wrong

Benchm8 splits each test into business cases, such as one refund or one invoice. For each case, Benchm8 adds up a penalty:

- What the model's tokens cost to handle the case, in US dollars
- A failure weight if the model got it wrong: 5 for a data or tool use case, 1 for a Bongard puzzle

The failure weights reflect a design choice. They say how much a failure matters next to a dollar of token spend, and a data or tool use failure matters five times as much as a missed puzzle. They aren't measured costs, so the score isn't a dollar figure.

The score is `1000 × (1 − K / K_fail)`. K is the model's mean penalty per case, with the three categories counting equally. K_fail is the penalty of a model that fails every case for free, which is the mean of the weights, (5 + 5 + 1) / 3. The formula fixes both ends of the scale, so a model's score depends only on its own runs, and adding a model never moves anyone else's. A model whose token cost is extreme can score below 0.

The table shows token cost per case in US dollars. Because `score` works from the raw records, a change to the formula or the weights never needs a re-run. The representation gap is the blended visual score minus the text score for Bongard puzzles. The table has separate columns for raw label accuracy and judged rule scores. See the [record format](docs/run-record.md) for the paired intervals.

## Command line

Needs Node 22.18 or later, which runs the TypeScript sources directly.

```sh
npm install
npx benchm8 --help
```

With the private pilot manifest and run records in place, run `npx benchm8 score --suite v1` to print the table. Leave `BENCHM8_LAUNCH_ROOT` unset. This command reads the pilot files without writing a leaderboard.

## Release day

The CLI blocks `freeze` and `run` until it can verify live workflows and Drive files. It also blocks `publish` until the replacement sheet is ready. See the [launch checks](docs/v1-launch.md) for the separate directory and the checks that let a run resume.

## Who built Benchm8

Oli Morris built Benchm8 at an n8n hackathon with Claude Code. Claude Opus 5.5 acted as the orchestrator and ran sub-agents that:

- Built the n8n test workflows through the n8n Model Context Protocol (MCP) server
- Wrote the CLI
- Generated the Bongard problem pool
- Designed the harder challenge tests (a Claude Fable 5.2 sub-agent)
- Researched the literature and drafted the white paper

Oli designed the scoring, test categories, and judge rules and reviewed everything.

These project-level credits don't establish who authored each prompt, generator, rubric, or reference. See the [provenance register](docs/pilot-provenance.csv).

The original OpenRouter configuration listed:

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
