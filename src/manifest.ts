import { fingerprint } from './fingerprint.ts';
import { TRIGGER_NODE } from './mcp.ts';

type Json = Record<string, any>;

export interface ManifestTest {
  testId: string;
  workflowId: string;
  name: string;
  category: string;
  fingerprint: string;
  /** Fingerprints from earlier freezes whose runs still score: the test changed in a way that keeps results comparable. */
  previousFingerprints?: string[];
}

export interface LaunchRevision {
  cohort: string;
  assetsDigest: string; // trusted private Drive ID, revision and byte-hash inventory
  modelsDigest: string;
  dependenciesDigest: string; // effective workflow settings, published versions, tools and judge
}

export interface Manifest {
  launch?: LaunchRevision;
  suite: string;
  projectId: string;
  frozenAt: string;
  /** Why each re-freeze happened, oldest first. */
  fingerprintHistory?: Array<{ frozenAt: string; change: string }>;
  tests: ManifestTest[];
}

/** Every fingerprint a test's runs may carry: the current one and any listed as still comparable. */
export const acceptedFingerprints = (t: ManifestTest) => [t.fingerprint, ...(t.previousFingerprints ?? [])];

/** testId comes from the trigger's webhook path "benchm8/<category>-<slug>". */
export function testIdOf(workflow: Json): string {
  const trigger = (workflow.nodes ?? []).find((n: Json) => n.name === TRIGGER_NODE);
  const path = String(trigger?.parameters?.path ?? '');
  const id = path.replace(/^\/?benchm8\//, '');
  if (!id || id === path) throw new Error(`workflow "${workflow.name}" has no "${TRIGGER_NODE}" with path benchm8/<testId>`);
  return id;
}

export function manifestEntry(workflow: Json): ManifestTest {
  const testId = testIdOf(workflow);
  return {
    testId,
    workflowId: String(workflow.id),
    name: String(workflow.name),
    category: testId.split('-')[0],
    fingerprint: fingerprint(workflow as any),
  };
}

/** Tests whose live workflow no longer matches the frozen fingerprint, or has gone. */
export function driftedTests(manifest: Manifest, live: Map<string, Json>): Array<{ testId: string; reason: string }> {
  return manifest.tests.flatMap((t) => {
    const wf = live.get(t.workflowId);
    if (!wf) return [{ testId: t.testId, reason: 'workflow not found' }];
    const now = fingerprint(wf as any);
    return now === t.fingerprint ? [] : [{ testId: t.testId, reason: `live ${now.slice(0, 19)}... != frozen ${t.fingerprint.slice(0, 19)}...` }];
  });
}
