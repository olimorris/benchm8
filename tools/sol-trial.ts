/** Offline only. No workflow calls, result writes or access to private answers. */
import { join } from 'node:path';
import { loadModels, resultsDir } from '../src/config.ts';
import { judgesFor } from '../src/judges.ts';
import { readJsonl, type RunRecord } from '../src/runs.ts';

const config = loadModels();
const sol = config.subjects.find(m => m.id === 'openai/gpt-6.2-sol')!;
const judges = judgesFor(sol.vendor, config.judges).map(j => config.subjects.find(m => m.id === j.id)!);
const records = readJsonl<RunRecord>(join(resultsDir('v1'), 'runs.jsonl')).filter(r => r.model === sol.id);
const groups = new Map<string, number[]>();
const seen = new Set<string>();
for (const r of records) {
  if (r.suite !== 'v1' || ![1, 2, 3].includes(r.run) || seen.has(r.testId + ':' + r.run) ||
      r.promptTokens == null || r.completionTokens == null) throw new Error('Invalid pilot sample: ' + r.runId);
  seen.add(r.testId + ':' + r.run);
  const group = r.category === 'bongard' ? (r.testId.startsWith('bongard-text-') ? 'text' : 'visual') : r.testId;
  const costs = groups.get(group) ?? [];
  costs.push(r.promptTokens * sol.promptPrice + r.completionTokens * sol.completionPrice);
  groups.set(group, costs);
}
if (groups.size !== 12 || records.length !== 90) throw new Error('Expected the complete December Sol pilot');
const sample = ['data-payout-reconciliation', 'data-sla-business-hours', 'tooluse-meeting-scheduling', 'visual', 'text'];
if (!sample.every(id => groups.has(id))) throw new Error('Missing trial test');
console.log('Five-test sample:', sample.join(', '));
console.log('Judges:', judges.map(j => j.id).join(', '));
// Scenario, not measured usage or a provider limit. Assume both judges on every test.
const panel = judges.reduce((sum, j) => sum + 3000 * j.promptPrice + 1000 * j.completionPrice, 0);
console.log('Separate calibration: four judge executions, USD', (panel * 2).toFixed(2));
for (const stage of ['sample', 'full']) {
  let runs = 0, subject = 0;
  for (const [id, costs] of groups) {
    const paired = id === 'visual' || id === 'text';
    if (costs.length !== (paired ? 30 : 3)) throw new Error('Incomplete history: ' + id);
    const count = stage === 'sample' ? Number(sample.includes(id)) : paired ? 90 : 3;
    runs += count;
    subject += count * costs.reduce((sum, n) => sum + n, 0) / costs.length;
  }
  console.log(stage, { runs, subjectUsd: subject.toFixed(2), judgeScenarioUsd: (panel * runs).toFixed(2),
    combinedUsd: (subject + panel * runs).toFixed(2) });
}
