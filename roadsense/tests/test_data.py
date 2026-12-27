"""Checks on the source data and on results that must hold."""
import pytest
from rslabels import data as d


def test_published_scores_are_reproduced():
    g = d.load("gate")
    assert g["passed"] and g["worst_gap"] < 1e-6 and len(g["runs"]) == len(d.RUNS) == 12


def test_runs_used_the_stated_labels_and_settings():
    rows = {r["run"]: r for r in d.load("curve")["configs"]}
    for labels, runs in d.CURVE.items():
        assert all(rows[r]["labels"] == labels for r in runs)
    tuned = [r for name, r in rows.items() if name != "A_foreign"]
    assert len({(r["lr"], r["batch"]) for r in tuned}) == 1
    assert rows["A_foreign"]["lr"] == pytest.approx(2 * tuned[0]["lr"])
    assert [rows[r]["steps"] for r in ("C_n50_s0", "C_n200_s0", "C_n1000_s0", "B_india_full")] == [69, 104, 207, 622]


def test_no_look_alikes_between_training_and_test():
    pairs = [r for r in d.load("quality")["near_copies"] if {r["split_a"], r["split_b"]} in ({"train", "test"}, {"val", "test"})]
    assert pairs and all(r["pairs_060_plus"] == r["pairs_050_to_060"] == 0 for r in pairs)


needs_source = pytest.mark.skipif(not d.DATA.exists(), reason="RoadSense data not on this computer")


@needs_source
def test_test_photos_are_unique_and_all_annotated():
    ids = d.test_ids()
    assert len(ids) == len(set(ids)) == 1200
    con = d.connect()
    n = con.execute("SELECT count(*) FROM images WHERE split = 'test' AND has_annotation").fetchone()[0]
    assert n == 1200


@needs_source
def test_sql_box_counts_match_the_scoring_code():
    truth = d.truth(d.test_ids())
    rows = {r["code"]: r["boxes"] for r in d.query(d.connect(), "class_balance") if r["split"] == "test"}
    for i, code in enumerate(d.CLASSES):
        assert rows[code] == sum(int((t.classes == i).sum()) for t in truth)
