#!/bin/sh
# Builds docs/Benchm8-whitepaper.pdf from docs/whitepaper.md (needs pandoc, xelatex and perl).
# whitepaper.md is the single source: the title and byline lines are dropped (whitepaper.yaml
# carries them), the Abstract section moves into the YAML abstract field, hand-written section
# numbers are stripped (LaTeX numbers sections), References gets the citeproc list, and appendix
# headings become unnumbered "Appendix A: ..." headings on a new page. Each table gets a \needspace so
# longtable does not split short tables across pages.
set -e
cd "$(dirname "$0")"
perl -0777 -ne '
  s/\A# [^\n]*\n+\*Oli Morris[^\n]*\n+//;
  if (s/^## Abstract\n+(.*?)\n+(?=^## )//ms) {
    my $a = $1; $a =~ s/^/  /mg;
    open(my $fh, ">", ".whitepaper.abstract.yaml"); print $fh "abstract: |\n$a\n"; close $fh;
  } else { die "no Abstract section\n" }
  s/^## References\s*$/## References {-}\n\n::: {#refs}\n:::/m;
  s/^## Appendix ([A-Z])\. (.*)$/\\clearpage\n\n## Appendix $1: $2 {-}/mg;
  s/^(#{2,3}) [0-9]+(?:\.[0-9]+)*\.? /$1 /mg;
  s/\n\n(?=\|[^\n]*\n\|[-|]+\|\n)/\n\n\\needspace{15\\baselineskip}\n\n/g;
  print;
' whitepaper.md > .whitepaper.body.md
pandoc --metadata-file=whitepaper.yaml --metadata-file=.whitepaper.abstract.yaml .whitepaper.body.md \
  --shift-heading-level-by=-1 --citeproc --pdf-engine=xelatex -o Benchm8-whitepaper.pdf
rm .whitepaper.body.md .whitepaper.abstract.yaml
