"""Write and execute analysis.ipynb: python build_notebook.py"""
from pathlib import Path

import nbformat as nbf
from nbclient import NotebookClient

HERE = Path(__file__).resolve().parent
CELLS = [
    ("md", "# How many local photo labels are worth paying for?\n\nHeavy results are read from `results/` (built by `run.py`); the small checks are computed live. "
           "All prices are assumptions. The test set had been scored before this analysis."),
    ("code", "import sys\nsys.path.insert(0, 'src')\nimport numpy as np, pandas as pd\nfrom IPython.display import Image, Markdown\n"
             "from rslabels import data as d, metrics as m, render, decision\nfrom rslabels.prevalence import rogan_gladen\n"
             "g = d.load('gate')\nprint('largest gap to the published scores:', g['worst_gap'])\n"
             "pd.DataFrame(g['runs'])[['run', 'map50_3', 'published']].round(4)"),
    ("md", "## 1. The data, in SQL\nHalf of all boxes sit in a tenth of the photos, and most photos have none."),
    ("code", "con = d.connect()\npd.DataFrame(d.query(con, 'boxes_per_photo')).round(3)"),
    ("md", "## 2. The curve\nThick bars: other test photos. Thin bars: other test photos and another training run."),
    ("code", "display(Markdown(render.levels()))\nImage('figures/1_label_curve.png', width=900)"),
    ("md", "On the right: with training length held fixed, five times the labels changed almost nothing; but each comparison is one pair of runs, and both intervals include zero. "
           "**The curve cannot say whether labels or training time did the work.**"),
    ("code", "pd.DataFrame(d.load('curve')['confound'])[['name', 'delta', 'ci_images', 'ci_total']]"),
    ("md", "## 3. What another 100 photos, with their extra training, bring\nDollars per +0.01 in score at four assumed prices."),
    ("code", "Markdown(render.gains())"),
    ("md", "## 4. Which damage types gain\nFrom more labels plus the longer training that went with them."),
    ("code", "Image('figures/3_damage_types.png', width=900)"),
    ("md", "## 5. Misses, false alarms and the budget\nThe threshold is always picked on one half of the photo groups and paid for on the other. "
           "The money model was added after the plan (exploratory)."),
    ("code", "Image('figures/4_threshold.png', width=900)"),
    ("code", "r = decision.recommend(price=0.5, miss=10, alarm=1, photos=10_000)\n"
             "six = r['with_control']\n"
             "pd.DataFrame({'option': [*map(str, d.CURVE), '200, trained longer'], 'share of resamples cheapest': six['wins'],\n"
             "              'saving against no labels, $': np.round([*r['saving'], six['saving']])})"),
    ("md", "The 5,100-label package, with its longer training and one run, was cheapest of the five label budgets. Its advantage over 200 labels trained longer (one run, best of three seeds) "
           "is **not clear**: the interval includes zero."),
    ("code", "pd.DataFrame(d.load('decision')['contrasts'])"),
    ("code", "Image('figures/2_best_budget.png', width=900)"),
    ("md", "## 6. Share of photos with damage\nThe correction, by hand, for the model without local labels, calibrated on the same photos (so it is right by construction):"),
    ("code", "o = d.load('prevalence')['overall'][0]\nprint('raw', round(o['raw'], 3), 'corrected', round(float(rogan_gladen(o['raw'], o['sensitivity'], o['specificity'])), 3), 'people', round(o['human'], 3))\n"
             "display(Markdown(render.halves()))\nImage('figures/5_prevalence.png', width=900)"),
    ("md", "## What to do\nLabel 200 photos and train longer before ordering thousands: run small label sets for as long as the large one, three times each. "
           "Then decide by survey size, set the threshold from the cost ratio, and count damage from a human-labelled sample."),
]


def main() -> None:
    book = nbf.v4.new_notebook()
    book.cells = [nbf.v4.new_markdown_cell(t) if k == "md" else nbf.v4.new_code_cell(t) for k, t in CELLS]
    NotebookClient(book, timeout=300, kernel_name="python3", resources={"metadata": {"path": str(HERE)}}).execute()
    nbf.write(book, HERE / "analysis.ipynb")


if __name__ == "__main__":
    main()
