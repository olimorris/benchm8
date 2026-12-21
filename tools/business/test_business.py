import unittest

from association import classification_counts, compare, spearman
from invoices import consistent, generate, shortcuts, verify


class InvoiceTests(unittest.TestCase):
    def test_whole_rule_families_reserved_and_rotated(self):
        def draw(cohort, evaluation, count):
            return generate(bytes(32), cohort, evaluation=evaluation, count=count)
        dev, test = draw('test', False, 128), draw('test', True, 256)
        def pairs(puzzles):
            return {frozenset([p.policy.flag, p.policy.exception]) for p in puzzles}
        self.assertFalse(pairs(dev) & pairs(test))
        self.assertEqual(test[:1], draw('test', True, 1))
        self.assertNotEqual(test[0].prompt, draw('next', True, 1)[0].prompt)
        retired = frozenset(p.policy for p in test[:128])
        rotated = generate(bytes(32), 'next', evaluation=True, count=128, retired=retired)
        self.assertTrue(retired.isdisjoint(p.policy for p in rotated))
        for puzzle in dev + test:
            self.assertEqual(set(puzzle.prompt), {'task', 'history', 'queries'})
            history, queries = puzzle.prompt['history'], puzzle.prompt['queries']
            self.assertTrue(all('review' not in q for q in queries))
            self.assertTrue(all(dict(q, review=y) not in history for q, y in zip(queries, puzzle.answers)))
            alternatives = consistent(history)
            self.assertIn(puzzle.policy, alternatives)
            for rule in alternatives:
                self.assertEqual([verify(rule, q) for q in queries], puzzle.answers)
            amounts = {r['gbp'] for r in history}
            cutoff = puzzle.policy.threshold + int(puzzle.policy.comparison == '>')
            self.assertTrue({cutoff-1, cutoff} <= amounts)
        self.assertLess(max(shortcuts(test).values()), .75)

    def test_ambiguous_history_has_disagreeing_explanations(self):
        puzzle = generate(bytes(32), 'test', evaluation=True, count=1)[0]
        rules = consistent(puzzle.prompt['history'][:1])
        self.assertGreater(len({tuple(map(r.review, puzzle.prompt['queries'])) for r in rules}), 1)


class AssociationTests(unittest.TestCase):
    def test_only_deterministic_labels_and_whole_cases_count(self):
        rows = [dict(testId=task, category=category, model='m', run=i, accuracy=1,
                     judgeScores=[{'total': 9, 'max': 9}], checks=[{'passed': j != 1} for j in range(n)])
                for i in (1, 2, 3) for task, category, n in [
                    ('bongard-x', 'bongard', 4), ('bongard-text-x', 'bongard', 4),
                    ('invoice', 'business', 8), ('orders', 'data', 3)]]
        cases = {'orders': {'cases': [{'checks': [0, 1]}, {'checks': [2]}]}}
        result = classification_counts(rows, cases)
        self.assertEqual(result['visual'], {'bongard-x': {'m': (9, 12)}})
        self.assertEqual(result['data']['orders']['m'], (3, 6))
        self.assertEqual(result['business']['invoice']['m'], (21, 24))
        for bad in (rows[:-1], rows + rows[:1]):
            with self.assertRaises(ValueError):
                classification_counts(bad, cases)

    def test_ties_and_constant_ranks(self):
        self.assertAlmostEqual(spearman([0, 0, 1], [1, 2, 3]), .86602540378)
        self.assertIsNone(spearman([1, 1, 1], [1, 2, 3]))

    def test_resamples_shared_tasks_not_models(self):
        vendors = dict(a='A', b='A', c='B', d='C', e='D')
        def task(values):
            return {m: (k, 6) for m, k in zip(vendors, values)}
        counts = {d: {'x': task([0,1,2,3,4]), 'y': task([4,3,2,1,0])} for d in ('visual','business','data')}
        counts['business'].pop('y')
        counts['data'].pop('x')
        counts['visual']['x'] = task([0,1,2,4,6])
        result = compare(counts, vendors, draws=100)
        self.assertEqual(result['rho']['data'], -1)
        self.assertAlmostEqual(result['withoutVendor']['A']['visual'], 1)
        self.assertLess(result['rho']['visual'], 1)
        self.assertEqual(result['taskBootstrap']['visual']['ci95'], [-1,1])
        del counts['data']['y']['b']
        with self.assertRaises(ValueError):
            compare(counts, vendors)
