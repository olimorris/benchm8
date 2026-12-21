import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { launchPaths, loadModels, PROJECT_ID, UsageError } from '../config.ts';
import { checkManifest, digest, type VerifyLaunch } from '../launch.ts';
import type { N8nMcp } from '../mcp.ts';
import { manifestEntry, type Manifest } from '../manifest.ts';

export async function freeze(mcp: N8nMcp, suite: string, verify?: VerifyLaunch, pilotManifest?: string) {
  const paths = launchPaths(suite, pilotManifest);
  if (existsSync(paths.suites) || existsSync(paths.results)) throw new UsageError('use a fresh launch root');
  if (!verify) throw new UsageError('freeze blocked: live dependency and Drive verification unavailable');
  const { revision, workflowIds } = await verify();
  // The pilot can share tags with launch workflows. Only snapshot the reviewed inventory.
  const snapshots = new Map<string, string>();
  const tests = [];
  for (const workflowId of workflowIds) {
    const wf = await mcp.getWorkflow(workflowId);
    if (wf.id !== workflowId) throw new Error('workflow ID mismatch');
    const entry = manifestEntry(wf);
    const { id, name, description, nodes, connections, settings, tags } = wf;
    snapshots.set(entry.testId, JSON.stringify({ id, name, description, nodes, connections, settings, tags }, null, 2) + '\n');
    tests.push(entry);
  }
  tests.sort((a, b) => a.testId.localeCompare(b.testId));
  const manifest: Manifest = { suite, projectId: PROJECT_ID, frozenAt: new Date().toISOString(), launch: revision, tests };
  checkManifest(manifest, paths, loadModels());
  mkdirSync(resolve(paths.root, 'suites'), { recursive: true });
  mkdirSync(paths.suites);
  for (const [id, snapshot] of snapshots) writeFileSync(resolve(paths.suites, id + '.json'), snapshot, { flag: 'wx' });
  const bytes = JSON.stringify(manifest, null, 2) + '\n';
  writeFileSync(paths.manifest, bytes, { flag: 'wx' });
  console.log('Frozen launch manifest: ' + digest(bytes));
}
