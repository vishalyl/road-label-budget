"""Costs, budget choice and prevalence correction against hand-worked cases."""
import numpy as np
import pytest
from rslabels import costs, decision, prevalence
from rslabels import data as d


def test_cost_by_hand():
    c = costs.cost(np.array([[2.0, 0.0]]), np.array([[5.0, 0.0]]), np.array([3.0]), 10)
    assert c.tolist() == [[15.0, 30.0]]


def test_cross_fit_pays_on_the_other_half():
    paid, pick = costs.cross_fit(np.array([[[1.0, 9.0]], [[7.0, 2.0]]]))
    assert pick.ravel().tolist() == [0, 1]
    assert paid.tolist() == [7.0 + 9.0]


def test_halves_never_share_a_group():
    w = costs.split_weights(11, 30, 1)
    assert not ((w[0] > 0) & (w[1] > 0)).any()
    assert (w.sum(-1) == np.array([[5], [6]])).all()
    p = costs.plain_halves(11, 30, 1)
    assert (p.sum(0) == 1).all()


def test_pack_round_trip_and_overflow():
    x = np.array([[0, 7.4], [65535, 3]])
    assert decision.unpack(decision.pack(x), (2, 2)).tolist() == [[0, 7], [65535, 3]]
    with pytest.raises(ValueError):
        decision.pack(np.array([70000]))


def test_budget_extremes():
    assert decision.recommend(1000, 1, 1, 10)["labels"] == 0
    r = decision.recommend(0, 50, 1, 1_000_000)
    assert r["labels"] == 5100 and sum(r["wins"]) == pytest.approx(1)


def test_same_ratio_and_scale_give_the_same_choice():
    a, b = decision.recommend(0.5, 10, 1, 10_000), decision.recommend(1, 20, 2, 10_000)
    assert (a["labels"], a["threshold"], a["wins"]) == (b["labels"], b["threshold"], b["wins"])
    assert b["cost"] == pytest.approx([2 * x for x in a["cost"]])


def test_saved_table_equals_a_fresh_calculation():
    for r in d.load("decision")["table"]:
        assert decision.recommend(r["price"], r["ratio"], 1, r["photos"])["cost"] == pytest.approx(r["cost"])


def test_point_tables_agree_with_the_cost_results():
    c, q = d.load("costs"), d.load("decision")["scopes"]["all"]
    j = c["thresholds"].index(0.34)
    k = d.load("decision")["thresholds"].index(0.34)
    run = c["runs"]["B_india_full"]
    assert q["point_missed"][4][k] == pytest.approx((c["boxes"] - run["found"][j]) / 1.2, abs=0.01)
    assert q["point_false_alarms"][4][k] == pytest.approx(run["false_alarms"][j] / 1.2, abs=0.01)


def test_rogan_gladen_by_hand():
    # 30% true, sensitivity 0.8, specificity 0.9: raw = 0.24 + 0.07
    assert prevalence.rogan_gladen(0.31, 0.8, 0.9) == pytest.approx(0.3)
    assert prevalence.rogan_gladen(0.05, 0.8, 0.9) == 0
    assert np.isnan(prevalence.rogan_gladen(0.3, 0.5, 0.5))


def test_cells_and_rates_by_hand():
    truth, flag = np.array([1, 1, 0, 0, 0.0]), np.array([1, 0, 0, 0, 1.0])
    c = prevalence.cells(truth, flag, np.array([0, 0, 1, 1, 2]))
    assert prevalence.rates(c.sum(0)) == pytest.approx((0.5, 2 / 3, 0.4))
    assert prevalence.shifted_raw(c.sum(0), None)[0] == pytest.approx(0.4)
    assert prevalence.shifted_raw(c.sum(0), 0.0)[0] == pytest.approx(1 / 3)
