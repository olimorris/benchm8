/** Trial only. The December leaderboard retains the pilot's additive rule weight. */
export const ruleRubric = [{
  criterion: 'Rule correctness',
  description: 'Compare meaning, not wording, style or confidence. Equivalent rules are correct. '
    + 'Partial means the central distinction is present but incomplete or over-restricted. '
    + 'Incorrect requires a specific contradiction. Flag a plausible different rule or uncertainty as alternative for review.',
}];

export type Verdict = 'incorrect' | 'partial' | 'correct' | 'alternative';
export interface Vote { judgeModel: string; verdict: Verdict }

export function scorePuzzle(checks: { passed: boolean }[], rule: string, panel: string[], votes: Vote[]) {
  if (checks.length !== 4 || checks.some(c => typeof c.passed !== 'boolean')) throw new Error('Expected four label checks');
  const labelAccuracy = checks.filter(c => c.passed).length / 4;
  const credit = Math.max(0, 2 * labelAccuracy - 1);
  if (!rule.trim() && !votes.length) return { labelAccuracy, ruleScore: 0, accuracy: 0 };
  if (!rule.trim() || panel.length < 2 || new Set(panel).size !== panel.length || votes.length !== panel.length ||
      panel.some(id => votes.filter(v => v.judgeModel === id).length !== 1)) throw new Error('Invalid rule panel');
  const first = votes[0].verdict;
  if (first === 'alternative' || votes.some(v => v.verdict !== first)) {
    return { labelAccuracy, ruleScore: null, accuracy: null };
  }
  const ruleScore = { correct: 1, partial: 0.5, incorrect: 0 }[first];
  if (typeof ruleScore !== 'number') throw new Error('Unknown rule verdict');
  return { labelAccuracy, ruleScore, accuracy: credit * ruleScore };
}
