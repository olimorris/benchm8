#!/bin/sh
# Builds docs/Benchm8-whitepaper.pdf from docs/whitepaper.md (needs pandoc and xelatex).
set -e
cd "$(dirname "$0")"
sed -e '1{/^# /d;}' -e '/^\*Version 1 draft/d' -e 's/^### [0-9]*\. /### /' whitepaper.md > .whitepaper.body.md
pandoc --metadata-file=whitepaper.yaml .whitepaper.body.md --shift-heading-level-by=-1 --citeproc --pdf-engine=xelatex -o Benchm8-whitepaper.pdf
rm .whitepaper.body.md
