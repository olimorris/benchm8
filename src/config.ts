import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, resolve, sep } from 'node:path';
import { loadLaunch } from './launch.ts';
import type { CaseMap, ScoringConfig } from './scoring.ts';

export const ROOT = resolve(import.meta.dirname, '..');
export const PROJECT_ID = 'sTv6IPgwxoLsefuW'; // tdr project "Benchm8"
export const TEST_TAG = 'benchm8-test';
export const JUDGE_WORKFLOW = 'Judge'; // exact workflow name in the "Judging and publishing" folder
export const DEFAULT_PUBLISH_URL = 'https://tdr.app.n8n.cloud/webhook/benchm8/publish';

export interface SubjectModel {
  id: string;
  vendor: string;
  promptPrice: number;
  completionPrice: number;
  supportsTemperature: boolean;
  /**
   * Runs of this model recorded before `at` no longer score, and `run` does them again. For a change to how the model
   * is called that changes its results or cost; the old raw records stay in runs.jsonl.
   */
  supersededBefore?: { at: string; reason: string };
}

/** Why a stored run no longer scores because its model's runs were superseded, or null when it still counts. */
export function supersededReason(run: { model: string; recordedAt: string }, subjects: SubjectModel[]): string | null {
  const s = subjects.find((m) => m.id === run.model)?.supersededBefore;
  return s && Date.parse(run.recordedAt) < Date.parse(s.at) ? s.reason : null;
}

export interface JudgeModel {
  id: string;
  vendor: string;
}

export interface ModelsConfig {
  subjects: SubjectModel[];
  judges: JudgeModel[];
  scoring: ScoringConfig;
}

export function loadEnv() {
  return {
    mcpUrl: process.env.N8N_MCP_URL || 'https://tdr.app.n8n.cloud/mcp-server/http',
    mcpToken: process.env.N8N_MCP_TOKEN || null,
    publishUrl: process.env.BENCHM8_PUBLISH_URL || DEFAULT_PUBLISH_URL,
  };
}

export class UsageError extends Error {}

/** freeze and run talk to tdr over MCP and need a token; score and publish do not. */
export function requireMcpToken(token: string | null, command: string): string {
  if (token) return token;
  throw new UsageError(
    `benchm8 ${command} needs the tdr MCP access token. Set the N8N_MCP_TOKEN environment variable:\n` +
      `  N8N_MCP_TOKEN=<token> npx benchm8 ${command} ...\n` +
      `Without one, another runner (for example Claude Code with its n8n MCP connection) can write ` +
      `suites/<suite>/ and results/<suite>/runs.jsonl in the format in docs/run-record.md; score and publish work from those files.`,
  );
}

export function loadModels(): ModelsConfig {
  return JSON.parse(readFileSync(resolve(ROOT, 'config/models.json'), 'utf8'));
}

/** config/cases.json: which checks of a data test form one business case. */
export function loadCaseMap(): CaseMap {
  const { _note, ...map } = JSON.parse(readFileSync(resolve(ROOT, 'config/cases.json'), 'utf8'));
  return map;
}

/** A launch root is pre-created by its owner, never guessed or created under the checkout. */
export function launchPaths(suite: string, pilotManifest = resolve(ROOT, 'suites/v1/manifest.json')) {
  const path = process.env.BENCHM8_LAUNCH_ROOT;
  if (suite !== 'v1' || !path || !isAbsolute(path)) throw new UsageError('v1 requires an absolute BENCHM8_LAUNCH_ROOT');
  const root = realpathSync(path);
  const repo = realpathSync(ROOT);
  const stat = lstatSync(root);
  if (root === repo || root.startsWith(repo + sep) || !stat.isDirectory() || (stat.mode & 0o077) || stat.uid !== process.getuid?.()) {
    throw new UsageError('use a private directory (0700) outside the checkout');
  }
  const suites = resolve(root, 'suites', suite);
  const results = resolve(root, 'results', suite);
  for (const dir of [resolve(root, 'suites'), suites, resolve(root, 'results'), results]) {
    const entry = lstatSync(dir, { throwIfNoEntry: false });
    if (entry && !entry.isDirectory()) throw new UsageError('unsafe launch directory: ' + dir);
  }
  const manifest = resolve(suites, 'manifest.json');
  const runs = resolve(results, 'runs.jsonl');
  const errors = resolve(results, 'errors.jsonl');
  for (const file of [manifest, runs, errors, resolve(results, 'leaderboard.json')]) {
    const entry = lstatSync(file, { throwIfNoEntry: false });
    if (entry && (!entry.isFile() || entry.nlink !== 1)) throw new UsageError('unsafe launch file: ' + file);
  }
  return { root, suites, results, manifest, runs, errors, pilotManifest, projectId: PROJECT_ID };
}

/** Historical manifests remain available to read-only analyses. */
export function suiteDir(suite: string) {
  if (process.env.BENCHM8_LAUNCH_ROOT !== undefined) return launchPaths(suite).suites;
  if (!/^[a-zA-Z0-9_-]+$/.test(suite)) throw new UsageError('invalid suite name');
  return resolve(ROOT, 'suites', suite);
}

/** Only complete launch cohorts can be used by the leaderboard commands. */
export function resultsDir(suite: string) {
  const paths = launchPaths(suite);
  loadLaunch(paths, loadModels(), true);
  return paths.results;
}

/** For a model not in models.json (release day), read vendor, prices and temperature support from OpenRouter. */
export async function lookupOpenRouterModel(id: string): Promise<SubjectModel> {
  const res = await fetch('https://openrouter.ai/api/v1/models');
  if (!res.ok) throw new Error(`OpenRouter models list failed: ${res.status}`);
  const { data } = (await res.json()) as { data: any[] };
  const m = data.find((x) => x.id === id);
  if (!m) throw new Error(`${id} is not an OpenRouter model id`);
  return {
    id,
    vendor: id.split('/')[0],
    promptPrice: Number(m.pricing?.prompt ?? 0),
    completionPrice: Number(m.pricing?.completion ?? 0),
    supportsTemperature: (m.supported_parameters ?? []).includes('temperature'),
  };
}
