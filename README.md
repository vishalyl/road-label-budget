# More labels, or longer training?

By vishalyl

**[Open the live site](https://vishalyl.github.io/road-label-budget/)**

![The opening screen: a road at night with damage lit up along it](docs/screenshot.png)

A road agency has software that finds cracks and potholes in photos. It was trained on roads in other countries and does badly on Indian ones. Paying people to label local photos should help, but labels cost money. This project asks how many are worth buying.

I compared detectors trained with 0, 50, 200, 1,000 and 5,100 labelled Indian photos, and scored them all on the same 1,200 test photos.

## What I found

| Labelled local photos | Training steps | Detection score (0 to 1) |
| --- | --- | --- |
| 0 | 1,122 (abroad) | 0.062 |
| 50 | 69 | 0.110 |
| 200 | 104 | 0.139 |
| 1,000 | 207 | 0.182 |
| 5,100 | 622 | 0.276 |

At first sight more labels win. But the detectors with more labels also trained for longer. When I held the training length fixed, five times as many labels moved the score by only 0.001, with an interval wide enough to hide a real effect in either direction. This experiment cannot say whether the labels or the training did the work.

So my advice is to label 200 photos, train longer on them, and only then decide whether to pay for thousands. At example prices of $0.50 per label, $10 per missed damage and $1 per false alarm, that option was the cheapest for a survey of 1,000 photos. For 10,000 photos the 5,100 labels cost less on average, but the lead is not certain.

## Try it

On the site you can set your own prices and see which label budget is cheapest. You can move the detector's threshold to balance missed damage against false alarms, and see how the count of damaged roads goes wrong.

## How it works

1. Photos of the same spot are kept together, so the test never contains a near copy of a training photo.
2. Intervals cover both the choice of test photos and the luck of a single training run.
3. The threshold is always picked on one half of the photos and scored on the other.
4. The plan was written before the results were computed. The money model came later, so I treat it as exploratory.

## Limits

The photos come from Delhi, Gurugram and Haryana only. The largest label budget was trained once. All prices are assumptions. Even the best detector still misses most of the marked damage, so it can support an inspector but not replace one.

## Files

| Path | Contents |
| --- | --- |
| [roadsense/README.md](roadsense/README.md) | Every result, with intervals and method |
| [roadsense/MEMO.md](roadsense/MEMO.md) | One page for a decision maker |
| [roadsense/PLAN.md](roadsense/PLAN.md) | The plan, written before the results |
| [roadsense/analysis.ipynb](roadsense/analysis.ipynb) | Notebook with the main steps |
| `roadsense/sql`, `roadsense/src`, `roadsense/tests` | Code and tests |
| `site` | The website |

## Run it

You need Python 3.12 and [uv](https://docs.astral.sh/uv/).

```bash
uv sync
uv run streamlit run app/pages/3_RoadSense.py
cd roadsense
uv run python -m pytest -q tests
```

The tests and the dashboard use the saved results in this repository. Rebuilding those results also needs the photos and saved predictions, which are not included.

## Data

[RDD2022](https://github.com/sekilab/RoadDamageDetector) by Sekilab, used under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The photos themselves are not in this repository.
