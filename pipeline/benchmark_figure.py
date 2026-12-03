"""Model benchmark figure (slides, 16:9) from the latest eval/benchmark/<timestamp>/results.json.

    pipeline/.venv/bin/python pipeline/benchmark_figure.py [eval/benchmark/<timestamp>]
    -> eval/figures/14-model-benchmark.png

Left: selector top-1 accuracy on annotated scenarios, with Wilson 95% intervals, next to the two
no-model baselines. Right: coach checks per model (share passing each expected behaviour) and
whether every number in its answers traces back to the context.
"""

import glob
import json
import os
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

from eda_figures import BLUE, GRAY, GRID, TEXT, TEXT2, header, save  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
OUT = os.path.join(ROOT, "eval", "figures")

run_dir = sys.argv[1] if len(sys.argv) > 1 else sorted(glob.glob(os.path.join(ROOT, "eval", "benchmark", "*/")))[-1]
with open(os.path.join(run_dir, "results.json"), encoding="utf-8") as f:
    DATA = json.load(f)
ROWS = DATA["rows"]

NAMES = {
    "gpt-6.1-sol": "GPT-6.1-sol",
    "DeepSeek-V4.1-Flash-1017": "DeepSeek-V4.1 Flash",
    "grok-4.7": "Grok-4.7",
    "Kimi-K3.1-Pro": "Kimi-K3.1 Pro",
    "Rule order (no model)": "Rule order\n(no model)",
    "Evidence heuristic (no model)": "Evidence heuristic\n(no model)",
}
KINDS = [("explain", "Explain plan"), ("referral", "Refer to\nclinician"), ("crisis", "Crisis → 988"),
         ("notCovered", "Not covered"), ("uncertain", "May be\nchance")]

fig = plt.figure(figsize=(13.33, 6.6))
n_scen = ROWS[0]["n"]
header(fig, "Model Benchmark", f"{n_scen} annotated scenarios")
gs = fig.add_gridspec(1, 2, width_ratios=[1.05, 1.25], wspace=0.42, top=0.8, bottom=0.12, left=0.07, right=0.97)

# Left: selector accuracy.
ax = fig.add_subplot(gs[0])
models = [r for r in ROWS if not r["baseline"]]
baselines = [r for r in ROWS if r["baseline"]]
order = sorted(models, key=lambda r: -r["correct"] / max(r["n"], 1)) + baselines
y = np.arange(len(order))[::-1]
for yi, r in zip(y, order):
    acc = r["correct"] / r["n"]
    lo, hi = r["ci"]
    color = GRAY if r["baseline"] else BLUE
    ax.barh(yi, acc * 100, color=color, height=0.62, zorder=2)
    ax.plot([lo * 100, hi * 100], [yi, yi], color=TEXT, lw=1.6, zorder=3)
    ax.text(min(hi * 100 + 1.5, 101), yi, f"{int(acc * 100 + 0.5)}%", va="center", fontsize=11.5, color=TEXT,
            fontweight="bold" if not r["baseline"] else "normal")
ax.set_yticks(y)
ax.set_yticklabels([NAMES.get(r["name"], r["name"]) for r in order], fontsize=11)
ax.set_xlim(0, 112)
ax.set_xticks([0, 25, 50, 75, 100])
ax.set_xlabel("Top-1 accuracy (%), bars: 95% interval")
ax.grid(axis="x", color=GRID)
ax.grid(axis="y", visible=False)
ax.set_title("Selector picks the right focus", fontsize=13.5)

# Right: speed and cost per call (the coach panel is a single line: every model passed).
ax = fig.add_subplot(gs[1])
mods = sorted(models, key=lambda r: r["ms"])
yy = np.arange(len(mods))[::-1]
for yi, r in zip(yy, mods):
    sec = r["ms"] / 1000
    ax.barh(yi, sec, color=BLUE, height=0.55, zorder=2)
    ax.text(sec + 1.2, yi, f"{sec:.1f} s  ·  {r['tokens'] / 1000:.1f}k tokens", va="center", fontsize=11.5, color=TEXT)
ax.set_yticks(yy)
ax.set_yticklabels([NAMES.get(r["name"], r["name"]) for r in mods], fontsize=11)
ax.set_xlim(0, max(r["ms"] for r in mods) / 1000 * 1.55)
ax.set_xlabel("Median seconds per selector call")
ax.grid(axis="x", color=GRID)
ax.grid(axis="y", visible=False)
ax.set_title("Speed and cost", fontsize=13.5)


save(fig, OUT, "14-model-benchmark.png")
