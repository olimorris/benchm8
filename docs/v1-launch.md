# Benchm8 v1: launch checks and exploratory analysis

The December 17 run is a pilot. Keep its files, scores, workflow IDs and Drive assets unchanged. This note describes proposed changes, not the pilot results. No launch run or regrade has been authorised.

## Selection and provenance

The original paper (ea61175) proposed a strong-model 90% floor; 51f89dc names Sonnet 5.5. Neither the 17 earlier tool runs nor the 1,080 stored v1 records contain a Sonnet subject. That doesn't establish whether a separate selection run occurred. Project credits identify Claude orchestration and challenge design, not authorship of individual artefacts. The [pilot register](pilot-provenance.csv) marks unverified roles separately. For launch, keep a private copy per revision with author/model and evidence link for each role, two solver sign-offs, blinded reviewer IDs, exclusions and reasons. Mark non-applicable roles after review.

Do not select on one family’s score or on which model wins. Before seeing model outputs, require two independently implemented solutions from the subject-visible input, compare each label and boundary, and check references and rubrics against the source. Have independent reviewers solve each representation separately without the key, vendor or paired answer. Resolve disagreements with a third reviewer or replace the item before freezing. Record ambiguous alternatives even if they happen to give the same answers. No reviewer sign-off is implied by passing the generator tests.

## What changes in scoring

Keep 5:5:1 failure weights, equal visual/text weighting, token cost and existing judge shares. The representation gap is blended visual minus text accuracy. Report raw labels and judged rule quality alongside it. Bootstrap entire visual/text pairs with all repeats. Neither a gap nor a gap in rule scores identifies a pure visual deficit.

Uniform independent guesses still average 2/4 labels and 3/16 (18.75%) of deterministic credit. Of the 14 possible keys, four have one left, six have two and four have three. Guessing uniformly from those same 14 earns 38/196 (19.39%); a fixed balanced guess earns 3/14 (21.43%), the best blind fixed pattern. All give 50% raw label accuracy in expectation. None of these baselines includes a judge. Recompute empirical baselines privately on the frozen draw.

## Grading audit

Follow the [payout audit](payout-audit.md). Review all accepted runs for each affected test, never only the leaders. Check computed breakdowns for campaign and CRM, transaction histories for inventory, and timelines for SLA. Supply tool outcomes for scheduling and rescheduling. Verify invoice contacts and refund timelines against the task rather than the exemplar. A judge citing missing support is a review signal, not proof of an incorrect grade. Record source-backed facts separately from model output and prior judgements. Bongard explanations require a private key review.

## Approval gates for rollout

1. Resolve live SLA business hours drift (trigger response mode, Code modes and model-node defaults) before freezing. Verify effective settings and tool dependencies, not only top-level workflow names.
2. Use the [private generator](../tools/bongard-logo/README.md). Pin runtime and renderer versions. The disposable replay used Python 3.12.15, NumPy 2.5.5, pandas 3.1.2 Pillow 13 and Ghostscript 10.07.0. Keep one reviewed draw across all models and repetitions. Create new Drive folders and 60 new test workflow IDs, with paired IDs like `bongard-launch-001` and `bongard-text-launch-001`. Keep keys separate from subjects. Do not change pilot folder variables. Pin Drive file IDs and revisions privately; download and verify every byte against the trusted offline manifest before each batch and resume. Workflow fingerprints do not cover Drive contents.
3. Implement a separate private launch root for suites, runs, errors, and leaderboards before running. Keep suite name v1. Bind resume to cohort, manifest digest, workflow and asset revisions, model configuration and repeat. Reject mismatches and duplicates. The current CLI still defaults to the pilot paths; do not run freeze/run/score/publish there. Require 70 tests × 3 repeats per model, including 30 complete pairs. No business experiments in the headline suite.
4. Stage publishing to a new sheet. The current workflow clears tabs before parsing, maps legacy perceptionGap fields and caches headers. Validate payload and row counts before swapping tabs. Map representationGap, labelGap, ruleGap, their _lo/_hi fields and accuracy/labelAccuracy/ruleScore_bongard_visual and _text columns including intervals. Retain legacy aliases on input only. Check displayed units. Update paper results and rebuild the PDF and static site separately after review.
