import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { JUDGE_WORKFLOW, PROJECT_ID, lookupOpenRouterModel, resultsDir, suiteDir, supersededReason, type ModelsConfig, type SubjectModel } from '../config.ts';
import { JUDGE_RESULT_NODE, RESULT_NODE, SUBJECT_NODES } from '../execution.ts';
import { judgesFor } from '../judges.ts';
import { driftedTests, type Manifest, type ManifestTest } from '../manifest.ts';
import type { N8nMcp } from '../mcp.ts';
import { buildRunRecord, readJudgeResult, readResult, runIdFor, temperatureFor, type RecordedJudgeScore } from '../record.ts';
import { appendJsonl, readJsonl, runKey, testMatcher, type RunRecord } from '../runs.ts';

export interface RunOptions {
  suite: string;
  models: string[];
  runs: number;
  tests?: string;
  concurrency: number;
}

export async function run(mcp: N8nMcp, config: ModelsConfig, opts: RunOptions) {
  const manifest: Manifest = JSON.parse(readFileSync(resolve(suiteDir(opts.suite), 'manifest.json'), 'utf8'));

  // Refuse to run against tests that changed since the freeze.
  const live = new Map<string, Record<string, any>>();
  for (const t of manifest.tests) {
    try {
      live.set(t.workflowId, await mcp.getWorkflow(t.workflowId));
    } catch {
      // reported as "workflow not found" below
    }
  }
  const drift = driftedTests(manifest, live);
  if (drift.length) {
    throw new Error(
      `live tests differ from the ${opts.suite} manifest; re-freeze as a new suite or revert them:\n` + drift.map((d) => `  ${d.testId}: ${d.reason}`).join('\n'),
    );
  }

  const models: SubjectModel[] = [];
  for (const id of opts.models.length ? opts.models : config.subjects.map((s) => s.id)) {
    const known = config.subjects.find((s) => s.id === id);
    if (known) models.push(known);
    else {
      const looked = await lookupOpenRouterModel(id);
      console.warn(`${id} is not in config/models.json; using OpenRouter's listed prices (${looked.promptPrice}/${looked.completionPrice} per token)`);
      models.push(looked);
    }
  }

  const tests = manifest.tests.filter((t) => testMatcher(opts.tests)(t.testId));
  const runsPath = resolve(resultsDir(opts.suite), 'runs.jsonl');
  const errorsPath = resolve(resultsDir(opts.suite), 'errors.jsonl');
  // A superseded run doesn't count as done, so it runs again; its old record stays in runs.jsonl.
  const done = new Set(
    readJsonl<RunRecord>(runsPath)
      .filter((r) => !supersededReason(r, config.subjects))
      .map((r) => runKey(r.model, r.testId, r.run)),
  );

  const jobs: Array<{ model: SubjectModel; test: ManifestTest; run: number }> = [];
  for (const model of models) for (const test of tests) for (let run = 1; run <= opts.runs; run++) {
    if (!done.has(runKey(model.id, test.testId, run))) jobs.push({ model, test, run });
  }
  const skipped = models.length * tests.length * opts.runs - jobs.length;
  console.log(`${jobs.length} runs to do (${skipped} already recorded), concurrency ${opts.concurrency}`);
  if (!jobs.length) return;

  const judgeWf = (await mcp.searchWorkflows({ projectId: PROJECT_ID, query: JUDGE_WORKFLOW })).find((w) => w.name === JUDGE_WORKFLOW);
  let ok = 0;
  let failed = 0;

  async function one(job: (typeof jobs)[number]) {
    const { model, test, run } = job;
    const runId = runIdFor(opts.suite, model.id, test.testId, run);
    try {
      const executionId = await mcp.executeWebhook(test.workflowId, { model: model.id, temperature: temperatureFor(model), runId });
      const ex = await mcp.waitForExecution(test.workflowId, executionId, [RESULT_NODE, ...SUBJECT_NODES]);
      const result = readResult(ex.execution);
      if (!result) throw new Error(`execution ${executionId} ended ${ex.status} without "${RESULT_NODE}"`);

      const judgeScores: RecordedJudgeScore[] = [];
      if (result.judge) {
        if (!judgeWf) throw new Error(`test has a judge block but "${JUDGE_WORKFLOW}" was not found`);
        for (const judge of judgesFor(model.vendor, config.judges)) {
          const jid = await mcp.executeWebhook(judgeWf.id, {
            judgeModel: judge.id,
            rubric: result.judge.rubric,
            reference: result.judge.reference,
            candidate: result.judge.candidate,
            runId,
          });
          const jex = await mcp.waitForExecution(judgeWf.id, jid, [JUDGE_RESULT_NODE]);
          const score = readJudgeResult(judge.id, jex.execution, jid);
          if (!score) throw new Error(`judge ${judge.id} execution ${jid} gave no usable "${JUDGE_RESULT_NODE}"`);
          judgeScores.push(score);
        }
      }

      const record = buildRunRecord({
        suite: opts.suite,
        model,
        run,
        fingerprint: test.fingerprint,
        workflowId: test.workflowId,
        executionId,
        executionUrl: mcp.executionUrl(test.workflowId, executionId),
        execution: ex.execution,
        judgeScores,
      });
      appendJsonl(runsPath, record);
      ok++;
      console.log(`ok   ${runId}  acc ${(record.accuracy * 100).toFixed(0)}%  ${record.secs.toFixed(1)}s  $${record.costUsd?.toFixed(5) ?? '?'}`);
    } catch (err) {
      // Not written to runs.jsonl, so the next run retries it.
      failed++;
      appendJsonl(errorsPath, { runId, model: model.id, testId: test.testId, run, error: String(err), at: new Date().toISOString() });
      console.error(`FAIL ${runId}: ${err instanceof Error ? err.message : err}`);
    }
  }

  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(opts.concurrency, jobs.length) }, async () => {
      while (next < jobs.length) await one(jobs[next++]);
    }),
  );
  console.log(`done: ${ok} recorded, ${failed} failed (see ${errorsPath}; re-run to retry)`);
}
