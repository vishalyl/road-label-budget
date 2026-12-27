"""python -m pytest site/roadsense/test_site.py"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import build_data  # noqa: E402

HTML = (HERE / "index.html").read_text("utf-8")
JS = "".join((HERE / f).read_text("utf-8") for f in ("scene.js", "race.js", "page.js", "page.css"))
DATA = json.loads((HERE / "data.js").read_text("utf-8").removeprefix("window.DATA = ").rstrip(";\n"))
DECISION = build_data.load("decision")
CASES = [(scope, r) for scope, key in (("all", "table"), ("pothole", "pothole_table")) for r in DECISION[key]]


def in_node(cases: list[dict]) -> list[dict]:
    """Runs the page's own cost model without a browser."""
    code = ("globalThis.window = globalThis; const fs = require('fs');"
            "for (const f of ['data.js', 'scene.js', 'page.js']) (0, eval)(fs.readFileSync(process.argv[1] + '/' + f, 'utf8'));"
            "const cases = JSON.parse(fs.readFileSync(0, 'utf8'));"
            "console.log(JSON.stringify(cases.map((c) => RoadModel.recommend(c))));")
    run = subprocess.run(["node", "-e", code, HERE.as_posix()], input=json.dumps(cases), capture_output=True, text=True, check=True)
    return json.loads(run.stdout)


def test_data_is_current_and_small():
    assert (HERE / "data.js").read_text("utf-8") == build_data.render()
    assert (HERE / "data.js").stat().st_size < 400_000


def test_page_model_equals_the_analysis():
    """Every saved row, with the sixth option: same choice, threshold, range, share of wins, cost and interval."""
    pages = in_node([{"price": r["price"], "miss": r["ratio"], "alarm": 1, "photos": r["photos"], "scope": s} for s, r in CASES])
    for (_, r), page in zip(CASES, pages, strict=True):
        six, budgets = r["with_control"], page["budgets"]
        assert (page["best"], page["clear"]) == (six["best"], six["clear"])
        assert [b["wins"] for b in budgets] == pytest.approx(six["wins"], abs=1e-9)
        assert [b["cost"] for b in budgets] == pytest.approx([*r["cost"], six["cost"]], rel=1e-5)
        assert [b["saving"] for b in budgets] == pytest.approx([*r["saving"], six["saving"]], rel=1e-5, abs=0.5)
        for b, ci in zip(budgets, [*r["saving_ci"], six["saving_ci"]], strict=True):
            assert b["ci"] == pytest.approx(ci, rel=2e-3, abs=2)
        assert (budgets[5]["threshold"], budgets[5]["range"]) == (six["threshold"], six["threshold_range"])
        old = next(b for b in budgets if b["labels"] == r["labels"] and not b["longer"])
        assert (old["threshold"], old["range"]) == (r["threshold"], r["threshold_range"])


def test_headline_numbers_come_from_results():
    gap = next(c for c in DECISION["contrasts"] if (c["photos"], c["a"], c["b"]) == (10_000, "5100", "D0"))
    assert DATA["story"]["medium"]["gain"] == pytest.approx(gap["saving"], rel=1e-5)
    assert DATA["story"]["medium"]["gain_ci"] == pytest.approx(gap["ci"], rel=1e-5)
    levels = build_data.load("curve")["levels"]
    assert [x["mean"] for x in DATA["levels"]] == pytest.approx([x["mean"] for x in levels], rel=1e-5)


def test_claims_written_in_words_still_hold():
    s, levels, pairs = DATA["story"], DATA["levels"], DATA["confound"]
    assert s["small"]["longer_win"] > 0.9 and s["small"]["clear"] and not s["medium"]["clear"] and s["medium"]["gain_ci"][0] < 0 < s["medium"]["gain_ci"][1]
    assert s["medium"]["missed_share"] > 0.5
    assert pairs[0]["ci_images"][0] > 0 and pairs[1]["ci_images"][0] < 0 < pairs[1]["ci_images"][1]
    assert "justif" not in HTML.lower()
    means = [x["mean"] for x in levels]
    assert means == sorted(means) and [x["runs"] for x in levels] == [1, 3, 3, 2, 1]
    assert all(p["ci_total"][0] < 0 < p["ci_total"][1] for p in pairs)
    assert pairs[0]["delta"] == pytest.approx(pairs[2]["delta"], abs=0.002) and abs(pairs[1]["delta"]) < 0.002
    kinds = {c["name"]: c for c in DATA["classes"]}
    assert kinds["Alligator cracking"]["ci_total"][0] > kinds["Pothole"]["ci_total"][1]
    assert all(c["p_holm"] < 0.05 and c["ci_total"][0] > 0 for c in kinds.values())
    assert build_data.load("gate")["passed"]
    share = DATA["share"]
    assert [r["true"] for r in share["rows"]] == sorted(r["true"] for r in share["rows"])
    assert all(abs(r["corrected"] - r["true"]) < abs(r["raw"] - r["true"]) for r in share["rows"])
    assert share["own"]["error_corrected"] > share["own"]["error_raw"]
    assert share["abroad"]["india_corrected_ci"][1] < share["abroad"]["india_human"] / 2


def test_every_number_slot_exists_and_page_is_self_contained():
    for path in re.findall(r'data-n="([^"]+)"', HTML):
        value = DATA
        for key in path.split("."):
            value = value[int(key)] if isinstance(value, list) else value[key]
        assert isinstance(value, (int, float)), path
    everything = HTML + JS + (HERE / "data.js").read_text("utf-8")
    assert not re.search(r"[A-Za-z]:[\\/](?!/)|file://|/Users/", everything)
    assert not re.search(r"""(?:src|link[^>]*href)=["']https?:|fetch\(|@import""", everything)
    assert not re.search(r"<img|\.(?:jpe?g|png)", everything)


def test_marks_on_the_road_equal_the_saved_counts():
    """Every option, threshold and damage choice: one mark per marked damage and per false alarm, lit exactly as counted."""
    code = ("globalThis.window = globalThis; const fs = require('fs');"
            "for (const f of ['data.js', 'scene.js']) (0, eval)(fs.readFileSync(process.argv[1] + '/' + f, 'utf8'));"
            "const R = RoadMarks, marks = R.makeMarks(DATA), M = DATA.model, out = [];"
            "for (const scope of ['all', 'pothole']) M.labels.forEach((_, l) => { for (let c = 0; c < M.shape[3]; c++) {"
            "const t = R.tally(DATA, l, c, scope), s = R.statesFor(marks, t), by = {};"
            "marks.forEach((m, i) => { if (s[i] === 2) by[m.group] = (by[m.group] ?? 0) + 1; });"
            "out.push({ scope, l, c, t, n: R.countStates(s), potholes: by.pothole ?? 0 }); } });"
            "const kinds = [0, 0, 0, 0]; marks.forEach((m) => kinds[m.kind]++);"
            "console.log(JSON.stringify({ kinds, out }));")
    run = json.loads(subprocess.run(["node", "-e", code, HERE.as_posix()], capture_output=True, text=True, check=True).stdout)
    marked = {x["code"]: x["boxes"] for x in build_data.load("quality")["class_balance"] if x["split"] == "test"}
    assert run["kinds"][:3] == pytest.approx([marked[k] / 1.2 for k in ("D40", "D00", "D20")], abs=0.51)  # whole marks that add up
    assert sum(run["kinds"][:3]) == round(DECISION["scopes"]["all"]["boxes"])
    assert len(run["out"]) == 2 * 6 * 22
    for row in run["out"]:
        part, pot, i = DECISION["scopes"][row["scope"]], DECISION["scopes"]["pothole"], row["l"]
        def saved(p, name): return (p[name][i] if i < 5 else p["control"][name])[row["c"]]
        half_up = lambda v: int(v + 0.5)  # noqa: E731
        assert row["n"]["missed"] == half_up(saved(part, "point_missed"))
        assert row["n"]["found"] == half_up(part["boxes"]) - half_up(saved(part, "point_missed"))
        assert row["n"]["alarms"] == half_up(saved(part, "point_false_alarms"))
        assert row["potholes"] == half_up(pot["boxes"]) - half_up(saved(pot, "point_missed"))


def test_level_finish_uses_the_saved_runs():
    race, runs = DATA["road"]["race"], {r["run"]: r["map50_3"] for r in build_data.load("gate")["runs"]}
    assert race["start"] == pytest.approx(runs["C_n200_s0"], rel=1e-5) and race["training"] == pytest.approx(runs["D0_selftrain_ctl"], rel=1e-5)
    assert race["labels"] == pytest.approx(runs["C_n1000_s0"], rel=1e-5)
    assert race["labels"] - race["training"] == pytest.approx(DATA["confound"][1]["delta"], abs=1e-6)
    assert (race["start_steps"], DATA["road"]["control_steps"], DATA["road"]["far_steps"]) == (104, 207, 622)
    assert DATA["model"]["labels"][3] == 5 * DATA["model"]["labels"][2] and DATA["model"]["ratios"].count(DATA["story"]["medium"]["ratio"]) == 1


def test_every_view_has_its_button():
    views = re.findall(r'<section class="view" id="view-(\w+)"', HTML)
    nav = HTML[HTML.index("<nav"):HTML.index("</nav>")]
    assert 4 <= len(views) <= 6 and re.findall(r'<a href="#(\w+)"', nav) == views  # same order as the arrow keys
    built = re.findall(r"^    (\w+)\(\) \{", JS[JS.index("const BUILD = {"):], flags=re.M)
    assert built == views
    for v in views:
        assert f'data-more="{v}"' in HTML and f'data-for="{v}"' in HTML and f'id="h-{v}"' in HTML
    assert not re.search(r'href="\.\./(?!assets/)', HTML)  # stands on its own


def test_what_must_stay_visible():
    shown = HTML[:HTML.index("<dialog")] + JS + (HERE / "lab.js").read_text("utf-8")
    road = HTML[HTML.index('id="view-road"'):HTML.index('id="view-buy"')]
    assert "cannot tell them apart" in road and "confound.1.ci_total.0" in road and "confound.1.ci_total.1" in road
    for words in ("Simulated money at assumed prices", "Simulated saving", "simulated cost per 1,000 photos", "No clear winner.", "95% interval", "so I cannot tell"):
        assert words in shown, words


VIEWS = re.findall(r'<section class="view" id="view-(\w+)"', HTML)


def in_browser(code: str) -> dict:
    """Runs a script in a real browser. Skipped where there is none."""
    tools = HERE.parents[2] / "tools"
    if not (tools / "node_modules" / "playwright").exists():
        pytest.skip("no Playwright here")
    env = {**os.environ, "PLAYWRIGHT_BROWSERS_PATH": (tools.parent / ".cache" / "playwright").as_posix()}
    run = subprocess.run(["node", "-e", code, tools.as_posix(), (HERE / "index.html").as_uri(), json.dumps(VIEWS)], capture_output=True, text=True, check=True, env=env)
    return json.loads(run.stdout)


def test_page_cannot_scroll():
    """Every view at every size: no page scroll, nothing outside the window."""
    code = """const { chromium } = require(process.argv[1] + '/node_modules/playwright');
      (async () => { const b = await chromium.launch({ headless: true, channel: 'chromium' }), out = [], errors = [];
        const views = JSON.parse(process.argv[3]);
        for (const [width, height] of [[1440, 900], [1280, 720], [1920, 1080], [390, 844], [390, 700]]) {
          const p = await b.newPage({ viewport: { width, height }, reducedMotion: 'reduce' }); p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
          await p.goto(process.argv[2]);
          for (const v of views) { await p.click('#nav a[href="#' + v + '"]'); await p.waitForTimeout(250);
            out.push(await p.evaluate(([v, w, h]) => { scrollTo(0, 500); const box = document.getElementById('app').getBoundingClientRect(), d = document.documentElement;
              const cut = [...document.querySelectorAll('#view-' + v + ' :is(button, a, input, select, h1, h2, h3, p, canvas, legend, label)')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && !e.closest('.sr') && (r.left < -1 || r.right > w + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1); }).map((e) => e.tagName + ' ' + e.id + ' ' + e.textContent.slice(0, 30));
              const nav = [...document.querySelectorAll('#nav a')].every((a) => { const r = a.getBoundingClientRect(); return r.height >= 44 && r.left >= 0 && r.right <= w + 1 && r.top >= 0 && r.bottom <= h + 1; });
              return { v, w, h, page: d.scrollHeight, wide: d.scrollWidth, y: scrollY, cut, nav, shown: [...document.querySelectorAll('.view')].filter((x) => x.getClientRects().length).map((x) => x.id) }; }, [v, width, height])); }
          await p.close(); }
        await b.close(); console.log(JSON.stringify({ out, errors })); })();"""
    got = in_browser(code)
    assert got["errors"] == [] and len(got["out"]) == 5 * len(VIEWS)
    for s in got["out"]:
        assert (s["page"], s["wide"], s["y"]) == (s["h"], s["w"], 0), s
        assert s["nav"] and s["cut"] == [] and s["shown"] == [f"view-{s['v']}"], s


def test_arrows_text_size_and_the_lead():
    """Arrow keys leave the view alone while a button has the focus; no text drawn on a canvas is under 14 px; the lead shows its interval and "simulated"."""
    code = """const { chromium } = require(process.argv[1] + '/node_modules/playwright');
      (async () => { const b = await chromium.launch({ headless: true, channel: 'chromium' }), out = { small: [], moved: [], links: [], lead: [] };
        for (const [width, height] of [[1440, 900], [390, 700]]) {
          const p = await b.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
          await p.addInitScript(() => { window.small = []; const P = CanvasRenderingContext2D.prototype, draw = P.fillText; P.fillText = function (t, ...a) { if (parseFloat(/([\\d.]+)px/.exec(this.font)[1]) < 14) small.push(t); return draw.call(this, t, ...a); }; });
          await p.goto(process.argv[2]);
          for (const v of JSON.parse(process.argv[3])) { await p.click('#nav a[href="#' + v + '"]'); await p.waitForTimeout(150);
            for (const tab of await p.locator('#view-' + v + ' [role=group] button:visible').all()) { await tab.click(); await p.waitForTimeout(60); }
            await p.focus('#view-' + v + ' button:visible'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft');
            if (await p.evaluate(() => location.hash) !== '#' + v) out.moved.push(v);
            if (v === 'buy') out.lead.push(await p.innerText('.result')); }
          out.small.push(...await p.evaluate(() => small));
          if (width < 760) out.links = await p.evaluate(() => [...document.querySelectorAll('footer a')].map((a) => a.getBoundingClientRect().height));
          await p.close(); }
        const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); await p.goto(process.argv[2]); await p.waitForTimeout(300);
        await p.locator('.stones label').first().click(); await p.waitForTimeout(3300); out.first = await p.locator('.stones input').first().isChecked();
        await b.close(); console.log(JSON.stringify(out)); })();"""
    got = in_browser(code)
    assert got["first"]  # a click on the stone already lit also stops the tour
    assert got["moved"] == [] and got["small"] == []
    assert len(got["links"]) == 3 and min(got["links"]) >= 44
    for words in got["lead"]:
        assert "No clear winner." in words and "95% interval −$1.2k to $9.5k" in words and "Simulated money" in words and "possibly lucky" in words, words


def test_page_weight():
    files = [HERE / f for f in ("index.html", "data.js", "scene.js", "race.js", "page.js", "page.css", "lab.js", "lab.css", "lab_data.js")] + list((HERE.parent / "assets").glob("*"))
    assert sum(f.stat().st_size for f in files) < 1_500_000


def test_the_counts_belong_to_the_lit_stone() -> None:
    """The lights sweep over the road, but the numbers beside a label budget are always that budget's own."""
    scene = (HERE / "scene.js").read_text(encoding="utf-8")
    assert re.search(r"report\(\) \{ this\.onCount\?\.\(countStates\(this\.next\), this\.moving\);", scene)
    assert "in 1,000 photos" in (HERE / "index.html").read_text(encoding="utf-8")
