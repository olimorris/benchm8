#!/usr/bin/env python3
"""Build docs/index.html, the one-page cover for GitHub Pages, from results/<suite>/leaderboard.json.

Usage: python3 docs/site/build_cover.py [--suite v1] [--skill PATH]

It fills docs/site/cover.html with the leaderboard rows, then runs the n8n-branding skill's
build_html.py, which inlines the brand CSS, the official n8n logo and the Zalando Sans font.
The skill path comes from --skill or the N8N_BRANDING_SKILL environment variable.
Re-run it after `benchm8 score` to refresh the page.
"""
import argparse, json, os, subprocess, sys, tempfile
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SITE = Path(__file__).resolve().parent

NAMES = {
    "claude-opus-5.5": "Claude Opus 5.5", "gpt-6.2-sol": "GPT-6.2 Sol", "gemini-4-carbon": "Gemini 4 Carbon",
    "deepseek-v4.1-flash": "DeepSeek V4.1 Flash", "qwen4-35b-a3b": "Qwen4 35B", "gemini-3.8-flash": "Gemini 3.8 Flash",
    "claude-haiku-5.5": "Claude Haiku 5.5", "gpt-6.3-astra": "GPT-6.3 Astra", "gemini-4-neon": "Gemini 4 Neon",
    "gpt-6-luna": "GPT-6 Luna", "gemini-3.5-flash-lite": "Gemini 3.5 Flash Lite",
}
WORDS = {2: "Two", 3: "Three", 4: "Four", 5: "Five", 6: "Six", 7: "Seven", 8: "Eight", 9: "Nine", 10: "Ten",
         11: "Eleven", 12: "Twelve", 13: "Thirteen", 14: "Fourteen", 15: "Fifteen"}
# Shown under the table. Keep in step with the white paper's page-1 table note.
FOOTNOTES = {"gemini-4-neon": "Gemini 4 Neon's token cost is understated, so its score is likely too high (white paper, section 6)."}


def name(row):
    m = row["model"].split("/")[1]
    return NAMES.get(m, m)


def pos(v):  # position on the 0-1000 bar, clamped
    return f"{max(0.0, min(1000.0, v)) / 10:.1f}%"


def render(lb):
    rows = lb["rows"]
    top = rows[0]
    lead = [top]  # the leader plus every model below it, in rank order, whose interval overlaps the leader's
    for r in rows[1:]:
        if r["scoreCI"][1] < top["scoreCI"][0]:
            break
        lead.append(r)
    out = []
    for r in rows:
        lo, hi = r["scoreCI"]
        cls = ' class="lead"' if r in lead else ""
        out.append(
            f'                <tr{cls}><td class="num rank">{r["rank"]}</td><td class="model">{escape(name(r))}</td>'
            f'<td class="num"><span class="body-lg">{r["score"]:.0f}</span> <span class="ci body-md">{lo:.0f}-{hi:.0f}</span></td>'
            f'<td class="bar-col"><div class="bar" aria-hidden="true"><span class="track"></span>'
            f'<span class="range" style="left:{pos(lo)};right:{100 - max(0, min(1000, hi)) / 10:.1f}%"></span>'
            f'<span class="dot" style="left:{pos(r["score"])}"></span></div></td>'
            f'<td class="num">{r["accuracy"] * 100:.1f}%</td></tr>')
    n = len(rows)
    headline = f"{WORDS.get(n, n)} models on one score"
    notes = []
    if len(lead) > 1:
        names = ", ".join(name(r) for r in lead[1:-1]) + (", " if len(lead) > 2 else "") + "and " + name(lead[-1])
        notes.append(f"{name(top)} scores highest, at {top['score']:.0f}. Its 95% interval overlaps those of "
                     f"{names}, so the top {WORDS.get(len(lead), len(lead)).lower()} aren't separated (shaded rows).")
    notes.append("Accuracy is the share of business cases passed. The bar shows the 95% interval on the 0-1000 scale, the dot the score.")
    notes += [t for m, t in FOOTNOTES.items() if any(r["model"].endswith("/" + m) for r in rows)]
    return headline, "\n".join(f"              <p>{escape(t)}</p>" for t in notes), "\n".join(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--suite", default="v1")
    ap.add_argument("--skill", default=os.environ.get("N8N_BRANDING_SKILL"))
    a = ap.parse_args()
    if not a.skill:
        sys.exit("Pass --skill or set N8N_BRANDING_SKILL to the n8n-branding skill folder.")
    lb = json.loads((ROOT / "results" / a.suite / "leaderboard.json").read_text())
    headline, notes, rows = render(lb)
    html = (SITE / "cover.html").read_text()
    html = html.replace("{{HEADLINE}}", escape(headline)).replace("{{NOTES}}", notes).replace("{{ROWS}}", rows)
    with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False) as f:
        f.write(html)
    out = ROOT / "docs" / "index.html"
    subprocess.run([sys.executable, str(Path(a.skill) / "scripts" / "build_html.py"), f.name, str(out)], check=True)
    os.unlink(f.name)


if __name__ == "__main__":
    main()
