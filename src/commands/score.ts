import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { resultsDir } from '../config.ts';
import { readJsonl, type RunRecord } from '../runs.ts';
import { ANCHORS, leaderboard, type LeaderboardRow } from '../scoring.ts';

export function score(suite: string): LeaderboardRow[] {
  const dir = resultsDir(suite);
  const runs = readJsonl<RunRecord>(resolve(dir, 'runs.jsonl'));
  if (!runs.length) throw new Error(`no runs in ${resolve(dir, 'runs.jsonl')}`);
  const rows = leaderboard(runs);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    resolve(dir, 'leaderboard.json'),
    JSON.stringify({ suite, generatedAt: new Date().toISOString(), anchors: ANCHORS, rows }, null, 2) + '\n',
  );
  console.log(formatTable(rows));
  return rows;
}

const pct = (x: number) => (Number.isNaN(x) ? '-' : (x * 100).toFixed(1));

export function formatTable(rows: LeaderboardRow[]): string {
  const cats = [...new Set(rows.flatMap((r) => Object.keys(r.categories)))].sort();
  const header = ['#', 'model', 'Benchm8', 'accuracy', ...cats, '$/task', 's/task', 'runs'];
  const body = rows.map((r) => [
    String(r.rank),
    r.model,
    pct(r.benchm8),
    pct(r.accuracy),
    ...cats.map((c) => (c in r.categories ? pct(r.categories[c]) : '-')),
    Number.isNaN(r.costPerTaskUsd) ? '-' : r.costPerTaskUsd.toFixed(5),
    Number.isNaN(r.secsPerTask) ? '-' : r.secsPerTask.toFixed(1),
    String(r.runs),
  ]);
  const widths = header.map((h, i) => Math.max(h.length, ...body.map((row) => row[i].length)));
  const line = (cells: string[]) => cells.map((c, i) => (i === 1 ? c.padEnd(widths[i]) : c.padStart(widths[i]))).join('  ');
  return [line(header), widths.map((w) => '-'.repeat(w)).join('  '), ...body.map(line)].join('\n');
}
