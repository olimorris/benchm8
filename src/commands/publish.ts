import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadModels, resultsDir } from '../config.ts';
import { loadManifest, scoredRuns } from './score.ts';
import { readJsonl, type RunRecord } from '../runs.ts';
import type { LeaderboardRow } from '../scoring.ts';

const whole = (x: number | null | undefined) => (x == null ? null : Math.round(x));

/**
 * Sheets want flat rows: intervals and lists become text, each category's figures become their own columns.
 * Scores are rounded to whole numbers, as the leaderboard shows them.
 */
export function leaderboardRows(rows: LeaderboardRow[]) {
  return rows.map((row) => {
    const {
      categories, score, scoreCI, accuracyCI, representationGapCI = row.perceptionGapCI,
      perceptionGapCI, labelGapCI, ruleGapCI, runsMissing, ...rest
    } = row;
    return {
      ...rest,
      score: whole(score),
      score_lo: whole(scoreCI?.[0]),
      score_hi: whole(scoreCI?.[1]),
      accuracy_lo: accuracyCI[0],
      accuracy_hi: accuracyCI[1],
      representationGap: row.representationGap ?? row.perceptionGap,
      representationGap_lo: representationGapCI?.[0] ?? null,
      representationGap_hi: representationGapCI?.[1] ?? null,
      labelGap_lo: labelGapCI?.[0] ?? null,
      labelGap_hi: labelGapCI?.[1] ?? null,
      ruleGap_lo: ruleGapCI?.[0] ?? null,
      ruleGap_hi: ruleGapCI?.[1] ?? null,
      perceptionGap_lo: perceptionGapCI?.[0] ?? null,
      perceptionGap_hi: perceptionGapCI?.[1] ?? null,
      runsMissing: runsMissing.join('; '),
      ...Object.fromEntries(
        Object.entries(categories).flatMap(([cat, c]) => [
          [`accuracy_${cat}`, c.accuracy],
          [`costPerCaseUsd_${cat}`, c.costPerCaseUsd],
          [`score_${cat}`, whole(c.score)],
          [`pass3_${cat}`, c.pass3],
          ...Object.entries(c.groups ?? {}).flatMap(([g, v]) =>
            (['accuracy', 'labelAccuracy', 'ruleScore'] as const).flatMap((metric) => {
              const column = `${metric}_${cat}_${g}`;
              const ci = v[`${metric}CI`];
              return [[column, v[metric]], [column + '_lo', ci?.[0] ?? null], [column + '_hi', ci?.[1] ?? null]];
            }),
          ),
        ]),
      ),
    };
  });
}

export function runRows(runs: RunRecord[]) {
  return runs.map((r) => ({
    ...r,
    checks: JSON.stringify(r.checks),
    judgeScores: JSON.stringify(r.judgeScores.map(({ judgeModel, total, max }) => ({ judgeModel, total, max }))),
    output: r.output.slice(0, 5000), // Sheets caps a cell at 50k chars; keep the sheet readable
  }));
}

export async function publish(suite: string, url: string) {
  const dir = resultsDir(suite);
  const board = JSON.parse(readFileSync(resolve(dir, 'leaderboard.json'), 'utf8'));
  // The sheet shows the runs behind the leaderboard: superseded runs and runs from a changed workflow stay in runs.jsonl only.
  const runs = scoredRuns({ suite, runs: readJsonl<RunRecord>(resolve(dir, 'runs.jsonl')), manifest: loadManifest(suite), subjects: loadModels().subjects });
  const body = { leaderboard: leaderboardRows(board.rows), runs: runRows(runs) };
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`publish webhook returned ${res.status}: ${text.slice(0, 500)}`);
  console.log(`published ${body.leaderboard.length} leaderboard rows and ${body.runs.length} runs`);
  if (text) console.log(text);
}
