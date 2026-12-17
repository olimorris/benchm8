import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadModels, resultsDir } from '../config.ts';
import { loadManifest, scoredRuns } from './score.ts';
import { readJsonl, type RunRecord } from '../runs.ts';
import type { LeaderboardRow } from '../scoring.ts';

/** Sheets want flat rows: intervals and lists become text, each category's figures become their own columns. */
export function leaderboardRows(rows: LeaderboardRow[]) {
  return rows.map(({ categories, K1000CI, accuracyCI, perceptionGapCI, runsMissing, ...rest }) => ({
    ...rest,
    K1000_lo: K1000CI?.[0] ?? null,
    K1000_hi: K1000CI?.[1] ?? null,
    accuracy_lo: accuracyCI[0],
    accuracy_hi: accuracyCI[1],
    perceptionGap_lo: perceptionGapCI?.[0] ?? null,
    perceptionGap_hi: perceptionGapCI?.[1] ?? null,
    runsMissing: runsMissing.join('; '),
    ...Object.fromEntries(
      Object.entries(categories).flatMap(([cat, c]) => [
        [`accuracy_${cat}`, c.accuracy],
        [`costPerCaseUsd_${cat}`, c.costPerCaseUsd],
        [`K1000_${cat}`, c.K1000],
        [`pass3_${cat}`, c.pass3],
        ...Object.entries(c.groups ?? {}).map(([g, v]) => [`accuracy_${cat}_${g}`, v.accuracy]),
      ]),
    ),
  }));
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
