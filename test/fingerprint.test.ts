import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fingerprint } from '../src/fingerprint.ts';
import { driftedTests, manifestEntry, type Manifest } from '../src/manifest.ts';

const workflow = () => ({
  id: 'wf1',
  name: 'Benchm8 · data · orders',
  nodes: [
    { id: 'n1', name: 'Benchm8 Trigger', type: 'n8n-nodes-base.webhook', typeVersion: 2, position: [0, 0], parameters: { path: 'benchm8/data-orders', httpMethod: 'POST' } },
    { id: 'n2', name: 'Check answer', type: 'n8n-nodes-base.code', typeVersion: 2, position: [200, 0], parameters: { jsCode: 'return [{ json: { expected: 1234.5 } }]' } },
  ],
  connections: { 'Benchm8 Trigger': { main: [[{ node: 'Check answer', type: 'main', index: 0 }]] } },
});

test('fingerprint ignores key order, node order, canvas position and node ids', () => {
  const a = workflow();
  const b = workflow();
  b.nodes.reverse();
  b.nodes[0] = { parameters: b.nodes[0].parameters, position: [999, 999], typeVersion: 2, type: b.nodes[0].type, name: b.nodes[0].name, id: 'other' } as any;
  assert.equal(fingerprint(a), fingerprint(b));
});

test('changing an expected answer changes the fingerprint', () => {
  const b = workflow();
  b.nodes[1].parameters = { jsCode: 'return [{ json: { expected: 1234.6 } }]' };
  assert.notEqual(fingerprint(workflow()), fingerprint(b));
});

test('rewiring nodes changes the fingerprint', () => {
  const b = workflow();
  b.connections = {} as any;
  assert.notEqual(fingerprint(workflow()), fingerprint(b));
});

test('the manifest entry takes its testId and category from the trigger path', () => {
  const e = manifestEntry(workflow());
  assert.equal(e.testId, 'data-orders');
  assert.equal(e.category, 'data');
});

test('a workflow without a benchm8 trigger path cannot be frozen', () => {
  const wf = workflow();
  wf.nodes[0].parameters.path = 'something-else';
  assert.throws(() => manifestEntry(wf));
});

test('drift check reports changed and missing tests and passes untouched ones', () => {
  const frozen = manifestEntry(workflow());
  const other = { ...frozen, testId: 'data-gone', workflowId: 'wf2' };
  const manifest: Manifest = { suite: 'v1', projectId: 'p', frozenAt: '', tests: [frozen, other] };

  assert.deepEqual(driftedTests(manifest, new Map([['wf1', workflow()], ['wf2', workflow()]])), []);

  const edited = workflow();
  edited.nodes[1].parameters = { jsCode: 'return []' };
  const drift = driftedTests(manifest, new Map([['wf1', edited]]));
  assert.deepEqual(drift.map((d) => d.testId).sort(), ['data-gone', 'data-orders']);
});
