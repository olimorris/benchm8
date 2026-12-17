# Benchm8

Benchm8 is an internal n8n benchmark for LLMs. It answers one question for an n8n customer: when company Y ships model X, how much better, cheaper or faster does it run the business processes I automate in n8n?

Every test is an n8n workflow in the "Benchm8" project on tdr.app.n8n.cloud. This CLI freezes those workflows into a suite, runs each model through each test, has other vendors' models judge the open-ended answers, and turns the results into a leaderboard in a Google Sheet.

## Score

The headline is the all-in cost per 1,000 business outcomes, in USD, lower is better. It adds what the model's tokens cost to the expected cost of a person fixing what it gets wrong.

Every test is split into business cases: one refund or one invoice in tool use, one deliverable (such as the list of SLA breaches) in data, and the whole problem in Bongard. Per case:

```
K = token cost per case + (1 - A) x h
```

- **Token cost per case**: run cost (Subject Model tokens times the prices in `config/models.json`) divided by the cases in the test.
- **A**: case accuracy. A data case passes only if every check in it passes; `config/cases.json` says which checks form each case. Bongard query labels only score above chance. A test's judge points keep their share of every case.
- **h**: the cost of a person fixing one failed case: $5 for data and tool use, $1 for a Bongard problem.

Within each category K, A and cost are means per case; the model's figures are the mean of the three categories, so each counts a third. Bongard has 10 visual problems and 10 text twins (the same problem described in words, `bongard-text-gen-NNN`). Each is its own case, and visual and text count half each within Bongard. The perception gap is visual minus text accuracy: how much worse the model does when it has to see the shapes rather than read them. h, λ (a price per second of model time, 0 by default) and the bootstrap settings live under `scoring` in `config/models.json`: edit them and run `score` again, no rerun needed.

`leaderboard.json` also reports accuracy per category, pass^3 (the share of cases that pass in all three runs), cost per case, median model seconds per run, and 95% intervals on K and A from resampling tests. K depends only on a model's own runs, so adding a model never moves anyone else. `src/scoring.ts` has the formulas.

## Setup

Needs Node 22.18 or later (it runs the TypeScript sources directly).

```sh
npm install
npm link            # puts `benchm8` on your PATH; or use `node src/cli.ts`
cp .env.example .env
```

`.env`:

- `N8N_MCP_TOKEN`: a tdr MCP access token. Only `freeze` and `run` need it.
- `N8N_MCP_URL`: defaults to `https://tdr.app.n8n.cloud/mcp-server/http`.
- `BENCHM8_PUBLISH_URL`: defaults to `https://tdr.app.n8n.cloud/webhook/benchm8/publish`.

Every Benchm8 workflow needs "Available in MCP" switched on and must be published, or the MCP calls fail.

## Release-day flow

Freeze the suite once. After that, a new model release takes three commands.

```sh
benchm8 freeze --suite v1                     # once: snapshot every benchm8-test workflow
benchm8 run --suite v1 --model <new id>       # 15 tests x 3 runs for the new model
benchm8 score --suite v1                      # rebuild the leaderboard
benchm8 publish --suite v1                    # rewrite the Leaderboard and Runs tabs
```

- `run` refuses to start if any test workflow changed since the freeze. Freeze a new suite (`--suite v2`) instead of editing v1.
- `run` is resume-safe: it skips runs already in `results/v1/runs.jsonl` and retries the ones in `errors.jsonl`. Re-run the same command after a failure.
- A model id that isn't in `config/models.json` takes its vendor, prices and temperature support from OpenRouter's public model list. Add it to the file to pin the prices.
- `--tests 'bongard-*,data-orders'` limits a run to some tests, `--runs` sets runs per test (default 3) and `--concurrency` sets parallel executions (default 4).
- Without `--model`, `run` covers every subject in `config/models.json`.

## Without an MCP token

`score` and `publish` only read files. Another runner, such as Claude Code with its n8n MCP connection, can write `suites/v1/` and `results/v1/runs.jsonl` instead of `freeze` and `run`. [docs/run-record.md](docs/run-record.md) defines both formats and how the fingerprint is computed.

## Models

`config/models.json` lists the subjects (one small current model each from Anthropic, OpenAI and Google, Google's lightest tier, DeepSeek and Qwen) and the three judges. Prices are USD per token from https://openrouter.ai/api/v1/models; edit them and run `score` again to re-price every stored run. `supportsTemperature: false` sends `temperature: null` so the workflow leaves it at the model's default.

## Development

```sh
npm run typecheck
npm test
```

`src/mcp.ts` is the only file that knows the n8n MCP tool names and response shapes.
