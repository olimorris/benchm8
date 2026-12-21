import { test } from 'node:test';
import assert from 'node:assert/strict';
import { caseOutcomes, leaderboard, runAccuracy, validateCaseMap, type CaseMap, type ScorableRun, type ScoringConfig } from '../src/scoring.ts';
import { buildLeaderboard, formatTable, runCost, scoredRuns } from '../src/commands/score.ts';
import { leaderboardRows } from '../src/commands/publish.ts';
import type { RunRecord } from '../src/runs.ts';

const close = (actual: number | null, expected: number, eps = 1e-9) =>
  assert.ok(actual != null && Math.abs(actual - expected) < eps, `${actual} != ${expected}`);

const config: ScoringConfig = {
  failureWeights: { bongard: 1, data: 5, tooluse: 5 },
  lambdaUsdPerSec: 0,
  runsPerTest: 3,
  bootstrap: { resamples: 500, seed: 7, ci: 0.95 },
};

/** A run with the given check outcomes and no judge; points are irrelevant to v2 except P for the judge weight. */
const run = (o: Partial<ScorableRun> & { passed: boolean[] }): ScorableRun => ({
  model: 'm',
  testId: 'tooluse-a',
  category: (o.testId ?? 'tooluse-a').split('-')[0],
  run: 1,
  checks: o.passed.map((passed) => ({ passed })),
  pointsAvailable: o.passed.length,
  judgePoints: null,
  judgeScores: [],
  costUsd: 0.01,
  secs: 2,
  ...o,
});

const three = (o: Partial<ScorableRun> & { passed: boolean[] }) => [1, 2, 3].map((r) => run({ ...o, run: r }));

test('v1 run accuracy blends deterministic points with the mean judge fraction', () => {
  // judges give 6/9 and 9/9 -> fraction 0.8333; (6 + 0.8333 x 3) / (7 + 3) = 0.85
  const acc = runAccuracy({
    pointsScored: 6,
    pointsAvailable: 7,
    judgePoints: 3,
    judgeScores: [{ judgeModel: 'a', total: 6, max: 9 }, { judgeModel: 'b', total: 9, max: 9 }],
  });
  close(acc, 0.85);
});

test('a Bongard problem is one case whose labels only score above chance', () => {
  const credit = (right: number) => caseOutcomes(run({ testId: 'bongard-x', passed: [0, 1, 2, 3].map((i) => i < right) }), {});
  assert.equal(credit(4).length, 1);
  close(credit(0)[0].accuracy, 0);
  close(credit(2)[0].accuracy, 0);
  close(credit(3)[0].accuracy, 0.5);
  close(credit(4)[0].accuracy, 1);
  assert.equal(credit(3)[0].passed, false);
  assert.equal(credit(4)[0].passed, true);
});

test('the judged rule keeps its share of the Bongard case: J / (P + J)', () => {
  // 3 of 4 labels -> credit 0.5; judge 1/2 -> 0.5; P = 4, J = 1.5: (4 x 0.5 + 1.5 x 0.5) / 5.5 = 0.5
  // 4 of 4, judge 0 -> 4 / 5.5
  const judged = (right: number, total: number) =>
    caseOutcomes(
      run({ testId: 'bongard-x', passed: [0, 1, 2, 3].map((i) => i < right), judgePoints: 1.5, judgeScores: [{ judgeModel: 'j', total, max: 2 }] }),
      {},
    )[0].accuracy;
  close(judged(3, 1), 0.5);
  close(judged(4, 0), 4 / 5.5);
});

const dataMap: CaseMap = { 'data-x': { cases: [{ name: 'list', checks: [0, 1] }, { name: 'total', checks: [2] }] } };

test('a data case passes only when every check in it passes', () => {
  const cases = caseOutcomes(run({ testId: 'data-x', passed: [true, false, true] }), dataMap);
  assert.deepEqual(cases.map((c) => c.passed), [false, true]);
  assert.deepEqual(cases.map((c) => c.accuracy), [0, 1]);
});

test('checks are grouped by position, whatever their names say', () => {
  const r = run({ testId: 'data-x', passed: [true, true, false] });
  r.checks = [{ passed: true, name: 'query-4 is left (model: right)' }, { passed: true, name: 'FAILED: total' }, { passed: false, name: 'list' }] as any;
  assert.deepEqual(caseOutcomes(r, dataMap).map((c) => c.passed), [true, false]);
});

test('a test without a case map scores one case per check', () => {
  assert.deepEqual(caseOutcomes(run({ testId: 'data-y', passed: [true, false, true] }), dataMap).map((c) => c.passed), [true, false, true]);
});

test('a case map that no longer fits the runs is rejected', () => {
  assert.doesNotThrow(() => validateCaseMap('data-x', 3, dataMap));
  assert.throws(() => validateCaseMap('data-x', 4, dataMap), /data-x/);
  assert.throws(() => validateCaseMap('data-x', 3, { 'data-x': { cases: [{ name: 'a', checks: [0, 0, 2] }] } }), /data-x/);
});

test('token cost per case is the run cost split over the cases in the test, and cases weigh the same in a category', () => {
  // tooluse-a: 1 case, $0.04/run, fails; tooluse-b: 3 cases, $0.03/run ($0.01/case), all pass
  // per case: cost (0.04 + 3 x 0.01) / 4 = 0.0175; accuracy 3/4 (a test-weighted mean would give 0.5)
  const [row] = leaderboard(
    [...three({ testId: 'tooluse-a', passed: [false], costUsd: 0.04 }), ...three({ testId: 'tooluse-b', passed: [true, true, true], costUsd: 0.03 })],
    {},
    config,
  );
  close(row.costPerCaseUsd, 0.0175);
  close(row.accuracy, 0.75);
  close(row.score, 1000 * (1 - (0.0175 + 0.25 * 5) / 5));
});

test('each category counts a third of K and accuracy, with its own failure weight', () => {
  // bongard: 2 problems right, w = 1; tooluse: 1 case of 1 wrong, w = 5; data: 4 cases right
  // K = 5 / 3; K_fail = (1 + 5 + 5) / 3
  const runs = [
    ...three({ testId: 'bongard-a', passed: [true, true, true, true], costUsd: 0 }),
    ...three({ testId: 'bongard-b', passed: [true, true, true, true], costUsd: 0 }),
    ...three({ testId: 'tooluse-a', passed: [false], costUsd: 0 }),
    ...three({ testId: 'data-a', passed: [true, true, true, true], costUsd: 0 }),
  ];
  const [row] = leaderboard(runs, {}, config);
  close(row.accuracy, 2 / 3);
  close(row.score, 1000 * (1 - 5 / 11));
  close(row.categories.tooluse.score, 0);
  close(row.categories.data.score, 1000);
});

test('pass^3 counts a case only if it passes in all three runs', () => {
  const runs = [
    run({ passed: [true, true], run: 1 }),
    run({ passed: [true, false], run: 2 }),
    run({ passed: [true, true], run: 3 }),
    run({ testId: 'tooluse-b', passed: [true], run: 1 }), // only one run: cannot pass^3
  ];
  const [row] = leaderboard(runs, {}, config);
  close(row.pass3, 1 / 3);
  assert.deepEqual(row.runsMissing, ['tooluse-b: 1/3 runs']);
});

test('a suite test the model never ran is listed as missing', () => {
  const [row] = leaderboard(three({ passed: [true] }), {}, config, ['tooluse-a', 'tooluse-z']);
  assert.deepEqual(row.runsMissing, ['tooluse-z: 0/3 runs']);
});

test('the score is anchored at 1000 for all right at zero cost and 0 for all wrong, and token cost can take it below 0', () => {
  const all = (passed: boolean, costUsd: number) => [
    ...three({ testId: 'bongard-a', passed: labels(passed ? 4 : 0), costUsd }),
    ...three({ testId: 'tooluse-a', passed: [passed], costUsd }),
    ...three({ testId: 'data-a', passed: [passed], costUsd }),
  ];
  close(leaderboard(all(true, 0), {}, config)[0].score, 1000);
  close(leaderboard(all(false, 0), {}, config)[0].score, 0);
  // all right, but tokens cost $5 a case: K = 5 against K_fail = 11 / 3
  close(leaderboard(all(true, 5), {}, config)[0].score, 1000 * (1 - 15 / 11));
});

test('rows rank by score, highest first, and a model with an uncosted category has no score and ranks last', () => {
  const rows = leaderboard(
    [
      ...three({ model: 'nocost', passed: [true], costUsd: null }),
      ...three({ model: 'pricey', passed: [true], costUsd: 0.5 }),
      ...three({ model: 'cheap', passed: [true], costUsd: 0.001 }),
    ],
    {},
    config,
  );
  assert.deepEqual(rows.map((r) => [r.rank, r.model]), [[1, 'cheap'], [2, 'pricey'], [3, 'nocost']]);
  assert.equal(rows[2].score, null);
  assert.equal(rows[2].costIncomplete, true);
});

test('lambda prices model seconds per case into K', () => {
  const [row] = leaderboard(three({ passed: [true, true], secs: 10, costUsd: 0 }), {}, { ...config, lambdaUsdPerSec: 0.001 });
  close(row.score, 1000 * (1 - (0.001 * 5) / 5));
});

const spread = (model: string) =>
  ['a', 'b', 'c', 'd', 'e'].flatMap((t, i) => three({ model, testId: `tooluse-${t}`, passed: [i % 2 === 0], costUsd: 0.001 * (i + 1) }));

test('intervals come from resampling tests and contain the point estimate', () => {
  const [row] = leaderboard(spread('m'), {}, config);
  const [lo, hi] = row.scoreCI!;
  assert.ok(lo < row.score! && row.score! < hi, `${lo} < ${row.score} < ${hi}`);
  assert.ok(row.accuracyCI[0] < row.accuracy && row.accuracy < row.accuracyCI[1]);
  assert.deepEqual(leaderboard(spread('m'), {}, config)[0].scoreCI, row.scoreCI, 'same seed, same interval');
});

test('adding a model never changes the numbers of models already on the board', () => {
  const before = leaderboard(spread('a'), {}, config)[0];
  const after = leaderboard([...spread('a'), ...spread('b').map((r) => ({ ...r, costUsd: 3 }))], {}, config).find((r) => r.model === 'a')!;
  assert.deepEqual(after, before);
});

const record = (o: Partial<RunRecord>): RunRecord =>
  ({ ...run({ passed: [true] }), runId: 'r', suite: 'v1', fingerprint: 'sha256:a', promptTokens: 1000, completionTokens: 100, costUsd: 99, ...o }) as RunRecord;

test('scoring re-prices runs from the configured prices and drops runs from a changed workflow', () => {
  const subjects = [{ id: 'm', vendor: 'v', promptPrice: 1e-6, completionPrice: 1e-5, supportsTemperature: true }];
  close(runCost(record({}), subjects), 0.002);
  close(runCost(record({ model: 'unlisted' }), subjects), 99);
  assert.equal(runCost(record({ promptTokens: null }), subjects), 99);

  const manifest = { suite: 'v1', projectId: 'p', frozenAt: '', tests: [{ testId: 'tooluse-a', workflowId: 'w', name: 'n', category: 'tooluse', fingerprint: 'sha256:a' }] };
  const runs = [1, 2, 3].map((r) => record({ run: r, runId: `r${r}` })).concat(record({ runId: 'stale', fingerprint: 'sha256:old', checks: [{ passed: false, name: 'x', points: 1 }] }));
  const board = buildLeaderboard({ suite: 'v1', runs, manifest, subjects, caseMap: {}, config });
  assert.deepEqual(board.excludedRuns.map((e) => e.split(':')[0]), ['stale']);
  close(board.rows[0].accuracy, 1);
  close(board.rows[0].costPerCaseUsd, 0.002);
});

test('scoring keeps runs whose fingerprint the manifest lists as still comparable', () => {
  const subjects = [{ id: 'm', vendor: 'v', promptPrice: 1e-6, completionPrice: 1e-5, supportsTemperature: true }];
  const manifest = { suite: 'v1', projectId: 'p', frozenAt: '', tests: [{ testId: 'tooluse-a', workflowId: 'w', name: 'n', category: 'tooluse', fingerprint: 'sha256:new', previousFingerprints: ['sha256:a'] }] };
  const runs = [record({ runId: 'old' }), record({ runId: 'new', run: 2, fingerprint: 'sha256:new' }), record({ runId: 'stale', run: 3, fingerprint: 'sha256:other' })];
  const board = buildLeaderboard({ suite: 'v1', runs, manifest, subjects, caseMap: {}, config });
  assert.deepEqual(board.excludedRuns.map((e) => e.split(':')[0]), ['stale']);
});

test('a model whose runs were superseded scores only the runs recorded after the cut-off; other models keep theirs', () => {
  const at = '2026-12-17T20:00:00.000Z';
  const subjects = [
    { id: 'm', vendor: 'v', promptPrice: 1e-6, completionPrice: 1e-5, supportsTemperature: true, supersededBefore: { at, reason: 'moved to OpenRouter' } },
    { id: 'other', vendor: 'v', promptPrice: 1e-6, completionPrice: 1e-5, supportsTemperature: true },
  ];
  const before = '2026-12-17T19:00:00.000Z';
  const after = '2026-12-17T21:00:00.000Z';
  const fail = [{ passed: false, name: 'x', points: 1 }];
  const runs = [
    record({ runId: 'old', recordedAt: before, checks: fail }),
    record({ runId: 'new', recordedAt: after }),
    record({ runId: 'kept', model: 'other', recordedAt: before }),
  ];
  const board = buildLeaderboard({ suite: 'v1', runs, manifest: null, subjects, caseMap: {}, config });
  assert.deepEqual(board.excludedRuns, ['old: superseded (moved to OpenRouter)']);
  close(board.rows.find((r) => r.model === 'm')!.accuracy, 1);
  assert.ok(board.rows.some((r) => r.model === 'other'));
});

test('a superseded run and its re-run share a runId, yet only the re-run is kept for publishing', () => {
  const subjects = [{ id: 'm', vendor: 'v', promptPrice: 1e-6, completionPrice: 1e-5, supportsTemperature: true, supersededBefore: { at: '2026-12-17T20:00:00.000Z', reason: 'r' } }];
  const runs = [record({ runId: 'same', recordedAt: '2026-12-17T19:00:00.000Z' }), record({ runId: 'same', recordedAt: '2026-12-17T21:00:00.000Z' })];
  assert.deepEqual(scoredRuns({ suite: 'v1', runs, manifest: null, subjects }).map((r) => r.recordedAt), ['2026-12-17T21:00:00.000Z']);
});

const labels = (right: number) => [0, 1, 2, 3].map((i) => i < right);

test('visual Bongard problems and their text twins count half each, however many of each there are', () => {
  // visual: 3 problems all right (A 1); text: 1 twin with 2 of 4 labels (A 0). Case-weighted would give 0.75.
  const runs = [
    ...three({ testId: 'bongard-gen-001', passed: labels(4) }),
    ...three({ testId: 'bongard-gen-002', passed: labels(4) }),
    ...three({ testId: 'bongard-gen-003', passed: labels(4) }),
    ...three({ testId: 'bongard-text-gen-001', passed: labels(2) }),
  ];
  const [row] = leaderboard(runs, {}, config);
  const b = row.categories.bongard;
  close(b.accuracy, 0.5);
  close(b.groups!.visual.accuracy, 1);
  close(b.groups!.text.accuracy, 0);
  close(row.perceptionGap, 1);
});

test('paired label and rule differences can cancel in the blended representation gap', () => {
  // Each pair differs in difficulty but visual always gains one label and loses half the rule points.
  const problem = (testId: string, right: number, total: number) => three({
    testId, passed: labels(right), judgePoints: 4, judgeScores: [{ judgeModel: 'j', total, max: 4 }],
  });
  const [row] = leaderboard([
    ...problem('bongard-a', 4, 2), ...problem('bongard-text-a', 3, 4),
    ...problem('bongard-b', 3, 0), ...problem('bongard-text-b', 2, 2),
  ], {}, config);
  const { visual, text } = row.categories.bongard.groups!;
  close(visual.labelAccuracy, 0.875);
  close(text.labelAccuracy, 0.625);
  close(visual.ruleScore, 0.25);
  close(text.ruleScore, 0.75);
  close(visual.accuracy, 0.5);
  assert.deepEqual(visual.labelAccuracyCI, [0.75, 1]);
  assert.deepEqual(text.ruleScoreCI, [0.5, 1]);
  assert.deepEqual(text.accuracyCI, [0.25, 0.75]);
  assert.deepEqual(row.labelGapCI, [0.25, 0.25]);
  assert.deepEqual(row.ruleGapCI, [-0.5, -0.5]);
  assert.deepEqual(row.representationGapCI, [0, 0]);
  close(row.representationGap, 0);
  const table = formatTable([row]);
  for (const value of ['87.5', '62.5', '25.0', '75.0']) assert.ok(table.includes(value));
});

test('the representation gap interval resamples each problem with its text twin', () => {
  // every visual problem is exactly 0.5 better than its twin, but problems differ a lot from each other:
  // resampling pairs together keeps the gap at 0.5 in every draw; resampling tests apart would not.
  const runs = [1, 2, 3, 4, 5].flatMap((p) => [
    ...three({ testId: `bongard-gen-00${p}`, passed: labels(p % 2 ? 4 : 3) }),
    ...three({ testId: `bongard-text-gen-00${p}`, passed: labels(p % 2 ? 3 : 2) }),
  ]);
  const [row] = leaderboard(runs, {}, config);
  close(row.representationGap, 0.5);
  assert.deepEqual(row.representationGapCI, row.perceptionGapCI);
  close(row.perceptionGap, 0.5);
  close(row.perceptionGapCI![0], 0.5);
  close(row.perceptionGapCI![1], 0.5);
});

test('without text twins no representation or component gap is reported', () => {
  const [row] = leaderboard(three({ testId: 'bongard-gen-001', passed: labels(4) }), {}, config);
  assert.equal(row.representationGap, null);
  assert.equal(row.representationGapCI, null);
  assert.equal(row.labelGapCI, null);
  assert.equal(row.ruleGapCI, null);
  assert.equal(row.perceptionGap, null);
  assert.equal(row.categories.bongard.groups, undefined);
});

test('publish sends Bongard visual, text and gap as their own columns', () => {
  const runs = [...three({ testId: 'bongard-gen-001', passed: labels(4) }), ...three({ testId: 'bongard-text-gen-001', passed: labels(3) })];
  const [flat] = leaderboardRows(leaderboard(runs, {}, config)) as Array<Record<string, unknown>>;
  close(flat.accuracy_bongard_visual as number, 1);
  close(flat.accuracy_bongard_text as number, 0.5);
  close(flat.representationGap as number, 0.5);
  close(flat.labelAccuracy_bongard_text as number, 0.75);
  close(flat.labelGap as number, 0.25);
  close(flat.perceptionGap as number, 0.5);
  assert.ok('perceptionGap_lo' in flat && 'perceptionGap_hi' in flat);
});

test('publish sends the score and its interval as whole numbers', () => {
  const [flat] = leaderboardRows(leaderboard(spread('m'), {}, config)) as Array<Record<string, unknown>>;
  for (const k of ['score', 'score_lo', 'score_hi', 'score_tooluse']) assert.ok(Number.isInteger(flat[k]), `${k} = ${flat[k]}`);
});
