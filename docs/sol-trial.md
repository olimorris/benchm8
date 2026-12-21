# Five-test Sol trial

Run `node tools/sol-trial.ts` with the private December pilot records to estimate spend. This command never calls a model. It uses the configured prices and 90 Sol usage records. For the new problems it uses the mean for each representation, not a selected easy example. Judge usage wasn't recorded. The scenario allows 3,000 input and 1,000 output tokens per judge per test, including both Opus and Carbon on every test. It excludes retries, is not a cap and may underestimate reasoning tokens.

## Before any calls

1. Keep the pilot unchanged. Use separate, verified workflow IDs, private assets and a separate result directory. Check the SLA workflow settings against the snapshot. Confirm the meeting tools are simulated. Never send real invitations or email.
2. Use payout reconciliation, SLA business hours, meeting scheduling and one new visual/text pair. Use the first pair in a separately reviewed practice draw, outside the final 30. Have reviewers solve each format separately without the key and reject conflicting plausible rules. Do not select by Sol performance.
3. Wire trialResult into the isolated runner before it submits the three business answers to judges. Keep the structured checks and point weights. For the pair, score labels by code and judge the explanation separately. This PR does not connect the runner. Do not use the pilot Judge for these three tests: its system prompt treats the reference as ground truth and withholds credit for other claims. Use an isolated judge with communication-only instructions. Check it against two equally clear summaries with and without an extra verified amount before spending on Sol. Give missing drafts and empty answers zero qualitative credit without a judge call.
4. Record the actual draft, tool observations and judge inputs privately for review. Existing checks cannot establish that every claim in prose is true. Compare the prose to source facts manually before expanding. Do not award factual credit for polished prose.
5. Verify model routing, current prices, token limits, stop conditions and explicit spending approval. Disable automatic retries. Require separate approval for live staging and paid calls.

## After the sample

Keep these five runs out of the leaderboard. Check every answer, tool result, judge reason and usage record. Reproduce the score offline and test interruption and resume without additional calls. Stop on any mismatch. Before 210 runs, finish the other business rubrics, review all 30 pairs and freeze the complete configuration. Seek a new budget approval. If the benchmark changes after validation, rerun Sol on the final version before comparing models.
