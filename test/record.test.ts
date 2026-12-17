import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRunRecord } from '../src/record.ts';
import { judgesFor } from '../src/judges.ts';
import { executionIdOf } from '../src/mcp.ts';
import { testMatcher } from '../src/runs.ts';
import { testExecution } from './fixtures.ts';

const haiku = { id: 'anthropic/claude-haiku-5.5', vendor: 'anthropic', promptPrice: 0.000001, completionPrice: 0.000005, supportsTemperature: false };

const build = (judge: boolean, judgeScores: any[] = []) =>
  buildRunRecord({
    suite: 'v1', model: haiku, run: 2, fingerprint: 'sha256:abc', workflowId: 'wf1', executionId: '901',
    executionUrl: 'https://tdr.app.n8n.cloud/workflow/wf1/executions/901', execution: testExecution({ judge }), judgeScores,
  });

test('run record sums every Subject Model call for tokens, time and cost', () => {
  const rec = build(false);
  assert.equal(rec.subjectCalls, 2);
  assert.equal(rec.promptTokens, 2500);
  assert.equal(rec.completionTokens, 300);
  assert.equal(rec.secs, 2);
  // 2500 x 0.000001 + 300 x 0.000005
  assert.ok(Math.abs(rec.costUsd! - 0.004) < 1e-12);
});

test('run record reads tokens and time from whichever subject model node the router picked', () => {
  const ex = testExecution();
  const rd = ex.data.resultData.runData as any;
  rd['Subject Model (Anthropic)'] = rd['Subject Model'];
  delete rd['Subject Model'];
  const rec = buildRunRecord({ suite: 'v1', model: haiku, run: 1, fingerprint: '', workflowId: '', executionId: '', executionUrl: '', execution: ex, judgeScores: [] });
  assert.equal(rec.subjectCalls, 2);
  assert.equal(rec.promptTokens, 2500);
  assert.equal(rec.secs, 2);
});

test('run record scores accuracy with the judges when the test has a judge block', () => {
  assert.ok(Math.abs(build(false).accuracy - 6 / 7) < 1e-9);
  const rec = build(true, [{ judgeModel: 'openai/x', total: 6, max: 9 }, { judgeModel: 'google/y', total: 9, max: 9 }]);
  assert.ok(Math.abs(rec.accuracy - 0.85) < 1e-9);
  assert.equal(rec.judgePoints, 3);
});

test('run record identifies the run and sends null temperature to models that reject it', () => {
  const rec = build(false);
  assert.equal(rec.testId, 'data-orders');
  assert.equal(rec.runId, 'v1:anthropic/claude-haiku-5.5:data-orders:r2');
  assert.equal(rec.temperature, null);
});

test('a run with no token usage reported has unknown cost rather than zero cost', () => {
  const ex = testExecution();
  for (const run of ex.data.resultData.runData['Subject Model']) delete (run.data.ai_languageModel[0][0].json as any).tokenUsage;
  const rec = buildRunRecord({ suite: 'v1', model: haiku, run: 1, fingerprint: '', workflowId: '', executionId: '', executionUrl: '', execution: ex, judgeScores: [] });
  assert.equal(rec.costUsd, null);
});

test('an execution that never reached Benchm8 Result is not recorded', () => {
  const ex = testExecution();
  delete (ex.data.resultData.runData as any)['Benchm8 Result'];
  assert.throws(() => buildRunRecord({ suite: 'v1', model: haiku, run: 1, fingerprint: '', workflowId: '', executionId: '', executionUrl: '', execution: ex, judgeScores: [] }));
});

const judges = [{ id: 'anthropic/j', vendor: 'anthropic' }, { id: 'openai/j', vendor: 'openai' }, { id: 'google/j', vendor: 'google' }];

test('a judge never scores its own vendor; other vendors get all three judges', () => {
  assert.deepEqual(judgesFor('anthropic', judges).map((j) => j.vendor), ['openai', 'google']);
  assert.equal(judgesFor('deepseek', judges).length, 3);
});

test('--tests globs match whole test ids, with commas for several', () => {
  const m = testMatcher('bongard-*,data-orders');
  assert.equal(m('bongard-invoice-approval'), true);
  assert.equal(m('data-orders'), true);
  assert.equal(m('data-orders-2'), false);
  assert.equal(m('tooluse-bongard-x'), false);
});

test('execution id is read from the likely execute_workflow reply shapes', () => {
  assert.equal(executionIdOf({ executionId: '42' }), '42');
  assert.equal(executionIdOf({ execution: { id: 43 } }), '43');
  assert.equal(executionIdOf({ text: 'Execution started. Execution ID: 44' }), '44');
  assert.equal(executionIdOf({ text: 'nothing here' }), null);
});
