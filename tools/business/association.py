"""Judge-free exploratory comparison. Counts aggregate all repeats of one task."""
from math import sqrt
import random

DOMAINS = ('visual', 'business', 'data')


def spearman(x, y):
    """Pearson correlation of centred midranks; constant ranks are undefined."""
    def ranks(values):
        return [sum((v > w) - (v < w) for w in values) for v in values]
    a, b = ranks(x), ranks(y)
    norm = sqrt(sum(i*i for i in a) * sum(j*j for j in b))
    return sum(i*j for i, j in zip(a, b, strict=True))/norm if norm else None


def classification_counts(runs, case_map, *, repeats=3):
    """Use accepted runs only. Business records need one boolean check per query."""
    grouped = {d: {} for d in DOMAINS}
    for run in runs:
        task, model, category = run['testId'], run['model'], run['category']
        if category == 'tooluse' or task.startswith('bongard-text-'):
            continue
        checks = [c['passed'] is True for c in run['checks']]
        if category == 'data':
            cases = case_map[task]['cases']
            if sorted(i for c in cases for i in c['checks']) != list(range(len(checks))):
                raise ValueError('case map does not partition checks')
            outcomes = [all(checks[i] for i in c['checks']) for c in cases]
        elif category in ('bongard', 'business'):
            if len(checks) != (4 if category == 'bongard' else 8):
                raise ValueError('incomplete classification')
            outcomes = checks
            if category == 'bongard':
                category = 'visual'
        else:
            raise ValueError('unknown category')
        slots = grouped[category].setdefault(task, {}).setdefault(model, {})
        if run['run'] in slots:
            raise ValueError('duplicate repeat')
        slots[run['run']] = outcomes
    counts = {d: {} for d in DOMAINS}
    for domain, tasks in grouped.items():
        for task, models in tasks.items():
            counts[domain][task] = {}
            for model, slots in models.items():
                if set(slots) != set(range(1, repeats+1)):
                    raise ValueError('missing repeat')
                outcomes = [v for values in slots.values() for v in values]
                counts[domain][task][model] = (sum(outcomes), len(outcomes))
    return counts


def compare(counts, vendors, *, draws=10000, seed=20261221):
    """counts[domain][task][model] = (correct, total), pooled over the frozen repeats."""
    models = sorted(vendors)
    if len(models) < 3 or draws < 1 or set(counts) != set(DOMAINS):
        raise ValueError('need three domains, multiple models and positive draws')
    for domain in DOMAINS:
        if not counts[domain]:
            raise ValueError('missing tasks')
        for task in counts[domain].values():
            if set(task) != set(models) or len({n for _, n in task.values()}) != 1:
                raise ValueError('unmatched cohort')
            if any(type(k) is not int or type(n) is not int or not 0 <= k <= n or not n for k, n in task.values()):
                raise ValueError('expected integer classification counts')

    def scores(sample):
        return {m: {d: sum(t[m][0] for t in tasks)/sum(t[m][1] for t in tasks)
                    for d, tasks in sample.items()} for m in models}

    def correlations(values):
        def vector(d):
            return [v[d] for v in values.values()]
        target = vector('business')
        a = spearman(vector('visual'), target)
        b = spearman(vector('data'), target)
        return {'visual': a, 'data': b, 'difference': a-b if None not in (a, b) else None}

    rng = random.Random(seed)
    tasks = {d: list(counts[d].values()) for d in DOMAINS}
    base = scores(tasks)
    estimates = correlations(base)
    samples = {k: [] for k in estimates}
    for _ in range(draws):
        # Same resampled task IDs for every model; no resampling of runs as models.
        sample = scores({d: rng.choices(ts, k=len(ts)) for d, ts in tasks.items()})
        for k, value in correlations(sample).items():
            if value is not None:
                samples[k].append(value)
    intervals = {}
    for k, values in samples.items():
        values.sort()
        intervals[k] = {'valid': len(values), 'draws': draws,
                        'ci95': [values[int(p*(len(values)-1))] for p in (.025, .975)] if values else None}
    sensitivity = {}
    for vendor in sorted(set(vendors.values())):
        rest = {m: v for m, v in base.items() if vendors[m] != vendor}
        sensitivity[vendor] = correlations(rest) if len(rest) >= 3 else None
    return {'models': base, 'rho': estimates, 'taskBootstrap': intervals, 'withoutVendor': sensitivity}
