-- Odd labels in annotated India photos: near-identical boxes on one photo, two damage codes on one
-- place, tiny boxes, boxes covering over half the photo, and boxes cut at the photo edge.
WITH b AS (
    SELECT row_number() OVER () AS id, image_id, raw_class, class_id, x1, y1, x2, y2, clipped,
           (x2 - x1) * (y2 - y1) AS area, width * height AS photo_area
    FROM boxes JOIN images USING (image_id)
), touching AS (
    SELECT a.id, a.raw_class AS code_a, c.raw_class AS code_b,
           greatest(0, least(a.x2, c.x2) - greatest(a.x1, c.x1))
         * greatest(0, least(a.y2, c.y2) - greatest(a.y1, c.y1)) AS inter,
           a.area + c.area AS area_sum
    FROM b a JOIN b c ON a.image_id = c.image_id AND a.id < c.id
), scored AS (SELECT *, inter / nullif(area_sum - inter, 0) AS iou FROM touching)
SELECT 'All boxes' AS check_name, count(*) AS n FROM b
UNION ALL SELECT 'Same code, overlap 0.8 or more (pairs)', count(*) FROM scored WHERE code_a = code_b AND iou >= 0.8
UNION ALL SELECT 'Two codes, overlap 0.8 or more (pairs)', count(*) FROM scored WHERE code_a <> code_b AND iou >= 0.8
UNION ALL SELECT 'Code outside the four scored', count(*) FROM b WHERE class_id IS NULL
UNION ALL SELECT 'Smaller than 16 x 16 pixels', count(*) FROM b WHERE area < 256
UNION ALL SELECT 'Covers over half the photo', count(*) FROM b WHERE area > 0.5 * photo_area
UNION ALL SELECT 'Clipped at the photo edge', count(*) FROM b WHERE clipped;
