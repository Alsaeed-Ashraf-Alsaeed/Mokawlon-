// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Drift tests for `migrations/0015_enums.sql`.
//
// `firestore.rules:1558-1562` states the problem these exist to solve:
//
//   "A value added to the enum and not added here is a notification the app
//    composes and the database refuses."
//
// That is a comment asking a human to remember. This is the same requirement
// with a test behind it: the Dart `enum` declarations are read out of
// `mobile-app/lib/**` at run time and compared to the Postgres types, value
// for value and in order.
//
// Order is part of the contract. Enum values sort in declaration order, so
// `ORDER BY status` returns the lifecycle rather than the alphabet — a moderator
// queue ordered pending, open, inProgress reads correctly only because the
// declaration says so.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');

/** Every `enum Name { a, b, c }` under a directory, values in declaration order. */
function dartEnums(dir) {
  const found = new Map();
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name.endsWith('.dart')) {
        const src = readFileSync(p, 'utf8');
        for (const m of src.matchAll(/\benum\s+(\w+)\s*\{(.*?)\}/gs)) {
          // Enhanced enums put constructors after a `;`; the values come first,
          // and a value may carry arguments — `pending('قيد المراجعة')`.
          const body = m[2].replace(/\/\/[^\n]*/g, '').split(';')[0];
          const values = body.split(',')
            .map((v) => v.trim().split('(')[0].trim())
            .filter((v) => /^\w+$/.test(v));
          if (values.length && !found.has(m[1])) found.set(m[1], values);
        }
      }
    }
  };
  walk(join(REPO, dir));
  return found;
}

const DART = dartEnums('mobile-app/lib');

/**
 * Postgres enum name -> the Dart declaration it is a port of.
 *
 * A type absent from this table is one with no Dart counterpart, and each is
 * accounted for by name in the last describe block — an enum nobody can point
 * at a source for is an enum somebody invented, and this is where that shows.
 */
const PORTS = {
  request_status:        'AskedServiceStatus',
  application_status:    'ServiceApplicationStatus',
  visit_status:          'SiteVisitStatus',
  round_kind:            'RoundKind',
  negotiation_status:    'NegotiationStatus',
  quote_materials:       'QuoteMaterials',
  quote_vat:             'QuoteVat',
  party_role:            'RoundBy',
  review_criterion:      'ReviewCriterion',
  moderation_status:     'PropertyStatus',
  property_deal_status:  'PropertyDealStatus',
  listing_deal_status:   'ListingDealStatus',
  advertiser_role:       'AdvertiserRole',
  ad_kind:               'SponsoredAdKind',
  listing_condition:     'ListingCondition',
  price_unit:            'ListingPriceUnit',
  delivery_scope:        'ListingDeliveryScope',
  verification_status:   'VerificationStatus',
  verification_document: 'VerificationDocument',
  report_kind:           'ReportedContentKind',
  report_reason:         'ReportReason',
  report_status:         'ReportStatus',
  complaint_status:      'ComplaintStatus',
  complaint_category:    'ComplaintCategory',
  complaint_action:      'ComplaintAction',
  notification_type:     'NotificationType',
};

let db, pgEnums;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  const { rows } = await db.query(`
    SELECT t.typname, array_agg(e.enumlabel::text ORDER BY e.enumsortorder) AS values
      FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
      JOIN pg_namespace n ON n.oid = t.typnamespace
     WHERE n.nspname = 'public' GROUP BY t.typname`);
  pgEnums = new Map(rows.map((r) => [r.typname, r.values]));
});
after(() => db?.end());

// ---------------------------------------------------------------------------

describe('every ported enum still matches its Dart declaration', () => {
  for (const [pgName, dartName] of Object.entries(PORTS)) {
    test(`${pgName} = ${dartName}`, () => {
      const dart = DART.get(dartName);
      assert.ok(dart, `${dartName} not found in mobile-app/lib — renamed?`);
      const pg = pgEnums.get(pgName);
      assert.ok(pg, `${pgName} is not a Postgres type`);
      assert.deepEqual(pg, dart,
        `${pgName} and ${dartName} disagree — values or order`);
    });
  }
});

describe('the lifecycles sort in declaration order, not alphabetically', () => {
  test('a request queue reads pending, open, inProgress, …', async () => {
    const { rows } = await db.query(`
      SELECT unnest(enum_range(NULL::request_status))::text AS v`);
    assert.deepEqual(rows.map((r) => r.v),
      ['pending', 'open', 'inProgress', 'completed', 'closed', 'rejected']);
    // Alphabetical would put `closed` first and `pending` fourth.
    assert.notDeepEqual(rows.map((r) => r.v), [...rows.map((r) => r.v)].sort());
  });

  test('a payment plan advances pending → inProgress → submitted → approved → paid', async () => {
    const { rows } = await db.query(`
      SELECT unnest(enum_range(NULL::stage_status))::text AS v`);
    assert.deepEqual(rows.map((r) => r.v),
      ['pending', 'inProgress', 'submitted', 'approved', 'paid']);
    assert.equal((await db.query(
      `SELECT ('paid'::stage_status > 'approved'::stage_status) AS v`)).rows[0].v, true);
  });

  test('`none` is last in complaint_action — it is the absence of one', async () => {
    const values = pgEnums.get('complaint_action');
    assert.equal(values.at(-1), 'none');
    assert.equal(values.length, 14);
  });
});

describe('the three vocabularies that had no Dart enum', () => {
  test('registry_outcome is the six the Wathq client can return', () => {
    // backend/functions/wathq.js `Outcome`. There is deliberately no `notChecked`:
    // "the scan has not run" is the column being NULL, and conflating the two
    // makes a registry that was unreachable indistinguishable from one nobody
    // asked.
    const outcomes = [...read('backend/functions/wathq.js')
      .matchAll(/^\s{2}[A-Z_]+:\s*'([a-zA-Z]+)',/gm)].map((m) => m[1]);
    assert.deepEqual(pgEnums.get('registry_outcome'), outcomes);
    assert.ok(!pgEnums.get('registry_outcome').includes('notChecked'));
  });

  test('complaint_actor is the two the register writes', () => {
    const actors = [...new Set([...read('backend/functions/complaints.js')
      .matchAll(/actor:\s*'(\w+)'/g)].map((m) => m[1]))].sort();
    assert.deepEqual([...pgEnums.get('complaint_actor')].sort(), actors);
  });

  test('otp_channel is what requestOtp accepts', () => {
    // `const channel = requested === 'sms' ? 'sms' : 'whatsapp';`
    assert.match(read('backend/functions/index.js'), /requested === 'sms' \? 'sms' : 'whatsapp'/);
    assert.deepEqual(pgEnums.get('otp_channel'), ['whatsapp', 'sms']);
  });
});

describe('what firestore.rules re-types by hand', () => {
  const rules = read('firestore.rules');

  test('notification_type matches the list the rules will accept', () => {
    const block = /request\.resource\.data\.type in \[([\s\S]*?)\]/.exec(rules);
    assert.ok(block, 'the notification type allowlist moved');
    const listed = [...block[1].matchAll(/'([a-zA-Z]+)'/g)].map((m) => m[1]);
    // The four DEAL types (0395), `moderation` (0404) and `projectMilestone` (0481) are the server's alone: nothing on Firestore
    // creates them, so the client-write allowlist does NOT carry them, and this pin holds that — widening it would let any
    // Firestore client write a deal notice, a milestone's, or one that looks like the administration's, into another account's inbox.
    const SERVER_ONLY = ['dealProposed', 'dealConfirmed', 'dealDeclined', 'propertyRated', 'moderation', 'projectMilestone'];
    assert.deepEqual(pgEnums.get('notification_type').filter((t) => !SERVER_ONLY.includes(t)), listed);
    for (const t of SERVER_ONLY) assert.ok(!listed.includes(t), `${t} must stay out of the client-write allowlist`);
  });

  test('notification_target matches, and the seventh, chat, is the Postgres inbox\'s alone', () => {
    const block = /isOneOfOrNull\('targetType',\s*\[([\s\S]*?)\]\)/.exec(rules);
    assert.ok(block, "the targetType allowlist moved");
    const listed = [...block[1].matchAll(/'([a-zA-Z]+)'/g)].map((m) => m[1]);
    // The Dart declares a seventh, `chat`. On Firestore it rides on push payloads only and is never written to the inbox, because
    // chat creates no notification documents, so the rules' allowlist stays six. Postgres added it LAST (0449): since 0450 a
    // notice about a deal opens the chat the deal is in, by the conversation's id.
    assert.deepEqual(pgEnums.get('notification_target'), [...listed, 'chat']);
    assert.ok(read('mobile-app/lib/data/models/notification_model.dart')
      .includes("static const String chat = 'chat'"));
    assert.ok(!listed.includes('chat'), 'a Firestore client may now write a chat target into an inbox');
  });
});

describe('the deliberate divergences, so they are decisions and not drift', () => {
  test('deal status is two enums, because a property closes and a listing sells', () => {
    assert.deepEqual(pgEnums.get('property_deal_status'), DART.get('PropertyDealStatus'));
    assert.deepEqual(pgEnums.get('listing_deal_status'), DART.get('ListingDealStatus'));
    // Merged into one four-value type, a query for sold properties would
    // return silence instead of an error.
    assert.ok(!pgEnums.get('property_deal_status').includes('sold'));
    assert.ok(!pgEnums.get('listing_deal_status').includes('closed'));
  });

  test('one moderation_status covers three identical Dart declarations', () => {
    for (const name of ['PropertyStatus', 'ListingStatus', 'SponsoredAdStatus']) {
      assert.deepEqual(DART.get(name), pgEnums.get('moderation_status'), name);
    }
  });

  test('materials and VAT are asked in opposite orders, and keep them', () => {
    assert.deepEqual(pgEnums.get('quote_materials'), ['unspecified', 'included', 'excluded']);
    assert.deepEqual(pgEnums.get('quote_vat'), ['unspecified', 'excluded', 'included']);
  });

  test('every type with no Dart source is named and accounted for', () => {
    // `upload_kind` (0230) is invented too: the live app has no enum for it — each screen
    // calls its own uploader — and the four kinds are the store's prefixes (plan §8).
    // `notification_place` (0374) is the server's: what a tap opens when a notice is about no row. Its source is core's
    // NOTIFICATION_PLACES, which 0374's test holds it equal to; the app reads the names as targetType.
    // `property_deal_state` (0396) is the server's: how a property deal stands. The apps read the strings off the deal
    // route's answer; its source is core's DEAL_STATES, which 0396's test holds it equal to.
    const invented = ['request_photo_kind', 'saved_kind', 'device_platform', 'outbox_status', 'upload_kind', 'notification_place',
      'property_deal_state'];
    const external = ['registry_outcome', 'complaint_actor', 'otp_channel', 'notification_target'];
    // `stage_status` (0015) is the payment plan's stage lifecycle. Its Dart enum, `StageStatus`, left with the plan's app code
    // (pathwalk D3; owner, 27 Nov 2026: «the payemnt plan remove it»); the type stays with the plan's kept rows (erase nothing,
    // 17 Sep), and its order is held above. Retired, so it is not a port: a Dart enum of that name coming back is a port again.
    const retired = { stage_status: 'StageStatus' };
    for (const [pgName, dartName] of Object.entries(retired)) {
      assert.ok(pgEnums.has(pgName), `${pgName} is kept with the plan's rows`);
      assert.ok(!DART.has(dartName), `${dartName} is back in mobile-app/lib: put ${pgName} back in PORTS`);
    }
    const accounted = new Set([...Object.keys(PORTS), ...invented, ...external, ...Object.keys(retired)]);
    const orphans = [...pgEnums.keys()].filter((n) => !accounted.has(n));
    assert.deepEqual(orphans, [],
      `these enums have no stated source: ${orphans.join(', ')}`);
  });
});
