"""Print the white paper's results tables as Markdown rows from a Benchm8 leaderboard.json.

Usage: python3 docs/figures/results_tables.py results/v1/leaderboard.json [exclude,ids]
Models listed in the optional second argument (pending runs) are left out and the rest re-ranked.
Paste each block over the matching table rows in docs/whitepaper.md: the page-1 leaderboard,
Table 5 (full results) and Table 6 (Bongard visual and text). Bold marks in Table 5 are added by hand.
"""
import json
import sys

NAMES = {
    "claude-opus-5.5": "Claude Opus 5.5", "gpt-6.2-sol": "GPT-6.2 Sol", "gemini-4-carbon": "Gemini 4 Carbon",
    "deepseek-v4.1-flash": "DeepSeek V4.1 Flash", "qwen4-35b-a3b": "Qwen4 35B", "gemini-3.8-flash": "Gemini 3.8 Flash",
    "claude-haiku-5.5": "Claude Haiku 5.5", "gpt-6.3-astra": "GPT-6.3 Astra", "gemini-4-neon": "Gemini 4 Neon", "gpt-6-luna": "GPT-6 Luna", "gemini-3.5-flash-lite": "Gemini 3.5 Flash Lite",
}
FRONTIER = ("opus", "sol", "carbon", "neon", "astra")

EXCLUDE = set(sys.argv[2].split(",")) if len(sys.argv) > 2 else set()
rows = [r for r in json.load(open(sys.argv[1]))["rows"] if r["model"].split("/")[1] not in EXCLUDE]
pct = lambda v: f"{v * 100:.1f}"
sgn = lambda v: f"${v * 100:+.1f}$".replace("+-", "-") if v < 0 else f"${v * 100:+.1f}$"
num = lambda v: f"${v * 100:.1f}$" if v < 0 else f"{v * 100:.1f}"

print("# Page-1 leaderboard")
for i, r in enumerate(rows, 1):
    m = r["model"].split("/")[1]
    tier = "Frontier" if any(k in m for k in FRONTIER) else "Low-cost"
    g = r["categories"]["bongard"]["groups"]
    lo, hi = r["scoreCI"]
    print(f"| {i} | {NAMES.get(m, m)} | {tier} | {r['score']:.0f} ({lo:.0f}-{hi:.0f}) | {pct(r['accuracy'])} | "
          f"{r['costPerCaseUsd']:.4f} | {pct(g['visual']['accuracy'])} / {pct(g['text']['accuracy'])} |")

print("\n# Table 5")
for i, r in enumerate(rows, 1):
    m = r["model"].split("/")[1]
    c = r["categories"]
    lo, hi = r["scoreCI"]
    print(f"| {i} | {m} | {pct(c['bongard']['accuracy'])} | {pct(c['data']['accuracy'])} | {pct(c['tooluse']['accuracy'])} | "
          f"{pct(r['accuracy'])} | {r['costPerCaseUsd']:.4f} | {r['secsPerCase']:.1f} | {r['pass3']:.2f} | "
          f"{r['score']:.0f} ({lo:.0f}-{hi:.0f}) |")

print("\n# Table 6")
for r in rows:
    m = r["model"].split("/")[1]
    g = r["categories"]["bongard"]["groups"]
    lo, hi = r["perceptionGapCI"]
    print(f"| {m} | {pct(g['visual']['accuracy'])} | {pct(g['text']['accuracy'])} | {sgn(r['perceptionGap'])} | "
          f"{num(lo)} to {num(hi)} | {g['visual']['pass3']:.1f} | {g['text']['pass3']:.1f} |")
