# n8n limitations found while building Benchm8

Things in n8n that got in the way, worked around, or changed the design. Limits of the benchmark method itself are in the white paper (Discussion and Limitations).

## Agents (the new first-class kind)

- **They can't read images through OpenRouter.** The Bongard tests had to use the AI Agent node instead, so the visual category tests the older agent node, not the new Agents.
- **About 20k tokens of system prompt on every call.** That overhead would dominate the token cost of short tasks and distort the cost pillar, so it ruled them out for measuring models fairly.
- **The MCP server can archive an Agent but not restore it.** Restoring needs the n8n UI.

## AI nodes and OpenRouter

- **Failed model replies look like empty answers.** When OpenRouter returns `finish_reason: "error"`, the OpenRouter chat node doesn't raise an error or retry, so the agent ends silently with an empty reply. This hit Gemini 3.5 Flash Lite on every tool-use run: Google returned `MALFORMED_RESPONSE` for a broken tool call. A run that died this way can't be told apart from a model that chose to say nothing.
- **Possible cause, not confirmed:** n8n doesn't pass Gemini's `reasoning_details` (thought signatures) back between agent turns, which may make broken tool calls more likely on Gemini 3.x.
- **A slow model fails on the node timeout.** Each Subject Model node gives up after 5 minutes and retries twice, so a reply that takes longer ends as `ERROR: Request timed out.` after about 15 minutes. Gemini 4 Neon hit this on all three Payout reconciliation runs, which score as failed cases. The node reports no tokens for a timed-out call, so those runs' token cost is unknown and the leaderboard marks the model's cost as incomplete.
- **No time to first token.** Execution time per node is the only timing available, and it includes OpenRouter's provider routing and load.
- **So speed is recorded but not scored.** Frontier models run on vendor APIs and the rest through OpenRouter, and the two routes' latency isn't comparable and varies with load, so model time stays out of the Benchm8 score (λ = 0). Scoring it is a candidate for v2.

## n8n MCP server

- **Heavy rate limiting.** "Too many requests" capped a full run at roughly 2-4 workflow runs a minute, because `execute_workflow` returns at once and the result has to be polled with `get_workflow_execution`. 540 runs took about 4 hours. A wait-for-result option on `execute_workflow` would remove most of the polling.
- **No way to delete folders**, and workflows can only be archived, not deleted. Keeping a project tidy needs the UI.
- **Workflow descriptions are capped at 255 characters.**

## Outside n8n

- **Google Drive search lags uploads by about 5 minutes.** Listing a folder directly is up to date.
