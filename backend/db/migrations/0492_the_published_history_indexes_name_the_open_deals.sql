-- منصة مقاولون — the moderators' «المنشورة» history indexes name the deals still open, so no board is planned onto them.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- pfields batch 4b. 0490's header measured G1, the property board, under row security: every filter that narrows a type's
-- slice took the board off its own index and onto `properties_history_published`, the moderators' «المنشورة» history
-- (0425), walking every approved advert and sorting them. 0480 took the map out of the same trap by reading as the owner.
-- The cause is one conjunct of that index's predicate, so the fix is here and not in G1.
--
-- ## Why the history index looked free
--
-- Under row security the planner reads a column's statistics only through a LEAKPROOF operator, and an enum's `=` and `<>`
-- are not (0379, 0480). Without them, `x = 'v'` is estimated at 1/ndistinct and `x <> 'v'` at 1 - 1/ndistinct. While every
-- deal is open (every advert 'available': a board that has just opened, or the shared server today), the column has ONE
-- distinct value, and `deal_status <> 'closed'` is estimated at 1 - 1/1, which is no rows. A partial index adds its
-- predicate to the cost of reading it, so 0425's `deal_status <> 'closed'` made a walk of every approved advert cost one
-- row. Once a filter left the planner expecting fewer rows than a page, walking that index and sorting looked cheaper
-- than the ordered read of the board's own index. The goods board (H1) meets `listings_history_published`
-- (`<> 'sold'`) the same way: its date filter walked it.
--
-- An equality list is never estimated below 1/ndistinct per value, so never at nothing. That is why 0207 wrote the views'
-- deal condition as one (`deal_status IN ('available', 'reserved')`). So each «المنشورة» index now names the deals still
-- open, as the views do, and core/src/queue-history.ts writes the same literals, so the moderators' tab still proves the
-- predicate and is read through it (api/test/admin-completed-tab.db.test.ts plans it as the app).
-- The rows are the same: the deal is NOT NULL, and its enum is exactly three values (available, reserved, closed;
-- available, reserved, sold). The same test holds both enums to that, so a fourth deal state reds there until somebody
-- decides which tab files it.
--
-- ## Measured, 20 Nov 2026: 50,000 live adverts and 50,000 live goods, every deal 'available', warm, as mokawlon_app
--
-- A guest; a signed-in viewer paid the same, before and after. Each case run back to back on one database, the
-- predicate swapped between the runs (.git/mokawlon-2a/pfields/b4b/pair-before.out, pair-after.out).
--
--     G1, villas for rent, 16 cards        0425's predicate                  this one
--     no other filter                        403 buffers   0.4 ms            403 buffers  0.4 ms   properties_board_type
--     price <= 300,000                    21,114          41 ms  ┐          588          0.8 ms   properties_board_type
--     price >= 900,000                    21,114          43 ms  │          700          0.9 ms
--     area >= 500                         21,114          44 ms  │          439          0.5 ms
--     rooms >= 3                          51,114          61 ms  │ the      483          0.5 ms
--     bathrooms >= 2                      39,114          57 ms  │ history  451          0.5 ms
--     floors >= 3                         15,114          25 ms  │ index,   519          0.5 ms
--     the last 7 days                      3,825           9 ms  │ walked   403          0.5 ms
--     any type for rent, rooms >= 3      145,314         159 ms  │ and      508          0.5 ms   properties_board
--     oldest first, rooms >= 3            51,114          61 ms  │ sorted   483          0.4 ms   (read backwards)
--     page 2, newest, price <= 300,000    20,928          41 ms  │          571          0.7 ms
--     page 2, cheapest, area >= 500       21,114          54 ms  ┘          708          0.8 ms   properties_board_price
--     H1, air conditioners, last 7 days    3,924          10 ms             228          0.3 ms   listings_board_cat
--
-- The owner, who reads with the statistics, paid 256-375 buffers and 0.15-0.28 ms for every G1 case above.
--
-- NOT FIXED HERE, and G1's to fix as 0480 did for the map: two filters still cost the whole slice, for another reason.
-- A filter on one of the type's own questions uses jsonb operators, which are not leakproof, so it runs after the policy,
-- and every row of the type's slice pays `account_is_live` before the filter can drop it: pool, furnished, a value nobody
-- has, 20,245-20,581 buffers and 35-40 ms over 6,000 villas for rent (21,114 and 41-50 ms before), against 2,245-2,485
-- and 2-4 ms as the owner. And a price bound read against its sort (dearest first, price <= 300,000) cannot become an
-- index condition, because numeric's comparisons are not leakproof either: 17,575 buffers and 28 ms (21,114 and 43 ms
-- before), against 256 as the owner.

-- Up Migration

DROP INDEX properties_history_published;
CREATE INDEX properties_history_published ON properties (updated_at DESC, id DESC)
  WHERE status = 'approved' AND deal_status IN ('available', 'reserved') AND deleted_at IS NULL;

DROP INDEX listings_history_published;
CREATE INDEX listings_history_published ON listings (updated_at DESC, id DESC)
  WHERE status = 'approved' AND deal_status IN ('available', 'reserved') AND deleted_at IS NULL;
