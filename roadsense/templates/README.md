# How many local photo labels are worth paying for?

A road damage detector trained on photos from abroad is brought to India (public data set RDD2022, 1,200 test photos). How many
local photos should a road agency pay to have labelled?

**Answer.** For a survey of 10,000 photos, the 5,100-label package (with its longer training, one run) was the cheapest of the five label budgets:
${{decision/table/price=0.5&ratio=10&photos=10000/saving/4|,.0f}} cheaper than buying **no labels** (95% interval {{decision/table/price=0.5&ratio=10&photos=10000/saving_ci/4|ci,.0f}}). Against 200 labels trained longer its advantage is **not clear**:
${{decision/contrasts/photos=10000&a=5100/saving|,.0f}} ({{decision/contrasts/photos=10000&a=5100/ci|ci,.0f}}). For 1,000 photos, those 200 labels trained longer were cheapest, ${{decision/contrasts/photos=1000&b=1000/saving|,.0f}} less than 1,000 labels ({{decision/contrasts/photos=1000&b=1000/ci|ci,.0f}}).

Assumed: $0.50 a label, $10 a miss, $1 a false alarm. The money model was added after the plan, so it is **exploratory**. "200 labels trained longer" is one run, on the
best of the three 200-label seeds, which may flatter it. The budgets with more labels also trained longer, and we cannot tell which of the two did the work.

![Best budget](figures/2_best_budget.png)

This is a **post-hoc analysis** of a fixed test set that had been scored before. The plan ([PLAN.md](PLAN.md)) was committed before these
results were computed; it already knew the published scores. Every price and cost is an assumption, not a quote.

## Findings

**0. The published scores are reproduced** from the saved predictions with new scoring code (largest gap {{gate/worst_gap|.0e}}, 12 runs).

**1. The curve.** Look-alike photos are resampled together ({{gate/test_groups|,}} groups in {{gate/test_images|,}} photos). "Training luck" is the spread between
repeated runs, which also drew different photos to label, {{curve/seed_sd_pooled|.3f}} ({{curve/seed_sd_ci|ci.3f}}), estimated from only {{curve/seed_df|d}} degrees of freedom.

{{table|levels}}

![Curve](figures/1_label_curve.png)

The fitted line is `a + b n^c`, the closest of three families; with five points and three parameters, a close fit proves little. At 3,000 labels the three
give {{curve/slopes/labels=3000/log/gain|.4f}}, {{curve/slopes/labels=3000/power/gain|.4f}} and {{curve/slopes/labels=3000/saturating/gain|.4f}} per 100 photos. Nothing is claimed above 5,100 labels.

**What limits this conclusion**
- *Training length.* All fine-tuning runs share batch size and learning rate, but steps rise with labels (69, 104, 207, 622). The start model was trained abroad at twice the learning rate.
- *One control exists.* Same 200 photos, twice the steps: {{curve/confound/0/delta|+.3f}} ({{curve/confound/0/ci_total|ci.3f}}). Five times the labels at the same steps:
  {{curve/confound/1/delta|+.3f}} ({{curve/confound/1/ci_total|ci.3f}}). Both intervals include zero once training luck is counted. With test-photo noise only, the
  first does not ({{curve/confound/0/ci_images|ci.3f}}). Each is one pair of runs: a warning, not a finding.
- *The plan's first rule.* It said: if labels at equal steps include zero and steps do not, train longer on a small set first and read the curve as an upper bound on what labels did.
  With the test-photo interval the rule **is met**; with training luck added it is **not**, because the steps interval then includes zero too. The plan did not name the interval. We treat the
  wider one as the test and the narrower one as reason enough to run the missing control before buying.
- *Few repeats.* Two runs at 1,000 labels and one at 5,100. The luck at 5,100 is borrowed from the smaller budgets.

**2. What another 100 photos, with their extra training, bring.** Dollars per +0.01 in score, at assumed prices:

{{table|gains}}

The gain per 100 photos falls from about {{curve/steps/0/delta|.3f}} to {{curve/steps/3/delta|.4f}}, but is still above zero in the last step, so the plan's rule for stopping at 1,000 is not met.
The step from 50 to 200 is not clear.

**3. Damage types.** All three gained from 0 to 5,100 labels plus the longer training that went with them. Of the nine single steps, five are not clear after correction. Cracks across the road have 8 test boxes and are not tested.

{{table|types}}

![Damage types](figures/3_damage_types.png)

**4. Misses against false alarms.** Values are measured on photos not used to pick the threshold. At 1 to 1 the model without local labels
is no better than flagging nothing ({{costs/choices/run=A_foreign&ratio=1/saving_held_out|pct1}}, {{costs/choices/run=A_foreign&ratio=1/saving_ci|cipct1}}). At 10 to 1 the 5,100-label model saves
{{costs/choices/run=B_india_full&ratio=10/saving_held_out|pct}} ({{costs/choices/run=B_india_full&ratio=10/saving_ci|cipct}}) at threshold {{costs/choices/run=B_india_full&ratio=10/threshold|.2f}}; at 50 to 1, {{costs/choices/run=B_india_full&ratio=50/saving_held_out|pct}} at {{costs/choices/run=B_india_full&ratio=50/threshold|.2f}}. It still misses most damage.

![Threshold](figures/4_threshold.png)

The money view (exploratory, added after the plan) compares the five label budgets, then adds the control run as a sixth option. "Wins" is the share of 200 resamples (photos and training
luck) in which the option is cheapest. With six options, "clear" means that its 95% interval against each other option stays above zero. A false alarm is set to $1.

{{table|budgets}}

**5. Share of photos with damage.** People marked {{prevalence/overall/labels=0/human|pct}}. The detector without local labels says {{prevalence/overall/labels=0/raw|pct}}, a bias of
{{prevalence/overall/labels=0/bias|pts}} points ({{prevalence/overall/labels=0/bias_ci|cipts}}). With 5,100 labels it says {{prevalence/overall/labels=5100/raw|pct}} ({{prevalence/overall/labels=5100/bias|pts}} points, {{prevalence/overall/labels=5100/bias_ci|cipts}}), but only because
misses and false flags cancel at this share. Below, the correction (Rogan-Gladen) is calibrated on one half and tested on the other, 200 times; errors are average percentage points.
Shares other than 40% are made by reweighting photos and assume that hit rates stay the same.

{{table|halves}}

- *Null result:* at the actual share the correction is **not** better than the raw count for the 5,100-label model, and no better than counting human labels.
- When the share moves, the correction wins for the 5,100-label model. Without local labels it is too noisy: at low shares it is worse than the raw count. Its range is wide even with 5,100 labels: {{prevalence/halves/labels=5100&target=None/width|pts}} points on average.
- Calibration does not travel. Calibrated on photos from abroad, the correction says {{prevalence/abroad/india_corrected|pct}} of Indian photos have damage ({{prevalence/abroad/india_corrected_ci|cipct}}); the truth is {{prevalence/abroad/india_human|pct}}.

![Prevalence](figures/5_prevalence.png)

**Data quality.** How often do the labels of two look-alike photos agree on "damage or none"?

{{table|look_alikes}}

The closest pairs nearly always agree. Weaker look-alikes may truly differ, so their lower agreement is not proof of label errors. A plain random split would have put a look-alike of {{quality/random_split_leakage/0/above_060|pct}} of test photos in the training side; the split used has none at that level.

## Limits
- Delhi, Gurugram and Haryana only; one start model; mAP is not a money outcome.
- The survey is assumed to look like the test set, where 40% of photos show damage. Costs count boxes, all three main types alike.
- 200 half splits overlap, so their coverage figures are descriptive.

## How to run
`python run.py` rebuilds results, figures, documents and the notebook (needs the RoadSense project data; `python run.py docs` needs only `results/`).
`python -m pytest tests` runs the checks. SQL is in `sql/`, code in `src/rslabels/`, the story in `analysis.ipynb`.
