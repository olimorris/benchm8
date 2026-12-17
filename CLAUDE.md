# CLAUDE.md

Benchm8 is an n8n benchmark for new LLMs. The tests live as n8n workflows in the "Benchm8" project on tdr.app.n8n.cloud. This repo holds the CLI, frozen suites, raw results, and the white paper. Start with README.md.

## Rules

- The Benchm8 project and folders on the tdr n8n instance must stay clean at all times:
  - Plain workflow names: no "Benchm8 ·" prefixes, and tools named by their tool name.
  - Every workflow in the right folder: Tests/Data, Tests/Tool use, Tests/Bongard, Tools, or Judging and publishing.
  - No leftover dev, scratch, or parked workflows. Archive them as soon as they're not needed.
- Changes reach `main` through pull requests. Never commit or push to `main`.
- Never commit the answers to Bongard problems (`answer.json` or anything derived from it). They live only in Google Drive.
- Raw run records (`results/<suite>/runs.jsonl`) are the source of truth. Never edit or delete them. Change the scoring code and re-run `benchm8 score` instead.
