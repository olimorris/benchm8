"""Plot accuracy against token cost per business case from a Benchm8 leaderboard.json.

Usage: uv run --with matplotlib python docs/figures/plot_cost_accuracy.py results/v1/leaderboard.json docs/figures/cost-accuracy.png
"""
import json
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt

src, out = sys.argv[1], sys.argv[2]
# Label placement per model, to keep labels clear of neighbouring points.
OFFSETS = {"qwen4-35b-a3b": (0, 14, "center", "bottom"), "gemini-3.8-flash": (0, -24, "center", "top")}
rows = json.load(open(src))["rows"]

fig, ax = plt.subplots(figsize=(7.2, 4.3), dpi=300)
for r in rows:
    name = r["model"].split("/")[1]
    x = r["costPerCaseUsd"]
    a = r["accuracy"] * 100
    lo, hi = (v * 100 for v in r["accuracyCI"])
    ax.errorbar(x, a, yerr=[[a - lo], [hi - a]], fmt="o", color="#1f3b73", ecolor="#8a9bbd",
                elinewidth=1.2, capsize=3, markersize=6)
    dx, dy, ha, va = OFFSETS.get(name, (7, -3, "left", "top"))
    ax.annotate(f"{name}\nK = ${r['K1000']:,.0f}", (x, a), textcoords="offset points",
                xytext=(dx, dy), fontsize=7.5, ha=ha, va=va)
ax.set_xscale("log")
ax.margins(x=0.08)
ax.set_xlabel("Token cost per business case (USD, log scale)")
ax.set_ylabel("Accuracy A (%)")
ax.set_ylim(0, 100)
ax.grid(True, which="major", color="#dddddd", linewidth=0.6)
ax.spines[["top", "right"]].set_visible(False)
fig.tight_layout()
fig.savefig(out)
