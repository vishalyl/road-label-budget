"""RoadSense page: reads only roadsense/results/*.json."""
import sys
from pathlib import Path

import altair as alt
import numpy as np
import pandas as pd
import streamlit as st

ROOT = Path(__file__).resolve().parents[2] / "roadsense"
if str(ROOT / "src") not in sys.path:
    sys.path.insert(0, str(ROOT / "src"))
from rslabels.data import CURVE, NAMES, load  # noqa: E402
from rslabels.decision import recommend  # noqa: E402

BLUE, ORANGE, INK = "#257de0", "#f47230", "#444444"


def rule(value: float = 0.0) -> alt.Chart:
    return alt.Chart(pd.DataFrame({"y": [value]})).mark_rule(strokeDash=[4, 4], color="#666666").encode(y="y:Q")


st.set_page_config(page_title="RoadSense", layout="wide")
st.title("How many local photo labels are worth paying for?")
st.write("A road damage detector trained abroad is brought to India. Enter your own costs to see which tested label budget "
         "and which alarm threshold cost least. **All prices are assumptions.**")

a, b, c, e = st.columns(4)
price = a.number_input("Price of one labelled photo, $", 0.01, 20.0, 0.50, 0.05)
miss = b.number_input("Cost of one missed damage, $", 0.5, 1000.0, 10.0, 1.0)
alarm = c.number_input("Cost of one false alarm, $", 0.1, 100.0, 1.0, 0.5)
photos = e.select_slider("Photos the detector will survey", [500, 1_000, 2_000, 5_000, 10_000, 20_000, 50_000, 100_000], 10_000,
                         format_func=lambda v: f"{v:,}")
scope = st.radio("Damage that counts", ["all", "pothole"], horizontal=True,
                 format_func={"all": "Cracks, alligator cracking and potholes", "pothole": "Potholes only"}.get)
r = recommend(price, miss, alarm, photos, scope)
labels, six = list(CURVE), r["with_control"]
i, longer = labels.index(r["labels"]), six["best"] == 5
shown = {"threshold": six["threshold"], "range": six["threshold_range"], "saving": six["saving"], "ci": six["saving_ci"]} if longer else {
    "threshold": r["threshold"], "range": r["threshold_range"], "saving": r["saving"][i], "ci": r["saving_ci"][i]}
name = lambda t: "flag nothing" if t is None else f"{t:.2f}"  # noqa: E731
x, y, z = st.columns(3)
x.metric("Cheapest of six options, labels", "200, trained longer" if longer else f"{r['labels']:,}")
x.caption(f"Cheapest in {int(100 * six['wins'][six['best']])}% of 200 resamples. " + ("" if six["clear"] else "**Not clear:** another budget may be as good."))
y.metric("Alarm threshold", name(shown["threshold"]))
y.caption(f"Middle 80% of resamples: {name(shown['range'][0])} to {name(shown['range'][1])}")
z.metric("Saving against buying no labels, $", f"{shown['saving']:,.0f}")
z.caption(f"95% interval {shown['ci'][0]:,.0f} to {shown['ci'][1]:,.0f}")
gap, (low, high) = six["budget_minus_control"][4], six["budget_minus_control_ci"][4]
st.info(f"Of the five label budgets, {r['labels']:,} was cheapest. The 5,100-label package (with its longer training, one run) costs "
        f"\\${abs(gap):,.0f} {'less' if gap >= 0 else 'more'} than 200 labels trained longer; 95% interval of its advantage: "
        f"{low:,.0f} to {high:,.0f} dollars" + (", so **not clear**." if low < 0 < high else "."))
if not 1 <= miss / alarm <= 100:
    st.warning("Training luck was measured for cost ratios from 1 to 100. Outside that, the ranges are rough.")

frame = pd.DataFrame({"Labels": [f"{n:,}" for n in labels] + ["200, trained longer"], "Saving": [*r["saving"], six["saving"]],
                      "low": [v[0] for v in [*r["saving_ci"], six["saving_ci"]]], "high": [v[1] for v in [*r["saving_ci"], six["saving_ci"]]],
                      "Best": [k == six["best"] for k in range(6)]})
base = alt.Chart(frame).encode(x=alt.X("Labels:N", sort=None, title="Labelled photos bought", axis=alt.Axis(labelAngle=0)))
st.altair_chart(rule() + base.mark_rule(strokeWidth=2, color=INK).encode(
    y=alt.Y("low:Q", title="Saving against 0 labels, $"), y2="high:Q")
    + base.mark_circle(size=140, opacity=1).encode(y="Saving:Q", color=alt.condition("datum.Best", alt.value(ORANGE), alt.value(BLUE)),
                                                   tooltip=["Labels", alt.Tooltip("Saving:Q", format=",.0f")]), width="stretch")
st.caption("Exploratory: this cost model was added after the analysis plan. \"200, trained longer\" is one run, on the best of the three 200-label seeds, "
           "with 207 training steps instead of 104. It may be flattered.")
st.warning("The models with more labels also trained longer. We cannot tell which of the two did the work, and nothing above 5,100 labels was tested.")

curve = load("curve")
left, right = st.columns(2)
left.subheader("Detection score by label budget")
points = pd.DataFrame([{"Labels": v["labels"], "Score": v["mean"], "low": v["ci_total"][0], "high": v["ci_total"][1]} for v in curve["levels"]])
line = pd.DataFrame({"Labels": curve["grid"], **{k: curve["fits"]["power"][k] for k in ("line", "low", "high")}})
scale = alt.Scale(type="symlog", constant=50)
axis = alt.X("Labels:Q", scale=scale, title="Labelled photos (stretched scale)", axis=alt.Axis(values=labels, format=",d"))
left.altair_chart(alt.Chart(line).mark_area(opacity=0.15, color=BLUE).encode(x=axis, y=alt.Y("low:Q", title="Score, 0 to 1"), y2="high:Q")
                  + alt.Chart(line).mark_line(color=BLUE).encode(x=axis, y="line:Q")
                  + alt.Chart(points).mark_rule(color=INK).encode(x=axis, y="low:Q", y2="high:Q")
                  + alt.Chart(points).mark_circle(size=90, color=ORANGE, opacity=1).encode(
                      x=axis, y="Score:Q", tooltip=["Labels", alt.Tooltip("Score:Q", format=".3f")]), width="stretch")
left.caption("95% intervals cover other test photos and other training runs. One run at 5,100 labels, two at 1,000, three at 200 and 50.")

right.subheader("Misses and false alarms by threshold")
costs = load("costs")
budget = right.selectbox("Label budget", labels, index=4, format_func=lambda n: f"{n:,}")
threshold = right.slider("Alarm threshold", 0.10, 0.90, 0.34, 0.02)
j = int(np.argmin([abs((t or 9) - threshold) for t in costs["thresholds"]]))
found = np.mean([costs["runs"][q]["found"][j] for q in CURVE[budget]])
wrong = np.mean([costs["runs"][q]["false_alarms"][j] for q in CURVE[budget]])
p, q = right.columns(2)
p.metric("Damage found", f"{found / costs['boxes']:.0%}")
q.metric("False alarms per 100 photos", f"{100 * wrong / costs['photos']:.0f}")
right.caption("A lower threshold finds more damage and raises more false alarms. All three main damage types.")

one, two = st.columns(2)
one.subheader("Which damage types gained?")
one.caption("From more labels plus the longer training that went with them.")
step = one.selectbox("Labels", [(0, 5100), (0, 200), (200, 1000), (1000, 5100)], format_func=lambda s: f"{s[0]:,} to {s[1]:,}")
rows = [v for v in load("classes")["primary"] + load("classes")["secondary"] if (v["from"], v["to"]) == step]
one.dataframe(pd.DataFrame([{"Damage": NAMES[v["code"]], "Gain in AP50": f"{v['delta']:.3f}",
                             "95% interval": f"{v['ci_total'][0]:.3f} to {v['ci_total'][1]:.3f}",
                             "Clear after correction": "yes" if v["p_holm"] < 0.05 else "no"} for v in rows]), hide_index=True, width="stretch")
two.subheader("What share of photos shows damage?")
shares = load("prevalence")
part = {v["labels"]: v for v in shares["overall"]}
model = two.selectbox("Detector trained with", list(part), index=0, format_func=lambda n: f"{n:,} local labels")
two.write(f"People: **{part[model]['human']:.0%}**. Detector as it is: **{part[model]['raw']:.0%}** "
          f"(95% interval of the gap: {100 * part[model]['bias_ci'][0]:.0f} to {100 * part[model]['bias_ci'][1]:.0f} points).")
two.dataframe(pd.DataFrame([{"True share": f"{h['true']:.0%}", "Error as it is": f"{100 * h['error_raw']:.1f}",
                             "Error, corrected": f"{100 * h['error_corrected']:.1f}", "Error, counting a labelled half": f"{100 * h['error_counted']:.1f}"}
                            for h in shares["halves"] if h["labels"] == model]), hide_index=True, width="stretch")
two.caption("Average error in percentage points on photos not used for the correction. Shares other than 40% are made by reweighting.")
st.caption("Data: RDD2022, India, 1,200 test photos that had been scored before this analysis.")
