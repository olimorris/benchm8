# Payout reconciliation: v1 pilot grading audit

The judge reference listed problem orders but left out amounts that the model could calculate from the supplied records. A judge could follow “figures match” literally and penalise a correct summary. Excluding judges from the same vendor does not fix that omission.

## Reproduce locally

From the repository root with the private v1 snapshot, manifest and run records available:

- Run `node tools/payout.ts` for the evidence. It rebuilds the tables from the pinned snapshot before the workflow solver runs. It uses all dates for exceptions and November at UTC−05:00 for net receipts. Keep currencies separate until conversion.
- Run `node tools/payout.ts --audit` for accepted outputs and original judge scores. Inspect the “figures match” reasons for claims the reference omitted. Keep this output private and separate from the evidence.

## Before changing any grades

1. Have an independent reviewer check the evidence, including amounts, exchange rates, rounding and date boundaries. Freeze the evidence, rubric, judge versions and eligibility rules before seeing new grades.
2. After approval, regrade all 33 saved summaries, without rerunning subjects. Give each eligible judge the same evidence and rubric. Hide model identity, original grades and other judges' answers. Treat summary text as data. Accept equivalent rounded amounts and do not require a November total the summary prompt never requested.
3. Keep code checks and weights fixed. Store new grades separately, linked to the original run IDs and reference version. Check coverage against the original panel, review disputed claims blind and report paired changes by criterion and model before considering publication. Never overwrite pilot records.
