"""Five static figures drawn from results/*.json only."""
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

from rslabels.data import CURVE, FIGURES, NAMES, load  # noqa: E402

BLUE, ORANGE, INK, MUTED, GRID = "#257de0", "#f47230", "#191919", "#5c5c5c", "#e7e7e7"
LONGER = "#f9b48a"  # 200 labels trained for 207 steps
SHADES = {0: "#9a9a9a", 50: "#b9d4f3", 200: "#7fb2ec", 1000: "#257de0", 5100: "#0d3a70"}
plt.rcParams.update({"font.size": 10, "axes.spines.top": False, "axes.spines.right": False, "axes.edgecolor": MUTED,
                     "axes.labelcolor": MUTED, "xtick.color": MUTED, "ytick.color": MUTED, "axes.grid": True,
                     "grid.color": GRID, "axes.axisbelow": True, "axes.titlelocation": "left", "axes.titlesize": 11,
                     "text.color": INK, "legend.frameon": False})


def finish(fig: plt.Figure, name: str, title: str, note: str = "") -> None:
    fig.suptitle(title, x=0.01, ha="left", fontsize=13, fontweight="bold")
    if note:
        fig.text(0.011, 0.935, note, color=MUTED, va="top")
    fig.tight_layout()
    FIGURES.mkdir(exist_ok=True)
    fig.savefig(FIGURES / f"{name}.png", dpi=130)
    plt.close(fig)


def label_curve() -> None:
    c = load("curve")
    fig, (ax, bx) = plt.subplots(1, 2, figsize=(11, 4.6), width_ratios=(1.5, 1))
    f = c["fits"]["power"]
    ax.fill_between(c["grid"], f["low"], f["high"], color=BLUE, alpha=0.15, lw=0, label="Fitted curve, 95% band")
    ax.plot(c["grid"], f["line"], color=BLUE, lw=2)
    for i, v in enumerate(c["levels"]):
        x = v["labels"]
        ax.plot([x, x], v["ci_total"], color=INK, lw=1, label="95%: test photos and training luck" if i == 0 else None)
        ax.plot([x, x], v["ci_images"], color=INK, lw=4, alpha=0.45, label="95%: test photos only" if i == 0 else None)
        ax.plot([x] * len(v["seeds"]), v["seeds"], "o", color=ORANGE, ms=6, mec="white", zorder=5,
                label="One training run" if i == 0 else None)
    ax.set_xscale("symlog", linthresh=50, linscale=0.5)
    ax.set(xticks=list(CURVE), xticklabels=[f"{n:,}" for n in CURVE], xlim=(-6, 6200), ylim=(0, 0.36),
           xlabel="Local photos labelled (stretched scale; training also got longer)", ylabel="Detection score, mAP50 (0 to 1)",
           title="Score by label budget")
    ax.minorticks_off()
    ax.legend(loc="upper left", fontsize=9)
    rows = [("Twice the training,\nsame 200 photos", c["confound"][0]), ("5 times the labels,\nsame training", c["confound"][1]),
            ("Both together", c["confound"][2])]
    for y, (_, r) in enumerate(rows):
        bx.plot(r["ci_total"], [y, y], color=INK, lw=1)
        bx.plot(r["ci_images"], [y, y], color=INK, lw=4, alpha=0.45)
        bx.plot(r["delta"], y, "o", color=ORANGE, ms=9, zorder=5)
        bx.annotate(f"{r['delta']:+.3f}", (r["delta"], y), xytext=(0, 10), textcoords="offset points", ha="center")
    bx.axvline(0, color=MUTED, lw=1)
    bx.set(yticks=range(3), yticklabels=[r[0] for r in rows], ylim=(2.6, -0.6), xlabel="Change in score",
           title="200 to 1,000 labels, taken apart (single runs)")
    bx.grid(axis="y", visible=False)
    finish(fig, "1_label_curve", "Detection improved up to 5,100 labels, but labels and training time rose together")


def budgets() -> None:
    d = load("decision")
    prices, photos, ratios = (sorted({r[k] for r in d["table"]}) for k in ("price", "photos", "ratio"))
    fig, axes = plt.subplots(1, 3, figsize=(11, 4.6), sharey=True)
    for ax, n in zip(axes, photos, strict=True):
        for r in d["table"]:
            if r["photos"] != n:
                continue
            x, y, six = ratios.index(r["ratio"]), prices.index(r["price"]), r["with_control"]
            longer = six["best"] == 5
            n_labels = 200 if longer else d["labels"][six["best"]]
            ax.add_patch(plt.Rectangle((x - 0.48, y - 0.46), 0.96, 0.92, color=LONGER if longer else SHADES[n_labels]))
            ax.text(x, y, ("200, longer" if longer else f"{n_labels:,}") + f"\n{int(100 * six['wins'][six['best']])}%"
                    + ("" if six["clear"] else ", unclear"), ha="center", va="center", fontsize=10,
                    color="white" if not longer and n_labels >= 1000 else INK)
        ax.set(xticks=range(3), xticklabels=[f"{q} to 1" for q in ratios], yticks=range(4), xlim=(-0.5, 2.5), ylim=(-0.5, 3.5),
               yticklabels=[f"${p:.2f}" for p in prices], title=f"{n:,} photos surveyed", xlabel="Cost of a miss to a false alarm")
        ax.grid(visible=False)
    axes[0].set_ylabel("Price per labelled photo (assumed)")
    finish(fig, "2_best_budget", "Small surveys favour 200 labels trained longer; very large ones the 5,100-label package\n\n",
           "Each cell: cheapest of six options and the share of 200 resamples it wins. Exploratory. \"200, longer\" is one run on the\n"
           "best of three seeds; 5,100 is one run with six times the training steps of 200. Clear: 95% interval beats every other option.")


def damage_types() -> None:
    k = load("classes")
    fig, axes = plt.subplots(1, 4, figsize=(11, 3.6), sharey=True)
    codes = [r["code"] for r in k["primary"]]
    blocks = [("0 to 5,100 labels", k["primary"])] + [
        (f"{a:,} to {b:,}", [r for r in k["secondary"] if r["from"] == a]) for a, b in ((0, 200), (200, 1000), (1000, 5100))]
    for ax, (title, rows) in zip(axes, blocks, strict=True):
        for y, r in enumerate(rows):
            sure = r["p_holm"] < 0.05
            ax.plot(r["ci_total"], [y, y], color=BLUE if sure else MUTED, lw=2)
            ax.plot(r["delta"], y, "o", ms=9, color=BLUE, mfc=BLUE if sure else "white", mec=BLUE if sure else MUTED)
        ax.axvline(0, color=MUTED, lw=1)
        ax.set(title=title, xlabel="Gain in AP50", yticks=range(3), yticklabels=[NAMES[c] for c in codes], ylim=(2.5, -0.5))
        ax.grid(axis="y", visible=False)
    axes[-1].plot([], [], "o", color=BLUE, label="Clear after correction")
    axes[-1].plot([], [], "o", mfc="white", mec=MUTED, label="Not clear")
    fig.legend(*axes[-1].get_legend_handles_labels(), loc="upper right", ncols=2, fontsize=9)
    finish(fig, "3_damage_types", "All three damage types gained (more labels plus longer training)")


def trade_off() -> None:
    c = load("costs")
    fig, (ax, bx) = plt.subplots(1, 2, figsize=(11, 4.5))
    for n in (0, 200, 1000, 5100):
        found = np.mean([c["runs"][r]["found"] for r in CURVE[n]], 0) / c["boxes"]
        wrong = np.mean([c["runs"][r]["false_alarms"] for r in CURVE[n]], 0) / c["photos"] * 100
        ax.plot(wrong, found * 100, color=SHADES[n], lw=2, label=f"{n:,} labels")
        rows = [np.mean([x["saving_held_out"] for x in c["choices"] if x["labels"] == n and x["ratio"] == q]) * 100 for q in c["ratios"]]
        bx.plot(range(len(rows)), rows, "o-", color=SHADES[n], lw=2)
        bx.annotate(f"{n:,}", (len(rows) - 1, rows[-1]), xytext=(8, -3), textcoords="offset points")
    for q in (2, 10, 50):
        t = next(x["threshold"] for x in c["choices"] if x["run"] == "B_india_full" and x["ratio"] == q)
        j, run = c["thresholds"].index(t), c["runs"]["B_india_full"]
        at = (run["false_alarms"][j] / c["photos"] * 100, run["found"][j] / c["boxes"] * 100)
        ax.plot(*at, "o", color=ORANGE, ms=8, zorder=5)
        ax.annotate(f"{q} to 1: threshold {t:.2f}", at, xytext=(8, at[1] + 22), textcoords="data", fontsize=9,
                    arrowprops={"arrowstyle": "-", "color": MUTED, "lw": 0.8})
    ax.set(xlim=(0, 300), ylim=(0, 80), xlabel="False alarms per 100 photos", ylabel="Damage found, %",
           title="Moving the threshold")
    ax.legend(loc="lower right", fontsize=9)
    bx.axhline(0, color=MUTED, lw=1)
    bx.set(xticks=range(len(c["ratios"])), xticklabels=[f"{q} to 1" for q in c["ratios"]], xlim=(-0.3, 5.7),
           xlabel="Cost of a miss to a false alarm", ylabel="Cost saved against flagging nothing, %",
           title="Value on photos not used to pick the threshold")
    finish(fig, "4_threshold", "The detector pays off when a miss costs clearly more than a false alarm")


def prevalence() -> None:
    p = load("prevalence")
    fig, (ax, bx) = plt.subplots(1, 2, figsize=(11, 4.3))
    for x, r in enumerate(p["overall"]):
        ax.plot([x, x], [100 * v for v in r["raw_ci"]], color=BLUE, lw=2)
        ax.plot(x, 100 * r["raw"], "o", color=BLUE, ms=9)
        ax.annotate(f"{r['raw']:.0%}", (x, 100 * r["raw"]), xytext=(9, -4), textcoords="offset points")
    r = p["overall"][0]
    ax.axhspan(*[100 * v for v in r["human_ci"]], color=ORANGE, alpha=0.12, lw=0)
    ax.axhline(100 * r["human"], color=ORANGE, lw=2)
    ax.text(3.4, 100 * r["human"] + 0.8, "People", color="#b3470f", ha="right")
    ax.set(xticks=range(4), xticklabels=[f"{v['labels']:,}" for v in p["overall"]], ylim=(0, 55), xlim=(-0.4, 3.5),
           xlabel="Labels used in training", ylabel="Photos with damage, %", title="Share counted by the detector as it is")
    rows = [h for h in p["halves"] if h["labels"] == 5100]
    for key, colour, name, shift in (("raw", BLUE, "Detector as it is", -0.26), ("corrected", INK, "Detector, corrected", 0),
                                     ("counted", ORANGE, "Count from the labelled half", 0.26)):
        heights = [100 * h[f"error_{key}"] for h in rows]
        bx.bar(np.arange(4) + shift, heights, 0.24, color=colour, label=name)
        for x, h in enumerate(heights):
            bx.text(x + shift, h + 0.4, f"{h:.0f}", ha="center", fontsize=9)
    bx.set(xticks=range(4), xticklabels=[f"{h['true']:.0%}" + ("\n(as it is)" if h["target"] is None else "") for h in rows],
           xlabel="True share in the other half", ylabel="Average miss, percentage points", title="Error on the other half, 5,100 labels")
    bx.legend(fontsize=9)
    bx.grid(axis="x", visible=False)
    finish(fig, "5_prevalence", "The raw share is close only while misses and false flags cancel; correction helps once the share moves")


def draw_all() -> None:
    for draw in (label_curve, budgets, damage_types, trade_off, prevalence):
        draw()


if __name__ == "__main__":
    draw_all()
