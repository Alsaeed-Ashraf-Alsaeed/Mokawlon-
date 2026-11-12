-- منصة مقاولون — removes every row the demo seed made, by its tag (accounts.legacy_serial = 'demo-seed:v1'). Run by seed.mjs
-- inside a transaction that has declared app.role = etl (`down`, or the first step of `up`), never on its own.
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
CREATE TEMP TABLE _seeded ON COMMIT DROP AS SELECT id FROM accounts WHERE legacy_serial = 'demo-seed:v1';
CREATE TEMP TABLE _seeded_content ON COMMIT DROP AS
  SELECT 'property'::notification_target AS target, p.id FROM properties p WHERE p.owner_id IN (SELECT id FROM _seeded)
  UNION ALL SELECT 'request', r.id FROM requests r WHERE r.customer_id IN (SELECT id FROM _seeded)
  UNION ALL SELECT 'listing', l.id FROM listings l WHERE l.owner_id IN (SELECT id FROM _seeded)
  UNION ALL SELECT 'sponsoredAd', s.id FROM sponsored_ads s WHERE s.publisher_id IN (SELECT id FROM _seeded);
DELETE FROM content_views v USING _seeded_content c WHERE v.target = c.target AND v.content_id = c.id;
DELETE FROM content_view_counts v USING _seeded_content c WHERE v.target = c.target AND v.content_id = c.id;
DELETE FROM account_moderation WHERE account_id IN (SELECT id FROM _seeded) OR by_id IN (SELECT id FROM _seeded);
DELETE FROM account_consents WHERE account_id IN (SELECT id FROM _seeded);
DELETE FROM outbox o WHERE (o.aggregate = 'notification' AND o.payload->>'account' IN (SELECT id::text FROM _seeded))
                        OR (o.aggregate = 'account' AND o.aggregate_id IN (SELECT id::text FROM _seeded));
DELETE FROM accounts WHERE id IN (SELECT id FROM _seeded);
DROP TABLE _seeded_content;
DROP TABLE _seeded;
