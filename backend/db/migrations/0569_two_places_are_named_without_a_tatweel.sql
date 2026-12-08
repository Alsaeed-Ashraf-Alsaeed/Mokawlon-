-- Up Migration
-- منصة مقاولون — 0569 (pathwalk F-sweep F03): «مكة المكرمة» and «الجوف» are named without the tatweel they were stored with.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE FAULT: two of the thirteen regions, and the city row each region also is (the owner, 22 Oct 2026: the 13 regions ARE a
-- city), were stored as «مكـة المكرمة» and «الجـوف», with a tatweel (U+0640) stretching the first letter. The Firestore-era data
-- spelled them so, and every surface that prints a place from the catalogue printed it: the region list, a contractor's card, a
-- property's card, the notices that name a city. No other place in the catalogue carries one.
--
-- WHAT MOVES: the two names, in `regions` and in `cities`. Ids do not move, so every row that points at them still does, and
-- `is_region` is untouched. `name_folded` is generated through `ar_fold`, which already drops the tatweel, so it is the same
-- value before and after and the unique folded indexes cannot collide. Districts carry no tatweel and are not touched. Notices
-- already sent keep their words.
--
-- THE SEED: `seeds/0010_reference.sql` now writes the bare names (`gen-seeds.mjs` strips U+0640 from every place name it emits),
-- and it upserts on `name_ar`, so it must run AFTER this migration on a database seeded before it: run first, its bare
-- «مكة المكرمة» would miss the stored spelling on `name_ar` and then hit `cities_folded`. The deploy runs the migrations first.

UPDATE regions SET name_ar = replace(name_ar, 'ـ', '') WHERE strpos(name_ar, 'ـ') > 0;
UPDATE cities  SET name_ar = replace(name_ar, 'ـ', '') WHERE strpos(name_ar, 'ـ') > 0;
