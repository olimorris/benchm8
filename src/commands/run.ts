import { mkdirSync, rmdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { launchPaths, UsageError, type ModelsConfig, type SubjectModel } from '../config.ts';
import { canonicalJson } from '../fingerprint.ts';
import { loadLaunch, type VerifyLaunch } from '../launch.ts';
import { JUDGE_RESULT_NODE, RESULT_NODE, SUBJECT_NODES } from '../execution.ts';
import { judgesFor } from '../judges.ts';
import { driftedTests, type ManifestTest } from '../manifest.ts';
import type { N8nMcp } from '../mcp.ts';
import { buildRunRecord, readJudgeResult, readResult, runIdFor, temperatureFor, type RecordedJudgeScore } from '../record.ts';
import { appendJsonl, runKey } from '../runs.ts';

export interface RunOptions {
  suite: string;
  models: string[];
  runs: number;
  tests?: string;
  concurrency: number;
}

export async function run(mcp: N8nMcp, config: ModelsConfig, opts: RunOptions, verify?: VerifyLaunch, pilotManifest?: string) {
  const paths = launchPaths(opts.suite, pilotManifest);
  if (opts.runs !== 3 || opts.tests !== undefined || new Set(opts.models).size !== opts.models.length ||
      opts.models.some(id => !config.subjects.some(s => s.id === id))) throw new UsageError('launch requires all tests, 3 repeats and distinct frozen subjects');
  if (!verify) throw new UsageError('run blocked: live dependency and Drive verification unavailable');
  const lock = resolve(paths.root, '.run-lock');
  mkdirSync(lock);
  try {
    await batch(mcp, config, opts, paths, verify);
  } finally {
    rmdirSync(lock);
  }
}

async function batch(mcp: N8nMcp, config: ModelsConfig, opts: RunOptions, paths: ReturnType<typeof launchPaths>, verify: VerifyLaunch) {
  const { manifest, launch, revision, done, executions } = loadLaunch(paths, config);
  const verified = await verify();
  if (canonicalJson(verified.revision) !== canonicalJson(revision) || !verified.judgeId ||
      canonicalJson(verified.workflowIds.slice().sort()) !== canonicalJson(manifest.tests.map(t => t.workflowId).sort())) {
    throw new Error('live dependency or asset mismatch');
  }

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
      `live tests differ from the ${opts.suite} manifest; review drift before creating a new launch root:\n` + drift.map((d) => `  ${d.testId}: ${d.reason}`).join('\n'),
    );
  }

  const models = config.subjects.filter(s => !opts.models.length || opts.models.includes(s.id));
  const tests = manifest.tests;
  const { runs: runsPath, errors: errorsPath } = paths;

  const jobs: Array<{ model: SubjectModel; test: ManifestTest; run: number }> = [];
  for (const model of models) for (const test of tests) for (let run = 1; run <= opts.runs; run++) {
    if (!done.has(runKey(model.id, test.testId, run))) jobs.push({ model, test, run });
  }
  const skipped = models.length * tests.length * opts.runs - jobs.length;
  console.log(`${jobs.length} runs to do (${skipped} already recorded), concurrency ${opts.concurrency}`);
  if (!jobs.length) return;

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

      if (result.testId !== test.testId || result.category !== test.category || !executionId || executions.has(executionId)) {
        throw new Error('mismatched or duplicate workflow result');
      }
      executions.add(executionId);
      const judgeScores: RecordedJudgeScore[] = [];
      if (result.judge) {
        for (const judge of judgesFor(model.vendor, config.judges)) {
          const jid = await mcp.executeWebhook(verified.judgeId, {
            judgeModel: judge.id,
            rubric: result.judge.rubric,
            reference: result.judge.reference,
            candidate: result.judge.candidate,
            runId,
          });
          const jex = await mcp.waitForExecution(verified.judgeId, jid, [JUDGE_RESULT_NODE]);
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
      appendJsonl(runsPath, { ...record, launch });
      ok++;
      console.log(`ok   ${runId}  acc ${(record.accuracy * 100).toFixed(0)}%  ${record.secs.toFixed(1)}s  $${record.costUsd?.toFixed(5) ?? '?'}`);
    } catch (err) {
      // Not written to runs.jsonl, so the next run retries it.
      failed++;
      appendJsonl(errorsPath, { launch, suite: opts.suite, workflowId: test.workflowId, fingerprint: test.fingerprint, runId, model: model.id, testId: test.testId, run, error: String(err), at: new Date().toISOString() });
      console.error(`FAIL ${runId}: ${err instanceof Error ? err.message : err}`);
    }
  }

  let next = 0;
  const workers = await Promise.allSettled(
    Array.from({ length: Math.min(opts.concurrency, jobs.length) }, async () => {
      while (next < jobs.length) await one(jobs[next++]);
    }),
  );
  for (const worker of workers) if (worker.status === 'rejected') throw worker.reason;
  if (failed) throw new Error(`incomplete batch: ${failed} failed; see ${errorsPath}`);
  console.log(`done: ${ok} recorded`);
}
