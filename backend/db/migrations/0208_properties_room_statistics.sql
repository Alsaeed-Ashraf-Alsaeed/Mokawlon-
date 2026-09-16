-- منصة مقاولون — the planner is told how rooms are distributed, so an empty rooms filter is cheap.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- G1's rooms filter compares `greatest(p.rooms, p.bedrooms)`, an expression, and an
-- expression has no statistics of its own — so the planner guessed about a third of
-- the rows match a threshold that nothing meets, and walked the whole offer group
-- through the ordered index. With these statistics it sees the distribution, estimates
-- one row for a threshold above the largest count, and chooses a bitmap and a sort:
-- rooms ≥ 8 on 20,177 rent adverts went from 20,387 buffers with the raw prefilter
-- alone to ~2,700, and every threshold that does match kept its ordered scan
-- (`mokawlon-3e`: rooms ≥ 7/6/5/3 at 1,471/1,264/1,302/905 buffers).
--
-- Bathrooms need none: `p.bathrooms` is a plain column, which has statistics.
--
-- ANALYZE here so the statistics exist from the migration on, rather than from
-- whenever autovacuum next reaches the table.

CREATE STATISTICS properties_rooms_greatest ON (greatest(rooms, bedrooms)) FROM properties;
ANALYZE properties;
