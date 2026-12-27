"""python -m pytest -q test_lab.py"""
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import build_lab  # noqa: E402

DATA = build_lab.existing()
JS, CSS = ((HERE / f).read_text("utf-8") for f in ("lab.js", "lab.css"))
DECISION, CURVE, PREVALENCE = (build_lab.load(n) for n in ("decision", "curve", "prevalence"))


@pytest.fixture(scope="module")
def page() -> dict:
    """Everything the page works out by itself, from its own code run in node."""
    code = """globalThis.window = globalThis; const fs = require('fs');
      for (const f of ['lab_data.js', 'lab.js']) (0, eval)(fs.readFileSync(process.argv[1] + '/' + f, 'utf8'));
      const m = Lab.model, S = LAB_DATA.share, out = { globals: Object.keys(globalThis).filter((k) => /lab/i.test(k)) };
      out.empties = m.empties.map((c) => ({ ...c, ...m.fair(c.labels, c.steps) }));
      out.tally = [2, 10, 50].map((q) => LAB_DATA.bench.missed.map((_, c) => m.tally(c, q)));
      out.cheapest = [2, 10, 50].map((q) => m.cheapest(q));
      out.share = S.detectors.map((d) => ({ labels: d.labels, better: m.rawBetter(d, false),
        at: [10, 20, 40, 60].map((p) => ({ ...m.summary(m.trials(d, p, false)), range: m.range(d, p, false), thousand: m.thousand(d, p) })) }));
      out.abroad = m.summary(m.trials(S.detectors[0], 40, true));
      console.log(JSON.stringify(out));"""
    run = subprocess.run(["node", "-e", code, HERE.as_posix()], capture_output=True, text=True, check=True)
    return json.loads(run.stdout)


def test_data_is_current():
    assert build_lab.OUT.read_text("utf-8") == build_lab.render()


def test_runs_are_the_saved_ones():
    saved = {c["run"]: c for c in CURVE["configs"]}
    runs = DATA["knobs"]["runs"]
    assert len(runs) == len(saved) == 12
    for r in runs:
        c = saved[r["run"]]
        assert r["score"] == pytest.approx(c["map50_3"], rel=1e-5) and r["labels"] == c["labels"]
        assert r["steps"] == (c["steps"] if c["labels"] else 0)
    local = [c for c in saved.values() if c["labels"]]
    assert {c["labels"] for c in local} == {50, 200, 1000, 5100} and {c["steps"] for c in local} == {69, 104, 207, 622}
    assert len({(c["batch"], c["lr"]) for c in local}) == 1  # only the two knobs differ
    logs = np.log([[c["labels"], c["steps"]] for c in local]).T
    assert DATA["knobs"]["together"] == pytest.approx(np.corrcoef(logs)[0, 1], rel=1e-5)
    assert re.search(r"LABELS = \[50, 200, 1000, 5100\], STEPS = \[69, 104, 207, 622\]", JS)


def test_empty_cells_have_no_score(page):
    measured = {(r["labels"], r["steps"]) for r in DATA["knobs"]["runs"]}
    assert len(page["empties"]) == 11 and len(measured) == 6
    for c in page["empties"]:
        assert (c["labels"], c["steps"]) not in measured and "score" not in c
        assert all((x, c["steps"]) in measured for x in c["sameSteps"]) and all((c["labels"], x) in measured for x in c["sameLabels"])
    first = {(c["labels"], c["steps"]): c for c in page["empties"]}
    assert first[200, 622]["sameSteps"] == [5100] and first[200, 622]["sameLabels"] == [104, 207]
    assert first[5100, 207]["sameSteps"] == [200, 1000]


def test_pairs_as_described():
    runs = {r["run"]: r for r in DATA["knobs"]["runs"]}
    steps, labels, both = DATA["knobs"]["pairs"]
    at = lambda p: [(runs[p[k]]["labels"], runs[p[k]]["steps"]) for k in "ab"]  # noqa: E731
    assert (at(steps), at(labels), at(both)) == ([(200, 104), (200, 207)], [(200, 207), (1000, 207)], [(200, 104), (1000, 207)])
    assert f"{labels['delta']:+.3f}" == "+0.001" and [f"{x:.3f}" for x in labels["ci_total"]] == ["-0.043", "0.046"]
    for mine, saved in zip((steps, labels, both), CURVE["confound"], strict=True):
        assert mine["delta"] == pytest.approx(saved["delta"], rel=1e-5) and mine["ci_total"] == pytest.approx(saved["ci_total"], rel=1e-5)
        assert mine["ci_total"][0] < 0 < mine["ci_total"][1]
    assert abs(both["delta"] - steps["delta"]) < 0.002 and steps["delta"] > labels["delta"]


def test_bench_counts_equal_the_saved_ones(page):
    part = DECISION["scopes"]["all"]
    missed, alarms = part["point_missed"][-1], part["point_false_alarms"][-1]
    assert DECISION["labels"][-1] == DATA["bench"]["labels"] == 5100 and DATA["bench"]["photos"] == 1200
    for q, rows in zip((2, 10, 50), page["tally"], strict=True):
        assert len(rows) == len(missed) == 22
        for t, m, a in zip(rows, missed, alarms, strict=True):
            assert abs(t["missed"] - m) <= 0.5 and abs(t["alarms"] - a) <= 0.5
            assert t["found"] + t["missed"] == t["marked"] == round(part["boxes"])
            assert t["cost"] == pytest.approx(q * m + a)


def test_cheapest_points(page):
    for q, c in zip((2, 10, 50), page["cheapest"], strict=True):
        aim = DATA["bench"]["aims"][str(q)]
        assert DATA["bench"]["thresholds"][c] == aim["threshold"]
        row = next(r for r in DECISION["table"] if r["ratio"] == q and r["labels"] == 5100)
        assert (row["threshold"], row["threshold_range"]) == (aim["threshold"], aim["range"])
    assert DATA["bench"]["aims"]["10"] == {"threshold": 0.34, "range": [0.3, 0.38]}
    assert DECISION["default"]["miss"] == 10 and DECISION["default"]["alarm"] == 1


def test_trials_give_back_every_saved_average(page):
    """The 200 splits, recomputed by the page, for four detectors at four shares."""
    saved = {(r["labels"], r["target"]): r for r in PREVALENCE["halves"]}
    for det in page["share"]:
        for target, at in zip((0.1, 0.2, None, 0.6), det["at"], strict=True):
            r = saved[det["labels"], target]
            assert [at[k] for k in ("truth", "raw", "corrected", "errorRaw", "errorCorrected")] == pytest.approx(
                [r[k] for k in ("true", "raw", "corrected", "error_raw", "error_corrected")], abs=1e-12)
            assert at["range"][1] - at["range"][0] == pytest.approx(r["width"], abs=2e-4)


def test_claims_about_the_share(page):
    five = page["share"][-1]
    now = five["at"][2]
    assert (round(100 * now["errorRaw"], 1), round(100 * now["errorCorrected"], 1)) == (2.3, 4.8)
    assert five["better"] == [25, 45]  # raw is better only around the real share
    assert all(at["errorCorrected"] < at["errorRaw"] for i, at in enumerate(five["at"]) if i != 2)
    t = now["thousand"]
    assert abs(t["missed"] - t["wrong"]) <= 30 and t["missed"] + t["found"] + t["wrong"] + t["fine"] == 1000
    overall = next(r for r in PREVALENCE["overall"] if r["labels"] == 5100)
    assert t["flagged"] / 1000 == pytest.approx(overall["raw"], abs=0.0015)
    abroad = DATA["share"]["abroad"]
    assert abroad["india_corrected"] == 0 and round(abroad["india_human"], 2) == 0.4 and page["abroad"]["corrected"] < 0.005


def test_self_contained_and_small():
    files = ["lab.js", "lab.css", "lab_data.js", "build_lab.py", "test_lab.py", "lab_dev.html"]
    assert sum((HERE / f).stat().st_size for f in files if f != "lab_dev.html" or (HERE / f).exists()) < 500_000  # the test page is left out of the public copy
    shipped = JS + CSS + build_lab.OUT.read_text("utf-8")
    assert not re.search(r"[A-Za-z]:[\\/](?!/)|file://|/Users/|fetch\(|\bimport\b|@import|url\(|<img|\.(?:jpe?g|png)", shipped)
    assert re.findall(r"https?://[^'\"]+", shipped) == ["http://www.w3.org/2000/svg"]
    assert "justif" not in JS.lower() and "assumptions" in JS and "exploratory" in JS


def test_css_stays_under_lab():
    flat = re.sub(r"/\*.*?\*/", "", CSS, flags=re.S)
    flat = re.sub(r"@media[^{]+\{", "", flat)
    for selector in re.findall(r"([^{}]+)\{", flat):
        assert all(part.strip().startswith(".lab") for part in selector.split(",")), selector


def test_only_two_globals(page):
    assert sorted(page["globals"]) == ["LAB_DATA", "Lab"]
