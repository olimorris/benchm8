import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspect, panel, tests, type Json } from '../src/trial-inputs.ts';
import { runTrial, type Phase, type Request, type TrialHost } from '../src/sol-runner.ts';

function fixture(t: TestContext) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'sol-runner-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const tools = Array.from({ length: 7 }, (_, i) => ({ id: 'tool' + i, active: true, activeVersionId: 'v', versionId: 'v',
    nodes: ['executeWorkflowTrigger', 'code'].map(n => ({ type: 'n8n-nodes-base.' + n })) }));
  const workflows: Json[] = ['payout', 'sla', 'meeting', 'visual', 'text', 'communication', 'rule'].map((id, i) => ({
    id, versionId: 'v', active: false, canExecute: true,
    connections: { 'Ask Subject Model': { main: [[{ node: 'Download Answer Key' }]] } },
    nodes: [
      { name: 'Benchm8 Trigger', type: 'webhook', parameters: { path: 'benchm8/sol-trial/' + id, httpMethod: 'POST' } },
      { name: i < 5 ? 'Subject Model (OpenAI)' : 'Judge Model', type: 'test.lmChat',
        parameters: { model: i < 5 ? { value: 'gpt-6.2-sol' } : panel.join(','), options: { maxRetries: 0 } } },
      { name: 'Judge scores schema', type: 'schema', parameters: { autoFix: false } },
      { name: 'List Problem Files', type: 'files', parameters: { filter: { folderId: { value: 'practice' } } } },
      ...tools.map(w => ({ type: 'test.toolWorkflow', parameters: { workflowId: { value: w.id } } })),
    ],
  }));
  const files = ['answer.json', 'sheet.png', 'twin.json', ...[1, 2, 3, 4].map(i => 'query-' + i + '.png')]
    .map(title => ({ title, id: title, parentId: 'practice', visibility: 'PRIVATE', modifiedTime: 'v', content: title === 'answer.json' ? Buffer.from(JSON.stringify({
      rule: 'reference', queries: ['right', 'left', 'right', 'left'],
    })).toString('base64') : 'YQ==' }));
  const snapshot = { workflows, tools, files };
  const pin = inspect(snapshot).pin;
  const requests: Request[] = [];
  const host: TrialHost = {
    inventory: async () => snapshot,
    async start(req) {
      assert.equal(req.executionMode, 'manual');
      requests.push(req);
      return String(requests.length);
    },
    async receipt(workflowId, id) {
      const body = requests[Number(id) - 1].inputs.webhookData.body;
      const i = workflows.findIndex(w => w.id === workflowId);
      const runData: Json = {};
      const add = (name: string, json: Json, edge = 'main') => {
        runData[name] = [{ data: { [edge]: [[{ json }]] } }];
      };
      add('Benchm8 Trigger', { body });
      add(i < 5 ? 'Subject Model (OpenAI)' : 'Judge Model', { tokenUsage: { promptTokens: 100, completionTokens: 10 } }, 'ai_languageModel');
      if (i < 5) {
        const test = tests[i];
        const checks = Array.from({ length: [9, 9, 1, 4, 4][i] }, (_, k) => ({
          name: i < 3 ? 'item' : 'query-' + (k + 1) + (k % 2 ? ' is left (model: left)' : ' is right (model: right)'), passed: true, points: k ? 1 : test.points - [8, 8, 0, 3, 3][i],
        }));
        add('Benchm8 Result', { testId: test.id, category: test.id.split('-')[0], output: 'sample', checks,
          pointsScored: test.points, pointsAvailable: test.points,
          judge: { reference: 'reference', candidate: 'example', points: test.share ?? 1.5 } });
        if (i === 2) add('Tool-use Agent', { intermediateSteps: [{ action: {}, observation: 'ok' }] });
      } else {
        const scores = body.rubric.map((r: Json) => ({ criterion: r.criterion, score: 3, reason: 'clear' }));
        add('Score candidate against rubric', { output: { scores } });
        add('Benchm8 Judge Result', { judgeModel: body.judgeModel, runId: body.runId, scores, total: 6, max: 6,
          verdict: 'partial', reason: 'over-restricted' });
      }
      return { execution: { id, workflowId, status: 'success' }, data: { resultData: { runData } } };
    },
  };
  const run = (phase: Phase, stopUsd = 1) => runTrial(host, { root, pin, phase, stopUsd });
  return { host, requests, files, workflows, run };
}

test('separate approvals, manual-only dispatch, multiplicative twins and entirely offline replay', async t => {
  const { run, requests, host } = fixture(t);
  await assert.rejects(run('sample'), /Calibration/);
  await run('calibrate');
  assert.deepEqual(requests.map(r => r.workflowId), Array(4).fill('communication'));
  const result = await run('sample');
  assert.equal(requests.length, 19);
  assert.deepEqual(result.results?.map(r => r.accuracy), [1, 1, 1, 0.5, 0.5]);
  assert.equal(requests.filter(r => r.workflowId === 'rule').length, 4);
  host.inventory = host.start = host.receipt = async () => { throw new Error('network'); };
  assert.deepEqual(await run('replay'), result);
});

test('an interrupted poll resumes by ID and does not pay twice', async t => {
  const { host, requests, run } = fixture(t);
  const receipt = host.receipt;
  host.receipt = async () => { throw new Error('timeout'); };
  await assert.rejects(run('calibrate'), /timeout/);
  host.receipt = receipt;
  await run('calibrate');
  assert.equal(requests.length, 4);
});

test('a lost dispatch reply blocks retries', async t => {
  const { host, run } = fixture(t);
  let calls = 0;
  host.start = async () => { calls++; throw new Error('lost'); };
  await assert.rejects(run('calibrate'), /lost/);
  await assert.rejects(run('calibrate'), /Unresolved/);
  assert.equal(calls, 1);
});

test('a changed Drive file, missing judge or published draft blocks dispatch', async t => {
  const { files, workflows, run, requests } = fixture(t);
  const original = files[0].content;
  files[0].content = 'Yg==';
  await assert.rejects(run('calibrate'), /revision/);
  files[0].content = original;
  workflows[0].active = true;
  await assert.rejects(run('calibrate'), /Unsafe draft/);
  workflows[0].active = false;
  workflows.pop();
  await assert.rejects(run('calibrate'), /Missing rule judge/);
  assert.equal(requests.length, 0);
});

test('cost stop prevents a second execution and usage gaps cannot be treated as free', async t => {
  const { host, run, requests } = fixture(t);
  await assert.rejects(run('calibrate', 0.00001), /Spend stop/);
  assert.equal(requests.length, 1);
  const receipt = host.receipt;
  host.receipt = async (...args) => {
    const ex = await receipt(...args);
    delete ex.data.resultData.runData['Judge Model'];
    return ex;
  };
  await assert.rejects(run('calibrate'), /No usage/);
  assert.equal(requests.length, 2);
});

test('judges disagreeing on a perfect label set pause before the text twin', async t => {
  const { host, run, requests } = fixture(t);
  const receipt = host.receipt;
  host.receipt = async (...args) => {
    const ex = await receipt(...args);
    if (args[2] === 'visual-1') ex.data.resultData.runData['Benchm8 Judge Result'][0].data.main[0][0].json.verdict = 'incorrect';
    return ex;
  };
  await run('calibrate');
  const result = await run('sample');
  assert.equal(result.review, 'bongard-practice-001');
  assert.equal(result.results?.at(-1)?.accuracy, null);
  assert.ok(!requests.some(r => r.workflowId === 'text'));
});

test('audit explains a failed calibration offline without accepting expanded names for Sol', async t => {
  const { host, run, requests } = fixture(t);
  const receipt = host.receipt;
  host.receipt = async (...args) => {
    const ex = await receipt(...args);
    const data = ex.data.resultData.runData;
    const result = data['Benchm8 Judge Result'][0].data.main[0][0].json;
    if (args[2] === 'probe-0-0') {
      result.scores[1].score = 2;
      result.total = 5;
    }
    if (args[2] === 'probe-1-1') {
      const rubric = data['Benchm8 Trigger'][0].data.main[0][0].json.body.rubric;
      data['Score candidate against rubric'][0].data.main[0][0].json.output.scores =
        result.scores.map((s: Json, i: number) => ({ ...s, criterion: s.criterion + ' - ' + rubric[i].description }));
    }
    return ex;
  };
  await assert.rejects(run('calibrate'), /Malformed/);
  await assert.rejects(run('sample'), /Malformed/);
  assert.equal(requests.length, 4);
  host.inventory = host.start = host.receipt = async () => { throw new Error('network'); };
  const report = await run('audit');
  assert.deepEqual(report.calibration, [[[3, 2], [3, 3]], [[3, 3], [3, 3]]]);
  assert.deepEqual(report.expandedNames, ['probe-1-1']);
  assert.equal(report.matched, false);
});
