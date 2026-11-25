-- Up Migration
-- منصة مقاولون — 0517: «للإيجار» is an offer of its own, two more units exist, and a catalogue pair can be retired — the goods catalogue grows by ADDING only (goods plan B1b).
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 25 Nov 2026, first-hand (goods plan G8, G9, G10): step 1 offers only «للبيع», «للإيجار» and «مطلوب»; a rent is priced by time alone; a sale is priced per the unit picked,
-- «ملليلتر» and «برميل» among them. Today a good for rent is one of FOUR offers (`dailyRent`, `weeklyRent`, `monthlyRent`, `withOperator`), each a period chosen at step 1, and the
-- catalogue has no offer that says only «for rent». This is the EXPAND step of a four-step change (plan §7): nothing is removed, renamed or re-pointed. A phone built before this
-- keeps publishing the old four, `clearance`, `exchange` and a sale priced `total`, and every one of them is still accepted (plan review-1, b1).
--
-- 1. `rent`: an offer of the `rent` group, «للإيجار», at the next free ordinal (the app's catalogue APPENDS it last, so the reference seed agrees when it is regenerated). It has
--    no price label of its own: the period decides it («ريال / يوم»), and the period is `price_unit`.
-- 2. `ملليلتر` and `برميل`: two units, appended. Which types SELL in them is the catalogue's own decision (plan §5.1) and arrives with the regenerated seed; no
--    `listing_type_units` row is made here.
-- 3. `rent` for every type that has ANY of the four old rent offers today — derived from the pairs themselves, not listed by hand, at the type's next ordinal. A type that was
--    never rented stays so, which is what keeps `cement` out of «للإيجار».
-- 4. `retired boolean NOT NULL DEFAULT false` on `listing_type_offers` and `listing_type_units`. UNUSED until the contract step (B12): a pair the catalogue no longer offers is
--    MARKED rather than deleted, because an old listing keeps its foreign key to it. Every existing and every new row is not retired, so nothing reads differently.
--
-- WHY EVERY INSERT ASKS WHETHER THE CATALOGUE IS LOADED. The reference catalogue is not a migration's: it is `seeds/0010_reference.sql`, applied AFTER the migrations, as upserts. On
-- the shared server it is loaded and this file extends it. On a database built from nothing (`dev-up.sh`, the hook's, a test's) it is empty when this runs: `offer_groups` has no `rent`
-- group yet (the offer's foreign key would refuse), the units would take ordinals 1 and 2 and then collide with the seed's own at its COMMIT (the ordinal keys are DEFERRABLE, not
-- absent), and there are no pairs to derive from. So each statement acts only on a loaded catalogue, and does nothing on an empty one: the SEED then brings what the app's
-- catalogue says. Until the app's catalogue carries `rent` (B4), a fresh database therefore has no `rent` row — and every statement here is idempotent (ON CONFLICT DO NOTHING,
-- ADD COLUMN IF NOT EXISTS), so a test that needs the shared server's state runs this file again over the seeded catalogue (backend/db/test/0517_goods_catalogue.test.mjs does,
-- and says so).

-- 1. «للإيجار».
INSERT INTO listing_offer_types (key, group_key, label, price_unit_label, ordinal)
SELECT 'rent', 'rent', 'للإيجار', '', (SELECT max(ordinal) FROM listing_offer_types) + 1
 WHERE EXISTS (SELECT 1 FROM offer_groups WHERE key = 'rent')
   AND EXISTS (SELECT 1 FROM listing_offer_types)
ON CONFLICT (key) DO NOTHING;

-- 2. Two units, in this order.
INSERT INTO listing_units (key, ordinal)
SELECT u.key, (SELECT max(ordinal) FROM listing_units) + u.step
  FROM (VALUES ('ملليلتر', 1), ('برميل', 2)) AS u (key, step)
 WHERE EXISTS (SELECT 1 FROM listing_units)
ON CONFLICT (key) DO NOTHING;

-- 3. «للإيجار» for each type that was rented under any of the four old offers: the next ordinal of that type's own list.
INSERT INTO listing_type_offers (type_key, offer_key, ordinal)
SELECT r.type_key, 'rent', (SELECT max(o.ordinal) FROM listing_type_offers o WHERE o.type_key = r.type_key) + 1
  FROM (SELECT DISTINCT type_key FROM listing_type_offers
         WHERE offer_key IN ('dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator')) AS r
 WHERE EXISTS (SELECT 1 FROM listing_offer_types WHERE key = 'rent')
ON CONFLICT (type_key, offer_key) DO NOTHING;

-- 4. Retired, unused until B12.
ALTER TABLE listing_type_offers ADD COLUMN IF NOT EXISTS retired boolean NOT NULL DEFAULT false;
ALTER TABLE listing_type_units  ADD COLUMN IF NOT EXISTS retired boolean NOT NULL DEFAULT false;
