import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scorePuzzle, type Verdict } from '../src/rule.ts';

const panel = ['vendor-a/model', 'vendor-b/model'];
const checks = (right: number) => Array.from({ length: 4 }, (_, i) => ({ passed: i < right }));
const votes = (a: Verdict, b = a) => [a, b].map((verdict, i) => ({ judgeModel: panel[i], verdict }));

test('a guessed solution with a unanimously incorrect explanation keeps raw labels but earns nothing', () => {
  const out = scorePuzzle(checks(4), 'wrong', panel, votes('incorrect'));
  assert.equal(out.accuracy, 0);
  assert.equal(out.labelAccuracy, 1);
});

test('only above-chance labels earn credit, scaled by the rule', () => {
  for (const [i, expected] of [[0, 0], [0, 0], [0, 0], [0.5, 0.25], [1, 0.5]].entries()) {
    assert.equal(scorePuzzle(checks(i), 'equivalent', panel, votes('correct')).accuracy, expected[0]);
    assert.equal(scorePuzzle(checks(i), 'partial', panel, votes('partial')).accuracy, expected[1]);
  }
  assert.equal(scorePuzzle(checks(4), '  ', panel, []).accuracy, 0);
});

test('neither a split verdict nor an alternative rule becomes a numerical result', () => {
  for (const v of [votes('correct', 'incorrect'), votes('partial', 'correct'), votes('alternative')]) {
    assert.equal(scorePuzzle(checks(4), 'answer', panel, v).accuracy, null);
  }
});

test('a missing judge or repeated vote cannot veto a solution', () => {
  const [v] = votes('incorrect');
  for (const incomplete of [[v], [v, v]]) assert.throws(() => scorePuzzle(checks(4), 'answer', panel, incomplete));
  assert.throws(() => scorePuzzle(checks(3).slice(1), '', panel, []));
});
