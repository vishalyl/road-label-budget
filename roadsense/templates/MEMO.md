# Memo: how many local photos should we pay to have labelled?

**To:** head of road maintenance. *All prices are assumptions; please replace them with your own.*

**Recommendation.** Do not order 5,100 labels yet. First label 200 photos and train longer on them; then decide by survey size.
- **About 1,000 photos to survey:** stop at 200 labels, trained longer. It was the cheapest option at these prices.
- **About 10,000 photos:** the 5,100-label package (with its longer training, one run) was cheapest of the five label budgets. Against 200 labels trained longer its advantage is not clear.
- **Above 5,100 labels:** nobody has tested that.

**Evidence** (at $0.50 a label, $1 a false alarm, $10 a miss; this cost model was added after our analysis plan, so treat it as exploratory).
- Over 10,000 photos the 5,100-label package costs ${{decision/table/price=0.5&ratio=10&photos=10000/saving/4|,.0f}} less than buying *no* labels (likely range {{decision/table/price=0.5&ratio=10&photos=10000/saving_ci/4|ci,.0f}}).
- Compared with 200 labels trained longer, it costs ${{decision/contrasts/photos=10000&a=5100/saving|,.0f}} less, but the likely range runs from {{decision/contrasts/photos=10000&a=5100/ci|ci,.0f}}: it could cost more.
- Over 1,000 photos, 200 labels trained longer cost ${{decision/contrasts/photos=1000&b=1000/saving|,.0f}} less than 1,000 labels (likely range {{decision/contrasts/photos=1000&b=1000/ci|ci,.0f}}).
- If a miss costs no more than a false alarm, a detector without local labels is not worth switching on.

**Risks.**
- Models with more labels also trained longer. We cannot separate the two.
- The 5,100-label model and the longer-trained 200-label model were each trained only once, the second on a lucky draw of photos. The detector still misses most damage, so it supports inspectors and does not replace them.
- Do not report the detector's raw count as "share of roads damaged". Without local labels it said {{prevalence/overall/labels=0/raw|pct}} where people found {{prevalence/overall/labels=0/human|pct}}. Count a labelled sample instead.

**Next step.** Before paying for 5,100 labels, train the 200-label and 1,000-label models for as long as the 5,100-label one, three times each.
Each run takes about {{curve/configs/run=B_india_full/gpu_minutes|.0f}} minutes of computing and the comparison shows whether labels or training time did the work.
