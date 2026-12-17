import { test } from 'node:test';
import assert from 'node:assert/strict';
import { benchm8Score, costScore, leaderboard, runAccuracy, speedScore, type ScorableRun } from '../src/scoring.ts';

const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

test('accuracy blends deterministic points with the mean judge fraction', () => {
  // judges give 6/9 and 9/9 -> fraction 0.8333; (6 + 0.8333 x 3) / (7 + 3) = 0.85
  const acc = runAccuracy({
    pointsScored: 6,
    pointsAvailable: 7,
    judgePoints: 3,
    judgeScores: [{ judgeModel: 'a', total: 6, max: 9 }, { judgeModel: 'b', total: 9, max: 9 }],
  });
  close(acc, 0.85);
});

test('accuracy of a test without a judge block is points scored over points available', () => {
  close(runAccuracy({ pointsScored: 3, pointsAvailable: 4, judgePoints: null, judgeScores: [] }), 0.75);
});

test('cost score is 1 at $0.0001, 0.5 at $0.01 and 0 at $1 or more', () => {
  close(costScore(0.0001), 1);
  close(costScore(0.01), 0.5);
  close(costScore(1), 0);
  close(costScore(5), 0);
  close(costScore(0), 1);
});

test('speed score is 0.5 at the geometric midpoint of 0.5s and 120s, and 0 at 120s', () => {
  close(speedScore(0.5 * Math.sqrt(240)), 0.5);
  close(speedScore(120), 0);
  close(speedScore(0.1), 1);
});

test('Benchm8 = accuracy x (0.7 + 0.3 x E)', () => {
  // C = 0.5, S = 0.5 -> E = 0.5 -> 0.85 x 0.85
  close(benchm8Score(0.85, 0.01, 0.5 * Math.sqrt(240)).score, 0.7225);
});

const r = (model: string, testId: string, accuracy: number, costUsd: number | null = 0.001, secs: number | null = 2): ScorableRun => ({
  model, testId, category: testId.split('-')[0], accuracy, costUsd, secs,
});

test('every test weighs the same within its category, however many runs it has', () => {
  const [row] = leaderboard([r('m', 'data-a', 1), r('m', 'data-a', 1), r('m', 'data-a', 1), r('m', 'data-b', 0)]);
  close(row.categories.data, 0.5);
  close(row.accuracy, 0.5);
});

test('every category weighs the same in overall accuracy, however many tests it has', () => {
  // bongard has two tests at 100%, data one at 0%: category-weighted 0.5, not test-weighted 0.667
  const [row] = leaderboard([r('m', 'bongard-a', 1), r('m', 'bongard-b', 1), r('m', 'data-c', 0)]);
  close(row.categories.bongard, 1);
  close(row.categories.data, 0);
  close(row.accuracy, 0.5);
});

test('every category weighs the same in cost and speed, however many runs it has', () => {
  // bongard: 3 runs, mean cost 0.002, median 2s; data: 1 run, 0.010, 10s
  // category-weighted: cost (0.002 + 0.010) / 2 = 0.006, secs (2 + 10) / 2 = 6
  // (run-weighted would give cost 0.004 and median 2.5s)
  const [row] = leaderboard([
    r('m', 'bongard-a', 1, 0.001, 1),
    r('m', 'bongard-a', 1, 0.002, 2),
    r('m', 'bongard-b', 1, 0.003, 3),
    r('m', 'data-c', 1, 0.01, 10),
  ]);
  close(row.costPerTaskUsd, 0.006);
  close(row.secsPerTask, 6);
});

test('within a category, speed is the median run time and cost the mean run cost', () => {
  const [row] = leaderboard([r('m', 'data-a', 1, 0.001, 1), r('m', 'data-a', 1, 0.002, 2), r('m', 'data-a', 1, 0.006, 100)]);
  close(row.secsPerTask, 2);
  close(row.costPerTaskUsd, 0.003);
});

test('adding a model never changes the scores of models already on the board', () => {
  const before = leaderboard([r('a', 'data-x', 0.8, 0.002, 3)]);
  const after = leaderboard([r('a', 'data-x', 0.8, 0.002, 3), r('b', 'data-x', 1, 0.00001, 0.2), r('c', 'data-x', 0.1, 3, 200)]);
  close(after.find((row) => row.model === 'a')!.benchm8, before[0].benchm8);
});

test('rows are ranked by Benchm8 score, best first', () => {
  const rows = leaderboard([r('slow', 'data-x', 0.9, 0.5, 100), r('fast', 'data-x', 0.9, 0.0001, 0.5)]);
  assert.deepEqual(rows.map((row) => [row.rank, row.model]), [[1, 'fast'], [2, 'slow']]);
});

test('a model with no cost or timing data gets the worst efficiency, not the best', () => {
  const [row] = leaderboard([r('m', 'data-a', 1, null, null)]);
  close(row.benchm8, 0.7);
});
