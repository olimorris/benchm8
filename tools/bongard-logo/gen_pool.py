#!/usr/bin/env python3
"""Generate a pool of Bongard problems for Benchm8 using NVIDIA's Bongard-LOGO library.

Usage:
  python3 -I gen_pool.py --bongard-repo PATH --holdout --out NEW_PRIVATE_DIR [--replay-key FILE]

Pilot only:
  python3 -I gen_pool.py --bongard-repo PATH --out DIR [--n 100] [--base-seed 2026121700] [--only 1,5,9]

Each problem i gets seed = base_seed + i*100 + attempt (attempt bumps when a draw fails validation),
so any single problem can be regenerated on its own with --only i.
"""
from pathlib import Path
import tempfile
import argparse, copy, json, math, os, random, re, sys

ap = argparse.ArgumentParser()
ap.add_argument('--bongard-repo', required=True)
ap.add_argument('--out', required=True)
ap.add_argument('--n', type=int, default=100)
ap.add_argument('--base-seed', type=int, default=2026121700)
ap.add_argument('--only', default='')
ap.add_argument('--seeds-from', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pool.json'),
                help='manifest whose seeds --only replays, so earlier picks match the full run')
ap.add_argument('--holdout', action='store_true', help='generate 30 private launch pairs in a new directory')
ap.add_argument('--replay-key', help='private draw.key file for a full holdout replay')
args = ap.parse_args()
sys.path.insert(0, str(Path(__file__).resolve().parent))  # also under python -I
import holdout
if args.holdout and (args.only or args.n != 100 or args.base_seed != 2026121700):
    ap.error('pilot sampling flags are not supported in holdout mode')
if args.replay_key and not args.holdout:
    ap.error('--replay-key requires --holdout')
REPO = os.path.abspath(args.bongard_repo)
sys.path.insert(0, REPO)

import numpy as np
import turtle
_scr = turtle.Screen()
try:
    _scr._root.withdraw()  # keep the Tk window off screen
except Exception:
    pass
from PIL import Image, ImageDraw, ImageOps
import bongard.bongard_painter as _bp
from bongard import BongardProblemPainter, LineAction, ArcAction, OneStrokeShape, BongardImage, BongardProblem
from bongard.bongard_painter import BongardShapePainter
from bongard.sampler import freeform_sampler as ffs
from bongard.util_funcs import (get_human_designed_shape_annotations, get_attribute_sampling_candidates,
                                get_shape_super_classes)


class InvalidTwin(ValueError):
    """The candidate cannot safely be represented as a text twin."""


class _ImgShim:  # newer Pillow can't resize a lazily loaded EPS; load and convert first
    @staticmethod
    def open(p):
        im = Image.open(p)
        im.load(scale=2)
        return im.convert('RGB')


_bp.Image = _ImgShim

SA = os.path.join(REPO, 'data/human_designed_shapes.tsv')
ATT = os.path.join(REPO, 'data/human_designed_shapes_attributes.tsv')
SHAPES = get_human_designed_shape_annotations(SA)
SUP = get_shape_super_classes(SA)
ATTRS = get_attribute_sampling_candidates(ATT)
N_SIDE = 9 if args.holdout else 8

_scr.tracer(0, 0)
_wn = turtle.Turtle()
_wn.hideturtle()
_sp = BongardShapePainter(_scr, _wn, x_range=(-1e6, 1e6), y_range=(-1e6, 1e6))
_ff_sp = BongardShapePainter(_scr, _wn)  # same ranges the original sampler uses


# ---------------------------------------------------------------- fix 1: one plain texture
def plain(actions):
    out = []
    for a in actions:
        a = copy.deepcopy(a)
        if isinstance(a, LineAction):
            a.line_type = 'normal'
        else:
            a.arc_type = 'normal'
        out.append(a)
    return out


def shape_actions(name):
    _, _, _, names, params, dirs, angles = SHAPES[name]
    acts = []
    for n, p, d, t in zip(names, params, dirs, angles):
        if n == 'line':
            acts.append(LineAction(line_length=p[0], line_type='normal', turn_direction=d, turn_angle=t))
        else:
            acts.append(ArcAction(arc_angle=p[1], arc_type='normal', turn_direction=d, turn_angle=t, arc_radius=p[0]))
    return acts


def image_of(*shapes):
    return BongardImage(one_stroke_shapes=[OneStrokeShape(basic_actions=plain(s), start_coordinates=None,
                                                          start_orientation=None) for s in shapes])


# ---------------------------------------------------------------- geometry (fix 2: borderline filter)
_geo = {}


def path_points(actions, scale=200.0):
    _wn.penup(); _wn.goto(0, 0); _wn.setheading(0)
    _wn.begin_poly()
    _sp.draw(plain(actions), [scale] * len(actions), (0, 0), 0)
    _wn.end_poly()
    pts = np.array(_wn.get_poly(), dtype=float)
    _wn.clear()
    keep = [0] + [i for i in range(1, len(pts)) if np.linalg.norm(pts[i] - pts[i - 1]) > 1e-6]
    return pts[keep]


def resample(pts, n):
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, pts[:, 0]), np.interp(t, s, pts[:, 1])], 1)


def hausdorff(a, b):
    d = np.linalg.norm(a[:, None, :] - b[None, :, :], axis=2)
    return max(d.min(1).max(), d.min(0).max())


def seg_dist(p1, p2, q1, q2):
    def pt_seg(p, a, b):
        ab = b - a; L = ab @ ab
        t = 0 if L == 0 else np.clip((p - a) @ ab / L, 0, 1)
        return np.linalg.norm(p - (a + t * ab))
    return min(pt_seg(p1, q1, q2), pt_seg(p2, q1, q2), pt_seg(q1, p1, p2), pt_seg(q2, p1, p2))


def seg_intersect(p1, p2, q1, q2):
    r = p2 - p1; s = q2 - q1
    den = r[0] * s[1] - r[1] * s[0]
    if abs(den) < 1e-12:
        return None
    qp = q1 - p1
    t = (qp[0] * s[1] - qp[1] * s[0]) / den
    u = (qp[0] * r[1] - qp[1] * r[0]) / den
    if -1e-9 <= t <= 1 + 1e-9 and -1e-9 <= u <= 1 + 1e-9:
        return t, u
    return None


def metrics(pts, sym=True):
    """Geometry of one drawn stroke (points along its path) used by the label checks."""
    ext = pts.max(0) - pts.min(0)
    size = float(np.hypot(*ext))
    seglen = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seglen)])
    L = s[-1]
    gap_end = np.linalg.norm(pts[-1] - pts[0]) / size
    closed = gap_end < 0.01
    # self-intersection analysis on path-separated segment pairs
    nseg = len(pts) - 1
    min_sep_dist = np.inf
    clear_cross = 0
    any_contact = 0
    h = 0.04 * L
    gap = 0.05 * L
    def at(sv):
        sv = sv % L if closed else min(max(sv, 0), L)
        return np.array([np.interp(sv, s, pts[:, 0]), np.interp(sv, s, pts[:, 1])])
    for i in range(nseg):
        for j in range(i + 1, nseg):
            sep = s[j] - s[i + 1]
            if closed:
                sep = min(sep, L - (s[j + 1] - s[i]))
            if sep <= gap:
                continue
            d = seg_dist(pts[i], pts[i + 1], pts[j], pts[j + 1])
            min_sep_dist = min(min_sep_dist, d)
            hit = seg_intersect(pts[i], pts[i + 1], pts[j], pts[j + 1])
            if hit is None:
                continue
            any_contact += 1
            t, u = hit
            si = s[i] + t * seglen[i]; sj = s[j] + u * seglen[j]
            a0, a1 = at(si - h), at(si + h)
            b0, b1 = at(sj - h), at(sj + h)
            dirv = a1 - a0; dirv = dirv / (np.linalg.norm(dirv) + 1e-12)
            P = pts[i] + t * (pts[i + 1] - pts[i])
            c0 = dirv[0] * (b0 - P)[1] - dirv[1] * (b0 - P)[0]
            c1 = dirv[0] * (b1 - P)[1] - dirv[1] * (b1 - P)[0]
            if c0 * c1 < 0 and min(abs(c0), abs(c1)) > 0.02 * size:
                clear_cross += 1
    # convexity of closed outline
    hull_ratio = None
    if closed:
        P = pts
        area = abs(np.sum(P[:-1, 0] * P[1:, 1] - P[1:, 0] * P[:-1, 1])) / 2
        hp = sorted(map(tuple, P))
        def cross(o, a, b):
            return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
        lower, upper = [], []
        for p in hp:
            while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0: lower.pop()
            lower.append(p)
        for p in reversed(hp):
            while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0: upper.pop()
            upper.append(p)
        H = np.array(lower[:-1] + upper[:-1])
        harea = abs(np.sum(H[:, 0] * np.roll(H[:, 1], -1) - np.roll(H[:, 0], -1) * H[:, 1])) / 2
        hull_ratio = area / harea if harea > 0 else 0
    # mirror symmetry: best Hausdorff between the curve and its reflection
    rp = resample(pts, 120)
    rp = rp - rp.mean(0)
    best = np.inf
    for ang in (np.arange(0, 180, 2.0) if sym else []):
        th = math.radians(ang)
        u = np.array([math.cos(th), math.sin(th)])
        refl = 2 * (rp @ u)[:, None] * u[None, :] - rp
        best = min(best, hausdorff(rp, refl))
    return dict(size=size, closed=closed, gap_end=gap_end, clear_cross=clear_cross, any_contact=any_contact,
                min_sep=min_sep_dist / size, hull_ratio=hull_ratio, sym=best / size,
                pts=rp / (np.sqrt((rp ** 2).sum(1).mean()) + 1e-9))


def geo(name):
    if name not in _geo:
        g = metrics(path_points(shape_actions(name)))
        g['has_curve'] = any(n == 'arc' for n in SHAPES[name][3])
        _geo[name] = g
    return _geo[name]


def classify(g, attr):
    """1 or 0 when the stroke is a clear case of attr, None when it is borderline."""
    for label in (1, 0):
        if _clear(g, attr, label):
            return label
    return None


def clear_label(name, attr, label):
    """True when the shape is an unambiguous example of attr==label."""
    return _clear(geo(name), attr, label)


def _clear(g, attr, label):
    if attr == 'has_line_crossing':
        return g['clear_cross'] >= 1 if label else (g['any_contact'] == 0 and g['min_sep'] > 0.03)
    if attr == 'convex':  # closed outlines only, no self-contact
        if not g['closed'] or g['any_contact']:
            return False
        return g['hull_ratio'] > 0.985 if label else g['hull_ratio'] < 0.92
    if attr == 'closed_shape':
        return g['gap_end'] < 0.01 if label else g['gap_end'] > 0.15
    if attr == 'symmetric':
        return g['sym'] < 0.03 if label else g['sym'] > 0.10
    if attr == 'has_curve':
        return g['has_curve'] == bool(label)
    return False


def similar(a, b, thr=0.12):
    """Shapes a and b look the same up to rotation, scale and mirroring."""
    pa, pb = geo(a)['pts'], geo(b)['pts']
    best = np.inf
    for flip in (1, -1):
        q = pb * np.array([1, flip])
        for ang in np.arange(0, 360, 4.0):
            th = math.radians(ang)
            R = np.array([[math.cos(th), -math.sin(th)], [math.sin(th), math.cos(th)]])
            best = min(best, hausdorff(pa, q @ R.T))
            if best < thr:
                return True
    return False


def shape_dist(pa, pb):
    """Hausdorff distance between two normalised strokes, best over rotation and mirroring."""
    best = np.inf
    for flip in (1, -1):
        q = pb * np.array([1, flip])
        for ang in np.arange(0, 360, 4.0):
            th = math.radians(ang)
            Rm = np.array([[math.cos(th), -math.sin(th)], [math.sin(th), math.cos(th)]])
            best = min(best, hausdorff(pa, q @ Rm.T))
    return best


# ---------------------------------------------------------------- problem builders
ART = lambda w: 'an' if w[0] in 'aeiou' else 'a'
FF_LISTS = [[4], [5], [6], [7], [8], [9], [3, 3], [2, 5], [3, 4], [3, 5], [4, 4], [4, 5]]
DIRECT = [0., 30., -30., 60., -60., 90., -90., 120., -120., 150., -150.]


def ff_neg(base_actions=None, random_state=None):
    """Bongard-LOGO's negative perturbation minus the texture change (fix 1)."""
    rs = random_state
    neg = [copy.deepcopy(a) for a in base_actions]
    kind = rs.choice(['move_name', 'direct_angle'])
    i = rs.randint(len(neg)) if kind == 'move_name' else rs.randint(1, len(neg))
    a = neg[i]
    if kind == 'move_name':
        if isinstance(a, LineAction):
            a = ArcAction(arc_angle=90, arc_type='normal', turn_direction=a.turn_direction,
                          turn_angle=a.turn_angle, arc_radius=0.5)
        else:
            a = LineAction(line_length=1.0, line_type='normal', turn_direction=a.turn_direction,
                           turn_angle=a.turn_angle)
    else:
        cur = a.turn_angle if a.turn_direction == 'L' else -a.turn_angle
        new = rs.choice([x for x in DIRECT if abs(x - cur) > 45])
        a.turn_angle = abs(new); a.turn_direction = 'L' if new >= 0 else 'R'
    neg[i] = a
    return neg


def describe(acts):
    return ', '.join('line' if isinstance(a, LineAction) else 'arc' for a in acts)


def build_ff(rs, k):
    nal = FF_LISTS[k % len(FF_LISTS)]
    pos_shapes = [plain(ffs.sample_with_overlap_checking(_ff_sp, ffs.sample_pos_ff_actions, num_actions=n,
                                                          move_lst=ffs.move_lst, random_state=rs)) for n in nal]
    pos = [image_of(*pos_shapes) for _ in range(N_SIDE)]
    neg = []
    for _ in range(N_SIDE):
        idx = rs.randint(len(pos_shapes))
        shapes = list(pos_shapes)
        shapes[idx] = plain(ffs.sample_with_overlap_checking(_ff_sp, ff_neg, base_actions=pos_shapes[idx],
                                                             random_state=rs))
        neg.append(image_of(*shapes))
    if len(nal) == 1:
        rule = ("Left: every panel shows the same free-form figure drawn in one stroke (%d segments: %s), only "
                "moved, resized or rotated. Right: near-copies of that figure with one segment changed - a straight "
                "line swapped for an arc or vice versa, or a different turn angle at one joint." % (nal[0], describe(pos_shapes[0])))
    else:
        rule = ("Left: every panel shows the same pair of free-form figures (A: %d segments: %s; B: %d segments: %s), "
                "only moved, resized or rotated. Right: the same pair, but one figure has one segment changed - a "
                "straight line swapped for an arc or vice versa, or a different turn angle at one joint."
                % (nal[0], describe(pos_shapes[0]), nal[1], describe(pos_shapes[1])))
    return pos, neg, rule, 'ff_nact' + '_'.join(map(str, nal)), (80, 140)


BASIC_CANDS = sorted(k for k, v in SUP.items() if '*' not in v and sum(1 for vv in SUP.values() if vv == v) >= 6
                     and re.fullmatch(r'[a-z \-]+', SHAPES[k][0])
                     and not SHAPES[k][0].startswith(('open', 'inverse', 'thin')))
_used_basic = set()


def build_basic(rs, k):
    for _ in range(50):
        shape = BASIC_CANDS[rs.randint(len(BASIC_CANDS))]
        if shape in _used_basic:
            continue
        negs = [n for n, v in SUP.items() if v == SUP[shape] and n != shape and not similar(shape, n)]
        if len(negs) >= N_SIDE:
            break
    else:
        raise holdout.InsufficientCandidates('no basic candidate')
    if not args.holdout:  # launch reserves only accepted shapes
        _used_basic.add(shape)
    pos = [image_of(shape_actions(shape)) for _ in range(N_SIDE)]
    neg = [image_of(shape_actions(n)) for n in rs.choice(negs, N_SIDE, replace=False)]
    nm = SHAPES[shape][0]
    rule = ("Left: every panel shows %s %s (any size or rotation). Right: other shapes from the same family "
            "(%s - same kind and number of strokes) that are not %s %s." % (ART(nm), nm, SUP[shape], ART(nm), nm))
    return pos, neg, rule, 'bd_' + shape, (150, 260)


ABS_TEXT = {
    'convex': ('the outline is convex (no dents)', 'the outline is concave (has at least one dent)'),
    'has_line_crossing': ('the stroke crosses over itself', 'the stroke never touches or crosses itself'),
    'closed_shape': ('the figure is closed (the stroke ends where it started)', 'the figure is open (its two ends are clearly apart)'),
    'symmetric': ('the figure is mirror-symmetric', 'the figure has no mirror symmetry'),
    'has_curve': ('the figure contains at least one curved segment', 'the figure is made only of straight lines'),
}
ABS_SPECS = [['convex'], ['has_line_crossing'], ['closed_shape'], ['symmetric'],
             ['has_curve', 'closed_shape'], ['symmetric', 'has_curve'], ['has_line_crossing', 'closed_shape'],
             ['symmetric', 'closed_shape']]


def abs_pool(attr, label):
    p, n = ATTRS[attr]
    src = p if label else n
    return [s for s in src if clear_label(s, attr, label)]


def build_abs(rs, k):
    spec = ABS_SPECS[k % len(ABS_SPECS)]
    if len(spec) == 1:
        a = spec[0]
        P, Nn = abs_pool(a, 1), abs_pool(a, 0)
        if len(P) < N_SIDE or len(Nn) < N_SIDE:
            raise holdout.InsufficientCandidates('not enough clear candidates for %s' % a)
        pos_n = rs.choice(P, N_SIDE, replace=False); neg_n = rs.choice(Nn, N_SIDE, replace=False)
        yes, no = ABS_TEXT[a]
        rule = "Left: %s. Right: %s. Which shape it is, its size and its rotation do not matter." % (yes, no)
    else:
        a, b = spec
        A1, A0, B1, B0 = (set(abs_pool(a, 1)), set(abs_pool(a, 0)), set(abs_pool(b, 1)), set(abs_pool(b, 0)))
        pp, pn, np_ = sorted(A1 & B1), sorted(A1 & B0), sorted(A0 & B1)
        if len(pp) < N_SIDE:
            raise holdout.InsufficientCandidates('not enough positive candidates')
        x, y = holdout.split_counts(N_SIDE, len(pn), len(np_), rs)
        pos_n = rs.choice(pp, N_SIDE, replace=False)
        neg_n = list(rs.choice(pn, x, replace=False)) + list(rs.choice(np_, y, replace=False))
        rs.shuffle(neg_n)
        rule = ("Left: both hold - %s, and %s. Right: exactly one of the two holds (either %s, or %s)."
                % (ABS_TEXT[a][0], ABS_TEXT[b][0], ABS_TEXT[a][1], ABS_TEXT[b][1]))
    pos = [image_of(shape_actions(s)) for s in pos_n]
    neg = [image_of(shape_actions(s)) for s in neg_n]
    return pos, neg, rule, 'hd_' + '-'.join(spec), (150, 320)


# ---------------------------------------------------------------- layout
P_, G_, B_ = 220, 14, 4


def panel(path, size):
    im = Image.open(path).convert('L').point(lambda v: 255 if v > 200 else v)
    bb = ImageOps.invert(im).getbbox()
    cx, cy = (bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2
    s = max(bb[2] - bb[0], bb[3] - bb[1]) * 1.35 + 20
    sq = Image.new('L', (int(s), int(s)), 255)
    sq.paste(im, (int(s / 2 - cx), int(s / 2 - cy)))
    im = sq.convert('RGB').resize((size - 2 * B_, size - 2 * B_), Image.LANCZOS)
    return ImageOps.expand(im, border=B_, fill='black')


def raw_ok(path):
    im = Image.open(path).convert('L').point(lambda v: 255 if v > 200 else 0)
    bb = ImageOps.invert(im).getbbox()
    return bb is not None and bb[0] > 3 and bb[1] > 3 and bb[2] < im.width - 3 and bb[3] < im.height - 3


def box(paths):
    c = Image.new('RGB', (2 * P_ + 3 * G_, 3 * P_ + 4 * G_), 'white')
    for i, pth in enumerate(paths):
        r, col = divmod(i, 2)
        c.paste(panel(pth, P_), (G_ + col * (P_ + G_), G_ + r * (P_ + G_)))
    return ImageOps.expand(c, border=B_, fill='black')


def write_problem(pdir, raw, seed, layout=None):
    rng = random.Random(seed)
    size = N_SIDE
    pidx, nidx = list(range(size)), list(range(size))
    pos = [os.path.join(raw, '1', '%d.png' % i) for i in pidx]
    neg = [os.path.join(raw, '0', '%d.png' % i) for i in nidx]
    if layout:
        left, right, queries = layout
        q = [((pos if side == 'left' else neg)[i], side) for side, i in queries]
        pos, neg = [pos[i] for i in left], [neg[i] for i in right]
    else:
        rng.shuffle(pos); rng.shuffle(neg)
        q = [(p, 'left') for p in pos[6:]] + [(p, 'right') for p in neg[6:]]
        rng.shuffle(q)
    num = lambda p: int(os.path.basename(p)[:-4])
    L, Rb = box(pos[:6]), box(neg[:6])
    gap = 60
    sheet = Image.new('RGB', (L.width * 2 + gap + 60, L.height + 60), 'white')
    sheet.paste(L, (30, 30)); sheet.paste(Rb, (30 + L.width + gap, 30))
    x = 30 + L.width + gap // 2
    ImageDraw.Draw(sheet).line([(x, 20), (x, sheet.height - 20)], fill='black', width=6)
    os.makedirs(pdir, exist_ok=True)
    sheet.save(os.path.join(pdir, 'sheet.png'))
    for i, (pth, _) in enumerate(q, 1):
        panel(pth, 400).save(os.path.join(pdir, 'query-%d.png' % i))
    order = ([num(p) for p in pos[:6]], [num(p) for p in neg[:6]], [(side, num(p)) for p, side in q])
    return [side for _, side in q], order


# ---------------------------------------------------------------- text twins
# The same problem as plain turtle programs, one per panel, built from the poses the painter used.
# Nothing in a twin names a shape, family, concept or side, and each stroke is re-expressed with a
# random start (closed strokes) and direction, so programs of the same figure don't match as strings.

def _num(x, nd=1):
    v = round(float(x), nd)
    if v == 0:
        v = 0.0
    s = ('%.' + str(nd) + 'f') % v
    return s.rstrip('0').rstrip('.') if '.' in s else s


def _norm(a):
    a = (a + 180.0) % 360.0 - 180.0
    return 180.0 if abs(a + 180.0) < 1e-9 else a


def _moves(actions, scales):
    """Painter actions -> [(turn_before_deg, move)], move = ('line', d) | ('arc', side, r, sweep)."""
    out = []
    pending = 0.0
    for a, s in zip(actions, scales):
        pending += a.turn_angle if a.turn_direction == 'L' else -a.turn_angle
        if isinstance(a, LineAction):
            out.append((pending, ('line', a.line_length * s)))
            pending = 0.0
            continue
        r, e = a.arc_radius * s, a.arc_angle
        side = 1 if r >= 0 else -1
        r = abs(r)
        if e >= 0:
            out.append((pending, ('arc', side, r, e)))
            pending = 0.0
        else:  # turtle draws a negative extent backwards: turn round, arc the other way, turn round
            out.append((pending + 180.0, ('arc', -side, r, -e)))
            pending = 180.0
    return out, pending


def _step(x, y, h, mv):
    if mv[0] == 'line':
        t = math.radians(h)
        return x + mv[1] * math.cos(t), y + mv[1] * math.sin(t), h
    _, side, r, sw = mv
    lx, ly = math.cos(math.radians(h + 90)), math.sin(math.radians(h + 90))
    cx, cy = x + side * r * lx, y + side * r * ly
    h2 = h + side * sw
    lx2, ly2 = math.cos(math.radians(h2 + 90)), math.sin(math.radians(h2 + 90))
    return cx - side * r * lx2, cy - side * r * ly2, h2


def _trace(x, y, h, moves):
    poses = []
    for tb, mv in moves:
        h += tb
        poses.append((x, y, h))
        x, y, h = _step(x, y, h, mv)
    return poses, (x, y, h)


def _stroke(moves, tail, start, heading, trng):
    poses, end = _trace(start[0], start[1], heading, moves)
    # the same drawing, re-expressed: a random start joint on a closed stroke, a random direction
    seq = [(0.0, mv) for _, mv in moves]
    turns = [tb for tb, _ in moves]
    closed = math.hypot(end[0] - start[0], end[1] - start[1]) < 0.5
    k = 0
    if closed and len(moves) > 1:
        close_turn = _norm(poses[0][2] - (end[2] + tail))
        turns = [close_turn] + turns[1:]
        k = trng.randrange(len(moves))
        order = list(range(k, len(moves))) + list(range(0, k))
        x, y, h = poses[k]
        rel = [(turns[i] if j else 0.0, moves[i][1]) for j, i in enumerate(order)]
        rel_tail = turns[k] if k else close_turn
    else:
        x, y, h = poses[0]
        rel = [(turns[i] if i else 0.0, moves[i][1]) for i in range(len(moves))]
        rel_tail = 0.0
    if trng.random() < 0.5:  # walk the stroke from its other end
        p, e = _trace(x, y, h, rel)
        rev = []
        nxt = 0.0
        for (tb, mv) in reversed(rel):
            rmv = mv if mv[0] == 'line' else ('arc', -mv[1], mv[2], mv[3])
            rev.append((-nxt, rmv))
            nxt = tb
        rev[0] = (0.0, rev[0][1])
        x, y, h = e[0], e[1], e[2] + 180.0
        rel = rev
    lines = ['start x=%s y=%s heading=%s' % (_num(x), _num(y), _num(h % 360.0))]
    for tb, mv in rel:
        tb = _norm(tb)
        if abs(tb) >= 0.05:
            lines.append('turn %s %s' % ('left' if tb > 0 else 'right', _num(abs(tb))))
        if mv[0] == 'line':
            lines.append('line %s' % _num(mv[1]))
        else:
            lines.append('arc %s radius %s sweep %s' % ('left' if mv[1] > 0 else 'right', _num(mv[2]), _num(mv[3])))
    return lines


def decoded(lines):
    """Validate the actual rounded script, including reversal and joint changes."""
    x, y, h = (float(v.split('=')[1]) for v in lines[0].split()[1:])
    moves, turn = [], 0.0
    for line in lines[1:]:
        parts = line.split()
        if parts[0] == 'turn':
            turn = float(parts[2]) * (1 if parts[1] == 'left' else -1)
            continue
        move = (('line', float(parts[1])) if parts[0] == 'line' else
                ('arc', 1 if parts[1] == 'left' else -1, float(parts[3]), float(parts[5])))
        moves.append((turn, move))
        turn = 0.0
    return moves, 0, (x, y), h


def _check_stroke(actions, scales, start, heading, end):
    """The twin's geometry must match what the painter drew."""
    _wn.penup(); _wn.goto(*start); _wn.setheading(heading)
    _sp.draw(actions, scales, start, heading)
    px, py = _wn.position()
    _wn.clear()
    if math.hypot(px - end[0], py - end[1]) > 0.5:
        raise SystemExit('twin geometry drifted from the painter: %s vs %s' % ((px, py), end[:2]))


def _points(start, heading, moves):
    x, y, h = start[0], start[1], heading
    pts = [(x, y)]
    for tb, mv in moves:
        h += tb
        if mv[0] == 'line':
            x, y, h = _step(x, y, h, mv)
            pts.append((x, y))
        else:
            n = max(2, int(math.ceil(mv[3] / 5.0)))
            for _ in range(n):
                x, y, h = _step(x, y, h, ('arc', mv[1], mv[2], mv[3] / n))
                pts.append((x, y))
    return np.array(pts)


def _jitter(moves, start, heading, centre, rot, scale, amp, sweep_amp, trng):
    """Redraw a stroke through moved joints: rotated and scaled about the panel centre, every joint
    nudged by up to amp of the stroke's size and every arc sweep by up to sweep_amp degrees.
    Lines stay lines, arcs stay circular arcs, and a closed stroke stays closed."""
    poses, end = _trace(start[0], start[1], heading, moves)
    J = np.array([p[:2] for p in poses] + [end[:2]], dtype=float)
    size = float(np.hypot(*(J.max(0) - J.min(0)))) or 1.0
    closed = np.hypot(*(J[-1] - J[0])) < 0.01 * size  # same threshold as the closed-shape label
    th = math.radians(rot)
    Rm = np.array([[math.cos(th), -math.sin(th)], [math.sin(th), math.cos(th)]])
    J = (J - centre) @ Rm.T * scale + centre
    size *= scale
    for k in range(len(J)):
        a, rr = trng.uniform(0, 2 * math.pi), amp * size * math.sqrt(trng.random())
        J[k] += (rr * math.cos(a), rr * math.sin(a))
    if closed:
        J[-1] = J[0]
    out, h_prev = [], None
    for k, (_, mv) in enumerate(moves):
        d = J[k + 1] - J[k]
        chord, cdir = float(np.hypot(*d)), math.degrees(math.atan2(d[1], d[0]))
        if mv[0] == 'line':
            h_in = h_out = cdir
            new = ('line', chord)
        else:
            side = mv[1]
            sw = min(max(mv[3] + trng.uniform(-sweep_amp, sweep_amp), 1.0), 350.0)
            if mv[3] >= 350 or chord < 1e-6:
                return None
            h_in, h_out = cdir - side * sw / 2, cdir + side * sw / 2
            new = ('arc', side, chord / (2 * math.sin(math.radians(sw) / 2)), sw)
        out.append((0.0 if h_prev is None else _norm(h_in - h_prev), new))
        if h_prev is None:
            h0 = h_in
        h_prev = h_out
    return out, (float(J[0][0]), float(J[0][1])), h0, 0.0


def panel_program(img, trng, jit=None, side=None):
    """Text for one panel. jit = dict(amp, sweep, check) or None for the exact drawing."""
    shapes = list(range(img.get_num_shapes()))
    trng.shuffle(shapes)
    acts, scs = img.get_actions(), img.get_scaling_factors()
    starts, heads = img.get_start_coordinates(), img.get_start_orientations()
    strokes = []
    for si in shapes:
        moves, tail = _moves(acts[si], scs[si])
        _, end = _trace(starts[si][0], starts[si][1], heads[si], moves)
        _check_stroke(acts[si], scs[si], starts[si], heads[si], end)  # exact moves match the painter
        strokes.append((moves, tail, tuple(starts[si]), heads[si]))
    tries = 0
    if jit:
        centre = np.mean(np.vstack([_points(st, hd, mv) for mv, _, st, hd in strokes]), axis=0)
        amp = jit['amp']
        for tries in range(1, 61):
            rot, scale = trng.uniform(0, 360), trng.uniform(0.75, 1.3)
            new = [_jitter(mv, st, hd, centre, rot, scale, amp, jit['sweep'], trng) for mv, _, st, hd in strokes]
            if any(n is None for n in new):
                raise InvalidTwin('cannot jitter a full-circle arc')
            new = [(mv, tl, st, hd) for mv, st, hd, tl in new]
            if args.holdout:
                scripts = [_stroke(mv, tl, st, hd, trng) for mv, tl, st, hd in new]
                if jit['check'](strokes, list(map(decoded, scripts)), side):
                    return '\n'.join(('stroke %d\n' % n if len(scripts) > 1 else '') + '\n'.join(lines)
                                     for n, lines in enumerate(scripts, 1)), tries
                if tries % 20 == 0:
                    amp /= 2
                continue
            if jit['check'](strokes, new, side):
                strokes = new
                break
            if tries % 20 == 0:
                amp /= 2
        else:
            raise InvalidTwin('jitter kept flipping a label')
    out = []
    for n, (mv, tl, st, hd) in enumerate(strokes, 1):
        lines = _stroke(mv, tl, st, hd, trng)
        out.append(('stroke %d\n' % n if len(strokes) > 1 else '') + '\n'.join(lines))
    return '\n'.join(out), tries


JITTER = {'free-form': dict(amp=0.03, sweep=4.0), 'basic': dict(amp=0.02, sweep=3.0), 'abstract': dict(amp=0.03, sweep=4.0)}


def make_check(typ, concept, pos, neg):
    """Accepts a jittered panel only if it keeps its side: abstract properties stay clear and
    unchanged, basic shapes stay closer to their own outline than to the other side's."""
    def m_of(st):
        return [metrics(_points(s_, h_, mv), sym=False) for mv, _, s_, h_ in st]
    if typ == 'abstract':
        attrs = concept[3:].split('-')
        if 'symmetric' in attrs:
            raise SystemExit('symmetry is not jitter-safe')
        def has_curve(st):
            return any(m[0] == 'arc' for mv, *_ in st for _, m in mv)
        def label(st):
            ms = m_of(st)
            return [has_curve(st) if a == 'has_curve' else classify(ms[0], a) for a in attrs]
        def check(orig, new, side):
            lo, ln = label(orig), label(new)
            expected = len(attrs) if side == 'left' else len(attrs) - 1
            return None not in ln and lo == ln and sum(ln) == expected
        return check
    if typ == 'basic':
        def canon(img):
            moves, _ = _moves(img.get_actions()[0], img.get_scaling_factors()[0])
            st = img.get_start_coordinates()[0]
            return metrics(_points(st, img.get_start_orientations()[0], moves), sym=False)['pts']
        P = canon(pos[0])
        N = [canon(im) for im in neg]
        def check(orig, new, side):
            mv, _, st, hd = new[0]
            q = metrics(_points(st, hd, mv), sym=False)['pts']
            to_pos = shape_dist(q, P)
            if side == 'left':  # must stay nearer its own shape than any right-side shape
                return all(to_pos + 0.05 < shape_dist(q, n) for n in N)
            o = metrics(_points(orig[0][2], orig[0][3], orig[0][0]), sym=False)['pts']
            return to_pos > 0.12 and shape_dist(q, o) + 0.05 < to_pos
        return check
    if args.holdout:
        # Free-form figures may swap stroke order. Each must still match the
        # template (left), or exactly one must clearly differ (right).
        from itertools import permutations
        template = pos[0]
        refs = []
        for acts, scales in zip(template.get_actions(), template.get_scaling_factors()):
            moves, _ = _moves(acts, scales)
            refs.append(metrics(_points((0, 0), 0, moves), sym=False)['pts'])

        def distance(strokes):
            costs = [[shape_dist(g['pts'], ref) for ref in refs] for g in m_of(strokes)]
            return min(max(row[j] for row, j in zip(costs, order)) for order in permutations(range(len(refs))))

        def check(orig, new, side):
            if side == 'left':
                return distance(orig) < 0.12 and distance(new) < 0.12
            return distance(orig) > 0.18 and distance(new) > 0.18
        return check
    return lambda orig, new, side: True


def _tokens(prog):
    return re.findall(r'[A-Za-z]+|-?\d+(?:\.\d+)?|=', prog)


def _edit(a, b, cap=2):
    if abs(len(a) - len(b)) > cap:
        return cap + 1
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        cur = [i] + [0] * len(b)
        for j, y in enumerate(b, 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x != y))
        prev = cur
    return prev[-1]


def diffable(twin):
    """Pairs (left i, right j) whose programs are at most one token edit apart."""
    L = [_tokens(p) for p in twin['left']]
    Rr = [_tokens(p) for p in twin['right']]
    return [(i, j) for i, a in enumerate(L) for j, b in enumerate(Rr) if _edit(a, b) <= 1]


def twin_queries(pos, neg, queries, program):
    return [program((pos if side == 'left' else neg)[i], side) for side, i in queries]


def write_twin(pdir, pos, neg, order, seed, typ, concept):
    pos_sheet, neg_sheet, q = order
    jit = dict(JITTER[typ], check=make_check(typ, concept, pos, neg))
    for t in range(10):
        trng = random.Random('twin-%d-%d' % (seed, t))
        tries = []
        def prog(img, side):
            text, n = panel_program(img, trng, jit, side)
            tries.append(n)
            return text
        left = [prog(pos[i], 'left') for i in pos_sheet]
        right = [prog(neg[i], 'right') for i in neg_sheet]
        if not args.holdout:
            trng.shuffle(left); trng.shuffle(right)
        twin = {'left': left, 'right': right,
                'queries': twin_queries(pos, neg, q, prog)}
        compared = {s: twin[s] + [p for p, (label, _) in zip(twin['queries'], q) if label == s]
                    for s in holdout.SIDES} if args.holdout else twin
        bad = diffable(compared)
        if not bad:
            break
    json.dump(twin, open(os.path.join(pdir, 'twin.json'), 'w'), indent=2)
    print('%s twin jitter: joints %.0f%% of stroke size, sweeps +-%.0f deg, rotation 0-360, scale 0.75-1.3; '
          'resamples %d' % (os.path.basename(pdir), jit['amp'] * 100, jit['sweep'], sum(tries) - len(tries)))
    return bad


# ---------------------------------------------------------------- main
TYPES = ['free-form', 'basic', 'abstract']
BUILD = {'free-form': build_ff, 'basic': build_basic, 'abstract': build_abs}
def launch():
    root = Path(args.out)
    key = holdout.private_root(root, args.replay_key)
    rows = []
    for i in range(30):
        pid, typ = 'launch-%03d' % (i + 1), TYPES[i % 3]
        layout = holdout.layout(key, pid)
        rng = random.Random(f'{key}:candidate:{pid}')
        for attempt in range(100):
            seed = rng.getrandbits(32)
            rs = np.random.RandomState(seed)
            try:
                slot = i // 3 + attempt * 7
                if typ == 'abstract':
                    safe = [j for j, spec in enumerate(ABS_SPECS) if 'symmetric' not in spec]
                    slot = safe[slot % len(safe)]
                pos, neg, rule, concept, scale = BUILD[typ](rs, slot)
                with tempfile.TemporaryDirectory(dir=root) as tmp:
                    raw = Path(tmp) / 'png'
                    _wn.clear()
                    prob = BongardProblem(positive_bongard_images=pos, negative_bongard_images=neg, problem_name=pid)
                    painter = BongardProblemPainter(scaling_factors_range=scale, magnifier_effect=True, random_seed=seed)
                    painter.create_bongard_problem(prob, os.path.join(tmp, 'ps'), str(raw))
                    if not all(raw_ok(raw / s / f'{j}.png') for s in '01' for j in range(N_SIDE)):
                        continue
                    folder = Path(tmp) / 'pair'
                    queries, order = write_problem(folder, raw, seed, layout)
                    if write_twin(folder, pos, neg, order, seed, typ, concept):
                        continue
                    answer = dict(rule=rule, queries=queries, type=typ)
                    (folder / 'answer.json').write_text(json.dumps(answer, indent=2))
                    folder.rename(root / pid)
                if typ == 'basic':
                    _used_basic.add(concept[3:])
                rows.append(dict(id=pid, type=typ, attempt=attempt, sha256=holdout.digests(root / pid)))
                print(pid, 'accepted', flush=True)
                break
            except (holdout.InsufficientCandidates, InvalidTwin):
                continue
        else:
            raise SystemExit(f'{pid}: exhausted candidates')
    (root / 'pool.local.json').write_text(json.dumps(rows, indent=2))
    holdout.verify(root)


def pilot():
    only = {int(x) for x in args.only.split(',') if x}
    os.makedirs(args.out, exist_ok=True)
    manifest_path = os.path.join(args.out, 'pool.local.json')
    manifest = {m['id']: m for m in json.load(open(manifest_path))} if os.path.exists(manifest_path) else {}
    known = {}
    if only and os.path.exists(args.seeds_from):
        known = {m['id']: m['seed'] for m in json.load(open(args.seeds_from))}
    for i in range(1, args.n + 1):
        typ = TYPES[(i - 1) % 3]
        k = (i - 1) // 3
        pid = 'gen-%03d' % i
        if only and i not in only:
            # basic problems never reuse a shape, so replay the picks this problem made in the full run
            if typ == 'basic' and i < max(only) and pid in known:
                for attempt in range(known[pid] - args.base_seed - i * 100 + 1):
                    try:
                        build_basic(np.random.RandomState(args.base_seed + i * 100 + attempt), k + attempt * 7)
                    except RuntimeError:
                        pass
            continue
        for attempt in range(20):
            seed = args.base_seed + i * 100 + attempt
            rs = np.random.RandomState(seed)
            try:
                pos, neg, rule, concept, scale = BUILD[typ](rs, k + attempt * 7)
            except RuntimeError as e:
                print(pid, 'attempt', attempt, 'rejected:', e)
                continue
            raw = os.path.join(args.out, '_raw', pid)
            _wn.clear()  # scratch drawings from sampling/geometry share the canvas
            prob = BongardProblem(positive_bongard_images=pos, negative_bongard_images=neg, problem_name=pid)
            BongardProblemPainter(scaling_factors_range=scale, magnifier_effect=True, random_seed=seed).create_bongard_problem(
                prob, os.path.join(raw, 'ps'), os.path.join(raw, 'png'))
            pngs = [os.path.join(raw, 'png', s, '%d.png' % j) for s in '01' for j in range(N_SIDE)]
            if not all(raw_ok(p) for p in pngs):
                print(pid, 'attempt', attempt, 'rejected: figure clipped at panel edge')
                continue
            pdir = os.path.join(args.out, pid)
            queries, order = write_problem(pdir, os.path.join(raw, 'png'), seed)
            bad = write_twin(pdir, pos, neg, order, seed, typ, concept)
            if bad:
                print(pid, 'twin still diffable (left, right):', bad)
            ans = {'rule': rule, 'queries': queries, 'type': typ, 'seed': seed}
            json.dump(ans, open(os.path.join(pdir, 'answer.json'), 'w'), indent=2)
            manifest[pid] = dict(id=pid, type=typ, concept=concept, rule=rule, queries=queries, seed=seed)
            print(pid, typ, concept, queries, flush=True)
            break
        else:
            raise SystemExit('could not build %s' % pid)
        json.dump([manifest[k_] for k_ in sorted(manifest)], open(manifest_path, 'w'), indent=1)
    print('done', len(manifest))


if __name__ == '__main__':
    if args.holdout:
        launch()
    else:
        pilot()
