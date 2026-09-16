// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0207_board_views_deal_status_in.sql`.
//
// A ROW-SET CHANGE ON TWO PUBLIC VIEWS, so what is tested is which rows each role
// sees, not only the plan the change was made for (`mokawlon-84`'s five checks):
//   1. security_invoker survives the replace, read from the catalogue;
//   2. the column lists and the grants are the ones the views had;
//   3. the statuses shown and hidden are LITERALS here, with what each does;
//   4. every role sees, through the new view, exactly the rows the old condition
//      gave it, on one fixture holding every status, a pending advert, a suspended
//      owner and a moderator — and analytics, which cannot read either view, is
//      still refused;
//   5. the guard on the enums compares a literal with the catalogue — never with the
//      view it guards.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

// 3. WHAT EACH BOARD SHOWS. Editing these changes what two public boards publish.
//    reserved: still on the board, marked as reserved. closed / sold: taken off.
const BOARDS = {
  properties_live: { table: 'properties', type: 'property_deal_status', shown: ['available', 'reserved'], hidden: ['closed'] },
  listings_live: { table: 'listings', type: 'listing_deal_status', shown: ['available', 'reserved'], hidden: ['sold'] },
};

// 2. What the views carried before this migration, written out.
const COLUMNS = {
  properties_live: 'id,owner_id,slug,title,description,contact_phone,advertiser_role,property_type,offer_type,'
    + 'offer_group,city_id,region_id,district_id,district_raw,location,location_url,national_address,area,price,'
    + 'price_negotiable,specs,ad_license_number,ad_license_expiry,fal_license_number,extra_license_number,'
    + 'has_disputes,rights_notes,status,deal_status,is_active,posted_at,legacy_date_text,expires_at,updated_at,'
    + 'deleted_at,licence_retired_at,licence_retired_expiry,rooms,bedrooms,bathrooms,floors',
  listings_live: 'id,owner_id,slug,migrated,contact_phone,title,description,category_key,offer_type,offer_group,'
    + 'was_large_equipment,condition,brand,model,quantity,unit_key,unit_raw,min_order,price,price_unit,'
    + 'price_negotiable,price_text,vat_included,city_id,region_id,district_id,district_raw,location,location_url,'
    + 'delivery_scope,delivery_available,specs,status,deal_status,is_active,posted_at,legacy_date_text,expires_at,'
    + 'updated_at,deleted_at,brand_folded',
};
const ACL = '{mokawlon_owner=arwdDxtm/mokawlon_owner,mokawlon_app=arwd/mokawlon_owner,mokawlon_ro=r/mokawlon_owner}';

// 4. The conditions the views had before 0207, verbatim but for `deal_status`.
const OLD_WHERE = {
  properties_live: `p.status = 'approved' AND p.is_active AND p.deal_status <> 'closed' AND p.deleted_at IS NULL
     AND (p.expires_at IS NULL OR p.expires_at > now())
     AND (p.offer_group = 'wanted' OR (p.ad_license_expiry IS NOT NULL
          AND p.ad_license_expiry > (now() AT TIME ZONE 'Asia/Riyadh')::date))
     AND p.owner_visible`,
  listings_live: `p.status = 'approved' AND p.is_active AND p.owner_visible AND p.deal_status <> 'sold'
     AND p.deleted_at IS NULL AND (p.expires_at IS NULL OR p.expires_at > now())`,
};

let db, app, ro;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  app = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_app') });
  await app.connect();
  ro = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_ro') });
  await ro.connect();
});
after(async () => { await db?.end(); await app?.end(); await ro?.end(); });

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0]?.v;

describe('the views keep what they had', () => {
  for (const view of Object.keys(BOARDS)) {
    test(`${view}: security_invoker, its columns and its grants`, async () => {
      const r = (await db.query(
        `SELECT c.reloptions, c.relacl::text AS acl,
                (SELECT string_agg(attname, ',' ORDER BY attnum) FROM pg_attribute
                  WHERE attrelid = c.oid AND attnum > 0 AND NOT attisdropped) AS cols
           FROM pg_class c WHERE c.oid = $1::regclass`, [view])).rows[0];
      assert.ok((r.reloptions ?? []).includes('security_invoker=true'), `${view} lost security_invoker`);
      assert.equal(r.cols, COLUMNS[view]);
      assert.equal(r.acl, ACL);
    });
  }
});

describe('5. every status is on one side, written out', () => {
  for (const [view, b] of Object.entries(BOARDS)) {
    test(`${b.type} holds exactly the statuses ${view} shows and hides`, async () => {
      // An `ALTER TYPE … ADD VALUE` reds here until somebody decides which side it is on.
      const values = (await db.query(`SELECT unnest(enum_range(NULL::${b.type}))::text AS v`)).rows.map((r) => r.v);
      assert.deepEqual([...values].sort(), [...b.shown, ...b.hidden].sort());
    });
  }
});

describe('4. every role sees, through each view, the rows the old condition gave it', () => {
  let owner, suspended, moderator, modSession;
  const slugs = { properties_live: [], listings_live: [] };

  before(async () => {
    const acct = async (tag) => (await db.query(
      `INSERT INTO accounts (phone, name, slug) VALUES ($1, 'مالك', $2) RETURNING id`,
      [`+9665520700${tag}`, `own-0207-${tag}`])).rows[0].id;
    owner = await acct('1'); suspended = await acct('2'); moderator = await acct('3');
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [moderator]);
    modSession = (await db.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`,
      [moderator])).rows[0].id;
    await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at)
                    VALUES ($1, $2, now() + interval '1 hour')`, [moderator, modSession]);

    const property = async (who, slug, deal, approved) => {
      await db.query('BEGIN');
      const id = (await db.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group,
                                 ad_license_number, ad_license_expiry, deal_status)
         VALUES ($1, $2, 'فيلا للبيع', 'villa', 'sale', 'sale', '7200077', '2999-01-01', $3) RETURNING id`,
        [who, slug, deal])).rows[0].id;
      await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
        ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
      await db.query('COMMIT');
      if (approved) {
        await db.query(`UPDATE properties SET status = 'approved', reviewed_at = now(),
                          expires_at = now() + interval '60 days' WHERE id = $1`, [id]);
      }
      slugs.properties_live.push(slug);
    };
    const listing = async (who, slug, deal, approved) => {
      await db.query('BEGIN');
      const id = (await db.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, deal_status)
         VALUES ($1, $2, 'شيول للبيع', 'excavator', 'sale', 'sale', $3) RETURNING id`, [who, slug, deal])).rows[0].id;
      await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://x/1.webp')`, [id]);
      await db.query('COMMIT');
      if (approved) {
        await db.query(`UPDATE listings SET status = 'approved', reviewed_at = now(),
                          expires_at = now() + interval '60 days' WHERE id = $1`, [id]);
      }
      slugs.listings_live.push(slug);
    };
    for (const deal of ['available', 'reserved', 'closed']) await property(owner, `p0207-${deal}`, deal, true);
    for (const deal of ['available', 'reserved', 'sold']) await listing(owner, `l0207-${deal}`, deal, true);
    await property(owner, 'p0207-pending', 'available', false);
    await listing(owner, 'l0207-pending', 'available', false);
    await property(suspended, 'p0207-suspended', 'available', true);
    await listing(suspended, 'l0207-suspended', 'available', true);
    await db.query(`UPDATE accounts SET suspended_at = now(), suspension_reason = 'تجربة' WHERE id = $1`, [suspended]);
  });

  /** The roles, each as a function running a query in its own context. */
  const ROLES = {
    anonymous: (sql, p) => within(app, { role: 'anon' }, sql, p),
    owner: (sql, p) => within(app, { role: 'user', account: owner }, sql, p),
    'suspended owner': (sql, p) => within(app, { role: 'user', account: suspended }, sql, p),
    moderator: (sql, p) => within(app, { role: 'moderator', account: moderator, session: modSession }, sql, p),
    analytics: async (sql, p) => (await ro.query(sql, p)).rows,
  };
  async function within(client, ctx, sql, p) {
    await client.query('BEGIN');
    try {
      await client.query(`SELECT set_config('app.role', $1, true), set_config('app.account_id', $2, true),
                                 set_config('app.session_id', $3, true)`,
        [ctx.role, ctx.account ?? '', ctx.session ?? '']);
      return (await client.query(sql, p)).rows;
    } finally { await client.query('ROLLBACK'); }
  }

  for (const [view, b] of Object.entries(BOARDS)) {
    // ANALYTICS CANNOT READ EITHER VIEW, before this migration or after: the views
    // select columns analytics holds no grant on, and schema-audit declares both in
    // ANALYTICS_CANNOT_READ. 0207 changes no grant, so the outcome for that role is the
    // refusal, unchanged.
    test(`${view} as analytics: still refused, as schema-audit declares`, async () => {
      await assert.rejects(() => ro.query(`SELECT slug FROM ${view} LIMIT 1`), (e) => e.code === '42501');
    });

    for (const role of Object.keys(ROLES).filter((r) => r !== 'analytics')) {
      test(`${view} as ${role}`, async () => {
        const mine = slugs[view];
        const now = (await ROLES[role](`SELECT slug FROM ${view} WHERE slug = ANY($1) ORDER BY slug`, [mine]))
          .map((r) => r.slug);
        const was = (await ROLES[role](`SELECT p.slug FROM ${b.table} p WHERE ${OLD_WHERE[view]} AND p.slug = ANY($1)
                                         ORDER BY p.slug`, [mine])).map((r) => r.slug);
        assert.deepEqual(now, was, `${role} sees different rows through the new ${view}`);
        // And the rows are the shown statuses of the live owner's approved adverts —
        // never a hidden status, a pending advert or the suspended owner's.
        const prefix = view === 'properties_live' ? 'p0207-' : 'l0207-';
        assert.deepEqual(now, b.shown.map((s) => `${prefix}${s}`).sort());
      });
    }

    test(`CONTROL for ${view}: the roles really differ on the base table`, async () => {
      // Otherwise "every role agrees" could be every role reading as the same one.
      const count = async (role) => (await ROLES[role](
        `SELECT count(*)::int AS n FROM ${b.table} WHERE slug = ANY($1)`, [slugs[view]]))[0].n;
      const anon = await count('anonymous');
      const own = await count('owner');
      const mod = await count('moderator');
      assert.ok(own > anon, `the owner sees ${own} and anonymous ${anon}: the owner arm did not apply`);
      assert.ok(mod > anon, `the moderator sees ${mod} and anonymous ${anon}: the moderator arm did not apply`);
    });
  }
});
