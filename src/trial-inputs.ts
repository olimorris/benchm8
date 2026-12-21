import { createHash } from 'node:crypto';
import { canonicalJson } from './fingerprint.ts';
import { ruleRubric } from './rule.ts';
import { loadCaseMap, loadModels } from './config.ts';
import { judgesFor } from './judges.ts';

export type Json = Record<string, any>;
export interface Inventory { workflows: Json[]; tools: Json[]; files: Json[] }
export const subject = 'openai/gpt-6.2-sol';
export const panel = ['anthropic/claude-opus-5.5', 'google/gemini-4-carbon'];
export const tests = [
  { id: 'data-payout-reconciliation', path: 'payout', points: 14, share: 3 },
  { id: 'data-sla-business-hours', path: 'sla', points: 14, share: 2 },
  { id: 'tooluse-meeting-scheduling', path: 'meeting', points: 10, share: 3 },
  { id: 'bongard-practice-001', path: 'visual', points: 4, share: null },
  { id: 'bongard-text-practice-001', path: 'text', points: 4, share: null },
];
export const digest = (v: unknown) => createHash('sha256').update(canonicalJson(v)).digest('hex');
export function requireTrial(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

/** Pin reviewed content, including credentials by ID, settings, simulated tools and private file bytes. */
export function inspect({ workflows, tools, files }: Inventory) {
  const config = loadModels();
  requireTrial(canonicalJson(judgesFor('openai', config.judges).map(j => j.id)) === canonicalJson(panel), 'Unexpected panel');
  const models = [subject, ...panel].map(id => {
    const model = config.subjects.find(m => m.id === id);
    requireTrial(model && model.promptPrice > 0 && model.completionPrice > 0, 'Missing price');
    return model;
  });
  const paths = [...tests.map(t => t.path), 'communication', 'rule'];
  requireTrial(workflows.length === 6 || workflows.length === 7, 'Unexpected draft count');
  const all = [...workflows, ...tools];
  requireTrial(new Set(all.map(w => w.id)).size === all.length, 'Duplicate workflow');
  const revisions = all.map(w => {
    requireTrial(w.id && w.versionId && !w.isArchived && !Object.keys(w.pinData ?? {}).length, 'Missing or pinned workflow');
    return { id: w.id, version: w.versionId, graph: digest([w.nodes, w.connections, w.settings]) };
  });
  for (const [i, w] of workflows.entries()) {
    const trigger = w.nodes.find((n: Json) => n.name === 'Benchm8 Trigger');
    requireTrial(w.active === false && !w.activeVersionId && w.canExecute && trigger?.parameters.path === 'benchm8/sol-trial/' + paths[i]
      && trigger.parameters.httpMethod === 'POST' && !w.nodes.some((n: Json) => n.retryOnFail || n.disabled), 'Unsafe draft: ' + paths[i]);
    const chats = w.nodes.filter((n: Json) => n.type.includes('.lmChat'));
    const chat = chats[0];
    requireTrial(chats.length === 1 && chat.parameters.options?.maxRetries === 0, 'Unexpected model or retries');
    if (i < tests.length) {
      requireTrial(chat.name === 'Subject Model (OpenAI)' && chat.parameters.model.value === 'gpt-6.2-sol', 'Wrong subject');
    } else {
      requireTrial(chat.name === 'Judge Model' && panel.every(id => chat.parameters.model.includes(id)) &&
        w.nodes.find((n: Json) => n.name === 'Judge scores schema')?.parameters.autoFix === false, 'Unsafe judge');
    }
  }
  const links = workflows[2].nodes.filter((n: Json) => n.type.endsWith('.toolWorkflow'));
  requireTrial(links.length === 7 && tools.length === 7 && tools.every((w, i) => w.id === links[i].parameters.workflowId.value &&
    w.active && w.activeVersionId === w.versionId && w.nodes.length === 2 && w.nodes.every((n: Json) =>
      ['n8n-nodes-base.executeWorkflowTrigger', 'n8n-nodes-base.code'].includes(n.type))), 'Unexpected meeting tools');
  const names = new Set(['sheet.png', 'twin.json', 'answer.json', ...[1, 2, 3, 4].map(i => 'query-' + i + '.png')]);
  const folder = files[0]?.parentId;
  requireTrial(folder && files.length === 7 && new Set(files.map(f => f.id)).size === 7, 'Incomplete practice files');
  for (const w of workflows.slice(3, 5)) {
    const list = w.nodes.find((n: Json) => n.name === 'List Problem Files');
    requireTrial(list?.parameters.filter.folderId.value === folder &&
      w.connections['Ask Subject Model'].main[0][0].node === 'Download Answer Key', 'Wrong practice folder or key order');
  }
  const assets = files.map(f => {
    requireTrial(names.delete(f.title) && f.id && f.parentId === folder && f.visibility === 'PRIVATE' && f.modifiedTime &&
      f.content && Buffer.from(f.content, 'base64').toString('base64') === f.content, 'Missing, shared or invalid asset');
    return [f.title, f.id, f.modifiedTime, digest(f.content)];
  }).sort();
  return { pin: digest({ revisions, folder, assets, models, tests, cases: loadCaseMap(), ruleRubric, method: 'sol-product-v1' }), models, ready: workflows.length === 7 };
}
