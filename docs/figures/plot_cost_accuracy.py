"""Plot accuracy against token cost per business case from a Benchm8 leaderboard.json.

Usage: uv run --with matplotlib python docs/figures/plot_cost_accuracy.py results/v1/leaderboard.json docs/figures/cost-accuracy.png [exclude,ids]
"""
import json
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.ticker import FixedLocator, FuncFormatter, NullLocator

src, out = sys.argv[1], sys.argv[2]
# Label placement per model, to keep labels clear of neighbouring points.
OFFSETS = {"claude-opus-5.5": (0, 14, "center", "bottom"), "gpt-6.2-sol": (0, 14, "center", "bottom"), "gpt-6-luna": (-4, -30, "left", "top"), "qwen4-35b-a3b": (0, 14, "center", "bottom"), "gemini-3.8-flash": (0, -24, "center", "top"), "gemini-4-carbon": (0, 16, "center", "bottom"), "gemini-4-neon": (0, -42, "center", "top")}
# Models whose results are pending are left off the figure.
EXCLUDE = set(sys.argv[3].split(",")) if len(sys.argv) > 3 else set()
rows = [r for r in json.load(open(src))["rows"] if r["model"].split("/")[1] not in EXCLUDE]

fig, ax = plt.subplots(figsize=(7.2, 4.3), dpi=300)
for r in rows:
    name = r["model"].split("/")[1]
    x = r["costPerCaseUsd"]
    a = r["accuracy"] * 100
    lo, hi = (v * 100 for v in r["accuracyCI"])
    ax.errorbar(x, a, yerr=[[a - lo], [hi - a]], fmt="o", color="#1f3b73", ecolor="#8a9bbd",
                elinewidth=1.2, capsize=3, markersize=6)
    dx, dy, ha, va = OFFSETS.get(name, (7, -3, "left", "top"))
    ax.annotate(f"{name}\nscore {r['score']:.0f}", (x, a), textcoords="offset points",
                xytext=(dx, dy), fontsize=7.5, ha=ha, va=va)
ax.set_xscale("log")
ax.margins(x=0.08)
ax.xaxis.set_major_locator(FixedLocator([0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1]))
ax.xaxis.set_minor_locator(NullLocator())
ax.xaxis.set_major_formatter(FuncFormatter(lambda v, _: f"${v:g}"))
ax.set_xlabel("Token cost per business case (USD, log scale)")
ax.annotate("cheaper", xy=(0.02, -0.17), xytext=(0.15, -0.17), xycoords="axes fraction",
            textcoords="axes fraction", fontsize=8, va="center", ha="left",
            arrowprops=dict(arrowstyle="->", color="#444444"))
ax.set_ylabel("Accuracy A (%, higher is better)")
ax.set_ylim(0, 100)
ax.grid(True, which="major", color="#dddddd", linewidth=0.6)
ax.spines[["top", "right"]].set_visible(False)
fig.tight_layout()
fig.savefig(out)
