# Benchm8

Benchm8 is an internal n8n benchmark for LLMs. It answers one question for an n8n customer: when company Y ships model X, how much better, cheaper or faster does it run the business processes I automate in n8n?

Every test is an n8n workflow in the "Benchm8" project on tdr.app.n8n.cloud. This CLI freezes those workflows into a suite, runs each model through each test, has other vendors' models judge the open-ended answers, and turns the results into a leaderboard in a Google Sheet.

## Score

Each model gets three numbers per run: accuracy, cost and speed.

- **Accuracy**: points from deterministic checks in the workflow, plus judge points where a test has a rubric. Judges are strong models from Anthropic, OpenAI and Google, and none scores a model from its own vendor.
- **Cost**: tokens used by the "Subject Model" node times the per-token prices in `config/models.json`.
- **Speed**: time spent in the "Subject Model" node, so tool time doesn't count against the model.

Each category (bongard, data, tooluse) counts the same in all three, however many tests it has (v1 has 10 bongard, 5 data and 5 tooluse tests):

- accuracy = mean of the category accuracies, where a category's accuracy is the mean over its tests of each test's mean run accuracy
- cost per task = mean of the category mean costs per run
- speed per task = mean of the category median run times

They combine as `Benchm8 = accuracy x (0.7 + 0.3 x E)`, where E is the mean of a cost score and a speed score on fixed log scales ($0.0001 to $1 per task, 0.5 s to 120 s). The anchors are fixed, so adding a model never moves anyone else's score. `src/scoring.ts` has the formulas.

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

`config/models.json` lists the subjects (one small current model each from Anthropic, OpenAI and Google, Google's lightest tier, DeepSeek and Qwen) and the three judges. Prices are USD per token from https://openrouter.ai/api/v1/models; edit them and run `score` again to re-price. `supportsTemperature: false` sends `temperature: null` so the workflow leaves it at the model's default.

## Development

```sh
npm run typecheck
npm test
```

`src/mcp.ts` is the only file that knows the n8n MCP tool names and response shapes.
