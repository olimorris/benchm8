/**
 * Benchm8 scoring v3: the Benchm8 score, on a fixed 0-1000 scale, higher is better.
 *
 * The unit is the business case. Per case, K = token cost per case + lambda x model secs per case + (1 - A_case) x w,
 * where token cost per case = run cost / cases in the test and w is the category's failure weight: a made-up number
 * for how much one failed case matters, on the same scale as a dollar of tokens. K is a penalty, lower is better.
 *
 * score = 1000 x (1 - K / K_fail), where K_fail is K for a model that fails every case at zero token cost (and zero
 * time), which is the mean of the category failure weights. 1000 = every case right at zero cost; 0 = every case wrong.
 * Both anchors are fixed, so the score depends only on a model's own runs and published constants and adding a model
 * never moves another model's score. Token cost can push a score below 0; that is allowed.
 */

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

/** Mean total/max over judges that returned a usable score (max > 0); 0 when none did. */
export function judgeFraction(judgeScores: JudgeScore[]): number {
  const valid = judgeScores.filter((s) => s.max > 0);
  return valid.length ? valid.reduce((sum, s) => sum + s.total / s.max, 0) / valid.length : 0;
}

/**
 * v1 per-run accuracy, stored on each run record as `accuracy`:
 * (pointsScored + judgeFraction x judge.points) / (pointsAvailable + judge.points). Scoring v2 does not read it.
 */
export function runAccuracy(r: RunAccuracyInput): number {
  const judgePoints = r.judgePoints ?? 0;
  const denominator = r.pointsAvailable + judgePoints;
  if (denominator <= 0) return 0;
  return clamp01((r.pointsScored + judgeFraction(r.judgeScores) * judgePoints) / denominator);
}

// ---------- configuration ----------

export interface ScoringConfig {
  /**
   * w: failure weight per category, how much one failed business case counts against the score. Made-up numbers
   * chosen to express how much a failure matters, not measured costs; one unit weighs the same as $1 of token cost.
   */
  failureWeights: Record<string, number>;
  /** lambda: penalty per second of model time, on the same scale as the failure weights. 0 keeps speed out of K. */
  lambdaUsdPerSec: number;
  /** Runs expected per (model, test). Fewer marks the model incomplete; a case needs all of them to count for pass^3. */
  runsPerTest: number;
  bootstrap: { resamples: number; seed: number; ci: number };
}

/** testId -> the business cases of that test, each a list of indices into the run record's checks[]. */
export type CaseMap = Record<string, { cases: Array<{ name: string; checks: number[] }> }>;

// ---------- per run: business case outcomes ----------

/** The slice of a run record that scoring v2 reads. costUsd is the (re-priced) run cost, null when tokens are unknown. */
export interface ScorableRun {
  model: string;
  testId: string;
  category: string;
  run: number;
  checks: Array<{ passed: boolean }>;
  pointsAvailable: number;
  judgePoints: number | null;
  judgeScores: JudgeScore[];
  costUsd: number | null;
  secs: number | null;
}

export interface CaseOutcome {
  /** Deterministic pass: every check in the case passed (Bongard: every query label right). Feeds pass^3. */
  passed: boolean;
  /** A_case in [0, 1]: deterministic credit blended with the judge fraction at the test's judge weight. */
  accuracy: number;
  labelAccuracy?: number;
  ruleScore?: number;
}

/**
 * The business cases of one run.
 *  - bongard: the problem is one case (a visual problem and its text twin are separate cases). Labels are chance-corrected: credit = max(0, (labels right / L - 0.5) / 0.5).
 *  - data: checks grouped by the case map (strict: a case passes only if all its checks pass); a data test missing
 *    from the map falls back to one case per check.
 *  - tooluse (and anything else): each check is already one case.
 * Checks are matched by position, never by name: names embed the model's answer and differ between runs.
 * Cases within a test carry equal points. The judge keeps its share of the test, J / (P + J), on every case, so
 * A_case = (1 - w) x credit + w x judgeFraction with w = J / (P + J).
 */
export function caseOutcomes(run: ScorableRun, caseMap: CaseMap): CaseOutcome[] {
  const judgePoints = run.judgePoints ?? 0;
  const total = run.pointsAvailable + judgePoints;
  const w = total > 0 ? judgePoints / total : 0;
  const q = judgeFraction(run.judgeScores);
  const blend = (credit: number) => clamp01((1 - w) * credit + w * q);

  if (run.category === 'bongard') {
    const L = run.checks.length;
    const right = run.checks.filter((c) => c.passed).length;
    const credit = L ? Math.max(0, (right / L - 0.5) / 0.5) : 0;
    return [{ passed: L > 0 && right === L, accuracy: blend(credit), labelAccuracy: L ? right / L : 0, ruleScore: q }];
  }

  const groups = caseGroups(run.testId, run.checks.length, caseMap);
  return groups.map((idx) => {
    const passed = idx.length > 0 && idx.every((i) => run.checks[i]?.passed === true);
    return { passed, accuracy: blend(passed ? 1 : 0) };
  });
}

/** Check indices per business case; one case per check when the test has no map, one failed case when it has no checks. */
export function caseGroups(testId: string, checkCount: number, caseMap: CaseMap): number[][] {
  const mapped = caseMap[testId];
  if (mapped) return mapped.cases.map((c) => c.checks);
  if (checkCount === 0) return [[]];
  return Array.from({ length: checkCount }, (_, i) => [i]);
}

/** Throws unless the map's cases use every check index 0..checkCount-1 exactly once. */
export function validateCaseMap(testId: string, checkCount: number, caseMap: CaseMap) {
  const mapped = caseMap[testId];
  if (!mapped) return;
  const used = mapped.cases.flatMap((c) => c.checks).sort((a, b) => a - b);
  const ok = used.length === checkCount && used.every((v, i) => v === i);
  if (!ok) throw new Error(`case map for ${testId} covers checks [${used.join(',')}] but its runs have ${checkCount} checks; fix config/cases.json`);
}

// ---------- aggregation ----------

/**
 * Equal-weight groups within a category. Bongard has two: the visual problems and their text twins
 * ("bongard-text-<problem>"), so A_bongard is the mean of visual and text accuracy however many of each there are.
 * Every other category is one group.
 */
export function testGroup(testId: string, category: string): string {
  if (category !== 'bongard') return 'all';
  return testId.startsWith('bongard-text-') ? 'text' : 'visual';
}

/** Bootstrap cluster: a Bongard problem and its text twin resample together; any other test is its own cluster. */
export function testCluster(testId: string, category: string): string {
  return category === 'bongard' ? testId.replace(/^bongard-(text-)?/, '') : testId;
}

type Interval = [number, number];

interface BongardMetrics {
  accuracy: number;
  labelAccuracy: number; // raw share right, before chance correction
  ruleScore: number; // mean judge fraction, before weighting
}

export interface GroupResult extends BongardMetrics {
  accuracyCI: Interval;
  labelAccuracyCI: Interval;
  ruleScoreCI: Interval;
  costPerCaseUsd: number;
  score: number | null;
  pass3: number;
  tests: number;
  cases: number;
}

export interface CategoryResult {
  accuracy: number;
  costPerCaseUsd: number; // NaN when no run in the category has a cost
  secsPerCase: number;
  medianRunSecs: number;
  /** 1000 x (1 - K / w) for this category alone. */
  score: number | null;
  pass3: number;
  tests: number;
  cases: number;
  failureWeight: number;
  /** Only for categories with more than one group (bongard: visual, text). */
  groups?: Record<string, GroupResult>;
}

export interface LeaderboardRow {
  rank: number;
  model: string;
  /** The Benchm8 score, 0-1000, higher is better; null when a category has no costed run. */
  score: number | null;
  scoreCI: [number, number] | null;
  accuracy: number;
  accuracyCI: [number, number];
  costPerCaseUsd: number;
  secsPerCase: number;
  medianRunSecs: number;
  pass3: number;
  runs: number;
  tests: number;
  cases: number;
  categories: Record<string, CategoryResult>;
  /** Bongard accuracy on the visual problems minus their text twins; null without both. CI clustered by problem. */
  representationGap: number | null;
  representationGapCI: Interval | null;
  labelGap: number | null;
  labelGapCI: Interval | null;
  ruleGap: number | null;
  ruleGapCI: Interval | null;
  /** Legacy JSON aliases for the blended representation gap. */
  perceptionGap: number | null;
  perceptionGapCI: [number, number] | null;
  runsMissing: string[];
  costIncomplete: boolean;
}

/** One test's runs for one model, reduced to sums the category step and the bootstrap both use. */
interface TestTotals {
  testId: string;
  group: string;
  cluster: string;
  accSum: number; // sum of A_case over every case in every run
  labelSum: number;
  ruleSum: number;
  caseRuns: number; // cases x runs
  costSum: number; // sum of run costs over costed runs
  costedCaseRuns: number; // cases x costed runs
  secsPerCase: Array<[value: number, weight: number]>;
  runSecs: number[];
  costIncomplete: boolean;
  passAll: boolean[]; // per case: passed in every run, with all runsPerTest runs present
}

function testTotals(testId: string, category: string, runs: ScorableRun[], caseMap: CaseMap, runsPerTest: number): TestTotals {
  const t: TestTotals = {
    testId,
    group: testGroup(testId, category),
    cluster: testCluster(testId, category),
    accSum: 0,
    labelSum: 0,
    ruleSum: 0,
    caseRuns: 0,
    costSum: 0,
    costedCaseRuns: 0,
    secsPerCase: [],
    runSecs: [],
    costIncomplete: false,
    passAll: [],
  };
  const outcomes = runs.map((r) => caseOutcomes(r, caseMap));
  runs.forEach((r, k) => {
    const cases = outcomes[k];
    const n = cases.length;
    t.accSum += cases.reduce((s, c) => s + c.accuracy, 0);
    if (category === 'bongard') {
      t.labelSum += cases[0].labelAccuracy!;
      t.ruleSum += cases[0].ruleScore!;
    }
    t.caseRuns += n;
    // Token cost per case = run cost / cases in the test, so summing run costs and dividing by case-runs is the mean.
    if (r.costUsd == null) t.costIncomplete = true;
    else {
      t.costSum += r.costUsd;
      t.costedCaseRuns += n;
    }
    if (r.secs != null) {
      t.secsPerCase.push([r.secs / n, n]);
      t.runSecs.push(r.secs);
    }
  });
  const n = Math.max(0, ...outcomes.map((o) => o.length));
  t.passAll = Array.from({ length: n }, (_, i) => runs.length >= runsPerTest && outcomes.every((o) => o[i]?.passed === true));
  return t;
}

interface CategoryNumbers {
  accuracy: number;
  costPerCaseUsd: number;
  K: number; // NaN when cost is unknown
  groups: Record<string, BongardMetrics & { costPerCaseUsd: number; K: number }>;
}

/** Case means within each group, then the plain mean of the groups (one group outside bongard). */
function categoryNumbers(tests: TestTotals[], w: number, lambda: number, secsPerCase: number): CategoryNumbers {
  const speed = lambda > 0 ? lambda * secsPerCase : 0;
  const groups: CategoryNumbers['groups'] = {};
  for (const [g, ts] of groupBy(tests, (t) => t.group)) {
    const count = sum(ts.map((t) => t.caseRuns));
    const accuracy = sum(ts.map((t) => t.accSum)) / count;
    const labelAccuracy = sum(ts.map((t) => t.labelSum)) / count;
    const ruleScore = sum(ts.map((t) => t.ruleSum)) / count;
    const costPerCaseUsd = sum(ts.map((t) => t.costSum)) / sum(ts.map((t) => t.costedCaseRuns));
    groups[g] = { accuracy, labelAccuracy, ruleScore, costPerCaseUsd, K: costPerCaseUsd + speed + (1 - accuracy) * w };
  }
  const gs = Object.values(groups);
  return {
    accuracy: mean(gs.map((g) => g.accuracy)),
    costPerCaseUsd: mean(gs.map((g) => g.costPerCaseUsd)),
    K: mean(gs.map((g) => g.K)),
    groups,
  };
}

const passShare = (tests: TestTotals[]) => {
  const all = tests.flatMap((t) => t.passAll);
  return all.filter(Boolean).length / all.length;
};

const gapOf = (groups: CategoryNumbers['groups'], metric: keyof BongardMetrics) =>
  groups.visual && groups.text ? groups.visual[metric] - groups.text[metric] : null;

/**
 * Leaderboard rows, ranked by score (highest first; models without a score last).
 *
 * Categories keep equal weight: within each category, accuracy, token cost and K are means per business case
 * (case-weighted across that category's tests, and within bongard across each of its visual and text groups, which
 * then count half each); the model's figures are the plain mean of the categories, so bongard, data and tooluse each
 * count a third however many tests or cases they have. With a different w per category, K is the mean of the
 * category Ks, not c + (1 - A) x w of the averaged figures, and K_fail is the mean of the model's category weights.
 *
 * expectedTests: the suite's testIds (from the manifest); a test with fewer than runsPerTest runs lands in runsMissing.
 * Without it, only the tests the model has runs for are checked.
 */
export function leaderboard(runs: ScorableRun[], caseMap: CaseMap, config: ScoringConfig, expectedTests?: string[]): LeaderboardRow[] {
  const rows = [...groupBy(runs, (r) => r.model)].map(([model, modelRuns]) => {
    const totals = [...groupBy(modelRuns, (r) => r.testId)].map(([testId, rs]) => ({
      category: rs[0].category,
      totals: testTotals(testId, rs[0].category, rs, caseMap, config.runsPerTest),
    }));
    const byCategory = groupBy(totals, (t) => t.category);
    const cats = [...byCategory.keys()].sort();
    const testsOf = (cat: string) => byCategory.get(cat)!.map((t) => t.totals);

    const kFail = mean(cats.map((c) => failureWeight(config, c)));
    const categories: Record<string, CategoryResult> = {};
    const fixedSecs = Object.fromEntries(cats.map((cat) => [cat, weightedMedian(testsOf(cat).flatMap((t) => t.secsPerCase))]));
    const numbers: Record<string, CategoryNumbers> = {};
    const ci = bootstrap(cats.map(testsOf), cats, config, fixedSecs, model, kFail);
    for (const cat of cats) {
      const tests = testsOf(cat);
      const w = failureWeight(config, cat);
      const n = (numbers[cat] = categoryNumbers(tests, w, config.lambdaUsdPerSec, fixedSecs[cat]));
      const byGroup = groupBy(tests, (t) => t.group);
      const groups =
        byGroup.size > 1
          ? Object.fromEntries(
              [...byGroup].map(([g, ts]) => [
                g,
                {
                  accuracy: n.groups[g].accuracy,
                  labelAccuracy: n.groups[g].labelAccuracy,
                  ruleScore: n.groups[g].ruleScore,
                  accuracyCI: ci.group(g, 'accuracy'),
                  labelAccuracyCI: ci.group(g, 'labelAccuracy'),
                  ruleScoreCI: ci.group(g, 'ruleScore'),
                  costPerCaseUsd: n.groups[g].costPerCaseUsd,
                  score: toScore(n.groups[g].K, w),
                  pass3: passShare(ts),
                  tests: ts.length,
                  cases: ts.flatMap((t) => t.passAll).length,
                } satisfies GroupResult,
              ]),
            )
          : undefined;
      categories[cat] = {
        accuracy: n.accuracy,
        costPerCaseUsd: n.costPerCaseUsd,
        secsPerCase: fixedSecs[cat],
        medianRunSecs: median(tests.flatMap((t) => t.runSecs)),
        score: toScore(n.K, w),
        pass3: mean([...byGroup.values()].map(passShare)),
        tests: tests.length,
        cases: tests.flatMap((t) => t.passAll).length,
        failureWeight: w,
        ...(groups ? { groups } : {}),
      };
    }

    const catValues = cats.map((c) => categories[c]);
    const K = mean(cats.map((c) => numbers[c].K));
    const score = toScore(K, kFail);
    const groups = numbers.bongard?.groups ?? {};
    const representationGap = gapOf(groups, 'accuracy');
    const representationGapCI = ci.gap('accuracy');

    const expected = expectedTests ?? totals.map((t) => t.totals.testId);
    const counts = new Map([...groupBy(modelRuns, (r) => r.testId)].map(([id, rs]) => [id, rs.length]));
    const runsMissing = expected
      .filter((id) => (counts.get(id) ?? 0) < config.runsPerTest)
      .map((id) => `${id}: ${counts.get(id) ?? 0}/${config.runsPerTest} runs`);

    return {
      rank: 0,
      model,
      score,
      scoreCI: score == null ? null : ci.score,
      accuracy: mean(catValues.map((c) => c.accuracy)),
      accuracyCI: ci.accuracy,
      costPerCaseUsd: mean(catValues.map((c) => c.costPerCaseUsd)),
      secsPerCase: mean(catValues.map((c) => c.secsPerCase)),
      medianRunSecs: mean(catValues.map((c) => c.medianRunSecs)),
      pass3: mean(catValues.map((c) => c.pass3)),
      runs: modelRuns.length,
      tests: totals.length,
      cases: sum(catValues.map((c) => c.cases)),
      categories,
      representationGap,
      representationGapCI,
      labelGap: gapOf(groups, 'labelAccuracy'),
      labelGapCI: ci.gap('labelAccuracy'),
      ruleGap: gapOf(groups, 'ruleScore'),
      ruleGapCI: ci.gap('ruleScore'),
      perceptionGap: representationGap,
      perceptionGapCI: representationGapCI,
      runsMissing,
      costIncomplete: totals.some((t) => t.totals.costIncomplete),
    } satisfies LeaderboardRow;
  });

  rows.sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity) || b.accuracy - a.accuracy);
  rows.forEach((row, i) => (row.rank = i + 1));
  return rows;
}

export function failureWeight(config: ScoringConfig, category: string): number {
  const w = config.failureWeights[category] ?? config.failureWeights.default;
  if (typeof w !== 'number' || !(w > 0)) throw new Error(`no failure weight for category "${category}" in the scoring config`);
  return w;
}

/** 1000 x (1 - K / K_fail): 1000 at K = 0, 0 at K = K_fail, below 0 past it. Null when K is unknown. */
export function toScore(K: number, kFail: number): number | null {
  return Number.isFinite(K) ? 1000 * (1 - K / kFail) : null;
}

/**
 * Percentile intervals on the score, accuracy and Bongard metrics and gaps, clustered: each resample draws, within every
 * category, as many clusters as it has, with replacement, keeping each cluster's runs together. A cluster is one test,
 * except in bongard, where a problem and its text twin form one cluster, so the gap's interval reflects the pairing.
 * A and token cost come from the same draw, so the score's interval reflects their correlation. w, K_fail, lambda and the speed term
 * are held fixed. Seeded, so reproducible.
 */
function bootstrap(testsByCat: TestTotals[][], cats: string[], config: ScoringConfig, secs: Record<string, number>, salt: string, kFail: number) {
  const { resamples, seed, ci } = config.bootstrap;
  const rand = mulberry32(seed ^ hash(salt));
  const clustersByCat = testsByCat.map((tests) => [...groupBy(tests, (t) => t.cluster).values()]);
  const scores: number[] = [];
  const accs: number[] = [];
  const draws: CategoryNumbers['groups'][] = [];
  for (let b = 0; b < resamples; b++) {
    let kSum = 0;
    let aSum = 0;
    clustersByCat.forEach((clusters, i) => {
      const draw = clusters.flatMap(() => clusters[Math.floor(rand() * clusters.length)]);
      const n = categoryNumbers(draw, failureWeight(config, cats[i]), config.lambdaUsdPerSec, secs[cats[i]]);
      kSum += n.K;
      aSum += n.accuracy;
      if (cats[i] === 'bongard') draws.push(n.groups);
    });
    scores.push(1000 * (1 - kSum / testsByCat.length / kFail));
    accs.push(aSum / testsByCat.length);
  }
  const lo = (1 - ci) / 2;
  const interval = (xs: number[]): [number, number] => {
    const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
    return [quantile(s, lo), quantile(s, 1 - lo)];
  };
  return {
    score: interval(scores),
    accuracy: interval(accs),
    group: (g: string, metric: keyof BongardMetrics) => interval(draws.map((d) => d[g]?.[metric] ?? NaN)),
    gap: (metric: keyof BongardMetrics) => {
      const gaps = draws.map((d) => gapOf(d, metric)).filter((x) => x != null);
      return gaps.length ? interval(gaps) : null;
    },
  };
}

// ---------- small helpers ----------

/** Linear-interpolated quantile of an ascending array. */
export function quantile(sorted: number[], p: number): number {
  if (!sorted.length) return NaN;
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function median(values: number[]): number {
  if (!values.length) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Median where each value counts weight times (weights are case counts, so whole numbers). */
function weightedMedian(pairs: Array<[number, number]>): number {
  return median(pairs.flatMap(([v, w]) => Array<number>(w).fill(v)));
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const mean = (values: number[]) => (values.length ? sum(values) / values.length : NaN);

function mulberry32(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Per-model salt so models get independent but reproducible draws, unaffected by which other models are scored. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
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
