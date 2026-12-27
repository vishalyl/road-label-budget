"""Fill README and MEMO from results/*.json, so no number is typed by hand.

{{curve/levels/labels=50/mean|.3f}} reads results/curve.json; {{table|steps}} inserts a table built below.
"""
import re
from typing import Any

from rslabels.data import HERE, NAMES, load

FIELD = re.compile(r"\{\{([^|}]+)\|([^}]+)\}\}")
DOCS = ("README.md", "MEMO.md")


def lookup(path: str) -> Any:
    first, *parts = path.strip().split("/")
    value = load(first)
    for part in parts:
        if isinstance(value, list) and "=" in part:
            wanted = [c.split("=", 1) for c in part.split("&")]
            hits = [v for v in value if all(str(v[k]) == w for k, w in wanted)]
            if len(hits) != 1:
                raise KeyError(f"{path}: {len(hits)} rows match {part}")
            value = hits[0]
        else:
            value = value[int(part)] if isinstance(value, list) else value[part]
    return value


def show(value: Any, spec: str) -> str:
    """`ci.3f` prints a pair; `pct`/`cipct` percentages; `pts` percentage points; `p` a p-value."""
    if spec.startswith("ci"):
        return " to ".join(show(v, spec[2:]) for v in value)
    if spec in ("pct", "pct1", "pts"):
        return f"{value * 100:.{0 if spec == 'pct' else 1}f}" + ("" if spec == "pts" else "%")
    if spec == "p":
        return "0.001 or less" if value <= 0.001 else f"{value:.3f}"
    return format(value, spec)


def md(head: list[str], rows: list[list[str]]) -> str:
    lines = [head, ["---"] * len(head), *rows]
    return "\n".join("| " + " | ".join(r) + " |" for r in lines)


def levels() -> str:
    c = load("curve")
    steps = {r["labels"]: r["steps"] for r in c["configs"] if not r["run"].startswith("D")}
    return md(["Labelled photos", "Training steps", "Runs", "Score (mAP50)", "95%, test photos only", "95%, with training luck"],
              [[f"{v['labels']:,}", f"{steps[v['labels']]:,}" + (" (abroad)" if not v["labels"] else ""), str(len(v["seeds"])),
                show(v["mean"], ".3f"), show(v["ci_images"], "ci.3f"), show(v["ci_total"], "ci.3f")] for v in c["levels"]])


def gains() -> str:
    c = load("curve")
    def money(cost: dict) -> str:
        worst = "no limit" if cost["worst"] is None else f"{cost['worst']:,.1f}"
        return f"{cost['usd_per_point']:,.1f} ({cost['best']:,.1f} to {worst})"
    return md(["From", "To", "Gain per 100 photos (95%)", *(f"${p:.2f} a photo" for p in c["prices"])],
              [[f"{s['from']:,}", f"{s['to']:,}", f"{s['delta']:.4f} ({show(s['ci_total'], 'ci.4f')})", *map(money, s["cost"])]
               for s in c["steps"]])


def types() -> str:
    k = load("classes")
    return md(["Damage", "Step", "Gain in AP50 (95%)", "p, Holm"],
              [[NAMES[r["code"]], f"{r['from']:,} to {r['to']:,}", f"{r['delta']:.3f} ({show(r['ci_total'], 'ci.3f')})",
                show(r["p_holm"], "p")] for r in k["primary"] + k["secondary"]])


def budgets() -> str:
    d, rows = load("decision"), []
    names = [f"{n:,}" for n in d["labels"]] + ["**200, longer**"]
    for r in sorted(d["table"], key=lambda r: r["photos"]):
        i, six = d["labels"].index(r["labels"]), r["with_control"]
        gain = f"{r['saving'][i]:,.0f} ({show(r['saving_ci'][i], 'ci,.0f')})" if i else "0"
        rows.append([f"{r['photos']:,}", f"{r['ratio']} to 1", f"${r['price']:.2f}", f"{names[i]} ({int(100 * r['wins'][i])}%)", gain,
                     f"{names[six['best']]} ({int(100 * six['wins'][six['best']])}%{'' if six['clear'] else ', not clear'})",
                     f"{six['budget_minus_control'][4]:,.0f} ({show(six['budget_minus_control_ci'][4], 'ci,.0f')})"])
    return md(["Photos surveyed", "Miss to false alarm", "Price a label", "Cheapest of five (wins)", "Saving against 0 labels, $ (95%)",
               "Cheapest of six (wins)", "5,100 cheaper than 200 longer by, $ (95%)"], rows)


def look_alikes() -> str:
    return md(["Similarity", "Pairs", "Agree (95%)", "Kappa (95%)"],
              [[r["band"], f"{r['pairs']:,}", f"{show(r['agreement'], 'pct')} ({show(r['agreement_ci'], 'cipct')})",
                f"{r['kappa']:.2f} ({show(r['kappa_ci'], 'ci.2f')})"] for r in load("quality")["label_consistency"]])


def halves() -> str:
    rows = [h for h in load("prevalence")["halves"] if h["labels"] in (0, 5100)]
    return md(["Labels", "True share", "Error, raw", "Error, corrected", "Error, counting the labelled half", "Corrected 95% range holds"],
              [[f"{h['labels']:,}", show(h["true"], "pct") + (" (as it is)" if h["target"] is None else ""),
                *(show(h[f"error_{k}"], "pts") for k in ("raw", "corrected", "counted")), show(h["coverage"], "pct")] for h in rows])


TABLES = {f.__name__: f for f in (levels, gains, types, budgets, halves, look_alikes)}


def render(name: str) -> str:
    text = (HERE / "templates" / name).read_text("utf-8")
    return FIELD.sub(lambda m: TABLES[m[2]]() if m[1] == "table" else show(lookup(m[1]), m[2]), text)


def render_all() -> None:
    for name in DOCS:
        (HERE / name).write_text(render(name), "utf-8", newline="\n")
