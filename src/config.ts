import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

export const suiteDir = (suite: string) => resolve(ROOT, 'suites', suite);
export const resultsDir = (suite: string) => resolve(ROOT, 'results', suite);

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
