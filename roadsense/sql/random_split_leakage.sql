-- What a plain random split would have leaked: 20 random draws of 1,200 test photos from the annotated ones,
-- and the share that would have a look-alike left on the training side.
WITH drawn AS (
    SELECT s.seed, i.image_id,
           row_number() OVER (PARTITION BY s.seed ORDER BY hash(i.image_id || '-' || s.seed)) <= 1200 AS is_test
    FROM images i CROSS JOIN range(20) s(seed) WHERE i.has_annotation
), both_ways AS (
    SELECT a, b, score FROM pairs UNION ALL SELECT b, a, score FROM pairs
), best AS (
    SELECT t.seed, t.image_id, max(p.score) FILTER (NOT o.is_test) AS nearest
    FROM drawn t
    LEFT JOIN both_ways p ON p.a = t.image_id
    LEFT JOIN drawn o ON o.image_id = p.b AND o.seed = t.seed
    WHERE t.is_test GROUP BY ALL
), per_seed AS (
    SELECT seed, avg((coalesce(nearest, 0) >= 0.6)::INT) AS above_060,
           avg((coalesce(nearest, 0) >= 0.5)::INT) AS above_050
    FROM best GROUP BY seed
)
SELECT round(avg(above_060), 6) AS above_060, min(above_060) AS low_060, max(above_060) AS high_060,
       round(avg(above_050), 6) AS above_050 FROM per_seed;
