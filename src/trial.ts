import type { Benchm8Result } from './record.ts';

const tasks = new Map([
  ['data-payout-reconciliation', 'Help a finance lead decide what to investigate first and why.'],
  ['data-sla-business-hours', 'Help a support lead understand the pattern of breaches and decide where to focus.'],
  ['tooluse-meeting-scheduling', 'Help a customer understand the meeting arrangements and changes in a confirmation email.'],
]);

/** Apply only to the business tests in the isolated trial, before requesting judge scores. */
export function trialResult(result: Benchm8Result): Benchm8Result {
  const task = tasks.get(result.testId);
  const { judge } = result;
  if (!task || !judge || !result.testId.startsWith(result.category + '-')) {
    throw new Error('Unexpected trial test or missing judge');
  }
  const missingDraft = result.category === 'tooluse' && judge.candidate.startsWith('(no confirmation email drafted)');
  return {
    ...result,
    judge: {
      points: judge.points,
      reference: task + ' Assess communication only. Do not verify facts, numbers, or tool actions. '
        + 'Do not deduct for details absent from this brief. An empty response earns zero on every criterion.',
      candidate: missingDraft ? '' : judge.candidate,
      rubric: [
        { criterion: 'Usefulness', description: 'Makes the main takeaway and its practical implications clear to the reader.' },
        { criterion: 'Clarity', description: 'Uses concise, professional language suited to the intended reader.' },
      ],
    },
  };
}
