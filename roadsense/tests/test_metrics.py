"""Scoring and statistics against hand-worked cases."""
import numpy as np
import pytest
from rslabels import metrics as m
from rslabels.curve import FAMILIES, contrast, fit, p_two_sided, pooled_sd
from rslabels.data import Boxes
from rslabels.quality import kappa


def boxes(xyxy, scores=None):
    x = np.array(xyxy, float).reshape(-1, 4)
    return Boxes(x, np.zeros(len(x), int), np.ones(len(x)) if scores is None else np.array(scores, float))


def test_overlap_by_hand():
    a, b = np.array([[0, 0, 2, 2.0]]), np.array([[1, 0, 3, 2.0], [5, 5, 6, 6]])
    assert m.iou(a, b)[0] == pytest.approx([1 / 3, 0])


def test_second_detection_of_one_box_is_a_false_alarm():
    x = m.match([boxes([0, 0, 10, 10])], [boxes([[0, 0, 10, 10], [0, 0, 10, 9]], [0.9, 0.8])], 0)
    assert x.hit.tolist() == [True, False]
    assert m.counts_at([x], 0.5) == (1, 1, 0)
    assert m.counts_at([x], 0.85) == (1, 0, 0)


def test_average_precision_by_hand():
    # wrong at 0.9, right at 0.8, one of two boxes found: precision 1/2 up to recall 1/2 (51 of 101 points)
    truth = [boxes([[0, 0, 10, 10], [50, 50, 60, 60]])]
    x = m.match(truth, [boxes([[20, 20, 30, 30], [0, 0, 10, 10]], [0.9, 0.8])], 0)
    assert m.average_precision(x) == pytest.approx(51 / 101 / 2)


def test_weight_two_equals_the_photo_twice():
    t, p = [boxes([0, 0, 10, 10]), boxes([0, 0, 5, 5])], [boxes([0, 0, 10, 10], [0.7]), boxes([9, 9, 12, 12], [0.9])]
    weighted = m.average_precision(m.match(t, p, 0), np.array([2.0, 1.0]))
    assert weighted == pytest.approx(m.average_precision(m.match([t[0], *t], [p[0], *p], 0)))


def test_groups_are_drawn_whole():
    w = m.group_weights(np.array([0, 0, 1, 2, 2]), 50, 1)
    assert (w[:, 0] == w[:, 1]).all() and (w[:, 3] == w[:, 4]).all()
    assert (w[:, 0] + w[:, 2] + w[:, 3] == 3).all()


def test_holm_by_hand():
    assert m.holm([0.01, 0.04, 0.03]) == pytest.approx([0.03, 0.06, 0.06])


def test_pooled_seed_sd_by_hand():
    sd, df = pooled_sd([np.array([1.0, 3.0]), np.array([5.0]), np.array([2.0, 2.0, 5.0])])
    assert (sd, df) == (pytest.approx(np.sqrt(8 / 3)), 3)


def test_kappa_by_hand():
    agree, k = kappa(np.array([1, 1, 0, 0]), np.array([1, 0, 0, 0]))
    share = 3 / 8
    chance = share**2 + (1 - share) ** 2
    assert agree == 0.75 and k == pytest.approx((0.75 - chance) / (1 - chance))


@pytest.mark.parametrize("family", list(FAMILIES))
def test_fit_recovers_a_known_curve(family):
    shapes, basis = FAMILIES[family]
    n = np.array([0, 50, 200, 1000, 5100.0])
    y = 0.05 + 0.1 * basis(n, shapes[20])
    line, rss = fit(family, n, y[None], np.ones(5), n)
    assert line[0] == pytest.approx(y) and rss[0] < 1e-12


def test_p_value_and_contrast():
    draws = np.arange(-1, 99) + 0.5  # one draw below zero
    assert p_two_sided(draws) == pytest.approx(2 * 2 / 101)
    assert contrast(1, draws, draws)["ci_total"][0] == pytest.approx(np.percentile(draws, 2.5))
