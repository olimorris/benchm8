"""Private v1 draw. No rendering dependencies; never export the manifest to a subject."""
import hashlib
import itertools
import json
from pathlib import Path
import random
import secrets

SIDES = ('left', 'right')
SEQUENCES = tuple(q for q in itertools.product(SIDES, repeat=4) if len(set(q)) == 2)
ASSETS = ('sheet.png', 'twin.json', *(f'query-{i}.png' for i in range(1, 5)))


class InsufficientCandidates(RuntimeError):
    """The selected shape family cannot supply this draw."""


def layout(key: str, pid: str, size: int = 9):
    """Draw once per slot, independent of retries and candidate availability."""
    rng = random.Random(f'{key}:layout:{pid}')
    labels = rng.choice(SEQUENCES)
    indices = {s: rng.sample(range(size), size) for s in SIDES}
    queries = [(s, indices[s].pop()) for s in labels]
    return indices['left'][:6], indices['right'][:6], queries


def split_counts(size: int, a: int, b: int, rng) -> tuple[int, int]:
    """Balance the two ways to violate a conjunction, respecting scarce candidates."""
    low, high = size // 2, size - size // 2
    choices = [(x, size-x) for x in range(low, high+1) if x <= a and size-x <= b]
    if not choices:
        raise InsufficientCandidates('too few distinct counterexamples')
    return choices[rng.randint(len(choices))] if len(choices) > 1 else choices[0]


def private_root(out: Path, replay: str | None) -> str:
    """Require a fresh destination outside the checkout; never log the key."""
    if out.resolve().is_relative_to(Path(__file__).resolve().parents[2]):
        raise ValueError('holdout must be outside the checkout')
    key = Path(replay).read_text().strip() if replay else secrets.token_hex(32)
    if len(bytes.fromhex(key)) != 32:
        raise ValueError('expected a private 32-byte draw key')
    out.mkdir(mode=0o700)
    (out / 'draw.key').write_text(key)
    return key


def digests(folder: Path) -> dict[str, str]:
    """Include the private grading key as well as all subject assets."""
    return {name: hashlib.sha256((folder / name).read_bytes()).hexdigest()
            for name in (*ASSETS, 'answer.json')}


def verify(root: Path) -> None:
    """Check a staged copy against its trusted private manifest before use."""
    rows = json.loads((root / 'pool.local.json').read_text())
    if [row['id'] for row in rows] != [f'launch-{i:03}' for i in range(1, 31)]:
        raise ValueError('incomplete draw')
    for row in rows:
        if digests(root / row['id']) != row['sha256']:
            raise ValueError('asset mismatch for ' + row['id'])
