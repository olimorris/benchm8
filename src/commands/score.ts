import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, loadCaseMap, loadModels, resultsDir, suiteDir, supersededReason, type SubjectModel } from '../config.ts';
import { acceptedFingerprints, type Manifest } from '../manifest.ts';
import { readJsonl, type RunRecord } from '../runs.ts';
import { leaderboard, validateCaseMap, type CaseMap, type LeaderboardRow, type ScorableRun, type ScoringConfig } from '../scoring.ts';

export interface ScoreInput {
  suite: string;
  runs: RunRecord[];
  manifest: Manifest | null;
  subjects: SubjectModel[];
  caseMap: CaseMap;
  config: ScoringConfig;
}

export interface Leaderboard {
  suite: string;
  generatedAt: string;
  method: 'benchm8-score-v3';
  constants: ScoringConfig;
  strictDataCases: boolean;
  excludedRuns: string[];
  rows: LeaderboardRow[];
}

/**
 * Re-prices a run from config/models.json when the model is listed and its tokens are known, so editing prices and
 * scoring again re-prices every stored run; otherwise keeps the recorded costUsd.
 */
export function runCost(run: RunRecord, subjects: SubjectModel[]): number | null {
  const m = subjects.find((s) => s.id === run.model);
  if (!m || run.promptTokens == null || run.completionTokens == null) return run.costUsd;
  return run.promptTokens * m.promptPrice + run.completionTokens * m.completionPrice;
}

/** The stored runs that score; onExcluded hears why each other run is left out. */
export function scoredRuns(
  i: Pick<ScoreInput, 'suite' | 'runs' | 'manifest' | 'subjects'>,
  onExcluded: (run: RunRecord, why: string) => void = () => {},
): RunRecord[] {
  const frozen = new Map(i.manifest?.tests.map((t) => [t.testId, acceptedFingerprints(t)]) ?? []);
  return i.runs.filter((r) => {
    const superseded = supersededReason(r, i.subjects);
    if (superseded) {
      onExcluded(r, `superseded (${superseded})`);
      return false;
    }
    if (!i.manifest || frozen.get(r.testId)?.includes(r.fingerprint)) return true;
    onExcluded(r, `fingerprint does not match suites/${i.suite}/manifest.json`);
    return false;
  });
}

/**
 * Pure: stored runs plus config in, leaderboard out. Runs whose fingerprint isn't one the manifest accepts are excluded,
 * and so are runs recorded before their model's supersededBefore in config/models.json.
 */
export function buildLeaderboard(i: ScoreInput, now = new Date()): Leaderboard {
  const excludedRuns: string[] = [];
  const valid = scoredRuns(i, (r, why) => excludedRuns.push(`${r.runId}: ${why}`));
  for (const r of valid) validateCaseMap(r.testId, r.checks.length, i.caseMap);
  const scorable: ScorableRun[] = valid.map((r) => ({ ...r, costUsd: runCost(r, i.subjects) }));
  const dataTests = new Set(valid.filter((r) => r.category === 'data').map((r) => r.testId));
  return {
    suite: i.suite,
    generatedAt: now.toISOString(),
    method: 'benchm8-score-v3',
    constants: i.config,
    strictDataCases: [...dataTests].every((t) => t in i.caseMap),
    excludedRuns,
    rows: leaderboard(scorable, i.caseMap, i.config, i.manifest?.tests.map((t) => t.testId)),
  };
}

export function loadManifest(suite: string): Manifest | null {
  const manifestPath = resolve(suiteDir(suite), 'manifest.json');
  return existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : null;
}

export function score(suite: string): Leaderboard {
  const pilot = process.env.BENCHM8_LAUNCH_ROOT === undefined;
  const manifest = loadManifest(suite);
  if (!manifest) throw new Error('missing suite manifest');
  const dir = pilot ? resolve(ROOT, 'results', suite) : resultsDir(suite);
  const runs = readJsonl<RunRecord>(resolve(dir, 'runs.jsonl'));
  if (!runs.length) throw new Error(`no runs in ${resolve(dir, 'runs.jsonl')}`);
  const models = loadModels();
  const board = buildLeaderboard({ suite, runs, manifest, subjects: models.subjects, caseMap: loadCaseMap(), config: models.scoring });
  if (!pilot) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(resolve(dir, 'leaderboard.json'), JSON.stringify(board, null, 2) + '\n');
  }
  console.log(formatTable(board.rows));
  if (!board.strictDataCases) console.log('\nnote: a data test has no case map in config/cases.json; its checks scored one case each');
  for (const r of board.rows) if (r.runsMissing.length) console.log(`\n${r.model} is incomplete: ${r.runsMissing.join(', ')}`);
  if (board.excludedRuns.length) console.log(`\nexcluded ${board.excludedRuns.length} runs:\n  ${board.excludedRuns.join('\n  ')}`);
  return board;
}

const pct = (x: number) => (Number.isFinite(x) ? (x * 100).toFixed(1) : '-');
const whole = (x: number | null) => (x == null || !Number.isFinite(x) ? '-' : Math.round(x).toString());

export function formatTable(rows: LeaderboardRow[]): string {
  const cats = [...new Set(rows.flatMap((r) => Object.keys(r.categories)))].sort();
  const bongard = (r: LeaderboardRow, g: string) => {
    const group = r.categories.bongard?.groups?.[g];
    return [pct(group?.accuracy ?? NaN), pct(group?.labelAccuracy ?? NaN), pct(group?.ruleScore ?? NaN)];
  };
  const gap = (r: LeaderboardRow) => {
    const value = r.representationGap ?? r.perceptionGap;
    const ci = r.representationGapCI ?? r.perceptionGapCI;
    return value == null ? '-' : ci ? `${pct(value)} (${pct(ci[0])} to ${pct(ci[1])})` : pct(value);
  };
  const header = [
    '#', 'model', 'score', '95% CI', 'A %', ...cats.map((c) => `A ${c}`),
    'visual blend', 'visual labels', 'visual rule', 'text blend', 'text labels', 'text rule',
    'representation gap (95% CI)', '$/case', 'pass^3', 's/run',
  ];
  const body = rows.map((r) => [
    String(r.rank),
    r.model,
    whole(r.score),
    r.scoreCI ? `${whole(r.scoreCI[0])} to ${whole(r.scoreCI[1])}` : '-',
    pct(r.accuracy),
    ...cats.map((c) => (c in r.categories ? pct(r.categories[c].accuracy) : '-')),
    ...bongard(r, 'visual'),
    ...bongard(r, 'text'),
    gap(r),
    Number.isFinite(r.costPerCaseUsd) ? r.costPerCaseUsd.toFixed(5) : '-',
    pct(r.pass3),
    Number.isFinite(r.medianRunSecs) ? r.medianRunSecs.toFixed(1) : '-',
  ]);
  const widths = header.map((h, i) => Math.max(h.length, ...body.map((row) => row[i].length)));
  const line = (cells: string[]) => cells.map((c, i) => (i === 1 ? c.padEnd(widths[i]) : c.padStart(widths[i]))).join('  ');
  return [line(header), widths.map((w) => '-'.repeat(w)).join('  '), ...body.map(line)].join('\n');
}
