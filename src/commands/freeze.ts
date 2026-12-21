import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PROJECT_ID, suiteDir } from '../config.ts';
import type { N8nMcp } from '../mcp.ts';
import { manifestEntry, type Manifest } from '../manifest.ts';

type Roster = { projectId: string; tests: Pick<Manifest['tests'][number], 'testId' | 'workflowId'>[] };

/** Resolve only reviewed IDs. A name match could be a trial draft. */
export async function collectTests(mcp: Pick<N8nMcp, 'searchWorkflows' | 'getWorkflow'>, roster: Roster) {
  if (roster.projectId !== PROJECT_ID || !Array.isArray(roster.tests) || !roster.tests.length) {
    throw new Error('Missing or invalid Benchm8 roster');
  }
  const available = new Set((await mcp.searchWorkflows({ projectId: PROJECT_ID })).map(w => w.id));
  const ids = new Set<string>();
  const snapshots = [];
  for (const { workflowId, testId } of roster.tests) {
    if (ids.has(testId)) throw new Error('Duplicate test: ' + testId);
    if (!available.has(workflowId)) throw new Error('Missing workflow: ' + workflowId);
    available.delete(workflowId);
    ids.add(testId);
    const wf = await mcp.getWorkflow(workflowId);
    const entry = manifestEntry(wf);
    if (entry.workflowId !== workflowId || entry.testId !== testId || !/^[a-z0-9]+-[a-z0-9-]+$/.test(testId)) {
      throw new Error('Workflow identity mismatch: ' + workflowId);
    }
    snapshots.push({ wf, entry });
  }
  return snapshots;
}

export async function freeze(mcp: N8nMcp, suite: string, fromSuite = 'v1') {
  if (![suite, fromSuite].every(s => /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(s)) || suite === fromSuite) {
    throw new Error('Choose a new suite name and a separate source suite');
  }
  const roster = JSON.parse(readFileSync(resolve(suiteDir(fromSuite), 'manifest.json'), 'utf8'));
  if (roster.suite !== fromSuite) throw new Error('Source suite mismatch');
  const snapshots = await collectTests(mcp, roster);
  const dir = suiteDir(suite);
  mkdirSync(dir); // Never overwrite a frozen suite.
  const tests = [];
  for (const { wf, entry } of snapshots) {
    const { id, name, description, nodes, connections, settings, tags } = wf;
    writeFileSync(resolve(dir, `${entry.testId}.json`), JSON.stringify({ id, name, description, nodes, connections, settings, tags }, null, 2) + '\n');
    tests.push(entry);
    console.log(`froze ${entry.testId}  ${entry.fingerprint.slice(0, 19)}...`);
  }
  tests.sort((a, b) => a.testId.localeCompare(b.testId));
  const manifest: Manifest = { suite, projectId: PROJECT_ID, frozenAt: new Date().toISOString(), tests };
  writeFileSync(resolve(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(`${tests.length} tests written to ${dir}`);
}
