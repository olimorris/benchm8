import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PROJECT_ID, TEST_TAG, suiteDir } from '../config.ts';
import type { N8nMcp } from '../mcp.ts';
import { manifestEntry, type Manifest } from '../manifest.ts';

export async function freeze(mcp: N8nMcp, suite: string) {
  const found = await mcp.searchWorkflows({ projectId: PROJECT_ID, tags: [TEST_TAG] });
  if (!found.length) throw new Error(`no workflows tagged ${TEST_TAG} in project ${PROJECT_ID}`);
  const dir = suiteDir(suite);
  mkdirSync(dir, { recursive: true });

  const tests = [];
  for (const summary of found) {
    const wf = await mcp.getWorkflow(summary.id);
    const entry = manifestEntry(wf);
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
