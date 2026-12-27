"""Every number in README and MEMO comes from results/, and claims made in words hold there."""
import pytest
from rslabels import data as d
from rslabels import render


@pytest.mark.parametrize("name", render.DOCS)
def test_document_equals_template_filled_from_results(name):
    text = (d.HERE / name).read_text("utf-8")
    assert text == render.render(name) and "{{" not in text


def test_show_formats():
    assert render.show([0.051, 0.249], "cipct") == "5% to 25%"
    assert render.show(-0.1664, "pts") == "-16.6"
    assert render.show(0.0004, "p") == "0.001 or less"


def test_curve_claims():
    c = d.load("curve")
    assert all(r["ci_total"][0] < 0 < r["ci_total"][1] for r in c["confound"])
    assert c["confound"][0]["ci_images"][0] > 0
    assert [s["ci_total"][0] > 0 for s in c["steps"]] == [True, False, True, True]
    assert min(c["fits"], key=lambda k: c["fits"][k]["rmse"]) == "power"
    assert max(c["grid"]) == 5100


def test_damage_type_claims():
    k = d.load("classes")
    assert all(r["p_holm"] < 0.05 for r in k["primary"])
    assert sum(r["p_holm"] >= 0.05 for r in k["secondary"]) == 5


def test_cost_claims():
    rows = {(r["run"], r["ratio"]): r for r in d.load("costs")["choices"]}
    low, high = rows["A_foreign", 1]["saving_ci"]
    assert low < 0 < high
    c = d.load("costs")
    j = c["thresholds"].index(rows["B_india_full", 10]["threshold"])
    assert c["runs"]["B_india_full"]["found"][j] / c["boxes"] < 0.5


def test_budget_claims():
    t = {(r["price"], r["ratio"], r["photos"]): r for r in d.load("decision")["table"]}
    big = [r for (_, q, n), r in t.items() if n >= 10_000 and q >= 10]
    assert all(r["labels"] == 5100 and r["saving_ci"][4][0] > 0 for r in big)
    small, large = t[0.5, 10, 1000]["with_control"], t[0.5, 10, 10_000]["with_control"]
    assert small["best"] == 5 and small["clear"]
    assert t[0.5, 10, 10_000]["labels"] == 5100 and large["best"] == 4 and not large["clear"]
    low, high = large["budget_minus_control_ci"][4]
    assert low < 0 < high


def test_control_is_the_best_200_label_seed_and_the_contrasts_match():
    q = d.load("decision")
    rows = {r["run"]: r for r in d.load("curve")["configs"]}
    assert (rows[d.CONTROL]["labels"], rows[d.CONTROL]["steps"]) == (q["control"]["labels"], q["control"]["steps"]) == (200, 207)
    assert max(d.CURVE[200], key=lambda r: rows[r]["map50_3"]) == "C_n200_s0"
    row = next(r for r in q["table"] if (r["price"], r["ratio"], r["photos"]) == (0.5, 10, 10_000))["with_control"]
    big = next(c for c in q["contrasts"] if c["photos"] == 10_000 and c["a"] == "5100")
    assert big["saving"] == row["budget_minus_control"][4] and big["ci"] == row["budget_minus_control_ci"][4]
    assert next(c for c in q["contrasts"] if c["photos"] == 1000 and c["b"] == "1000")["ci"][0] > 0


def test_plan_rule_depends_on_the_interval():
    steps, labels = d.load("curve")["confound"][:2]
    assert steps["ci_images"][0] > 0 and labels["ci_images"][0] < 0 < labels["ci_images"][1]
    assert steps["ci_total"][0] < 0


def test_prevalence_claims():
    p = d.load("prevalence")
    rows = {h["target"]: h for h in p["halves"] if h["labels"] == 5100}
    assert rows[None]["error_corrected"] > rows[None]["error_raw"]
    assert rows[None]["error_corrected"] > rows[None]["error_counted"]
    assert all(rows[s]["error_corrected"] < rows[s]["error_raw"] for s in (0.1, 0.2, 0.6))
    assert p["overall"][0]["bias_ci"][1] < 0 < p["overall"][3]["bias_ci"][1]
