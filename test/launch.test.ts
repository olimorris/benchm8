import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { freeze } from '../src/commands/freeze.ts';
import { run } from '../src/commands/run.ts';
import { digest, loadLaunch } from '../src/launch.ts';
import { canonicalJson } from '../src/fingerprint.ts';
import type { Manifest } from '../src/manifest.ts';
import type { N8nMcp } from '../src/mcp.ts';
import { readResult } from '../src/record.ts';
import { testExecution } from './fixtures.ts';
import { launchPaths, loadModels, resultsDir, suiteDir, UsageError } from '../src/config.ts';

test('without a private root the historical manifest is readable but no results directory is writable', () => {
  delete process.env.BENCHM8_LAUNCH_ROOT;
  assert.match(suiteDir('v1'), /suites[/]v1$/);
  assert.throws(() => resultsDir('v1'), UsageError);
});

function privateRoot(t: import('node:test').TestContext) {
  const root = mkdtempSync(resolve(tmpdir(), 'launch-'));
  process.env.BENCHM8_LAUNCH_ROOT = root;
  process.env.BENCHM8_COHORT = 'synthetic';
  t.after(() => {
    rmSync(root, { recursive: true, force: true });
    delete process.env.BENCHM8_LAUNCH_ROOT;
    delete process.env.BENCHM8_COHORT;
    delete process.env.BENCHM8_MANIFEST_DIGEST;
  });
  return launchPaths('v1', resolve(root, 'synthetic-pilot.json'));
}

const opts = { suite: 'v1', runs: 3, models: [] as string[], concurrency: 1 };

test('no launch verifier, path traversal or linked results directory can reach a workflow or write', async t => {
  const paths = privateRoot(t);
  const offline = {} as N8nMcp;
  await assert.rejects(freeze(offline, 'v1'), UsageError);
  await assert.rejects(run(offline, loadModels(), opts), UsageError);
  assert.throws(() => launchPaths('../v1'), UsageError);
  symlinkSync(paths.root, resolve(paths.root, 'results'));
  assert.throws(() => launchPaths('v1'), UsageError);
});

test('a fresh verified freeze and resume preserve the first 209 slots and append only the missing one', async t => {
  const paths = privateRoot(t);
  const config = loadModels();
  const ids = ['data', 'tooluse'].flatMap(category => [1, 2, 3, 4, 5].map(i => category + '-fixture-' + i));
  const pilotTests = [...ids, ...Array.from({ length: 20 }, (_, i) => 'bongard-old-' + i)].map(testId => ({ testId, category: testId.split('-')[0], workflowId: 'pilot-' + testId }));
  writeFileSync(paths.pilotManifest, JSON.stringify({ suite: 'v1', projectId: paths.projectId, tests: pilotTests }));
  for (let i = 1; i <= 30; i++) {
    const suffix = String(i).padStart(3, '0');
    ids.push('bongard-launch-' + suffix, 'bongard-text-launch-' + suffix);
  }
  const revision = { cohort: 'synthetic', assetsDigest: digest('assets'), dependenciesDigest: digest('deps'), modelsDigest: digest(canonicalJson(config)) };
  const verify = async () => ({ revision, workflowIds: ids, judgeId: 'judge' });
  const offline = {
    getWorkflow: async (id: string) => ({ id, name: id, nodes: [{ name: 'Benchm8 Trigger', parameters: { path: 'benchm8/' + id } }] }),
    executeWebhook: async () => 'last',
    waitForExecution: async (id: string) => {
      const execution = testExecution();
      Object.assign(readResult(execution)!, { testId: id, category: id.split('-')[0] });
      return { execution };
    },
    executionUrl: () => 'offline',
  } as unknown as N8nMcp;
  await freeze(offline, 'v1', verify, paths.pilotManifest);
  await assert.rejects(freeze(offline, 'v1', verify, paths.pilotManifest), UsageError);
  const bytes = readFileSync(paths.manifest);
  const manifest: Manifest = JSON.parse(bytes.toString());
  const manifestDigest = process.env.BENCHM8_MANIFEST_DIGEST = digest(bytes);
  assert.throws(() => loadLaunch({ ...paths, pilotManifest: resolve(paths.root, 'missing.json') }, config), { code: 'ENOENT' });
  const reused = resolve(paths.root, 'reused.json');
  writeFileSync(reused, JSON.stringify({ suite: 'v1', projectId: paths.projectId, tests: pilotTests.slice(0, -1) }));
  assert.throws(() => loadLaunch({ ...paths, pilotManifest: reused }, config), /invalid pilot/);
  const reusedTests = pilotTests.map((t, i) => i === 10 ? { ...t, workflowId: 'bongard-launch-001' } : t);
  writeFileSync(reused, JSON.stringify({ suite: 'v1', projectId: paths.projectId, tests: reusedTests }));
  assert.throws(() => loadLaunch({ ...paths, pilotManifest: reused }, config), /invalid launch test/);
  const model = config.subjects[0];
  const rows = manifest.tests.flatMap(({ testId, workflowId, fingerprint, category }) => [1, 2, 3].map(run => ({
    model: model.id, vendor: model.vendor, temperature: model.supportsTemperature ? 0 : null,
    promptPrice: model.promptPrice, completionPrice: model.completionPrice, recordedAt: '2030-01-01T00:00:00Z',
    suite: 'v1', testId, workflowId, fingerprint, category, run, launch: { ...revision, manifestDigest },
    runId: ['v1', model.id, testId, 'r' + run].join(':'), executionId: testId + run,
  })));
  mkdirSync(paths.results, { recursive: true });
  const prefix = rows.slice(0, -1).map(r => JSON.stringify(r)).join('\n') + '\n';
  writeFileSync(paths.runs, prefix);
  assert.throws(() => loadLaunch(paths, config, true), /incomplete/);
  const batch = { ...opts, models: [model.id] };
  const changed = async () => ({ ...await verify(), revision: { ...revision, assetsDigest: digest('changed') } });
  await assert.rejects(run(offline, config, batch, changed, paths.pilotManifest), /mismatch/);
  await run(offline, config, batch, verify, paths.pilotManifest);
  const saved = readFileSync(paths.runs, 'utf8');
  assert.ok(saved.startsWith(prefix));
  assert.equal(JSON.parse(saved.slice(prefix.length)).runId, rows.at(-1)!.runId);
  assert.equal(loadLaunch(paths, config).done.size, 210);
  for (const invalid of [{}, { run: 4 }, { workflowId: 'other' }, { launch: { ...revision, manifestDigest: digest('different') } }]) {
    writeFileSync(paths.runs, saved + JSON.stringify({ ...rows[0], ...invalid, executionId: 'another' }) + '\n');
    assert.throws(() => loadLaunch(paths, config), Object.keys(invalid).length ? /mismatch/ : /duplicate/);
  }
  writeFileSync(paths.runs, prefix);
  assert.throws(() => loadLaunch(paths, { ...config, judges: [] }), /mismatch/);
  manifest.tests.pop();
  writeFileSync(paths.manifest, JSON.stringify(manifest));
  assert.throws(() => loadLaunch(paths, config), /digest/);
  process.env.BENCHM8_MANIFEST_DIGEST = digest(JSON.stringify(manifest));
  assert.throws(() => loadLaunch(paths, config), /incomplete/);
});
