/** Benchm8 scoring. Fixed anchors: a model's score never depends on which other models are on the board. */

export const ANCHORS = {
  costBest: 0.0001, // USD per task that scores C = 1
  costWorst: 1, // USD per task that scores C = 0
  secsBest: 0.5, // seconds per task that scores S = 1
  secsWorst: 120, // seconds per task that scores S = 0
  efficiencyWeight: 0.3, // w in Accuracy x (1 - w + w x E)
} as const;

export interface JudgeScore {
  judgeModel: string;
  total: number;
  max: number;
}

export interface RunAccuracyInput {
  pointsScored: number;
  pointsAvailable: number;
  judgePoints: number | null; // null when the test has no judge block
  judgeScores: JudgeScore[];
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** (pointsScored + judgeFraction x judge.points) / (pointsAvailable + judge.points). */
export function runAccuracy(r: RunAccuracyInput): number {
  const judgePoints = r.judgePoints ?? 0;
  const valid = r.judgeScores.filter((s) => s.max > 0);
  const judgeFraction = valid.length ? valid.reduce((sum, s) => sum + s.total / s.max, 0) / valid.length : 0;
  const denominator = r.pointsAvailable + judgePoints;
  if (denominator <= 0) return 0;
  return clamp01((r.pointsScored + judgeFraction * judgePoints) / denominator);
}

/** Log-scaled position between two anchors: 1 at best or better, 0 at worst or worse. */
function logScore(value: number, best: number, worst: number): number {
  if (value <= best) return 1;
  return clamp01(1 - Math.log(value / best) / Math.log(worst / best));
}

export const costScore = (usdPerTask: number) => logScore(usdPerTask, ANCHORS.costBest, ANCHORS.costWorst);
export const speedScore = (secsPerTask: number) => logScore(secsPerTask, ANCHORS.secsBest, ANCHORS.secsWorst);

export function benchm8Score(accuracy: number, costUsd: number, secs: number) {
  const C = costScore(costUsd);
  const S = speedScore(secs);
  const E = (C + S) / 2;
  const w = ANCHORS.efficiencyWeight;
  return { C, S, E, score: accuracy * (1 - w + w * E) };
}

export function median(values: number[]): number {
  if (!values.length) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : NaN);

/** The slice of a run record that scoring reads. */
export interface ScorableRun {
  model: string;
  testId: string;
  category: string;
  accuracy: number;
  costUsd: number | null;
  secs: number | null;
}

export interface LeaderboardRow {
  rank: number;
  model: string;
  benchm8: number;
  accuracy: number;
  costPerTaskUsd: number;
  secsPerTask: number;
  C: number;
  S: number;
  E: number;
  runs: number;
  tests: number;
  categories: Record<string, number>;
}

/**
 * Every category (bongard, data, tooluse) weighs the same in all three pillars, however many tests or runs it has.
 * Per model:
 *  - accuracy = mean of the category accuracies; a category's accuracy = mean over its tests of each test's mean run
 *    accuracy, so every test weighs the same within its category however many runs it has
 *  - cost per task = mean of the category mean costs per run
 *  - secs per task = mean of the category median Subject Model seconds per run
 */
export function leaderboard(runs: ScorableRun[]): LeaderboardRow[] {
  const byModel = groupBy(runs, (r) => r.model);

  const rows = [...byModel].map(([model, modelRuns]) => {
    const byCategory = groupBy(modelRuns, (r) => r.category);
    const categories: Record<string, number> = {};
    const categoryCosts: number[] = [];
    const categorySecs: number[] = [];
    for (const [cat, catRuns] of byCategory) {
      categories[cat] = mean([...groupBy(catRuns, (r) => r.testId).values()].map((rs) => mean(rs.map((r) => r.accuracy))));
      const cost = mean(catRuns.flatMap((r) => (r.costUsd == null ? [] : [r.costUsd])));
      const secs = median(catRuns.flatMap((r) => (r.secs == null ? [] : [r.secs])));
      if (!Number.isNaN(cost)) categoryCosts.push(cost);
      if (!Number.isNaN(secs)) categorySecs.push(secs);
    }
    const accuracy = mean(Object.values(categories));
    const costPerTaskUsd = mean(categoryCosts);
    const secsPerTask = mean(categorySecs);
    // A model with no cost or timing data gets the worst efficiency rather than a free pass.
    const { C, S, E, score } = benchm8Score(
      accuracy,
      Number.isNaN(costPerTaskUsd) ? ANCHORS.costWorst : costPerTaskUsd,
      Number.isNaN(secsPerTask) ? ANCHORS.secsWorst : secsPerTask,
    );
    const tests = new Set(modelRuns.map((r) => r.testId)).size;
    return { rank: 0, model, benchm8: score, accuracy, costPerTaskUsd, secsPerTask, C, S, E, runs: modelRuns.length, tests, categories };
  });

  rows.sort((a, b) => b.benchm8 - a.benchm8);
  rows.forEach((row, i) => (row.rank = i + 1));
  return rows;
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const group = groups.get(k);
    if (group) group.push(item);
    else groups.set(k, [item]);
  }
  return groups;
}
