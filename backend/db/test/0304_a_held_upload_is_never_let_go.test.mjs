// منصة مقاولون — 0304: a held upload is never let go (H4i-3). The invariant on the data; the one
// release door, the owner's; rev's multi-holder artefact — one upload on two rows, one row changed —
// on each family of site; every site releasing IN THE SAME CALL once nothing holds the upload; and the
// catalogue pin on who writes a let-go.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { letGoWhileHeld } from './held-upload.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const SELLER = '+966552160024';
let db, app, me, cityId, regionId;
let seq = 0;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  me = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'بائع', true) RETURNING id", [SELLER])).rows[0].id;
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [me]);
  ({ id: cityId, region_id: regionId } = (await db.query('SELECT id, region_id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0]);
});
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('DELETE FROM accounts WHERE phone = $1', [SELLER]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** As the APP ROLE, signed in as the seller — the connection every door is reached from. */
const asApp = async (sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [me]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r.rows[0];
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const codeOf = async (run) => { try { await run(); return null; } catch (e) { return [e.code, e.constraint ?? null]; } };
/** A finished public upload of the seller's. */
const upload = async () => {
  const n = ++seq;
  return (await db.query(
    `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at, public_url, public_key)
     VALUES ($1, 'public_image', $2, 'image/webp', 64, now(), $3, $4) RETURNING id`,
    [me, `incoming/${me}/h4i3-${process.pid}-${n}.webp`, `https://files.mokawlon.com/public/images/h4i3-${process.pid}-${n}.webp`,
      `public/images/h4i3-${process.pid}-${n}.webp`])).rows[0].id;
};
const state = async (u) => (await db.query('SELECT held_by, detached_at IS NOT NULL AS let_go FROM uploads WHERE id = $1', [u])).rows[0];
/** A `wanted` listing of the seller's — no photo floor, so a gallery can be emptied. */
const listing = async () => (await db.query(
  `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group)
   VALUES ($1, $2, 'مطلوب أسمنت للمشروع', 'cement', 'wantedBuy', 'wanted') RETURNING id`, [me, `h4i3-l-${process.pid}-${++seq}`])).rows[0].id;
const ad = async () => (await db.query(
  `INSERT INTO sponsored_ads (publisher_id, slug, title, details, city_id, region_id)
   VALUES ($1, $2, 'تشطيبات داخلية بالرياض', 'فريق كامل جاهز للتنفيذ خلال أسبوع.', $3, $4) RETURNING id`,
  [me, `h4i3-a-${process.pid}-${++seq}`, cityId, regionId])).rows[0].id;
const project = async () => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, city_id)
   VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس', 'pending', $3) RETURNING id`,
  [me, `h4i3-r-${process.pid}-${++seq}`, cityId])).rows[0].id;
const setListing = (id, ids) => asApp('SELECT outcome FROM listing_photos_set($1, $2::uuid[])', [id, ids]);
const setAd = (id, ids) => asApp('SELECT outcome FROM ad_photos_set($1, $2::uuid[])', [id, ids]);
const setProject = (id, site, insp = []) => asApp('SELECT outcome FROM request_photos_set($1, $2::uuid[], $3::uuid[])', [id, site, insp]);

describe('0304 the invariant is on the data', () => {
  test('a HELD upload cannot be let go, by any writer — an unheld one can, and the take-back is always allowed', async () => {
    const l = await listing();
    const held = await upload(), free = await upload();
    assert.equal((await setListing(l, [held])).outcome, 'set');
    assert.deepEqual(await state(held), { held_by: 1, let_go: false });
    // The owner — every privilege, no door — is refused the same as anybody.
    assert.deepEqual(await codeOf(() => db.query('UPDATE uploads SET detached_at = now() WHERE id = $1', [held])), ['23514', 'upload_still_held']);
    assert.deepEqual(await state(held), { held_by: 1, let_go: false });
    await db.query('UPDATE uploads SET detached_at = now() WHERE id = $1', [free]);
    assert.deepEqual(await state(free), { held_by: 0, let_go: true }, 'an upload nothing holds could not be let go');
    // 0296's take-back moves the other way, and nothing refuses it — EVEN WHILE THE UPLOAD IS HELD, the
    // one case that matters: the state is built past the trigger (the guard tests' way), then taken back.
    await letGoWhileHeld(db, held);
    assert.deepEqual(await state(held), { held_by: 1, let_go: true }, 'the fixture did not build the held-and-let-go state');
    await db.query('UPDATE uploads SET detached_at = NULL WHERE id = $1', [held]);
    assert.deepEqual(await state(held), { held_by: 1, let_go: false });
  });

  test('the release door is the OWNER\'S — no role may call it — runs as its owner with its path pinned, and lets go of exactly what nothing holds', async () => {
    const { rows: [g] } = await db.query(`SELECT has_function_privilege('mokawlon_app', 'uploads_release(uuid[])', 'EXECUTE') AS app,
      has_function_privilege('mokawlon_worker', 'uploads_release(uuid[])', 'EXECUTE') AS worker,
      has_function_privilege('mokawlon_ro', 'uploads_release(uuid[])', 'EXECUTE') AS ro,
      has_function_privilege('public', 'uploads_release(uuid[])', 'EXECUTE') AS pub,
      p.prosecdef AS definer, p.proconfig AS config FROM pg_proc p WHERE p.oid = 'uploads_release(uuid[])'::regprocedure`);
    assert.deepEqual(g, { app: false, worker: false, ro: false, pub: false, definer: true, config: ['search_path=public'] });
    assert.equal((await codeOf(() => asApp("SELECT uploads_release(ARRAY[gen_random_uuid()])")))?.[0], '42501', 'the app reached the release door');
    const l = await listing();
    const held = await upload(), free = await upload(), gone = await upload();
    await setListing(l, [held]);
    await db.query('UPDATE uploads SET detached_at = now() WHERE id = $1', [gone]);
    const { rows: [r] } = await db.query('SELECT released FROM uploads_release($1::uuid[])', [[held, free, gone]]);
    assert.equal(r.released, 1, 'only the upload nothing holds and nothing let go already');
    assert.deepEqual([await state(held), await state(free)], [{ held_by: 1, let_go: false }, { held_by: 0, let_go: true }]);
    for (const empty of [null, []]) assert.equal((await db.query('SELECT released FROM uploads_release($1::uuid[])', [empty])).rows[0].released, 0);
  });
});

describe('0304 rev\'s artefact: ONE UPLOAD ON TWO ROWS, one row changed', () => {
  test('a photo door: editing A without it keeps it for B, B saves unchanged, and B\'s own edit lets it go in that same call', async () => {
    const a = await listing(), b = await listing();
    const u = await upload();
    await setListing(a, [u]); await setListing(b, [u]);
    assert.deepEqual(await state(u), { held_by: 2, let_go: false });
    assert.equal((await setListing(a, [])).outcome, 'set');
    assert.deepEqual(await state(u), { held_by: 1, let_go: false }, 'A\'s edit let go of an upload B still shows');
    assert.equal((await setListing(b, [u])).outcome, 'set', 'B could not be saved unchanged — the upload it shows was let go');
    assert.equal((await setListing(b, [])).outcome, 'set');
    assert.deepEqual(await state(u), { held_by: 0, let_go: true }, 'the last holder\'s edit did not let it go in the same call');
  });

  test('a withdrawal: withdrawing A keeps the upload for B, and B still saves', async () => {
    const a = await listing(), b = await listing();
    const u = await upload();
    await setListing(a, [u]); await setListing(b, [u]);
    assert.equal(await asApp('SELECT listing_withdraw($1) AS v', [a]).then((r) => r.v), 'withdrawn');
    assert.deepEqual(await state(u), { held_by: 1, let_go: false }, 'withdrawing A let go of an upload B still shows');
    assert.equal((await setListing(b, [u])).outcome, 'set');
    assert.equal(await asApp('SELECT listing_withdraw($1) AS v', [b]).then((r) => r.v), 'withdrawn');
    assert.deepEqual(await state(u), { held_by: 0, let_go: true }, 'the last holder\'s withdrawal did not let it go');
  });

  test('across families: a portfolio entry and an announcement share an upload — removing the entry keeps it; the announcement\'s own edit lets it go', async () => {
    const u = await upload();
    const added = await asApp("SELECT * FROM portfolio_add(ARRAY[$1]::uuid[], 'مشروع سابق', '', NULL, NULL, NULL)", [u]);
    assert.equal(added.outcome, 'added', JSON.stringify(added));
    const x = await ad();
    assert.equal((await setAd(x, [u])).outcome, 'set');
    const row = (await db.query('SELECT id FROM contractor_portfolio WHERE upload_id = $1', [u])).rows[0].id;
    assert.equal(await asApp('SELECT portfolio_remove($1) AS v', [row]).then((r) => r.v), 'removed');
    assert.deepEqual(await state(u), { held_by: 1, let_go: false }, 'removing the portfolio entry let go of an upload an announcement still shows');
    assert.equal((await setAd(x, [])).outcome, 'set');
    assert.deepEqual(await state(u), { held_by: 0, let_go: true });
  });
});

describe('0304 every site lets go IN THE SAME CALL once nothing holds the upload', () => {
  // A mis-ordered release (before the rows change) releases nothing, silently — the sweep would take
  // the upload a day later. So each site is asked right after its own call, never "eventually".
  const SITES = [
    ['listing_photos_set', async (u) => { const l = await listing(); await setListing(l, [u]); await setListing(l, []); }],
    ['listing_photos_put', async (u) => { const l = await listing(); await setListing(l, [u]); await asApp("SELECT outcome FROM listing_photos_put($1, '[]'::jsonb)", [l]); }],
    ['ad_photos_set', async (u) => { const x = await ad(); await setAd(x, [u]); await setAd(x, []); }],
    ['ad_photos_put', async (u) => { const x = await ad(); await setAd(x, [u]); await asApp("SELECT outcome FROM ad_photos_put($1, '[]'::jsonb)", [x]); }],
    ['request_photos_set', async (u) => { const p = await project(); await setProject(p, [u]); await setProject(p, []); }],
    ['request_photos_put', async (u) => { const p = await project(); await setProject(p, [], [u]); await asApp("SELECT outcome FROM request_photos_put($1, '[]'::jsonb, '[]'::jsonb)", [p]); }],
    ['listing_withdraw', async (u) => { const l = await listing(); await setListing(l, [u]); await asApp('SELECT listing_withdraw($1)', [l]); }],
    ['ad_withdraw', async (u) => { const x = await ad(); await setAd(x, [u]); await asApp('SELECT ad_withdraw($1)', [x]); }],
    ['request_withdraw', async (u) => { const p = await project(); await setProject(p, [u]); await asApp('SELECT request_withdraw($1)', [p]); }],
    ['account_photo_set', async (u) => { await asApp('SELECT * FROM account_photo_set($1)', [u]); await asApp('SELECT * FROM account_photo_set($1)', [await upload()]); }],
    ['account_photo_clear', async (u) => { await asApp('SELECT * FROM account_photo_set($1)', [u]); await asApp('SELECT account_photo_clear()'); }],
    ['portfolio_remove', async (u) => {
      await asApp("SELECT * FROM portfolio_add(ARRAY[$1]::uuid[], 'مشروع سابق', '', NULL, NULL, NULL)", [u]);
      const row = (await db.query('SELECT id FROM contractor_portfolio WHERE upload_id = $1', [u])).rows[0].id;
      await asApp('SELECT portfolio_remove($1)', [row]);
    }],
    // GALLERY-EDIT (0368): a picture the edit drops is let go in the same call; the cover stays.
    ['portfolio_photos_put', async (u) => {
      const keep = await upload();
      await asApp("SELECT * FROM portfolio_add(ARRAY[$1, $2]::uuid[], 'مشروع سابق', '', NULL, NULL, NULL)", [keep, u]);
      const row = (await db.query('SELECT id FROM contractor_portfolio WHERE upload_id = $1', [keep])).rows[0].id;
      await asApp('SELECT * FROM portfolio_photos_put($1, $2::jsonb)', [row, JSON.stringify([{ upload: keep }])]);
    }],
  ];
  for (const [site, run] of SITES) {
    test(`${site}`, async () => {
      const u = await upload();
      await run(u);
      assert.deepEqual(await state(u), { held_by: 0, let_go: true }, `${site} did not let go of the upload in its own call`);
    });
  }
  test('the rest are held in their own files, on the same terms', () => {
    // property_photos_set/put and property_withdraw (0246/0248, and 0302's per-board let-go), plan_stage_photos_set
    // (0268: the dropped picture let go right after the save), verification_withdraw (0110: let go right after the
    // withdrawal) — each asserts `detached_at` straight after its door. The mutation round moves each site's release
    // before its rows change and watches that assertion turn red. 0304's seventeen, and 0368's door after them.
    assert.equal(SITES.length + 5, 18);
  });
});

describe('0304 who writes a let-go — the catalogue pin, secondary to the trigger', () => {
  test('only the release door and the sweep set a let-go; uploads_hold writes it only as the take-back', async () => {
    const { rows } = await db.query(
      `SELECT p.proname AS f, p.prosrc AS src FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.prosrc ~* 'detached_at' ORDER BY 1`);
    // Measured when written: 18 functions mention detached_at. A floor under it, so an empty scan fails.
    assert.ok(rows.length >= 15, `only ${rows.length} functions mention detached_at — the scan saw nothing`);
    // A SET that assigns detached_at anything but NULL. A spelling scan, so it is the SECOND defence: the
    // trigger holds whatever the spelling; this names who is allowed to try.
    const setsIt = rows.filter((r) => /set\b[^;]*?\bdetached_at\s*=\s*(?!null\b)/is.test(r.src)).map((r) => r.f);
    assert.ok(setsIt.includes('uploads_release') && setsIt.includes('uploads_let_go'), 'the scan does not see the two writers it is about');
    assert.deepEqual(setsIt.filter((f) => !['uploads_release', 'uploads_let_go', 'uploads_hold'].includes(f)), [],
      'a function other than the release door and the sweep lets an upload go');
    const hold = rows.find((r) => r.f === 'uploads_hold').src;
    assert.match(hold, /detached_at = CASE WHEN held_by = 0 THEN NULL ELSE detached_at END/, 'uploads_hold writes a let-go other than the take-back');
  });

  test('THE SEVENTEEN BODIES ARE THEIR PREDECESSORS, REORDERED: each site\'s code is its latest migration\'s with only the let-go moved', async () => {
    const code = (s) => s.split('\n').map((l) => l.replace(/--.*$/, '').trimEnd()).filter((l) => l.trim() !== '').join('\n').replace(/\s+/g, ' ');
    const body = (file, name) => {
      const t = readFileSync(join(MIGRATIONS, file), 'utf8');
      // Either quoting: a body restated from pg_get_functiondef is dollar-quoted with $function$ (0376).
      // `public.` is optional: a body restated from pg_get_functiondef names its schema (0412).
      const m = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${name}\\(([\\s\\S]*?)\\$(\\w*)\\$([\\s\\S]*?)\\$\\2\\$;`).exec(t);
      assert.ok(m, `${name} not found in ${file}`);
      return code(m[3]);
    };
    const WAS = 'was uuid[];';
    // [name, predecessor, [the new text, the old text] pairs undone in order].
    const gallery = (t, fk, p, keepClause) => [
      [`was := ARRAY(SELECT i.upload_id FROM ${t} i WHERE i.${fk} = ${p} AND i.upload_id IS NOT NULL);`,
        `UPDATE uploads SET detached_at = now() WHERE id IN (SELECT i.upload_id FROM ${t} i WHERE i.${fk} = ${p} AND i.upload_id IS NOT NULL ${keepClause}) AND detached_at IS NULL;`],
      ['GET DIAGNOSTICS photos = ROW_COUNT; PERFORM uploads_release(was);', 'GET DIAGNOSTICS photos = ROW_COUNT;'],
      [` ${WAS}`, ''],
    ];
    const put = "AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v) WHERE (e.v->>'upload')::uuid = i.upload_id)";
    const withdraw = (t, fk) => [
      [`was := ARRAY(SELECT i.upload_id FROM ${t} i WHERE i.${fk} = p_id AND i.upload_id IS NOT NULL);`,
        `UPDATE uploads SET detached_at = now() WHERE id IN (SELECT i.upload_id FROM ${t} i WHERE i.${fk} = p_id AND i.upload_id IS NOT NULL) AND detached_at IS NULL;`],
      [`UPDATE ${t} SET upload_id = NULL WHERE ${fk} = p_id; PERFORM uploads_release(was);`, `UPDATE ${t} SET upload_id = NULL WHERE ${fk} = p_id;`],
      [` ${WAS}`, ''],
    ];
    const CASES = [
      ['listing_photos_set', '0239_listing_writes.sql', gallery('listing_images', 'listing_id', 'p_listing_id', 'AND NOT (i.upload_id = ANY (p_upload_ids))')],
      ['property_photos_set', '0246_property_photos_are_uploads.sql', gallery('property_images', 'property_id', 'p_property_id', 'AND NOT (i.upload_id = ANY (p_upload_ids))')],
      ['ad_photos_set', '0251_ad_photos_are_uploads.sql', gallery('sponsored_ad_images', 'ad_id', 'p_ad_id', 'AND NOT (i.upload_id = ANY (p_upload_ids))')],
      ['request_photos_set', '0254_request_photos_are_uploads.sql', gallery('request_photos', 'request_id', 'p_request_id', 'AND NOT (i.upload_id = ANY (wanted))')],
      ['listing_photos_put', '0302_an_edit_keeps_the_migrated_photographs.sql', gallery('listing_images', 'listing_id', 'p_listing_id', put)],
      ['property_photos_put', '0302_an_edit_keeps_the_migrated_photographs.sql', gallery('property_images', 'property_id', 'p_property_id', put)],
      ['ad_photos_put', '0302_an_edit_keeps_the_migrated_photographs.sql', gallery('sponsored_ad_images', 'ad_id', 'p_ad_id', put)],
      ['request_photos_put', '0302_an_edit_keeps_the_migrated_photographs.sql', gallery('request_photos', 'request_id', 'p_request_id',
        "AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_site || p_inspiration) AS e(v) WHERE (e.v->>'upload')::uuid = i.upload_id)")],
      ['plan_stage_photos_set', '0268_stage_evidence_is_checked_uploads.sql', gallery('plan_stage_photos', 'stage_id', 'p_stage', 'AND NOT (i.upload_id = ANY (p_uploads))')],
      ['listing_withdraw', '0241_listing_withdraw.sql', withdraw('listing_images', 'listing_id')],
      ['property_withdraw', '0248_property_withdraw.sql', withdraw('property_images', 'property_id')],
      ['ad_withdraw', '0252_ad_withdraw.sql', withdraw('sponsored_ad_images', 'ad_id')],
      ['request_withdraw', '0256_finishing_a_project_answers_one_thing.sql', withdraw('request_photos', 'request_id')],
      ['account_photo_set', '0235_profile_photo.sql', [
        ['UPDATE accounts SET image_url = pic.public_url, photo_upload_id = pic.id WHERE id = me; IF was IS NOT NULL THEN PERFORM uploads_release(ARRAY[was]); END IF;',
          'IF was IS NOT NULL THEN UPDATE uploads SET detached_at = now() WHERE id = was AND detached_at IS NULL; END IF; UPDATE accounts SET image_url = pic.public_url, photo_upload_id = pic.id WHERE id = me;']]],
      ['account_photo_clear', '0235_profile_photo.sql', [
        ["END IF; UPDATE accounts SET image_url = '', photo_upload_id = NULL WHERE id = me; IF was IS NOT NULL THEN PERFORM uploads_release(ARRAY[was]); END IF;",
          "END IF; IF was IS NOT NULL THEN UPDATE uploads SET detached_at = now() WHERE id = was AND detached_at IS NULL; END IF; UPDATE accounts SET image_url = '', photo_upload_id = NULL WHERE id = me;"]]],
      ['portfolio_remove', '0237_portfolio_writes.sql', [
        ['PERFORM uploads_release(ARRAY[was]);', 'UPDATE uploads SET detached_at = now() WHERE id = was AND detached_at IS NULL;']]],
      ['verification_withdraw', '0284_the_verdict_refuses_by_name_and_a_look_is_recorded.sql', [
        ['was := ARRAY(SELECT d.upload_id FROM verification_documents d WHERE d.account_id = me AND d.upload_id IS NOT NULL);',
          'UPDATE uploads SET detached_at = now() WHERE detached_at IS NULL AND id IN (SELECT d.upload_id FROM verification_documents d WHERE d.account_id = me AND d.upload_id IS NOT NULL);'],
        ['DELETE FROM verification_documents WHERE account_id = me; PERFORM uploads_release(was);', 'DELETE FROM verification_documents WHERE account_id = me;'],
        [` ${WAS}`, '']]],
    ];
    assert.equal(CASES.length, 17);
    // A LATER migration may replace one of the seventeen. It declares here what it added — one text, or
    // several, each exactly once — and the installed body must be its body, which, with those taken out
    // again, must be 0304's: so a later replace cannot change anything it does not declare, and cannot go
    // unnoticed either. A text it rewrote is declared as { now, was }: `now` exactly once, put back as `was`.
    // 0347 (W-13c): a changed gallery goes back for review — the gallery as it stood, read before the rows
    // change, and the four assignments of the row's publish trigger when the gallery as written differs.
    const review = (t, fk, p, parent) => {
      const gallery = `(SELECT jsonb_agg(jsonb_build_array(i.url, i.upload_id) ORDER BY i.ordinal) FROM ${t} i WHERE i.${fk} = ${p})`;
      return ['shown jsonb; ', `shown := ${gallery}; `,
        `IF ${gallery} IS DISTINCT FROM shown THEN UPDATE ${parent} SET status = 'pending', review_note = '', reviewed_at = NULL, `
        + `reviewed_by = NULL WHERE id = ${p} AND (status <> 'pending' OR review_note IS DISTINCT FROM '' OR reviewed_at IS NOT NULL `
        + 'OR reviewed_by IS NOT NULL); END IF; '];
    };
    const W13C = '0347_a_changed_gallery_goes_back_for_review.sql';
    // Found by its name, not its number: a migration that is renumbered to make room keeps its place here.
    const L1_FILE = readdirSync(MIGRATIONS).find((f) => f.endsWith('_serialising_work_on_an_account_does_not_hold_up_a_notice_to_it.sql'));
    assert.ok(L1_FILE, '0412 (L1) is not in the migrations directory under its name');
    const CUT_FILE = readdirSync(MIGRATIONS).find((f) => f.endsWith('_a_notice_quotes_a_title_cut_at_a_word.sql'));
    assert.ok(CUT_FILE, '0454 is not in the migrations directory under its name');
    const CLEARED_FILE = readdirSync(MIGRATIONS).find((f) => f.endsWith('_a_milestones_pictures_cleared_tell_the_customer.sql'));
    assert.ok(CLEARED_FILE, '0470 is not in the migrations directory under its name');
    const LATER = {
      // 0314: E5 refuses once the milestone is approved or paid (rev, E-3b-2 MEDIUM).
      // 0376 (NOTIFY-ALL B4): then tells the customer of the pictures, after the release. 0381 (G6): an addition after
      // the handover takes its evidence on a finished project. A chain: each step's body,
      // its declared additions taken out, is the step before's.
      plan_stage_photos_set: [['0314_a_milestones_evidence_is_the_record_once_approved.sql',
        "IF s.status IN ('approved', 'paid') THEN outcome := 'evidence_frozen'; RETURN; END IF; "],
        ['0376_the_other_side_of_a_quote_or_schedule_is_told.sql', "IF photos IS NOT NULL AND photos > 0 THEN INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system) SELECT r.customer_id, 'serviceRequested', 'صور جديدة لمرحلة في مشروعك', t.body, 'request', s.plan_id, me, false FROM requests r, (SELECT 'أضاف المقاول صورًا لمرحلة \"' || CASE WHEN length(s.title) > 40 THEN left(s.title, 40) || '...' ELSE s.title END || '\".' AS body) t WHERE r.id = s.plan_id AND r.customer_id <> me AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.account_id = r.customer_id AND n.actor_id = me AND n.title = 'صور جديدة لمرحلة في مشروعك' AND n.body = t.body AND n.target_id = s.plan_id AND n.created_at > now() - interval '15 minutes'); END IF; "],
        // 0381 (G6): the finished check reads the milestone's phase.
        ['0381_work_after_handover_is_its_own_phase.sql', ' AND NOT s.after_handover'],
        // 0454: the milestone's title quoted at its last whole word within forty, with «…» (notice_cut), for the cut at forty
        // with «...».
        [CUT_FILE, { now: 'notice_cut(s.title, 40)', was: "CASE WHEN length(s.title) > 40 THEN left(s.title, 40) || '...' ELSE s.title END" }],
        // 0470 (the owner, 16 Nov 2026: «tell everyone about everything»): the count of pictures before the save, and the customer
        // told when a save leaves none of them.
        [CLEARED_FILE, ['had_ int; ', 'had_ := (SELECT count(*) FROM plan_stage_photos i WHERE i.stage_id = p_stage); ',
          "ELSIF had_ > 0 THEN INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system) "
          + "SELECT r.customer_id, 'serviceRequested', 'حُذفت صور مرحلة في مشروعك', 'حذف المقاول صور مرحلة \"' || notice_cut(s.title, 40) || '\".', "
          + "'request', s.plan_id, me, false FROM requests r WHERE r.id = s.plan_id AND r.customer_id <> me; "]]],
      listing_photos_set: [W13C, review('listing_images', 'listing_id', 'p_listing_id', 'listings')],
      property_photos_set: [W13C, review('property_images', 'property_id', 'p_property_id', 'properties')],
      ad_photos_set: [W13C, review('sponsored_ad_images', 'ad_id', 'p_ad_id', 'sponsored_ads')],
      listing_photos_put: [W13C, review('listing_images', 'listing_id', 'p_listing_id', 'listings')],
      property_photos_put: [W13C, review('property_images', 'property_id', 'p_property_id', 'properties')],
      ad_photos_put: [W13C, review('sponsored_ad_images', 'ad_id', 'p_ad_id', 'sponsored_ads')],
      // 0365 (PORTFOLIO-GALLERY): a project's other pictures, read before the delete and let go after its cover.
      // 0368 (REVIEW-GE F4): and the profile, then the project, locked before that read.
      // 0370 (REPORT-HOLD): the project's open reports share-locked between the two, and every picture held for them
      // before the release.
      portfolio_remove: ['0370_a_reported_projects_photos_are_kept.sql', [' rest uuid[];',
        'PERFORM 1 FROM contractor_profiles WHERE account_id = me FOR UPDATE; ',
        "PERFORM 1 FROM reports r WHERE r.kind = 'ideaPhoto' AND r.content_id = p_id AND r.status = 'pending' AND EXISTS (SELECT 1 FROM contractor_portfolio p WHERE p.id = p_id AND p.account_id = me) FOR SHARE OF r; ",
        'PERFORM 1 FROM contractor_portfolio WHERE id = p_id AND account_id = me FOR UPDATE; ',
        'PERFORM portfolio_report_hold(p_id, array_append(rest, was)); ',
        'rest := ARRAY(SELECT x.upload_id FROM contractor_portfolio_photos x JOIN contractor_portfolio p ON p.id = x.portfolio_id WHERE x.portfolio_id = p_id AND p.account_id = me); ',
        ' IF cardinality(rest) > 0 THEN PERFORM uploads_release(rest); END IF;']],
      // 0390 (item 16): a project in progress answers 'hired' before anything is written — its status read with the lock.
      request_withdraw: ['0390_the_customer_cancels_a_hired_project.sql', [' st request_status;', ', status', ', st',
        " IF st = 'inProgress' THEN RETURN 'hired'; END IF;"]],
      // 0412 (L1): the account row is locked FOR NO KEY UPDATE instead of FOR UPDATE, so a notice written for the account does not queue
      // behind it. The two words «NO KEY » are the whole difference, so they are what it declares (once in each body).
      account_photo_set: [L1_FILE, 'NO KEY '],
      account_photo_clear: [L1_FILE, 'NO KEY '],
    };
    assert.equal(Object.keys(LATER).length, 11);
    // Dropped since, by the migration named: the payment plan's evidence door went in 0544 with the plan (pathwalk D5b; the
    // owner, 27 Nov 2026: «the payemnt plan remove it»). Found by its name, as the files above are.
    const RETIRED_FILE = readdirSync(MIGRATIONS).find((f) => f.endsWith('_the_payment_plan_is_retired_and_its_rows_are_kept.sql'));
    assert.ok(RETIRED_FILE, '0544 is not in the migrations directory under its name');
    assert.match(readFileSync(join(MIGRATIONS, RETIRED_FILE), 'utf8'), /^DROP FUNCTION plan_stage_photos_set\(uuid, uuid\[\]\);$/m);
    const DROPPED = { plan_stage_photos_set: RETIRED_FILE };
    const now = readFileSync(join(MIGRATIONS, '0304_a_held_upload_is_never_let_go.sql'), 'utf8');
    for (const [name, file, undo] of CASES) {
      const m = new RegExp(`CREATE OR REPLACE FUNCTION ${name}\\(([\\s\\S]*?)\\$\\$([\\s\\S]*?)\\$\\$;`).exec(now);
      assert.ok(m, `${name} is not replaced in 0304`);
      let s = code(m[2]);
      for (const [a, b] of undo) {
        assert.equal(s.split(a).length - 1, 1, `${name}: expected the new text exactly once: ${a}`);
        s = s.split(a).join(b);
      }
      assert.equal(s, body(file, name), `${name}: undoing the reorder does not give back ${file} — something else changed`);
      let latest = code(m[2]);
      const steps = !LATER[name] ? [] : Array.isArray(LATER[name][0]) ? LATER[name] : [LATER[name]];
      for (const [later, added] of steps) {
        const b = body(later, name);
        let less = b;
        for (const a of [added].flat()) {
          const [now, was] = typeof a === 'string' ? [a, ''] : [a.now, a.was];
          assert.equal(less.split(now).length - 1, 1, `${name}: ${later} does not add what it declares, exactly once: ${now}`);
          less = less.split(now).join(was);
        }
        assert.equal(less, latest, `${name}: ${later} changes more than it declares`);
        latest = b;
      }
      const rows = (await db.query(`SELECT prosrc FROM pg_proc WHERE proname = $1`, [name])).rows;
      if (DROPPED[name]) {
        // Its chain above still holds, since migrations are history; the database holds no such function.
        assert.deepEqual(rows, [], `${name}: ${DROPPED[name]} dropped it, and the database still has it`);
        continue;
      }
      assert.equal(rows.length, 1, `${name}: the database has ${rows.length} functions of that name`);
      assert.equal(code(rows[0].prosrc), latest, `${name}: the installed body is not its latest migration's`);
    }
    // CONTROL: the dropped one was walked, and it is the only one.
    assert.deepEqual(CASES.map(([n]) => n).filter((n) => DROPPED[n]), Object.keys(DROPPED));
  });
});
