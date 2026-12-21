"""Offline experiment. Only Puzzle.prompt may be sent to a subject."""
from dataclasses import dataclass
from itertools import product, permutations
from collections import Counter
import random

FIELDS = ('newSupplier', 'bankChanged', 'overdue', 'noPO')
LIMITS = (400, 800, 1200, 2000)


@dataclass(frozen=True)
class Policy:
    flag: str
    exception: str
    threshold: int
    combine: str
    override: str
    comparison: str

    def review(self, row: dict) -> bool:
        if row[self.exception]:
            return self.override == 'review'
        high = row['gbp'] >= self.threshold if self.comparison == '>=' else row['gbp'] > self.threshold
        return (row[self.flag] and high) if self.combine == 'and' else (row[self.flag] or high)


POLICIES = tuple(Policy(a, b, *params) for a, b in permutations(FIELDS, 2)
                 for params in product(LIMITS, ('and', 'or'), ('review', 'approve'), ('>=', '>')))


def verify(policy: Policy, row: dict) -> bool:
    """Second solver: count satisfied conditions in whole pounds, then apply the override."""
    cutoff = policy.threshold + int(policy.comparison == '>')
    votes = int(row[policy.flag]) + int(row['gbp'] >= cutoff)
    passes = votes >= {'and': 2, 'or': 1}[policy.combine]
    return (passes or row[policy.exception]) if policy.override == 'review' else (passes and not row[policy.exception])


@dataclass
class Puzzle:
    prompt: dict
    policy: Policy
    answers: list[bool]


def consistent(history: list[dict]) -> list[Policy]:
    return [p for p in POLICIES if all(verify(p, r) == r['review'] for r in history)]


def generate(key: bytes, cohort: str, *, evaluation: bool, count: int = 12,
             retired: frozenset[Policy] = frozenset()) -> list[Puzzle]:
    """Draw distinct policies. Reserve entire field pairs (both roles, all parameters)."""
    if len(key) != 32 or not cohort or count < 1:
        raise ValueError('private 32-byte key, cohort id and positive count required')
    rng = random.Random(key + cohort.encode())
    reserved = [{FIELDS[i], FIELDS[(i+1) % 4]} for i in range(4)]
    pool = [p for p in POLICIES if p not in retired and ({p.flag, p.exception} in reserved) == evaluation]
    if count > len(pool):
        raise ValueError('request exceeds distinct policies in split')
    rng.shuffle(pool)
    return [_puzzle(p, rng) for p in pool[:count]]


def _puzzle(p: Policy, rng: random.Random) -> Puzzle:
    def row(amount, flag, override):
        values = {k: bool(rng.randrange(2)) for k in FIELDS}
        values.update({p.flag: flag, p.exception: override})
        return dict(gbp=amount, **values, department=rng.choice(['HR', 'Sales', 'IT', 'Ops']))

    def label(r):
        result = p.review(r)
        if result != verify(p, r):
            raise ValueError('independent solver disagrees')
        return result

    cutoff = p.threshold + (p.comparison == '>')
    for _ in range(100):
        # Cover every interaction on both sides of the actual boundary. Keep
        # the number of examples fixed so resampling leaves no length signal.
        examples = [row(amount, f, e) for amount, f, e in product(
            (cutoff-1, cutoff, rng.randrange(50, cutoff-1), rng.randrange(cutoff+1, 3000)),
            (False, True), (False, True))]
        history = [dict(r, review=label(r)) for r in examples]
        positives = rng.randint(3, 5)
        answers = [True]*positives + [False]*(8-positives)
        rng.shuffle(answers)
        queries = []
        for _ in range(500):
            q = row(rng.choice([cutoff-1, cutoff, rng.randrange(50, 3000)]),
                    bool(rng.randrange(2)), bool(rng.randrange(2)))
            if q not in examples and q not in queries and label(q) == answers[len(queries)]:
                queries.append(q)
                if len(queries) == len(answers):
                    break
        else:
            continue
        candidates = consistent(history)
        if p not in candidates or any(list(map(c.review, queries)) != answers for c in candidates):
            continue
        rng.shuffle(history)
        return Puzzle({'task': 'Infer from history. Return one review boolean per query in order.',
                       'history': history, 'queries': queries}, p, answers)
    raise ValueError('could not obtain unambiguous fresh queries')


def shortcuts(puzzles: list[Puzzle]) -> dict[str, float]:
    """Fit on history only; score simple predictors on unseen rows."""
    hits = Counter()
    total = 0
    for puzzle in puzzles:
        history = puzzle.prompt['history']
        majority = sum(r['review'] for r in history) > len(history)/2
        limits = sorted({r['gbp'] for r in history})
        threshold = max(limits, key=lambda t: sum((r['gbp'] >= t) == r['review'] for r in history))
        for i, (q, y) in enumerate(zip(puzzle.prompt['queries'], puzzle.answers, strict=True)):
            guesses = {'majority': majority, 'alternating': bool(i % 2), 'amount': q['gbp'] >= threshold}
            for field in (*FIELDS, 'department'):
                matches = [r['review'] for r in history if r[field] == q[field]]
                guesses[field] = sum(matches) > len(matches)/2 if matches else majority
            hits.update({k: int(v == y) for k, v in guesses.items()})
            total += 1
    return {k: v/total for k, v in hits.items()}
