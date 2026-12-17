/** Pure functions that turn one finished test execution (plus judge results) into a run record. */
import { costUsd, nodeOutput, RESULT_NODE, subjectUsage, JUDGE_RESULT_NODE } from './execution.ts';
import { runAccuracy, type JudgeScore } from './scoring.ts';
import type { Check, RunRecord } from './runs.ts';
import type { SubjectModel } from './config.ts';

type Json = Record<string, any>;

export interface Benchm8Result {
  testId: string;
  category: string;
  checks: Check[];
  pointsAvailable: number;
  pointsScored: number;
  judge: null | { points: number; rubric: Array<{ criterion: string; description: string }>; reference: string; candidate: string };
  output: string;
}

/** The "Benchm8 Result" item of a test execution, or null when the node did not run. */
export function readResult(execution: Json): Benchm8Result | null {
  return nodeOutput(execution, RESULT_NODE) as Benchm8Result | null;
}

export type RecordedJudgeScore = JudgeScore & { scores?: unknown; executionId?: string };

/** The "Benchm8 Judge Result" item of a judge execution, or null if it is missing or malformed. */
export function readJudgeResult(judgeModel: string, execution: Json, executionId?: string): RecordedJudgeScore | null {
  const out = nodeOutput(execution, JUDGE_RESULT_NODE);
  if (!out || typeof out.total !== 'number' || typeof out.max !== 'number') return null;
  return { judgeModel, total: out.total, max: out.max, scores: out.scores, executionId };
}

export const temperatureFor = (model: Pick<SubjectModel, 'supportsTemperature'>) => (model.supportsTemperature ? 0 : null);

export const runIdFor = (suite: string, model: string, testId: string, run: number) => `${suite}:${model}:${testId}:r${run}`;

export interface BuildRunRecordInput {
  suite: string;
  model: SubjectModel;
  run: number;
  fingerprint: string;
  workflowId: string;
  executionId: string;
  executionUrl: string;
  execution: Json; // get_workflow_execution payload with data for "Benchm8 Result" and the SUBJECT_NODES
  judgeScores: RecordedJudgeScore[];
  now?: Date;
}

export function buildRunRecord(i: BuildRunRecordInput): RunRecord {
  const result = readResult(i.execution);
  if (!result) throw new Error(`execution ${i.executionId} has no "${RESULT_NODE}" output`);
  const usage = subjectUsage(i.execution);
  const judgePoints = result.judge ? result.judge.points : null;
  return {
    suite: i.suite,
    runId: runIdFor(i.suite, i.model.id, result.testId, i.run),
    model: i.model.id,
    vendor: i.model.vendor,
    testId: result.testId,
    category: result.category,
    run: i.run,
    fingerprint: i.fingerprint,
    temperature: temperatureFor(i.model),
    workflowId: i.workflowId,
    executionId: i.executionId,
    executionUrl: i.executionUrl,
    pointsScored: result.pointsScored,
    pointsAvailable: result.pointsAvailable,
    judgePoints,
    judgeScores: i.judgeScores,
    accuracy: runAccuracy({ pointsScored: result.pointsScored, pointsAvailable: result.pointsAvailable, judgePoints, judgeScores: i.judgeScores }),
    checks: result.checks ?? [],
    output: String(result.output ?? ''),
    subjectCalls: usage.calls,
    promptTokens: usage.promptTokens,
    completionTokens: usage.completionTokens,
    secs: usage.secs,
    costUsd: costUsd(usage, i.model.promptPrice, i.model.completionPrice),
    promptPrice: i.model.promptPrice,
    completionPrice: i.model.completionPrice,
    recordedAt: (i.now ?? new Date()).toISOString(),
  };
}
