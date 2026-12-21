import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectTests } from '../src/commands/freeze.ts';
import { PROJECT_ID } from '../src/config.ts';

const roster = { projectId: PROJECT_ID, tests: [{ workflowId: 'original', testId: 'data-orders' }] };
const mcp = {
  async searchWorkflows() {
    return ['draft', 'original'].map(id => ({ id, name: 'Orders', tags: [] }));
  },
  async getWorkflow(id: string) {
    return { id, name: 'Orders', nodes: [{ name: 'Benchm8 Trigger', parameters: { path: 'benchm8/data-orders' } }], connections: {} };
  },
};

test('untagged workflows are selected by saved ID, not a matching name', async () => {
  const result = await collectTests(mcp, roster);
  assert.deepEqual(result.map(r => r.entry.workflowId), ['original']);
});

test('missing, duplicate and reassigned workflows stop the snapshot', async () => {
  await assert.rejects(collectTests({ ...mcp, searchWorkflows: async () => [] }, roster), /missing/i);
  await assert.rejects(collectTests(mcp, { ...roster, tests: [...roster.tests, ...roster.tests] }), /duplicate/i);
  await assert.rejects(collectTests(mcp, { ...roster, tests: [{ workflowId: 'original', testId: 'data-other' }] }), /mismatch/i);
});
