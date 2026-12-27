-- Both photos of a look-alike pair were labelled by people: do they agree that there is damage?
-- One row per pair; similarity bands are read in Python, where whole groups are resampled.
WITH labelled AS (
    SELECT i.image_id, i.group_id, (count(b.class_id) > 0)::INT AS damaged
    FROM images i LEFT JOIN boxes b USING (image_id)
    WHERE i.has_annotation GROUP BY ALL
)
SELECT p.score, x.group_id, x.damaged AS a, y.damaged AS b
FROM pairs p JOIN labelled x ON x.image_id = p.a JOIN labelled y ON y.image_id = p.b
WHERE p.score >= 0.6 ORDER BY p.a, p.b;
