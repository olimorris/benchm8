# Five-test Sol trial

Run `node tools/sol-trial.ts` with the private December pilot records to estimate spend. This command never calls a model. It uses the configured prices and 90 Sol usage records. For the new problems it uses the mean for each representation, not a selected easy example. Judge usage wasn't recorded. The scenario allows 3,000 input and 1,000 output tokens per judge per test, including both Opus and Carbon on every test. It excludes retries, is not a cap and may underestimate reasoning tokens.

## Before any calls

1. Keep the pilot unchanged. Use separate, verified workflow IDs, private assets and a separate result directory. Check the SLA workflow settings against the snapshot. Confirm the meeting tools are simulated. Never send real invitations or email.
2. Use payout reconciliation, SLA business hours, meeting scheduling and one new visual/text pair. Use the first pair in a separately reviewed practice draw, outside the final 30. Have reviewers solve each format separately without the key and reject conflicting plausible rules. Do not select by Sol performance.
3. Keep the three business tests' structured checks and point weights. Use only the communication judge for clarity and usefulness. The pilot Judge assumes a complete reference and has automatic retries, so it must not be used. Missing drafts and empty answers receive no communication credit and skip the panel.
4. Record the actual draft, tool observations and judge inputs privately for review. Existing checks cannot establish that every claim in prose is true. Compare the prose to source facts manually before expanding. Do not award factual credit for polished prose.
5. Verify model routing, current prices, token limits, stop conditions and explicit spending approval. Disable automatic retries. Require separate approval for live staging and paid calls.

## Investigating a failed check

Run `node tools/sol-step.ts audit <digest>` against the four saved calibration receipts. This reads only local files. It reports scores, estimated costs and any criterion names that include the exact rubric description after “ - ”. Only the diagnostic accepts that format, and it reports a failed check. It cannot clear the trial to run.

The first check changed the answer itself. Adding an amount can clarify which payment to investigate, so a different clarity score does not establish that a judge penalised facts missing from its brief.

Proposed replacement (not enabled): give each judge the **same answer** containing the verified amount twice. Keep the audience, instructions and rubric fixed. Include the amount in one brief and omit it from the other. Require identical scores per criterion within each judge, exact criterion names and no factual grading in the reasons. Check the reasons manually. A pass is a smoke test, not evidence of general fairness. Use a fresh private directory and separate approval; never overwrite the failed check.

## After the sample

Keep these five runs out of the leaderboard. Check every answer, tool result, judge reason and usage record. Reproduce the score offline and test interruption and resume without additional calls. Stop on any mismatch. Before 210 runs, finish the other business rubrics, review all 30 pairs and freeze the complete configuration. Seek a new budget approval. If the benchmark changes after validation, rerun Sol on the final version before comparing models.

## Scoring the practice pair

Code compares four labels against the same private key for both formats. Two or fewer correct labels earn 0, three earn 0.5 and four earn 1. Multiply that credit by the rule score. A correct or equivalent explanation earns 1, a partial explanation 0.5, and a missing or unanimously incorrect explanation 0. For example, three correct labels and a partial explanation earn 0.25. Retain raw accuracy even when the product is zero. The 1.5-point field in the pilot-style workflow output has no effect on the trial.

Send only the written rule, reference and semantic rubric to the rule panel, without labels, vendor or previous verdicts. Require both judges to agree. A plausible alternative rule or any disagreement stops the sample with a null score. Review the examples and queries privately; do not silently resolve a tie, average conflicting verdicts or change the key. If ambiguous, reject the pair and start a separately approved trial. This method does not apply to the separate invoice experiment or change December results.

## Running through Werk

This is a supervised, manual-only sample, not the production CLI or the full validation run. Do not publish a workflow. Use the connected TDR and Drive MCP servers, not a production webhook. The service names in the driver are n8n_tdr and google-drive.

1. In the ignored, owner-only directory `results/pilot/sol-practice/` (mode 0700), prepare `current.json` (0600) from reviewed MCP reads. It contains workflows (payout, SLA, meeting, visual, text, communication, rule in that order), tools (the meeting subworkflows in node order) and files (the seven practice files with ID, title, parentId, visibility, modifiedTime and base64 content). Never commit the inventory, execution data or answers. A six-draft inventory can be inspected but cannot execute.
2. The operator calls `solStep({ fs, sh, call })` from `tools/sol-werk.mjs` with Werk's helpers. It refreshes the inventory and returns a digest. The local equivalent for checking a snapshot is `node tools/sol-step.ts inspect`. Review the actual workflows, tool code, credentials, private Drive bytes, model prices and limits before approving the digest. An inventory digest detects drift; it cannot authenticate a malicious initial snapshot or lock a service during execution.
3. Only after approval, pass a second argument with phase `calibrate` and approval `calibrate:<digest>:<USD stop>`. Each step dispatches at most one manual execution or polls an existing ID. Use the same phase until stop. Each of two non-OpenAI judges scores two near-identical summaries, one with an independently verified extra amount. Inspect the reasons. Different criterion scores block Sol. No Sol calls are possible in this phase.
4. Require separate approval for `sample:<digest>:<USD stop>` with phase `sample`. Both cost stops are cumulative from the start of calibration. They prevent the next dispatch after the recorded cost reaches the threshold; they cannot cap an in-flight call or guarantee invoice prices. Estimates may be used when reported by n8n. There are five subject workflow executions and at most ten judge executions in this phase. One agent workflow can invoke the model several times. Stop on unexpected output or an execution error. No automatic retries.
5. Each dispatch first saves an exclusive request, then its execution ID, then the response. After interruption, poll the saved ID; a request without an ID requires manual reconciliation in TDR. Never delete a request to retry. Replay with `node tools/sol-step.ts replay <digest>` without MCP. Receipts include the draft, tool observations and judge evidence. Never send this sample to a leaderboard. Use one private directory for one trial only.

The separate rule judge must accept the trial rubric, candidate and reference, return the runId and judgeModel unchanged, and give a verdict (correct, partial, incorrect or alternative) and reason in Benchm8 Judge Result. It must not treat an unsupported comparison as incorrect. Require an explicit contradiction for an incorrect verdict. Use the same model allow-list as the communication judge, with retries and parser repair disabled.
