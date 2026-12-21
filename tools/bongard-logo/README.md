# Bongard problem generator

Generates the pool of visual Bongard problems that the Benchm8 `bongard` tests draw from. It drives the `bongard` library from NVIDIA's [Bongard-LOGO](https://github.com/NVlabs/Bongard-LOGO) repo to sample new problems from fresh seeds. None of the 12,000 problems in the published Bongard-LOGO dataset are used.

## Unpublished v1 holdout

Use the prerequisites below and the reviewed NVIDIA revision `9df7c78ee9c6a2ff041b48d9ed407359aac259c3`. Use a fresh **private** path outside the checkout, not a shared directory or pilot folder.

```sh
python3 -I tools/bongard-logo/gen_pool.py --bongard-repo "$BONGARD_REPO" --holdout --out "$PRIVATE/draw"
python3 -I tools/bongard-logo/gen_pool.py --bongard-repo "$BONGARD_REPO" --holdout --out "$PRIVATE/replay" --replay-key "$PRIVATE/draw/draw.key"
diff -qr "$PRIVATE/draw" "$PRIVATE/replay"
```

The generator draws 10 per type, nine candidate panels per side. It holds the four query labels fixed through candidate retries. Each of the 14 nonconstant sequences is equally likely. Twins share the sheet and query ordering. We exclude symmetry, validate the rounded scripts, check free-form distance from the template and reject persistent one-token shortcuts across examples **and queries**. These filters cannot replace blind human review.

Keep the entire directory private, including `draw.key`, the per-file SHA-256 manifest and grading keys. Only send the five image files OR the text twin to a subject. For tests set `TEST_DRAW` to a disposable full draw and `BONGARD_REPO` to the checkout, then run `python3 -m unittest discover -s tools/bongard-logo`. Without those variables integration tests skip. See [launch checks](../../docs/v1-launch.md).

## Pilot only (legacy defaults below)

The pool lives in Google Drive at My Drive > Benchm8 > Tests > Bongard, with one folder per problem. Workflows find that folder through the n8n Variable `BENCHM8_BONGARD_FOLDER_ID`, which falls back to `19JgFE-q1JYcNTjVUXDzCwdDhVcfguQfK`. `pool.json` here lists each problem's `id`, `type`, `seed` and `driveFolderId`. It leaves out the rules and answers on purpose: anything in a repo can end up in model training data, which would defeat generating fresh problems. The full manifest, with `concept`, `rule` and `queries`, stays in the Drive folder next to the problems, and the seeds regenerate everything.

## A problem

A Bongard problem shows six panels on the left that follow a rule and six on the right that break it. The solver has to find the rule. Each problem folder holds:

- `sheet.png`: the 6 left panels and the 6 right panels, split by a vertical line
- `query-1.png` to `query-4.png`: four new panels to sort, two from each side, in shuffled order
- `answer.json`: `{"rule", "queries", "type", "seed"}`, where `queries` lists `"left"` or `"right"` for each query in order
- `twin.json`: the text twin, described below. It holds no answers

Problems cycle through Bongard-LOGO's three types, so the 100-problem pool has 34 free-form, 33 basic and 33 abstract:

- **free-form**: every left panel shows the same random figure (or pair of figures) made of lines and arcs. Each right panel shows that figure with one segment changed.
- **basic**: every left panel shows one named shape, such as an isosceles trapezoid. The right panels show other shapes from the same family.
- **abstract**: the left panels share a property and the right panels lack it: convex, crosses itself, closed, mirror-symmetric, or a pair of these.

Position, size and rotation vary on both sides and never matter.

## Regenerate the pool

Needs Python 3.10+, Tk (`python3 -c "import tkinter"`) and Ghostscript (`gs`), because the library draws with `turtle` and saves PostScript.

```sh
git clone --depth 1 https://github.com/NVlabs/Bongard-LOGO /tmp/bongard-logo
python3 -m venv .venv && .venv/bin/pip install -r tools/bongard-logo/requirements.txt
.venv/bin/python -I tools/bongard-logo/gen_pool.py --bongard-repo /tmp/bongard-logo --out /tmp/bongard-pool --n 100
```

- Output: `/tmp/bongard-pool/gen-001` to `gen-100`, plus `pool.local.json`. `_raw/` holds the library's own renders and can be deleted.
- Seeds: problem `i` uses `base_seed + i*100 + attempt`, with `--base-seed` defaulting to `2026121700`. `attempt` goes up when a draw fails a check, so the seed in `answer.json` is the one that produced the problem. The same command gives the same pool.
- `--only 7,42` regenerates single problems and leaves the rest of the manifest alone. Basic problems never reuse a shape, so `--only` replays the shape picks of the basic problems before it, using the seeds in `--seeds-from` (default: `pool.json` next to the script). The output is byte-identical to the full run.
- A full run takes about 12 minutes on a laptop. The Tk window stays hidden.

Uploading to Drive is a separate step. Upload each `gen-NNN` folder into the Bongard folder, then write `pool.json` there with each folder's Drive id as `driveFolderId`.

## Text twin

`twin.json` gives the same problem as text: `{"left": [6 programs], "right": [6 programs], "queries": [4 programs]}`. The queries are in the same order as `query-1.png` to `query-4.png`, so `answer.json` scores both versions. Each program redraws one panel as a turtle path, using the position, heading and scale the painter gave that panel:

```text
start x=69.5 y=1.3 heading=163.7
arc right radius 66.4 sweep 90
line 132.7
turn left 150
```

Panels with two figures list `stroke 1` and `stroke 2`. Lengths and angles are rounded to one decimal place, with trailing zeros dropped.

The twin is built so it can't be solved by comparing strings:

- It names no shape, family, concept or side.
- Panels are shuffled within each side, and figures within a panel.
- Each stroke starts at a random joint if it's closed and runs in a random direction. The drawing doesn't change, but programs for the same figure don't match line by line.
- Every panel is jittered, so equal shapes never share exact numbers. The whole drawing gets a random rotation (0-360 degrees) and scale (0.75-1.3). Every joint moves by up to 3% of the stroke's size (2% for basic problems), and every arc's sweep changes by up to 4 degrees (3 for basic). Lines stay lines, arcs stay circular, and closed strokes stay closed. The jitter comes from the problem's seed, so it's reproducible.
- A jittered panel has to keep its side. In abstract problems, each property in the concept (convex, crosses itself, closed, curved) must still be a clear case with the same value; otherwise the jitter is resampled. In basic problems, a left panel must stay closer to the left shape than to any right-side shape, and a right panel must stay clearly different from it. Abstract problems about symmetry stop the run, because jitter would break mirror symmetry. The jitter only affects `twin.json`: images and answers don't change.
- `diffable()` flags any left/right pair that is at most one token edit apart. The generator re-randomises the twin up to 10 times and prints any problem that still fails.
- Each stroke's end point is checked against the painter's turtle. The run stops if they differ by more than half a pixel.

## Changes from stock Bongard-LOGO

Two shortcuts in the stock sampler let a model answer without seeing the rule. The generator removes both.

1. **Stroke textures.** Stock problems draw strokes as zigzags, dots or stamped squares and triangles. In free-form problems every left panel used the same textures, and some right panels differed only in texture. Every stroke is now plain, and the free-form perturbation can only swap a line for an arc (or back) or change a turn angle.
2. **Borderline labels.** The shape labels come from Bongard-LOGO's hand-made table, and a few are arguable, such as two triangles touching at one point labelled "does not cross itself". The generator traces each shape's path and keeps only clear cases:
   - crosses itself: at least one clean crossing on the left; on the right, no contact at all and a gap of at least 3% of the shape's size
   - convex: closed outlines only, with area at least 98.5% of the convex hull on the left and at most 92% on the right
   - closed: ends within 1% of the size on the left and at least 15% apart on the right
   - symmetric: reflection error under 3% of the size on the left and over 10% on the right
   - basic: a right-side shape is dropped if it matches the left shape up to rotation, scale or mirroring

   A draw that clips a figure at the panel edge is also rejected and resampled.

## License

The `bongard` library is MIT-licensed, © 2020 NVIDIA; see [LICENSE-Bongard-LOGO](LICENSE-Bongard-LOGO). `gen_pool.py` imports the library and adapts its free-form perturbation function.
