import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { resultsDir } from '../config.ts';
import { readJsonl, type RunRecord } from '../runs.ts';
import type { LeaderboardRow } from '../scoring.ts';

/** Sheets want flat rows: nested fields become JSON text, category accuracies become their own columns. */
export function leaderboardRows(rows: LeaderboardRow[]) {
  return rows.map(({ categories, ...rest }) => ({
    ...rest,
    ...Object.fromEntries(Object.entries(categories).map(([k, v]) => [`accuracy_${k}`, v])),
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
  const runs = readJsonl<RunRecord>(resolve(dir, 'runs.jsonl'));
  const body = { leaderboard: leaderboardRows(board.rows), runs: runRows(runs) };
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`publish webhook returned ${res.status}: ${text.slice(0, 500)}`);
  console.log(`published ${body.leaderboard.length} leaderboard rows and ${body.runs.length} runs`);
  if (text) console.log(text);
}
