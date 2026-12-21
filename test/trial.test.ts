import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trialResult } from '../src/trial.ts';

const example = {
  testId: 'data-sla-business-hours', category: 'data', output: 'raw response',
  pointsScored: 0, pointsAvailable: 1, checks: [{ name: 'ticket ids', passed: false, points: 1 }],
  judge: { points: 2, rubric: [{ criterion: 'figures consistent', description: 'Verify all numbers' }],
    reference: 'Bengaluru holiday breach', candidate: 'Five urgent breaches.' },
};

test('trial removes the faulty SLA reference without changing code failures or the original record', () => {
  const revised = trialResult(example);
  assert.doesNotMatch(revised.judge!.reference, /Bengaluru holiday breach/);
  assert.equal(example.judge.reference, 'Bengaluru holiday breach');
  assert.equal(revised.judge!.candidate, example.judge.candidate);
  assert.equal(revised.judge!.points, 2);
  assert.deepEqual(revised.checks, example.checks);
  assert.equal(revised.pointsScored, 0);
});

test('payout amounts absent from the exemplar are not sent for factual grading', () => {
  const revised = trialResult({ ...example, testId: 'data-payout-reconciliation',
    judge: { ...example.judge, points: 3, candidate: 'Investigate the EUR 449.10 shortfall.' } });
  assert.match(revised.judge!.candidate, /449.10/);
  assert.doesNotMatch(JSON.stringify(revised.judge!.rubric), /figures consistent|verify all numbers/i);
});

test('a missing meeting draft cannot earn credit for the final agent message', () => {
  const result = trialResult({ ...example, category: 'tooluse', testId: 'tooluse-meeting-scheduling',
    judge: { ...example.judge, points: 3, candidate: '(no confirmation email drafted)\n\nFinal agent message: Success!' } });
  assert.doesNotMatch(result.judge!.candidate, /Success!/);
});

test('an unrelated workflow or absent judge stops the trial rather than silently using pilot grading', () => {
  assert.throws(() => trialResult({ ...example, testId: 'data-crm-leads' }));
  assert.throws(() => trialResult({ ...example, judge: null }));
});
