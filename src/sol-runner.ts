import { existsSync, lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadCaseMap } from './config.ts';
import { nodeOutput, RESULT_NODE, JUDGE_RESULT_NODE } from './execution.ts';
import { readResult, type Benchm8Result } from './record.ts';
import { caseOutcomes, validateCaseMap, type JudgeScore } from './scoring.ts';
import { trialResult } from './trial.ts';
import { digest, inspect, panel, requireTrial as check, subject, tests, type Inventory, type Json } from './trial-inputs.ts';
import { scorePuzzle, ruleRubric, type Vote } from './rule.ts';

export interface Request {
  workflowId: string;
  executionMode: 'manual';
  triggerNodeName: 'Benchm8 Trigger';
  inputs: { webhookData: { method: 'POST'; body: Json } };
}
export interface TrialHost {
  inventory(): Promise<Inventory>;
  start(request: Request, name: string): Promise<string>;
  receipt(workflowId: string, executionId: string, name: string): Promise<Json>;
}
export type Phase = 'calibrate' | 'sample' | 'replay' | 'audit';
export interface Options { root: string; pin: string; phase: Phase; stopUsd: number }

function journal(root: string) {
  const dir = lstatSync(root);
  check(resolve(root) === root && realpathSync(root) === root && dir.isDirectory() && dir.uid === process.getuid?.() &&
    (dir.mode & 0o777) === 0o700, 'Expected an absolute, owner-only trial directory');
  return {
    read(name: string) {
      const path = join(root, name + '.json');
      if (!existsSync(path)) return undefined;
      const file = lstatSync(path);
      check(file.isFile() && file.nlink === 1 && file.uid === dir.uid && !(file.mode & 0o077), 'Unsafe trial file');
      return JSON.parse(readFileSync(path, 'utf8'));
    },
    save(name: string, data: unknown) {
      writeFileSync(join(root, name + '.json'), JSON.stringify(data), { flag: 'wx', mode: 0o600, flush: true });
    },
  };
}

function usage(ex: Json, node: string) {
  const calls = ex.data?.resultData?.runData?.[node];
  check(Array.isArray(calls) && calls.length, 'No usage');
  let input = 0, output = 0;
  for (const call of calls) {
    const json = call.data?.ai_languageModel?.[0]?.[0]?.json;
    const tokens = json?.tokenUsage ?? json?.tokenUsageEstimate;
    check(!call.error && Number.isSafeInteger(tokens?.promptTokens) && tokens.promptTokens > 0 &&
      Number.isSafeInteger(tokens.completionTokens) && tokens.completionTokens >= 0, 'Missing or invalid token counts');
    input += tokens.promptTokens;
    output += tokens.completionTokens;
  }
  return { input, output, calls: calls.length };
}

function validateResult(ex: Json, test: typeof tests[number]) {
  const r = readResult(ex);
  check(r && r.testId === test.id && r.category === test.id.split('-')[0] && r.judge &&
    typeof r.output === 'string' && !r.output.startsWith('ERROR:') && typeof r.judge.candidate === 'string' &&
    r.pointsAvailable === test.points && Array.isArray(r.checks) && r.checks.length &&
    r.checks.every(c => typeof c.passed === 'boolean' && Number.isFinite(c.points) && c.points > 0) &&
    r.checks.reduce((a, c) => a + c.points, 0) === test.points &&
    r.checks.reduce((a, c) => a + (c.passed ? c.points : 0), 0) === r.pointsScored, 'Invalid result: ' + test.id);
  if (r.category === 'bongard') {
    check(r.checks.length === 4 && r.checks.every(c => c.points === 1) && r.judge.reference?.trim(), 'Invalid puzzle');
    return r;
  }
  if (r.category === 'tooluse') {
    const steps = nodeOutput(ex, 'Tool-use Agent')?.intermediateSteps;
    check(r.checks.length === 1 && Array.isArray(steps) && steps.every(s => s.action && s.observation != null), 'Missing tool evidence');
  } else validateCaseMap(test.id, r.checks.length, loadCaseMap());
  check(r.judge.points === test.share, 'Unexpected business grading weight');
  return trialResult(r);
}

/** The two approvals are separate. Replay never starts or polls an execution. */
export async function runTrial(host: TrialHost, opts: Options) {
  const { pin, phase, stopUsd } = opts;
  check(['calibrate', 'sample', 'replay', 'audit'].includes(phase) && Number.isFinite(stopUsd) && stopUsd > 0, 'Invalid trial options');
  const store = journal(opts.root);
  const replay = phase === 'replay' || phase === 'audit';
  const expandedNames: string[] = [];
  const inventory: Inventory = replay ? store.read('inventory') : await host.inventory();
  check(inventory, 'No saved trial inventory');
  const state = inspect(inventory);
  check(state.ready && pin === state.pin, 'Missing rule judge or unapproved revision');
  const saved = store.read('inventory');
  if (saved !== undefined) check(inspect(saved).pin === pin, 'Wrong trial directory');
  else if (phase === 'calibrate') store.save('inventory', inventory);
  else throw new Error('Calibration required');
  const ids = new Set<string>();
  let cost = 0;
  const spend: { name: string; usd: number }[] = [];
  async function execute(name: string, index: number, body: Json) {
    const w = inventory.workflows[index];
    const request: Request = { workflowId: w.id, executionMode: 'manual', triggerNodeName: 'Benchm8 Trigger',
      inputs: { webhookData: { method: 'POST', body } } };
    const ticket = { pin, request };
    const previous = store.read(name + '-request');
    let id = store.read(name + '-id');
    let ex = store.read(name + '-receipt');
    if (previous === undefined) {
      check(!replay && id === undefined && ex === undefined && (phase === 'calibrate') === name.startsWith('probe-'), 'Missing approved step: ' + name);
      check(cost < stopUsd, 'Spend stop reached');
      check(inspect(await host.inventory()).pin === pin, 'Inputs changed before dispatch');
      // Exclusive and durable before sending. An unknown outcome must never trigger another request.
      store.save(name + '-request', ticket);
      id = await host.start(request, name);
      check(typeof id === 'string' && id.length > 0, 'Unknown execution ID');
      store.save(name + '-id', id);
    }
    check(previous === undefined || digest(previous) === digest(ticket), 'Request mismatch');
    check(typeof id === 'string' && id.length && !ids.has(id), 'Unresolved or duplicate execution: ' + name);
    ids.add(id);
    if (ex === undefined) {
      check(!replay, 'Missing execution receipt');
      ex = await host.receipt(w.id, id, name);
      store.save(name + '-receipt', ex);
    }
    check(ex?.execution?.status === 'success' && String(ex.execution.id) === id && ex.execution.workflowId === w.id &&
      digest(nodeOutput(ex, 'Benchm8 Trigger')?.body ?? null) === digest(body), 'Execution failed or mismatched: ' + name);
    const model = state.models.find(m => m.id === (body.judgeModel ?? body.model))!;
    const tokens = usage(ex, body.judgeModel ? 'Judge Model' : 'Subject Model (OpenAI)');
    check(tokens.calls <= [1, 1, 30, 3, 3, 1, 1][index], 'Unexpected model call count');
    const usd = tokens.input * model.promptPrice + tokens.output * model.completionPrice;
    cost += usd;
    spend.push({ name, usd });
    return ex;
  }

  async function judge(name: string, judgeModel: string, brief: NonNullable<Benchm8Result['judge']>, rule = false) {
    const { candidate, reference, rubric } = brief;
    const runId = 'sol-trial:' + pin + ':' + name;
    const ex = await execute(name, rule ? 6 : 5, { judgeModel, runId, candidate, reference, rubric });
    const out = nodeOutput(ex, JUDGE_RESULT_NODE);
    check(out && !out.judgeError && out.judgeModel === judgeModel && out.runId === runId, 'Invalid judge response');
    if (rule) {
      check(['incorrect', 'partial', 'correct', 'alternative'].includes(out.verdict) && out.reason?.trim(), 'Invalid rule judgement');
      return out;
    }
    let raw = nodeOutput(ex, 'Score candidate against rubric')?.output?.scores;
    // Diagnostic only: never trust positional renaming by the workflow during a trial.
    if (phase === 'audit' && Array.isArray(raw) && raw.length === rubric.length) {
      raw = raw.map((s, i) => {
        const { criterion, description } = rubric[i];
        if (s?.criterion !== criterion + ' - ' + description) return s;
        if (!expandedNames.includes(name)) expandedNames.push(name);
        return { ...s, criterion };
      });
    }
    check(Array.isArray(raw) && raw.length === rubric.length && raw.every((s, i) => s.criterion === rubric[i].criterion &&
      Number.isInteger(s.score) && s.score >= 0 && s.score <= 3 && s.reason?.trim()) &&
      digest(raw) === digest(out.scores) && out.max === 3 * rubric.length &&
      out.total === raw.reduce((sum, s) => sum + s.score, 0), 'Malformed communication judgement');
    return out;
  }

  const calibration = [];
  for (const [j, model] of panel.entries()) {
    const scores = [];
    for (const [k, candidate] of ['Investigate the short payment first. Reconcile the charge today.',
      'Investigate the EUR 449.10 short payment first. Reconcile the charge today.'].entries()) {
      const brief = trialResult({ testId: tests[0].id, category: 'data', checks: [], pointsScored: 0, pointsAvailable: 0,
        output: candidate, judge: { points: 3, rubric: [], reference: '', candidate } }).judge!;
      scores.push((await judge('probe-' + j + '-' + k, model, brief)).scores.map((s: Json) => s.score));
    }
    calibration.push(scores);
  }
  const matched = calibration.every(([a, b]) => digest(a) === digest(b));
  if (phase === 'audit') return { matched: matched && !expandedNames.length, expandedNames, calibration, spend, cost };
  if (phase === 'calibrate') return { matched, calibration, spend, cost };
  check(matched, 'Judge calibration differs: review before Sol');
  const results = [];
  for (const [i, test] of tests.entries()) {
    const runId = 'sol-trial:' + pin + ':' + test.path;
    const ex = await execute(test.path, i, { model: subject, temperature: null, runId });
    const result = validateResult(ex, test);
    const brief = result.judge!;
    if (result.category === 'bongard') {
      const key = JSON.parse(Buffer.from(inventory.files.find(f => f.title === 'answer.json')!.content, 'base64').toString('utf8'));
      check(key.rule === brief.reference && Array.isArray(key.queries) && key.queries.length === 4 &&
        result.checks.every((c, k) => {
          const side = key.queries[k];
          const prefix = 'query-' + (k + 1) + ' is ' + side + ' (model: ';
          return ['left', 'right'].includes(side) && ['left', 'right', 'no label'].some(label =>
            c.name === prefix + label + ')' && c.passed === (label === side));
        }), 'Labels or rule do not match the pinned practice key');
      const rule = brief.candidate.trim() === '(no rule stated)' ? '' : brief.candidate.trim();
      const votes: Vote[] = [];
      if (rule) for (const [j, judgeModel] of panel.entries()) {
        const out = await judge(test.path + '-' + j, judgeModel, { ...brief, candidate: rule, rubric: ruleRubric }, true);
        votes.push({ judgeModel, verdict: out.verdict });
      }
      const score = scorePuzzle(result.checks, rule, panel, votes);
      results.push({ id: test.id, ...score });
      if (score.accuracy === null) return { review: test.id, results, cost, spend };
    } else {
      const judgeScores: JudgeScore[] = [];
      if (brief.candidate.trim() && !/^Subject:[^\n]*\n\s*$/i.test(brief.candidate)) for (const [j, judgeModel] of panel.entries()) {
        const out = await judge(test.path + '-' + j, judgeModel, brief);
        judgeScores.push({ judgeModel, total: out.total, max: out.max });
      }
      const cases = caseOutcomes({ ...result, model: subject, run: 1, costUsd: null, secs: null,
        judgePoints: brief.points, judgeScores }, loadCaseMap());
      results.push({ id: test.id, accuracy: cases.reduce((s, c) => s + c.accuracy, 0) / cases.length });
    }
  }
  return { results, cost, spend };
}
