"""Run unittest discovery; set BONGARD_REPO for real renderer checks."""
from collections import Counter
import itertools
import json
import os
from pathlib import Path
import runpy
import sys
import tempfile
import unittest
from unittest.mock import patch

import holdout


class DrawTests(unittest.TestCase):
    def test_draw_has_all_nonconstant_sequences_and_no_reused_panels(self):
        counts = Counter()
        for i in range(14000):
            a, b, q = holdout.layout('fixture', str(i))
            self.assertEqual((a, b, q), holdout.layout('fixture', str(i)))
            self.assertEqual((len(a), len(b), len(q)), (6, 6, 4))
            used = [('left', j) for j in a] + [('right', j) for j in b] + q
            self.assertEqual(len(set(used)), 16)
            labels = tuple(s for s, _ in q)
            self.assertEqual(set(labels), {'left', 'right'})
            counts[labels] += 1
        self.assertEqual(len(counts), 14)
        self.assertTrue(all(850 < n < 1150 for n in counts.values()))

    def test_scarce_counterexamples(self):
        for a, b in [(4, 5), (5, 4)]:
            self.assertEqual(holdout.split_counts(9, a, b, None), (a, b))
        with self.assertRaises(RuntimeError):
            holdout.split_counts(9, 4, 4, None)

    def test_blind_guess_credit(self):
        guesses = list(itertools.product(holdout.SIDES, repeat=4))
        for answer in holdout.SEQUENCES:
            hits = [sum(x == y for x, y in zip(answer, g)) for g in guesses]
            self.assertEqual(sum(hits) / 16, 2)
            self.assertEqual(sum(max(0, h-2)/2 for h in hits) / 16, 3/16)

    def test_no_reuse_of_pilot_or_previous_output(self):
        with self.assertRaises(ValueError):
            holdout.private_root(Path(__file__).parent, None)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / 'test'
            key = holdout.private_root(root, None)
            with self.assertRaises(FileExistsError):
                holdout.private_root(root, None)
            self.assertEqual(key, holdout.private_root(Path(tmp) / 'copy', str(root / 'draw.key')))


@unittest.skipUnless(os.getenv('BONGARD_REPO'), 'needs NVIDIA checkout and Tk')
class RendererTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.temp.cleanup)
        cls.path = Path(cls.temp.name)
        script = Path(__file__).with_name('gen_pool.py')
        with patch.object(sys, 'argv', [str(script), '--bongard-repo', os.environ['BONGARD_REPO'],
                                       '--out', cls.temp.name, '--holdout']):
            cls.gen = runpy.run_path(str(script))

    def test_query_image_and_program_follow_same_indices(self):
        g = self.gen
        for side in '01':
            (self.path / side).mkdir()
            for i in range(9):
                im = g['Image'].new('L', (80, 80), 255)
                g['ImageDraw'].Draw(im).rectangle((10, 10, 60, 15+i*4), fill=80*int(side))
                im.save(self.path / side / f'{i}.png')
        layout = holdout.layout('fixture', 'pair')
        labels, order = g['write_problem'](self.path, self.path, 0, layout)
        self.assertEqual(order, layout)
        paths = [[self.path / s / f'{i}.png' for i in range(9)] for s in '10']
        sources = g['twin_queries'](*paths, order[2], lambda image, side: image)
        for j, (s, i) in enumerate(layout[2], 1):
            self.assertEqual(labels[j-1], s)
            original = self.path / ('1' if s == 'left' else '0') / f'{i}.png'
            self.assertEqual(original, sources[j-1])
            with g['Image'].open(self.path / f'query-{j}.png') as rendered:
                self.assertEqual(rendered.tobytes(), g['panel'](original, 400).tobytes())

    def test_one_edit_shortcut(self):
        self.assertTrue(self.gen['diffable']({'left': ['line 1 turn left 30'], 'right': ['line 2 turn left 30']}))
        self.assertFalse(self.gen['diffable']({'left': ['line 1 turn left 30'], 'right': ['line 2 turn right 30']}))

    def test_label_flip_and_borderline_rejected(self):
        check = self.gen['make_check']('abstract', 'hd_closed_shape', [], [])
        def square(length):
            return [([(90, ('line', x)) for x in [100, 100, 100, length]], 0, (0, 0), 0)]
        self.assertTrue(check(square(100), square(100), 'left'))
        self.assertFalse(check(square(100), square(50), 'left'))
        self.assertFalse(check(square(50), square(50), 'left'))
        self.assertFalse(check(square(50), square(95), 'right'))

    def test_clipped_or_blank(self):
        g = self.gen
        image = g['Image'].new('L', (100, 100), 255)
        path = self.path / 'edge.png'
        for x, ok in [(None, False), (20, True), (0, False)]:
            if x is not None:
                image.putpixel((x, 20), 0)
            image.save(path)
            self.assertEqual(g['raw_ok'](path), ok)


@unittest.skipUnless(os.getenv('TEST_DRAW'), 'needs a disposable full draw')
class AssetTests(unittest.TestCase):
    def test_corrupt_query_rejected(self):
        import shutil
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / 'copy'
            shutil.copytree(os.environ['TEST_DRAW'], root)
            (root / 'launch-001' / 'query-1.png').write_bytes(b'corrupt')
            with self.assertRaises(ValueError):
                holdout.verify(root)

    def test_complete_private_draw(self):
        root = Path(os.environ['TEST_DRAW'])
        holdout.verify(root)
        types = Counter()
        for folder in root.glob('launch-*'):
            twin = json.loads((folder / 'twin.json').read_text())
            key = json.loads((folder / 'answer.json').read_text())
            types[key['type']] += 1
            self.assertEqual({k: len(v) for k, v in twin.items()}, {'left': 6, 'right': 6, 'queries': 4})
            self.assertNotRegex(json.dumps(twin), 'seed|rule|concept|launch-|answer')
            layout = holdout.layout((root / 'draw.key').read_text(), folder.name)
            self.assertEqual(key['queries'], [s for s, _ in layout[2]])
            self.assertEqual({f.name for f in folder.iterdir()}, {*holdout.ASSETS, 'answer.json'})
        self.assertEqual(types, {'free-form': 10, 'basic': 10, 'abstract': 10})
