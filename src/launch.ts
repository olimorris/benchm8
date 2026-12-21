import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { launchPaths, ModelsConfig } from './config.ts';
import { canonicalJson } from './fingerprint.ts';
import type { LaunchRevision, Manifest } from './manifest.ts';
import { runIdFor, temperatureFor } from './record.ts';
import { readJsonl, runKey, type RunRecord } from './runs.ts';

type Paths = ReturnType<typeof launchPaths>;
export const digest = (bytes: string | Buffer) => 'sha256:' + createHash('sha256').update(bytes).digest('hex');
const hash = (value: string) => typeof value === 'string' && /^sha256:[0-9a-f]{64}$/.test(value);

/** No CLI implementation until live dependency and private Drive verification are available. */
export type VerifyLaunch = () => Promise<{
  revision: LaunchRevision;
  workflowIds: string[];
  judgeId: string;
}>;

export function checkManifest(manifest: Manifest, paths: Paths, config: ModelsConfig): LaunchRevision {
  const revision = manifest.launch;
  if (manifest.suite !== 'v1' || manifest.projectId !== paths.projectId || !revision ||
      !revision.cohort || revision.cohort !== process.env.BENCHM8_COHORT || revision.cohort === 'pilot' ||
      !hash(revision.assetsDigest) || !hash(revision.dependenciesDigest) ||
      revision.modelsDigest !== digest(canonicalJson(config))) throw new Error('launch revision or configuration mismatch');
  const subjects = new Set(config.subjects.map(s => s.id));
  if (!subjects.size || subjects.size !== config.subjects.length) throw new Error('invalid subject roster');
  // The comparison roster is private. Require it for validation, not for path resolution.
  const pilot: Manifest = JSON.parse(readFileSync(paths.pilotManifest, 'utf8'));
  if (pilot.suite !== 'v1' || pilot.projectId !== paths.projectId || pilot.tests.length !== 30 ||
      new Set(pilot.tests.map(t => t.workflowId)).size !== 30 || new Set(pilot.tests.map(t => t.testId)).size !== 30 ||
      pilot.tests.some(t => !t.workflowId || !t.testId.startsWith(t.category + '-')) ||
      pilot.tests.filter(t => t.category === 'bongard').length !== 20 ||
      pilot.tests.filter(t => t.category === 'data').length !== 5 || pilot.tests.filter(t => t.category === 'tooluse').length !== 5) {
    throw new Error('invalid pilot comparison roster');
  }
  const expected = new Set(pilot.tests.filter(t => ['data', 'tooluse'].includes(t.category)).map(t => t.testId));
  for (let i = 1; i <= 30; i++) {
    const id = String(i).padStart(3, '0');
    expected.add('bongard-launch-' + id);
    expected.add('bongard-text-launch-' + id);
  }
  const pilotIds = new Set(pilot.tests.map(t => t.workflowId));
  const workflows = new Set<string>();
  for (const t of manifest.tests) {
    if (!expected.delete(t.testId) || t.category !== t.testId.split('-')[0] || !hash(t.fingerprint) ||
        t.previousFingerprints !== undefined || !t.workflowId || typeof t.workflowId !== 'string' || workflows.has(t.workflowId) ||
        (t.category === 'bongard' && pilotIds.has(t.workflowId))) throw new Error('invalid launch test: ' + t.testId);
    workflows.add(t.workflowId);
  }
  if (expected.size || workflows.size !== 70) throw new Error('incomplete v1 launch roster');
  return revision;
}

export function loadLaunch(paths: Paths, config: ModelsConfig, complete = false) {
  const bytes = readFileSync(paths.manifest);
  const manifestDigest = digest(bytes);
  if (manifestDigest !== process.env.BENCHM8_MANIFEST_DIGEST) throw new Error('missing or incorrect trusted manifest digest');
  const manifest: Manifest = JSON.parse(bytes.toString('utf8'));
  const revision = checkManifest(manifest, paths, config);
  const launch = { ...revision, manifestDigest };
  const tests = new Map(manifest.tests.map(t => [t.testId, t]));
  const done = new Set<string>();
  const executions = new Set<string>();
  type Slot = Pick<RunRecord, 'suite' | 'launch' | 'testId' | 'workflowId' | 'fingerprint' | 'runId' | 'model' | 'run'>;
  function checkSlot(r: Slot) {
    const model = config.subjects.find(s => s.id === r.model);
    const t = tests.get(r.testId);
    if (!model || !t || r.suite !== manifest.suite || canonicalJson(r.launch) !== canonicalJson(launch) ||
        t.workflowId !== r.workflowId || t.fingerprint !== r.fingerprint || ![1, 2, 3].includes(r.run) ||
        r.runId !== runIdFor(r.suite, r.model, r.testId, r.run)) throw new Error('launch slot mismatch: ' + r.runId);
    return { model, t };
  }
  // Multiple failed attempts are legitimate, but never mark a slot as done.
  for (const error of readJsonl<Slot>(paths.errors, true)) checkSlot(error);
  for (const r of readJsonl<RunRecord>(paths.runs, true)) {
    const { model, t } = checkSlot(r);
    if (t.category !== r.category || !r.executionId || typeof r.executionId !== 'string' || !Number.isFinite(Date.parse(r.recordedAt)) ||
        (model.supersededBefore && Date.parse(r.recordedAt) < Date.parse(model.supersededBefore.at)) ||
        model.vendor !== r.vendor || temperatureFor(model) !== r.temperature ||
        model.promptPrice !== r.promptPrice || model.completionPrice !== r.completionPrice) {
      throw new Error('launch record mismatch: ' + r.runId);
    }
    const key = runKey(r.model, r.testId, r.run);
    if (done.has(key) || executions.has(r.executionId)) throw new Error('duplicate launch record: ' + r.runId);
    done.add(key);
    executions.add(r.executionId);
  }
  if (complete && done.size !== config.subjects.length * 210) throw new Error('incomplete launch runs');
  return { manifest, revision, launch, done, executions };
}
