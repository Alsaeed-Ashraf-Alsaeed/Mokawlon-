-- منصة مقاولون — removes every row the demo seed made, by its tag (accounts.legacy_serial = 'demo-seed:v1', or the tag `--tag`
-- names: one pack per tag). Run by seed.mjs inside a transaction that has declared app.role = etl and `seed.tag` (`down`, or the
-- first step of `up`), never on its own: with no `seed.tag` declared, the first statement fails and nothing is removed.
--
-- One DELETE is nearly enough: every table the seed writes hangs off an account by ON DELETE CASCADE (profiles, trades, areas,
-- portfolio and its photos, jobs done, ads and their images, projects and their trades, photos and quotes, hires and their
-- parties, ratings and their scores, deals and property ratings, goods and their images, conversations, contacts, counters), and
-- so does whatever a TESTER later attached to a seeded row (saved items, blocks, chats, notices). The exceptions go first:
--   * the view counters, keyed by content id with no foreign key;
--   * account_consents and account_moderation, ON DELETE RESTRICT and append-only: the seed writes neither, but a tester who
--     suspends a seeded account does, and the declaration is what lets these two DELETEs through (measured by the prototype);
--   * the push queue, keyed by text with no foreign key: the seed queues nothing, but a tester's doors do — a notice TO a seeded
--     account (a guest who confirms a seeded deal and rates it queues three) and a moderator's decision ABOUT one. A job whose
--     account is gone has nobody to reach.
-- The images in the store are not touched here (README.md says how they are removed).
-- The pack this run removes: `seed.tag`, declared by seed.mjs for this transaction (no default: an undeclared run stops here).
CREATE TEMP TABLE _tag ON COMMIT DROP AS SELECT current_setting('seed.tag') AS v;
CREATE TEMP TABLE _seeded ON COMMIT DROP AS SELECT id FROM accounts WHERE legacy_serial = (SELECT v FROM _tag);
-- The full guest pack (`--full`) gives each guest ads and projects of its OWN, which no seeded account's cascade reaches: they
-- carry the tag in legacy_date_text instead (a column no reader shows and the app cannot write).
CREATE TEMP TABLE _guest_owned ON COMMIT DROP AS
  SELECT 'property'::notification_target AS target, p.id FROM properties p WHERE p.legacy_date_text = (SELECT v FROM _tag)
  UNION ALL SELECT 'request', r.id FROM requests r WHERE r.legacy_date_text = (SELECT v FROM _tag)
  UNION ALL SELECT 'listing', l.id FROM listings l WHERE l.legacy_date_text = (SELECT v FROM _tag);
CREATE TEMP TABLE _seeded_content ON COMMIT DROP AS
  SELECT 'property'::notification_target AS target, p.id FROM properties p WHERE p.owner_id IN (SELECT id FROM _seeded)
  UNION ALL SELECT 'request', r.id FROM requests r WHERE r.customer_id IN (SELECT id FROM _seeded)
  UNION ALL SELECT 'listing', l.id FROM listings l WHERE l.owner_id IN (SELECT id FROM _seeded)
  UNION ALL SELECT 'sponsoredAd', s.id FROM sponsored_ads s WHERE s.publisher_id IN (SELECT id FROM _seeded)
  UNION ALL SELECT target, id FROM _guest_owned;
DELETE FROM content_views v USING _seeded_content c WHERE v.target = c.target AND v.content_id = c.id;
DELETE FROM content_view_counts v USING _seeded_content c WHERE v.target = c.target AND v.content_id = c.id;
DELETE FROM account_moderation WHERE account_id IN (SELECT id FROM _seeded) OR by_id IN (SELECT id FROM _seeded);
DELETE FROM account_consents WHERE account_id IN (SELECT id FROM _seeded);
DELETE FROM outbox o WHERE (o.aggregate = 'notification' AND o.payload->>'account' IN (SELECT id::text FROM _seeded))
                        OR (o.aggregate = 'account' AND o.aggregate_id IN (SELECT id::text FROM _seeded));
-- What the pack's doors left on the GUESTS' side, which no cascade reaches: a notice whose actor is seeded (the key is SET NULL,
-- so the notice would stay, from nobody) or that is about seeded content; the «saved» dedupe rows about seeded things; the jobs
-- a seeded customer credited to a contractor guest (their engagement key is SET NULL too); and the seeded people's meters.
-- The real accounts a seeded person rated: their rating counters go back to zero with the ratings, and a zero row is then dropped,
-- as an account nobody ever rated has none.
CREATE TEMP TABLE _rated ON COMMIT DROP AS
  SELECT subject_id AS id FROM reviews WHERE rater_id IN (SELECT id FROM _seeded)
  UNION SELECT subject_id FROM property_reviews WHERE rater_id IN (SELECT id FROM _seeded)
  UNION SELECT subject_id FROM listing_reviews WHERE rater_id IN (SELECT id FROM _seeded);
-- The guests-only mode (`--only`) puts a guest on BOTH sides, so what it made between them hangs off no seeded account: the chats
-- and contacts about the tagged ads and projects (a chat's advert and a contact carry no foreign key, and a project's chat keeps a
-- SET NULL one), and the notices the doors wrote, which that mode tags in legacy_date_text (one about a chat or an account names
-- no tagged content). The ratings of the tagged hires go with their hire (engagement_parties, CASCADE); the guests they rated
-- join _rated, so a counter row they alone made goes too.
INSERT INTO _rated
  SELECT v.subject_id FROM reviews v JOIN engagements e ON e.id = v.engagement_id
   WHERE e.request_id IN (SELECT id FROM _guest_owned WHERE target = 'request')
  UNION SELECT subject_id FROM property_reviews WHERE property_id IN (SELECT id FROM _guest_owned WHERE target = 'property')
  UNION SELECT subject_id FROM listing_reviews WHERE listing_id IN (SELECT id FROM _guest_owned WHERE target = 'listing');
DELETE FROM conversations c USING _guest_owned g
 WHERE (c.advert_kind = g.target::text AND c.advert_id = g.id) OR (g.target = 'request' AND c.request_id = g.id);
DELETE FROM advert_contacts a USING _guest_owned g WHERE a.kind = g.target::text AND a.advert_id = g.id;
DELETE FROM notifications WHERE legacy_date_text = (SELECT v FROM _tag);
DELETE FROM _rated WHERE id IN (SELECT id FROM _seeded);
DELETE FROM notifications WHERE actor_id IN (SELECT id FROM _seeded) OR target_id IN (SELECT id FROM _seeded_content);
DELETE FROM save_notices WHERE target_id IN (SELECT id FROM _seeded_content) OR target_id IN (SELECT id FROM _seeded);
DELETE FROM contractor_jobs_done j USING engagements e WHERE j.engagement_id = e.id
   AND (e.customer_id IN (SELECT id FROM _seeded) OR e.contractor_id IN (SELECT id FROM _seeded)
        OR e.request_id IN (SELECT id FROM _guest_owned WHERE target = 'request'));
DELETE FROM rate_limits r WHERE EXISTS (SELECT 1 FROM _seeded s WHERE r.key LIKE '%' || s.id::text || '%');
DELETE FROM accounts WHERE id IN (SELECT id FROM _seeded);
DELETE FROM requests WHERE id IN (SELECT id FROM _guest_owned WHERE target = 'request');
DELETE FROM properties WHERE id IN (SELECT id FROM _guest_owned WHERE target = 'property');
DELETE FROM listings WHERE id IN (SELECT id FROM _guest_owned WHERE target = 'listing');
DELETE FROM account_ratings WHERE account_id IN (SELECT id FROM _rated) AND project_count = 0 AND property_count = 0 AND good_count = 0;
DROP TABLE _seeded_content;
DROP TABLE _rated;
DROP TABLE _guest_owned;
DROP TABLE _seeded;
DROP TABLE _tag;
