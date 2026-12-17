import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { JudgeScore } from './scoring.ts';

export interface Check {
  name: string;
  passed: boolean;
  points: number;
}

export interface RunRecord {
  suite: string;
  runId: string;
  model: string;
  vendor: string;
  testId: string;
  category: string;
  run: number;
  fingerprint: string;
  temperature: number | null;
  workflowId: string;
  executionId: string;
  executionUrl: string;
  pointsScored: number;
  pointsAvailable: number;
  judgePoints: number | null;
  judgeScores: Array<JudgeScore & { scores?: unknown; executionId?: string }>;
  accuracy: number;
  checks: Check[];
  output: string;
  subjectCalls: number;
  promptTokens: number | null;
  completionTokens: number | null;
  secs: number;
  costUsd: number | null;
  promptPrice: number;
  completionPrice: number;
  recordedAt: string;
}

export const runKey = (model: string, testId: string, run: number) => `${model}|${testId}|${run}`;

export function readJsonl<T>(path: string): T[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as T);
}

export function appendJsonl(path: string, record: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, JSON.stringify(record) + '\n');
}

/** Turns "bongard-*" or "data-orders,tooluse-*" into a matcher. */
export function testMatcher(globs: string | undefined): (testId: string) => boolean {
  if (!globs) return () => true;
  const patterns = globs.split(',').map((g) => new RegExp('^' + g.trim().replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$'));
  return (testId) => patterns.some((p) => p.test(testId));
}
