// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The suite that connects as `mokawlon_app`.
//
// Every other test file connects as the owner, because the owner is what
// applies migrations and what the ETL will be. That is also why a whole class
// of defect was invisible to all of them: a grant only refuses the role it was
// taken away from, and the owner is not that role. Three separate reviews
// found holes here that 510 passing tests could not see —
//
//   * a milestone could be INSERTed already `paid`, or DELETEd to drive the
//     plan to complete, or moved to a stranger's plan by an UPDATE of
//     `plan_id`, because `plan_stages` accepted raw DML;
//   * `verification_record_registry()` would hand the verified badge to
//     whoever called it, and `verification_record_scan()` would reject a
//     competitor's pending request;
//   * `app.role` is a parameter any role may set, so every guard that opened
//     with `app_role() = 'etl'` had its door held open by the caller.
//
// — so this file exists to drive those paths as the role the application
// actually runs as, and to fail if any of them opens again.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER = databaseUrl();
const APP = OWNER.replace('mokawlon_owner', 'mokawlon_app');

let owner, app, ro, fixture;
before(async () => {
  owner = new pg.Client({ connectionString: OWNER });
  ro = new pg.Client({ connectionString: OWNER.replace('mokawlon_owner', 'mokawlon_ro') });
  app = new pg.Client({ connectionString: APP });
  await owner.connect();
  await app.connect();
  await ro.connect();
  await owner.query('TRUNCATE accounts, legacy_slugs CASCADE');
  // The truncate reaches `app_version` and `app_config` through `updated_by`.
  // Restored here so the suite does not finish with the force-update lever
  // empty — an assertion about a control over zero rows says nothing.
  await owner.query(`INSERT INTO app_version (platform, min_build) VALUES
    ('ios',0),('android',0),('web',0) ON CONFLICT DO NOTHING`);

  // One engagement with a two-milestone plan, built by the owner the way the
  // ETL will: a customer, a contractor, an approved application.
  const acc = async (p, n) => (await owner.query(
    `INSERT INTO accounts (phone, name) VALUES ($1,$2) RETURNING id`, [p, n])).rows[0].id;
  const customer = await acc('+966558800001', 'عميل');
  const contractor = await acc('+966558800002', 'مقاول');
  const stranger = await acc('+966558800003', 'غريب');
  await owner.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [contractor]);
  const city = (await owner.query("SELECT id, region_id FROM cities WHERE name_ar='الرياض'")).rows[0];

  const request = async (who) => (await owner.query(
    `INSERT INTO requests (customer_id, slug, details, city_id, region_id, status, published_at)
     -- Shaped like a real slug — Arabic words plus a six-character suffix —
     -- rather than 'req-' || gen_random_uuid(). A uuid has seventeen digits
     -- once the hyphens come out, so the ETL's slug check read it as a phone
     -- number and failed on every database this suite had touched, CI's
     -- included. The fixture is not the only place a uuid could reach a slug,
     -- so the check strips them too; this just stops the test manufacturing
     -- the one shape it is least like real data.
     VALUES ($1, 'تشطيب-شقة-' || substr(md5(random()::text), 1, 6),
             'تشطيب شقة كاملة بحي الملقا', $2, $3,
             'inProgress', now())
     RETURNING id`, [who, city.id, city.region_id])).rows[0].id;
  const mine = await request(customer);
  const theirs = await request(stranger);

  await owner.query('BEGIN');
  await owner.query("SELECT set_config('app.role','etl',true)");
  for (const [req, who] of [[mine, customer], [theirs, stranger]]) {
    // Filed, then approved — the approval trigger is what builds the
    // engagement, so an application inserted already approved has none.
    const app_id = (await owner.query(
      `INSERT INTO applications (request_id, contractor_id, price)
       VALUES ($1,$2,100000) RETURNING id`, [req, contractor])).rows[0].id;
    await owner.query(
      `UPDATE applications SET status='approved', decided_at=now() WHERE id=$1`, [app_id]);
    const eng = (await owner.query(
      `SELECT id FROM engagements WHERE application_id = $1`, [app_id])).rows[0].id;
    await owner.query(
      `INSERT INTO project_plans (request_id, contractor_id, engagement_id) VALUES ($1,$2,$3)`,
      [req, contractor, eng]);
    await owner.query(
      `INSERT INTO plan_stages (plan_id, ordinal, stage_key, title, amount)
       VALUES ($1, 1, 's1', 'الدفعة الأولى', 100000)`, [req]);
    void who;
  }
  await owner.query('COMMIT');
  fixture = { customer, contractor, stranger, mine, theirs };
});
after(async () => { await app?.end(); await ro?.end(); await owner?.end(); });

/** Runs `body` as the app role with a request context, and always rolls back.
 *
 *  `q` takes a savepoint per statement: a refusal aborts the transaction, and
 *  without one every later statement fails with `25P02` instead of on its own
 *  merits — which reads as "refused" and would let a real hole pass. */
async function asApp(accountId, role, body) {
  await app.query('BEGIN');
  await app.query("SELECT set_config('app.account_id',$1,true), set_config('app.role',$2,true)",
                  [accountId, role]);
  const q = async (sql, params) => {
    await app.query('SAVEPOINT s');
    try {
      const out = await app.query(sql, params);
      await app.query('RELEASE SAVEPOINT s');
      return out;
    } catch (e) { await app.query('ROLLBACK TO SAVEPOINT s'); throw e; }
  };
  try { return await body(q); } finally { await app.query('ROLLBACK'); }
}
const refused = (codes) => (e) => codes.includes(e.code);
/** 0491: the customer's door finishes alone only once the contractor can no longer answer. For a test of that door's own
 *  rules, the shared contractor is suspended for it, on the owner's connection, and back after. */
const whileContractorSuspended = async (body) => {
  await owner.query('UPDATE accounts SET suspended_at = now() WHERE id = $1', [fixture.contractor]);
  try { return await body(); } finally { await owner.query('UPDATE accounts SET suspended_at = NULL WHERE id = $1', [fixture.contractor]); }
};
/** 0521: a SUSPENDED contractor is refused the hire (`contractor_away`, the customer's move), and the customer's door finishes alone only for a suspended one (0491). So the two tests that do
 *  both hire first, with the contractor in good standing, and suspend them AFTER, in the same transaction: which only the owner's connection can do (the app role cannot write `accounts`, and
 *  a second connection waits on the hire's row locks). Everything the customer does in them is the customer's own session, as ever (`app.role` is user, `app.account_id` the customer's); only
 *  the connection is the owner's, for the one UPDATE. */
const asCustomerOnOwnerConnection = async (accountId, body) => {
  await owner.query('BEGIN');
  await owner.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)", [accountId]);
  const q = async (sql, params) => {
    await owner.query('SAVEPOINT s');
    try {
      const out = await owner.query(sql, params);
      await owner.query('RELEASE SAVEPOINT s');
      return out;
    } catch (e) { await owner.query('ROLLBACK TO SAVEPOINT s'); throw e; }
  };
  try { return await body(q); } finally { await owner.query('ROLLBACK'); }
};
const suspendNow = (q) => q('UPDATE accounts SET suspended_at = now() WHERE id = $1', [fixture.contractor]);
const one = async (sql, p = []) => (await owner.query(sql, p)).rows[0]?.v;

// ---------------------------------------------------------------------------

describe('the role the application runs as is not the owner', () => {
  test('it is a different role, and that is what these tests are for', async () => {
    assert.equal(await (async () => (await app.query('SELECT current_user AS v')).rows[0].v)(),
                 'mokawlon_app');
  });

  test('and it owns nothing', async () => {
    assert.equal(await one(`SELECT count(*)::int AS v FROM pg_class c
       JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relowner = 'mokawlon_app'::regrole`), 0);
  });
});

describe('the payment schedule takes no raw DML at all', () => {
  test('a milestone cannot be inserted already paid', async () => {
    await asApp(fixture.customer, 'user', async (q) => {
      await assert.rejects(() => q(
        `INSERT INTO plan_stages (plan_id, ordinal, stage_key, title, amount, status)
         VALUES ($1, 2, 's2', 'دفعة', 500000, 'paid')`, [fixture.mine]),
        refused(['42501']));
    });
  });

  test('nor inserted at all, which is what closes every variant of that', async () => {
    await asApp(fixture.customer, 'user', async (q) => {
      await assert.rejects(() => q(
        `INSERT INTO plan_stages (plan_id, ordinal, stage_key, title, amount)
         VALUES ($1, 3, 's3', 'دفعة', 1)`, [fixture.mine]), refused(['42501']));
    });
  });

  test('a milestone cannot be deleted to drive the plan to complete', async () => {
    // Deleting the last unpaid stage takes `n_open` to zero, which completes the
    // request, completes the engagement, and writes a jobs-done credit.
    await asApp(fixture.customer, 'user', async (q) => {
      await assert.rejects(() => q(
        'DELETE FROM plan_stages WHERE plan_id = $1', [fixture.mine]), refused(['42501']));
    });
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM contractor_jobs_done WHERE account_id=$1`,
      [fixture.contractor]), 0);
  });

  test('and it cannot be moved to somebody else’s plan', async () => {
    await asApp(fixture.customer, 'user', async (q) => {
      await assert.rejects(() => q(
        'UPDATE plan_stages SET plan_id = $1 WHERE plan_id = $2',
        [fixture.theirs, fixture.mine]), refused(['42501']));
    });
    const totals = (await owner.query(
      'SELECT request_id, total_amount FROM project_plans ORDER BY request_id')).rows;
    assert.deepEqual(totals.map((t) => Number(t.total_amount)), [100000, 100000]);
  });

  test('and a stranger cannot finish somebody else’s project', async () => {
    // The customer's «تم إنجاز المشروع» button. It writes the completed-job
    // credit a contractor's public count is built from, so who presses it
    // matters as much as the payment schedule does.
    await asApp(fixture.stranger, 'user', async (q) => {
      // BY ITS OWN CHECK. Until this function was granted to the app, this and
      // the two `plan_stage_move` tests below reached «permission denied for
      // function», which is also 42501 — so all three were green while testing
      // nothing. (`mokawlon-e6`.)
      //
      // 0256 CHANGED WHAT THIS REFUSAL LOOKS LIKE, and it makes e6's point sharper
      // rather than weaker. The door used to answer 42501 «belongs to the customer
      // who asked», which is the code a MISSING GRANT also produces — the exact
      // confusion that left this test green while measuring nothing. It now answers
      // 23503 with `CONSTRAINT = 'request_is_yours'`, which no permission failure
      // can produce, so the distinction e6 was defending is now structural.
      //
      // The reason for the change was a different defect: 42501 for «not yours» and
      // 23503 for «no such project» told a stranger which ids are real. Both are
      // 23503 now, and `0256_request_finish_and_withdraw.test.mjs` asserts they are
      // indistinguishable.
      await assert.rejects(() => q('SELECT request_complete($1)', [fixture.mine]),
        (e) => e.code === '23503' && e.constraint === 'request_is_yours');
    });
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM contractor_jobs_done WHERE account_id=$1`,
      [fixture.contractor]), 0);
  });

  test('the matrix still refuses a move by somebody who is not a party', async () => {
    const stage = await one('SELECT id AS v FROM plan_stages WHERE plan_id=$1', [fixture.mine]);
    await asApp(fixture.stranger, 'user', async (q) => {
      await assert.rejects(() => q(`SELECT plan_stage_move($1,'inProgress')`, [stage]),
        (e) => e.code === '42501' && e.constraint === 'plan_party');
    });
  });

  test('and a party moving it to the status it already holds is still a party check', async () => {
    // The matrix trigger is `WHEN (old.status IS DISTINCT FROM new.status)`, so
    // this route never fires it — the note and the photos would otherwise be
    // written by anyone.
    const stage = await one('SELECT id AS v FROM plan_stages WHERE plan_id=$1', [fixture.mine]);
    await asApp(fixture.stranger, 'user', async (q) => {
      await assert.rejects(() => q(
        `SELECT plan_stage_move($1,'pending','مذكرة من غريب')`, [stage]),
        (e) => e.code === '42501' && e.constraint === 'plan_party');
    });
  });

  test('the customer cannot finish a project whose plan still has money owed', async () => {
    // The two completion doors disagreed. `fixture.mine` has one milestone and
    // it is unpaid; the customer's «تم إنجاز المشروع» completed the hire and
    // wrote the contractor's credit anyway, and the contractor went on moving
    // milestones on the finished project. (`mokawlon-e6`.)
    await asApp(fixture.customer, 'user', async (q) => {
      // 0491: while the contractor can answer, the door refuses first: the project closes when both agree.
      await assert.rejects(() => q('SELECT request_complete($1)', [fixture.mine]),
        (e) => e.code === '23514' && e.constraint === 'request_close_by_both');
    });
    // Where it still finishes alone — the contractor suspended — the finding holds.
    await whileContractorSuspended(() => asApp(fixture.customer, 'user', async (q) => {
      await assert.rejects(() => q('SELECT request_complete($1)', [fixture.mine]),
        (e) => e.code === '23514' && e.constraint === 'request_plan_unpaid');
    }));
  });

  test('the customer drafts the schedule as the app, and a started milestone keeps its price',
    async () => {
      // Both halves as the role the product runs as. The grant is what put the
      // second half a request away: the redraft rewrote the amount of any
      // milestone it kept, a paid one included, and `paid_amount` followed.
      // (`mokawlon-90`.)
      const draft = (amount) => JSON.stringify([{ id: 's1', title: 'الدفعة الأولى', amount }]);
      const stage = await one('SELECT id AS v FROM plan_stages WHERE plan_id=$1', [fixture.mine]);
      await asApp(fixture.stranger, 'user', async (q) => {
        await assert.rejects(() => q('SELECT plan_save_structure($1, $2::jsonb)',
          [fixture.mine, draft(1)]),
          // 0267: a stranger is a NON-PARTY and gets the missing-schedule answer, not the contractor's 42501.
          (e) => e.code === '23503' && e.constraint === 'plan_missing');
      });
      await asApp(fixture.customer, 'user', async (q) => {
        await q('SELECT plan_save_structure($1, $2::jsonb)', [fixture.mine, draft(90000)]);
        await q("SELECT set_config('app.account_id',$1,true)", [fixture.contractor]);
        await q('SELECT plan_accept($1, (SELECT structure_version FROM project_plans WHERE request_id = $1))',
          [fixture.mine]);
        await q(`SELECT plan_stage_move($1,'inProgress')`, [stage]);
        await q("SELECT set_config('app.account_id',$1,true)", [fixture.customer]);
        await assert.rejects(() => q('SELECT plan_save_structure($1, $2::jsonb)',
          [fixture.mine, draft(1)]),
          (e) => e.code === '23514' && e.constraint === 'stage_started_frozen');
      });
    });

  test('the contractor’s acceptance is theirs to give, and nobody writes it for them', async () => {
    // The customer could stamp it, with any timestamp (`mokawlon-3a`), and it
    // now decides whether a milestone starts and whether a schedule finishes.
    await asApp(fixture.customer, 'user', async (q) => {
      await assert.rejects(() => q(
        `UPDATE project_plans SET accepted_by_contractor_at = '2020-01-01' WHERE request_id = $1`,
        [fixture.mine]), (e) => e.code === '42501' && /permission denied/.test(e.message));
      await assert.rejects(() => q('SELECT plan_accept($1, 0)', [fixture.mine]),
        (e) => e.code === '42501' && e.constraint === 'plan_contractor');
    });
    await asApp(fixture.contractor, 'user', async (q) => {
      assert.ok((await q(
        'SELECT plan_accept($1, (SELECT structure_version FROM project_plans WHERE request_id = $1)) AS v',
        [fixture.mine])).rows[0].v,
        'the contractor could not accept their own schedule');
    });
  });

  test('and a milestone’s photographs are attached by the contractor, through the evidence door — never the move (0268)', async () => {
    const stage = await one('SELECT id AS v FROM plan_stages WHERE plan_id=$1', [fixture.mine]);
    const url = 'https://files.mokawlon.com/public/images/evidence.webp';
    const evidence = async (who) => (await owner.query(
      `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at)
       VALUES ($1, 'stage_evidence', $2, 'image/webp', 64, now()) RETURNING id`, [who, `stages/${who}/as-the-app.webp`])).rows[0].id;
    await asApp(fixture.customer, 'user', async (q) => {
      await assert.rejects(() => q(
        'INSERT INTO plan_stage_photos (stage_id, ordinal, url) VALUES ($1, 1, $2)', [stage, url]),
        (e) => e.code === '42501' && /permission denied/.test(e.message));
      // The move carries no photographs for the app, whoever asks (0268).
      await assert.rejects(() => q(
        `SELECT plan_stage_move($1, 'pending', NULL, $2::text[])`, [stage, [url]]),
        (e) => e.code === '42501' && e.constraint === 'photos_by_door');
      assert.equal((await q('SELECT outcome FROM plan_stage_photos_set($1, $2::uuid[])', [stage, [await evidence(fixture.customer)]])).rows[0].outcome, 'not_the_contractor');
    });
    await asApp(fixture.contractor, 'user', async (q) => {
      await assert.rejects(() => q(
        `SELECT plan_stage_move($1, 'pending', NULL, $2::text[])`, [stage, [url]]),
        (e) => e.code === '42501' && e.constraint === 'photos_by_door');
      assert.equal((await q('SELECT outcome FROM plan_stage_photos_set($1, $2::uuid[])', [stage, [await evidence(fixture.contractor)]])).rows[0].outcome, 'set');
      assert.equal((await q('SELECT count(*)::int AS v FROM plan_stage_photos WHERE stage_id=$1',
        [stage])).rows[0].v, 1);
    });
  });
});

describe('the guards are asked through a definer, which is the only way to ask', () => {
  // The textual audit — "no definer function reads `current_user`" — cannot see
  // this, and that was demonstrated rather than argued: reverting the two
  // helpers to `current_user` re-opens the self-issued badge and leaves both
  // audit tests green, because the bug is never in a definer's body. It is in a
  // plain function called FROM one, whose text is identical either way. The
  // only thing that pins a property of evaluation context is evaluating it.
  before(async () => {
    await owner.query(`
      CREATE OR REPLACE FUNCTION audit_guard_probe()
      RETURNS TABLE (is_etl boolean, is_system boolean, is_moderator boolean)
      LANGUAGE sql SECURITY DEFINER SET search_path = public AS
      $fn$ SELECT app_is_etl(), app_is_system(), app_is_moderator() $fn$`);
    // A definer is not born reachable by the application — the event trigger in
    // `bootstrap.sql` takes it away as this statement ends — so this probe has
    // to be granted like any other. Which is the point: the test fixture now
    // obeys the same rule the schema does, and would have been a false negative
    // if it did not.
    await owner.query('GRANT EXECUTE ON FUNCTION audit_guard_probe() TO mokawlon_app');
  });
  after(() => owner.query('DROP FUNCTION IF EXISTS audit_guard_probe()'));

  test('an app caller inside a definer is still not the ETL', async () => {
    await asApp(fixture.customer, 'etl', async (q) => {
      const g = (await q('SELECT * FROM audit_guard_probe()')).rows[0];
      assert.equal(g.is_etl, false, 'app_is_etl() is true inside a definer');
      assert.equal(g.is_system, false, 'app_is_system() is true inside a definer');
      assert.equal(g.is_moderator, false);
    });
  });

  test('and saying moderator does not make one either', async () => {
    // `app_is_moderator()` keys on `app_account_id()`, a parameter SECURITY
    // DEFINER does not touch — so it is safe for a different reason than the
    // other two, and the probe asserts that rather than assuming it.
    await asApp(fixture.customer, 'moderator', async (q) => {
      const g = (await q('SELECT * FROM audit_guard_probe()')).rows[0];
      assert.equal(g.is_moderator, false);
    });
  });

  test('while the owner, saying it is the ETL, is the ETL', async () => {
    // Two statements, not one: `set_config` in the same target list as the
    // call has no defined order against it.
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.role','etl',true)");
    const g = (await owner.query('SELECT * FROM audit_guard_probe()')).rows[0];
    await owner.query('ROLLBACK');
    assert.equal(g.is_etl, true, 'the ETL cannot say it is the ETL');
  });
});

describe('a quote is the money, and a rival cannot read it', () => {
  // `applications_read` was `USING (true)`, ported from `firestore.rules:1172`
  // as though "public" were a decision. It was a limitation: the two child
  // tables carry the party predicate spelled out twice, because whoever wrote
  // them reached for it the moment it was expressible. So the negotiation was
  // private and the number under negotiation was not.
  //
  // The fixture is the exact shape of the exposure: `contractor` has filed on
  // BOTH requests, and `stranger` owns only one of them. A correct policy shows
  // the stranger one row. `USING (true)` showed two — the competing quote on a
  // project they have nothing to do with, price and cost breakdown included.
  //
  // Written after the fix, and checked against the old policy by reverting it:
  // this test fails with 2 rows where it now sees 1. A test never seen red is
  // a test that has proved nothing.

  test('a rival contractor sees only the quote on their own request', async () => {
    await asApp(fixture.stranger, 'user', async (q) => {
      const { rows } = await q('SELECT request_id FROM applications ORDER BY filed_at');
      assert.equal(rows.length, 1,
        'the stranger should see the quote on their own request and no other');
      assert.equal(rows[0].request_id, fixture.theirs);
    });
  });

  test('and cannot reach the price by asking for it directly', async () => {
    await asApp(fixture.stranger, 'user', async (q) => {
      const { rows } = await q(
        `SELECT price, cost_labour, cost_materials, message
           FROM applications WHERE request_id = $1`, [fixture.mine]);
      // Not an error — RLS filters, it does not refuse. Zero rows IS the
      // refusal, and asserting the shape of the refusal matters: a handler
      // that reads `rows[0].price` would get `undefined`, not a leak.
      assert.deepEqual(rows, []);
    });
  });

  test('both parties still see it — the point was not to break the feature', async () => {
    for (const who of [fixture.customer, fixture.contractor]) {
      await asApp(who, 'user', async (q) => {
        const { rows } = await q('SELECT price FROM applications WHERE request_id = $1',
                                 [fixture.mine]);
        assert.equal(rows.length, 1, 'a party to the request must still read the quote');
        assert.equal(Number(rows[0].price), 100000);
      });
    }
  });

  test('an elevated moderator can read a disputed quote and its rounds', async () => {
    // The moderator arm is new on all three policies. Without it a dispute is
    // unarbitrable: the register can hold a complaint about a price nobody with
    // authority is allowed to look at.
    const mod = (await owner.query(
      `INSERT INTO accounts (phone, name) VALUES ('+966558800009','مشرف') RETURNING id`)).rows[0].id;
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
    const sess = (await owner.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now()+interval '1 day')
       RETURNING id`, [mod])).rows[0].id;
    await owner.query(
      `INSERT INTO moderator_elevations (account_id, session_id, expires_at)
       VALUES ($1,$2, now()+interval '1 hour')`, [mod, sess]);
    try {
      await asApp(mod, 'moderator', async (q) => {
        await q("SELECT set_config('app.session_id',$1,true)", [sess]);
        const { rows } = await q('SELECT id FROM applications');
        assert.equal(rows.length, 2, 'a moderator reads every quote');
        const r = await q('SELECT count(*)::int AS n FROM negotiation_rounds');
        assert.equal(typeof r.rows[0].n, 'number');
      });
      // And the elevation is what does it, not the account: revoke it and the
      // same moderator is a stranger again.
      await owner.query('UPDATE moderator_elevations SET revoked_at = now() WHERE account_id = $1',
                        [mod]);
      await asApp(mod, 'moderator', async (q) => {
        await q("SELECT set_config('app.session_id',$1,true)", [sess]);
        const { rows } = await q('SELECT id FROM applications');
        assert.equal(rows.length, 0, 'app.role=moderator alone must grant nothing');
      });
    } finally {
      await owner.query('DELETE FROM accounts WHERE id = $1', [mod]);
    }
  });

  test('the moderator read does not become a moderator write', async () => {
    // The child policies are FOR ALL. Adding `app_is_moderator()` to their
    // USING would have handed a moderator DELETE on an append-only table as a
    // side effect of granting a read, so the moderator arm is a SEPARATE
    // SELECT-only policy. This asserts that distinction rather than trusting it.
    const { rows } = await owner.query(
      `SELECT polname, polcmd FROM pg_policy
        WHERE polrelid IN ('negotiation_rounds'::regclass, 'proposed_stages'::regclass)
        ORDER BY polname`);
    const mods = rows.filter((r) => r.polname.endsWith('_moderator'));
    assert.equal(mods.length, 2, 'both children carry a moderator policy');
    for (const m of mods) {
      assert.equal(m.polcmd, 'r', `${m.polname} must be SELECT-only, not FOR ALL`);
    }
  });
});

describe('the worker is a login, not a second application role', () => {
  let worker;
  before(async () => {
    worker = new pg.Client({
      connectionString: OWNER.replace('mokawlon_owner', 'mokawlon_worker') });
    await worker.connect();
  });
  after(() => worker?.end());

  test('it writes nothing directly — every REVOKE in this schema names the app', async () => {
    // A subtraction that names one role stops applying the moment a second role
    // holds the same blanket default. The worker held 149 (table, privilege)
    // pairs the app did not, and all three routes onto the payment schedule
    // were open to it.
    for (const sql of [
      `INSERT INTO plan_stages (plan_id, ordinal, stage_key, title, amount, status)
       VALUES ('${'00000000-0000-7000-8000-000000000001'}', 9, 's9', 'دفعة', 1, 'paid')`,
      `DELETE FROM plan_stages`,
      `UPDATE plan_stages SET plan_id = plan_id`,
      `UPDATE accounts SET verification_status = 'verified'`,
      `INSERT INTO moderators (account_id) VALUES ('${'00000000-0000-7000-8000-000000000001'}')`,
      `DELETE FROM reports`,
    ]) {
      await assert.rejects(() => worker.query(sql), refused(['42501']),
        `the worker was allowed: ${sql.slice(0, 46)}`);
    }
  });

  test('and its authority is what the definer functions will do for it', async () => {
    const { rows } = await worker.query('SELECT app_is_system() AS v');
    assert.equal(rows[0].v, true);
  });

  test('it cannot name itself a person, however it asks', async () => {
    // WHAT CONTAINS THE WORKER IS NOW TWO LAYERS, AND BATCH 31 ADDED THE OUTER
    // ONE. This comment used to say the ONLY thing containing the worker's
    // definer surface was that `app_account_id()` is NULL for it. That was
    // true, and it was the weaker of the two possible answers: it made every
    // door's own body responsible, forever, for a caller it was not written
    // for. 0258 revoked the worker's EXECUTE on the definers it does not
    // use, so these doors are not reachable at all — and the refusals below
    // moved from 23503/42501-by-the-door to 42501-by-the-grant.
    //
    // The identity assertions stay and are still the inner layer, which is what
    // holds on the ones the worker DOES keep.
    await worker.query('BEGIN');
    await worker.query("SELECT set_config('app.account_id',$1,true)", [fixture.customer]);
    await worker.query("SELECT set_config('app.role','moderator',true)");
    const { rows } = await worker.query('SELECT app_account_id() AS who, app_is_etl() AS etl');
    assert.equal(rows[0].who, null, 'the worker named itself a person');
    assert.equal(rows[0].etl, false);
    // Nor a moderator, and since 0332 it cannot even ask: it held `app_is_moderator()` only for the
    // policies under its one table read, `project_plans`, and 0332 revoked both (GR-2).
    await worker.query('SAVEPOINT m');
    await assert.rejects(() => worker.query('SELECT app_is_moderator()'), refused(['42501']),
      'the worker may still ask whether it is a moderator');
    await worker.query('ROLLBACK TO SAVEPOINT m');
    // And the doors that derive a person are refused — BY THE GRANT NOW, both of
    // them, which is why they share a code where they used to differ. A
    // savepoint per statement, or the first refusal aborts the transaction and
    // the rest read as refused without ever running.
    //
    // WHAT THE OLD VERSION OF THIS ASSERTION WAS FOR, recorded because the
    // property it proved is still worth proving and this test no longer does:
    // `request_complete` answered 23503 «no such project» since 0256, because it
    // collapses «not yours» into «not there» so a caller cannot learn which ids
    // are real, and a worker with a NULL `app_account_id()` was «not yours» like
    // anybody else. That demonstrated the DOOR refusing. Since 0258 the worker
    // cannot reach the door, so the demonstration has nowhere to stand for this
    // role — the door-level collapse is proved for the app role instead, in
    // `0256`'s and `0257`'s own tests, where a real caller can reach it.
    //
    // Asserting one code for both was wrong when they differed; asserting they
    // differ would now be wrong for the opposite reason. Either way the code is
    // read from the refusal rather than assumed.
    for (const [sql, codes] of [[`SELECT request_complete('${fixture.mine}')`, ['42501']],
                                [`SELECT moderator_elevate(gen_random_uuid(), 1)`, ['42501']]]) {
      await worker.query('SAVEPOINT w');
      await assert.rejects(() => worker.query(sql), refused(codes));
      await worker.query('ROLLBACK TO SAVEPOINT w');
    }
    await worker.query('ROLLBACK');
    // AND THE PROJECT IS UNTOUCHED, which is the property the codes are only evidence
    // for — a refusal that changed the row would be a worse failure than a wrong code.
    //
    // Read as the OWNER, not as the worker: the worker holds no SELECT on `requests` at
    // all, so asking it would have failed with a permission error of its own and told us
    // nothing about the row. (It did, on the first attempt.)
    assert.equal(await one('SELECT status::text AS v FROM requests WHERE id=$1', [fixture.mine]),
      'inProgress', 'the worker finished somebody else\'s project');
    await worker.query('BEGIN');
    await worker.query('ROLLBACK');
  });
});

describe('declaring yourself the ETL is not being the ETL', () => {
  test('the app role can set the parameter, and it buys nothing', async () => {
    await asApp(fixture.customer, 'etl', async (q) => {
      const { rows } = await q('SELECT app_role() AS role, app_is_etl() AS is_etl');
      assert.equal(rows[0].role, 'etl', 'the parameter is settable — that is the point');
      assert.equal(rows[0].is_etl, false, 'and it is not the credential');
    });
  });

  test('so a forged legacy review is still refused', async () => {
    await asApp(fixture.customer, 'etl', async (q) => {
      await assert.rejects(() => q(
        `INSERT INTO reviews (subject_id, rater_id, rate, body, legacy, reply, replied_at)
         VALUES ($1,$2,5,'مدح مزيف',true,'شكراً',now())`,
        [fixture.contractor, fixture.stranger]), refused(['42501']));
    });
    assert.equal(await one(
      'SELECT rating_count AS v FROM contractor_profiles WHERE account_id=$1',
      [fixture.contractor]), 0);
  });

  test('and an advertisement still cannot be published pre-approved', async () => {
    await asApp(fixture.contractor, 'etl', async (q) => {
      await assert.rejects(() => q(
        `INSERT INTO sponsored_ads (publisher_id, slug, title, status)
         VALUES ($1,'jump-the-queue','إعلان',' approved')`, [fixture.contractor]),
        refused(['42501', '23514', '22P02']));
    });
  });
});

describe('the badge answers to the worker, not to a caller', () => {
  let pending;
  before(async () => {
    await owner.query(
      `INSERT INTO verification_documents (account_id, ordinal, object_path)
       VALUES ($1, 1, 'verification/x/cr.jpg')`, [fixture.contractor]);
    await owner.query(
      `INSERT INTO verification_requests (account_id, contractor_name, document,
                                          document_number, document_ordinal)
       VALUES ($1,'مؤسسة','commercialRegistration','1010101010',1)`, [fixture.contractor]);
    pending = fixture.contractor;
  });

  test('a contractor cannot confirm their own registration', async () => {
    await asApp(pending, 'user', async (q) => {
      await assert.rejects(() => q(
        `SELECT verification_record_registry($1, gen_random_uuid(),'confirmed','أي اسم')`, [pending]),
        refused(['42501']));
    });
    assert.equal(await one(
      `SELECT verification_status::text AS v FROM accounts WHERE id=$1`, [pending]), 'pending');
  });

  test('nor can anyone reject a competitor’s pending request', async () => {
    await asApp(fixture.stranger, 'user', async (q) => {
      await assert.rejects(() => q(
        `SELECT verification_record_scan($1, gen_random_uuid(), 1, true, false, 'ha')`, [pending]),
        refused(['42501']));
    });
    assert.equal(await one(
      `SELECT status::text AS v FROM verification_requests WHERE account_id=$1`,
      [pending]), 'pending');
  });

  test('and saying app.role = system does not make you the worker either', async () => {
    await asApp(pending, 'system', async (q) => {
      const { rows } = await q('SELECT app_is_system() AS v');
      assert.equal(rows[0].v, false);
      await assert.rejects(() => q(
        `SELECT verification_record_registry($1, gen_random_uuid(),'confirmed')`, [pending]), refused(['42501']));
    });
  });

  test('the badge column itself is not writable, whatever the WHERE clause says', async () => {
    await asApp(pending, 'user', async (q) => {
      await assert.rejects(() => q(
        `UPDATE accounts SET verification_status='verified' WHERE id=$1`, [pending]),
        refused(['42501']));
    });
  });

  test('and a verified contractor cannot swap the number that was checked: refused by the door, badge and number kept', async () => {
    // `mokawlon-90`, as the app role: the number is the contractor's to edit,
    // and editing it without moving `submitted_at` kept a verified badge on a
    // number nobody had checked. `asApp` rolls back, so the outcome is read
    // inside its transaction.
    const was = (await owner.query(
      'SELECT status::text, note, decided_at, document_number FROM verification_requests WHERE account_id=$1',
      [pending])).rows[0];
    await owner.query(
      `UPDATE verification_requests SET status='verified', note='تم التوثيق', decided_at=now()
        WHERE account_id=$1`, [pending]);
    let upload = null;
    try {
      assert.equal(await one(
        'SELECT verification_status::text AS v FROM accounts WHERE id=$1', [pending]), 'verified');
      // Since 0284 the number is edited through the door (a resubmission with a checked
      // upload), never by a direct UPDATE — which the app role no longer holds.
      await owner.query('INSERT INTO contractor_profiles (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [pending]);
      upload = (await owner.query(
        `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at)
         VALUES ($1::uuid, 'verification_doc', 'verification/' || $1::text || '/swap.pdf', 'application/pdf', 10, now()) RETURNING id`, [pending])).rows[0].id;
      await asApp(pending, 'user', async (q) => {
        await assert.rejects(() => q(
          `UPDATE verification_requests SET document_number='1010101011' WHERE account_id=$1`, [pending]),
          refused(['42501']), 'the app role still edits the number without the door');
        // Since 0359 a verified ACCOUNT is not asked again (VERIFY-RESUBMIT): the swap that 0284 sent back to review
        // is refused, so a badge never stands on a number nobody checked by either path.
        const { rows: [door] } = await q(
          `SELECT outcome FROM verification_submit('commercialRegistration', '1010101011', $1)`, [upload]);
        assert.equal(door.outcome, 'already_verified', 'a verified contractor swapped the checked number through the door');
        const { rows } = await q(
          `SELECT r.status::text AS status, a.verification_status::text AS badge, r.document_number
             FROM verification_requests r JOIN accounts a ON a.id = r.account_id
            WHERE r.account_id=$1`, [pending]);
        assert.deepEqual({ ...rows[0] }, { status: 'verified', badge: 'verified', document_number: was.document_number });
        assert.notEqual(was.document_number, '1010101011', 'CONTROL: the swap would have changed the number');
      });
    } finally {
      await owner.query(
        'UPDATE verification_requests SET status=$2, note=$3, decided_at=$4 WHERE account_id=$1',
        [pending, was.status, was.note, was.decided_at]);
      if (upload) await owner.query('DELETE FROM uploads WHERE id = $1', [upload]);
    }
  });
});

describe('every definer door the app can reach is knocked on', () => {
  // An elevated moderator of this block's own, for the sibling half of every
  // refusal below: a refusal that the legitimate caller does not also get past
  // could be the door and not the check.
  const moderator = {};
  before(async () => {
    moderator.id = (await owner.query(
      `INSERT INTO accounts (phone, name) VALUES ('+966558800009','مشرف') RETURNING id`)).rows[0].id;
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1)', [moderator.id]);
    moderator.session = (await owner.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now()+interval '1 day')
       RETURNING id`, [moderator.id])).rows[0].id;
    await owner.query(
      `INSERT INTO moderator_elevations (account_id, session_id, expires_at)
       VALUES ($1,$2, now()+interval '1 hour')`, [moderator.id, moderator.session]);
  });
  after(async () => { await owner.query('DELETE FROM accounts WHERE id = $1', [moderator.id]); });

  test('the internal ones are not reachable at all, from any role', async () => {
    // `REVOKE ... FROM PUBLIC`, not from one role: PostgreSQL grants EXECUTE on
    // a new function to PUBLIC, so "the app cannot call it" is never true until
    // somebody writes it down. `complaint_stage` was a definer INSERT into an
    // append-only register — a forged «لم يثبت وجود مخالفة» that not even the
    // owner could delete afterwards — and the audit exempted it by believing a
    // comment that said it had been revoked.
    const internal = [
      [`SELECT complaint_stage(gen_random_uuid(),'resolved','noViolationFound','platform','مزور',NULL)`, []],
      [`SELECT plan_recount(gen_random_uuid())`, []],
    ];
    for (const client of [app, ro]) {
      for (const [sql, params] of internal) {
        await assert.rejects(() => client.query(sql, params), refused(['42501']),
          `reachable: ${sql.slice(0, 50)}`);
      }
    }
  });

  test('and the moderator doors refuse a non-moderator by their own check', async () => {
    // Driven for real rather than read out of `pg_proc`: the table grants pass
    // in every one of these cases, so a table-level test sees nothing.
    //
    // BY THEIR OWN CHECK. This test used to assert only 42501 over thirteen
    // names — and not one of them was executable by the app, so every one was
    // refused with «permission denied for function», which is also 42501. It
    // passed while none of the checks it names was ever reached: the shape
    // `mokawlon-e6` found in three plan tests, found again here by reconciling
    // every definer the app could not execute.
    const doors = [
      [`SELECT verification_decide($1, 1,'verified')`, [fixture.contractor], 'moderator_elevated'],   // 0284 named it
      [`SELECT verification_remove($1, 1)`, [fixture.contractor], 'moderator_elevated'],   // 0531 named it
      // pwR5-Q3a: the helper the seven decision doors' core functions ask first; named as request_review is, because core maps the name inside each door's own savepoint.
      [`SELECT moderation_state_holds('ad', gen_random_uuid()::text, 'pending')`, [], 'moderator_elevated'],
      // 0264 named this one: the NAME is matched, not the words (the matcher gate).
      [`SELECT request_review($1,'open')`, [fixture.theirs], 'moderator_elevated'],
      // 0279 named this one too.
      [`SELECT complaint_decide('MK-2026-000001','resolved')`, [], 'moderator_elevated'],
      [`SELECT report_resolve(gen_random_uuid(),'dismissed')`, [], 'moderator_elevated'],   // 0288 named them
      [`SELECT report_restore(gen_random_uuid())`, [], 'moderator_elevated'],
      [`SELECT review_delete(gen_random_uuid())`, [], /moderators only/],
      [`SELECT ad_review(gen_random_uuid(),'approved')`, [], /moderators only/],
      [`SELECT property_review(gen_random_uuid(),'approved')`, [], /moderators only/],
      [`SELECT listing_review(gen_random_uuid(),'approved')`, [], /moderators only/],
      [`SELECT moderator_elevate(gen_random_uuid(), 1)`, [], /forbidden/],
      [`SELECT * FROM moderator_totp_challenge()`, [], /forbidden/],
      [`SELECT moderator_enrol(sha256('x'))`, [], /forbidden/],
    ];
    // A string is a CONSTRAINT name (a named refusal); a regex matches the words of one that
    // has no name yet.
    const byOwnCheck = (why, e) => (typeof why === 'string' ? e.constraint === why : why.test(e.message));
    await asApp(fixture.stranger, 'user', async (q) => {
      for (const [sql, params, why] of doors) {
        await assert.rejects(() => q(sql, params),
          (e) => e.code === '42501' && byOwnCheck(why, e),
          `not refused by its own check: ${sql.slice(0, 46)}`);
      }
    });
    // The sibling: an elevated moderator gets past every one of those checks —
    // to some other answer, or to none — so the refusal above is the check.
    await asApp(moderator.id, 'moderator', async (q) => {
      await q("SELECT set_config('app.session_id',$1,true)", [moderator.session]);
      for (const [sql, params, why] of doors) {
        try { await q(sql, params); } catch (e) {
          assert.ok(!byOwnCheck(why, e),
            `an elevated moderator was refused as a stranger: ${sql.slice(0, 46)} — ${e.message}`);
        }
      }
    });
  });

  test('and the worker’s doors are not the app’s to knock on at all', async () => {
    await asApp(fixture.stranger, 'user', async (q) => {
      for (const [sql, params] of [
        [`SELECT verification_record_scan($1, gen_random_uuid(), 1,true,false,'x')`, [fixture.contractor]],
        [`SELECT verification_record_registry($1, gen_random_uuid(),'confirmed')`, [fixture.contractor]],
        [`SELECT verification_claim_scan($1, 1)`, [fixture.contractor]],
      ]) {
        await assert.rejects(() => q(sql, params),
          (e) => e.code === '42501' && /permission denied for function/.test(e.message),
          `the app reached a worker door: ${sql.slice(0, 46)}`);
      }
    });
  });
});

describe('a locked column cannot be walked around by being born with it', () => {
  test('none of the six states a row could simply arrive in', async () => {
    // `app_lock_cols` revoked UPDATE and never touched INSERT, so every column
    // it "locked" was settable at creation: an account born verified, a profile
    // born holding a perfect rating on the directory's sort key, a request born
    // on the board past the review function, a fabricated completed job, and
    // fifty thousand views or a hundred-year placement on an advert whose
    // status the publish trigger correctly refused to fake.
    await asApp(fixture.stranger, 'user', async (q) => {
      for (const [what, sql] of [
        ['a profile born five-star',
         `INSERT INTO contractor_profiles (account_id, rating_count, rating_score)
          VALUES (gen_random_uuid(), 250, 5.0)`],
        ['a request born on the board',
         `INSERT INTO requests (customer_id, slug, details, status, published_at)
          VALUES (gen_random_uuid(),'x','تفاصيل المشروع كاملة هنا','open',now())`],
        ['a fabricated completed job',
         `INSERT INTO contractor_jobs_done (account_id, legacy_job_id, title)
          VALUES (gen_random_uuid(),'k','t')`],
        ['an advert born at the top of the strip',
         `INSERT INTO sponsored_ads (publisher_id, slug, title, priority)
          VALUES (gen_random_uuid(),'y','إعلان',100)`],
        ['a hundred-year placement nobody paid for',
         `INSERT INTO sponsored_ads (publisher_id, slug, title, expires_at)
          VALUES (gen_random_uuid(),'z','إعلان','2125-01-01')`],
      ]) {
        await assert.rejects(() => q(sql), refused(['42501']), what);
      }
    });
  });

  test('and an account is not born by INSERT at all, verified or not', async () => {
    // It was: a registration named its own id and inserted, and only the column
    // grant stood between it and `verification_status`. The app now has no
    // INSERT on accounts, so this is refused before any column is looked at, and
    // the one way in is `account_register` (`mokawlon-2f`).
    const fresh = await one('SELECT uuidv7() AS v');
    const phone = `+9665596${String(1).padStart(5, '0')}`;
    await asApp(fresh, 'user', async (q) => {
      for (const sql of [
        `INSERT INTO accounts (id, phone, verification_status, verified_at) VALUES ($1,$2,'verified',now())`,
        'INSERT INTO accounts (id, phone) VALUES ($1,$2)',
      ]) await assert.rejects(() => q(sql, [fresh, phone]), refused(['42501']));
    });
  });

  test('but a registration through its door works, and arrives unverified', async () => {
    const phone = `+9665596${String(2).padStart(5, '0')}`;
    // A code this number verified, as `otp_verify` leaves it.
    await owner.query(
      `INSERT INTO otp_requests (phone, code_hash, expires_at, verified_at, proof_hash)
       VALUES ($1, sha256('c'), now() + interval '5 minutes', now(), sha256('proof'))`, [phone]);
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role','anon',true)");
      await app.query("SELECT signup_ticket_issue($1, sha256('proof'), sha256('ticket'))", [phone]);
      const made = (await app.query("SELECT account_register(sha256('ticket'), 'customer') AS v")).rows[0].v;
      await app.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)", [made]);
      assert.equal((await app.query('SELECT verification_status::text AS v FROM accounts WHERE id = $1', [made]))
        .rows[0].v, 'unverified');
    } finally {
      await app.query('ROLLBACK');
      await owner.query('DELETE FROM otp_requests WHERE phone = $1', [phone]);
    }
  });
});

describe('the register takes nothing from the application role', () => {
  test('not an insert, not an update, not a delete', async () => {
    await asApp(fixture.customer, 'user', async (q) => {
      for (const [sql, params] of [
        [`INSERT INTO complaints (reg_year, reg_seq, complainant_name, complainant_phone,
            category, subject, details, due_at, source_digest)
          VALUES (2026, 9999, 'x', '+966550000000', 'ad', 'موضوع', 'تفاصيل كافية للاختبار',
                  now(), sha256('x'))`, []],
        ['UPDATE complaints SET status = $1', ['resolved']],
        ['DELETE FROM complaints', []],
        [`INSERT INTO complaint_timeline (complaint_id, ordinal, status, actor)
          VALUES (gen_random_uuid(), 1, 'resolved', 'platform')`, []],
      ]) {
        await assert.rejects(() => q(sql, params), refused(['42501']),
          `accepted: ${sql.slice(0, 40)}`);
      }
    });
  });

  test('but anyone may file one, because that is what the register is for', async () => {
    const filed = await asApp(fixture.customer, 'anon', async (q) => (await q(
      `SELECT case_number FROM complaint_register('سعد','0551110000','ad','إعلان مخالف',
         'الإعلان يعرض بيانات غير صحيحة عن العقار المعروض للبيع.')`)).rows[0].case_number);
    assert.match(filed, /^MK-\d{4}-\d{6}-[A-Z0-9]{4}$/);
  });

  test('and its complainant reaches it again with the pair, and nobody reaches it without', async () => {
    // `complaint_register` was the only one of the six the app could execute,
    // so a complaint could be filed and then never seen, answered, withdrawn or
    // given evidence by the person who filed it (`mokawlon-e6`).
    const phone = '0551110000';
    await asApp(fixture.customer, 'anon', async (q) => {
      const cn = (await q(
        `SELECT case_number FROM complaint_register('سعد',$1,'ad','إعلان مخالف',
           'الإعلان يعرض بيانات غير صحيحة عن العقار المعروض للبيع.')`, [phone])).rows[0].case_number;
      const v = async (sql, params) => (await q(sql, params)).rows[0].v;
      // A wrong phone opens nothing — the same nothing as a case that does not exist.
      assert.equal(await v('SELECT count(*)::int AS v FROM complaint_track($1,$2)', [cn, '0']), 0);
      assert.equal(await v('SELECT complaint_respond($1,$2,$3) AS v', [cn, '0', 'رد من شخص آخر']), false);
      assert.equal(await v(`SELECT complaint_attach($1,$2,'مستند','image/jpeg',1000) AS v`, [cn, '0']), null);
      assert.equal(await v('SELECT complaint_withdraw($1,$2) AS v', [cn, '0']), false);
      // The pair is the complainant.
      assert.equal(await v('SELECT count(*)::int AS v FROM complaint_track($1,$2)', [cn, phone]), 1);
      assert.ok(await v(`SELECT complaint_attach($1,$2,'العقد','image/jpeg',120000) AS v`, [cn, phone]));
      assert.equal(await v('SELECT complaint_withdraw($1,$2) AS v', [cn, phone]), true);
      assert.equal(await v('SELECT status::text AS v FROM complaint_track($1,$2)', [cn, phone]), 'withdrawn');
      // And a withdrawn case takes no more evidence: the register entry is
      // closed, and it cannot be appealed (`mokawlon-2f`, `mokawlon-e6`).
      await assert.rejects(() => q(
        `SELECT complaint_attach($1,$2,'بعد السحب','image/jpeg',1000)`, [cn, phone]),
        (e) => e.code === '23514' && e.constraint === 'case_closed');
    });
  });

  test('and a report, once filed, cannot be edited or deleted by the app role', async () => {
    const id = await one(
      `INSERT INTO reports (reporter_id, reported_id, kind, reason, content_summary)
       VALUES ($1,$2,'profile','spam','نص') RETURNING id AS v`,
      [fixture.customer, fixture.stranger]);
    await asApp(fixture.customer, 'user', async (q) => {
      await assert.rejects(() => q(
        `UPDATE reports SET status='dismissed' WHERE id=$1`, [id]), refused(['42501']));
      await assert.rejects(() => q('DELETE FROM reports WHERE id=$1', [id]),
        refused(['42501']));
    });
  });
});

describe('a record the platform wrote about you is not content you may destroy', () => {
  // `FOR ALL` is the default policy shape in `0190`, and on most tables it is
  // right — a saved listing, a push token, your own ideabook is content you
  // wrote and may delete. `mokawlon-3a` found the four where it is wrong, and
  // named the distinguishing question: not «whose row is it», which the policy
  // answers correctly, but «who wrote it, and did they write it as evidence».
  // All three below were proven as this role, on its own connection, with a
  // real session identity — which is the only way to see them, because the
  // owner is exempt from exactly what is being fixed.
  before(async () => {
    // Self-contained rather than borrowed from the badge block above: a test
    // resting on another block's `before` is the shape `run-each-alone.sh`
    // exists to catch, one level down.
    await owner.query(
      `INSERT INTO verification_documents (account_id, ordinal, object_path)
       VALUES ($1, 1, 'verification/x/cr.jpg') ON CONFLICT DO NOTHING`, [fixture.contractor]);
    await owner.query(
      `INSERT INTO verification_requests (account_id, contractor_name, document,
                                          document_number, document_ordinal)
       VALUES ($1,'مؤسسة','commercialRegistration','1010101010',1)
       ON CONFLICT DO NOTHING`, [fixture.contractor]);
    await owner.query(
      `INSERT INTO account_identity (account_id, national_id_hmac)
       VALUES ($1, decode(repeat('ab', 32), 'hex')) ON CONFLICT DO NOTHING`, [fixture.customer]);
  });

  test('a contractor cannot delete their verification and keep the badge', async () => {
    // The app held DELETE, the policy is `FOR ALL`, and the badge trigger had
    // no DELETE arm: request gone, `verification_status` still `verified`.
    await asApp(fixture.contractor, 'user', async (q) => {
      await assert.rejects(() => q('DELETE FROM verification_requests WHERE account_id=$1',
        [fixture.contractor]), refused(['42501']));
      await assert.rejects(() => q('DELETE FROM verification_documents WHERE account_id=$1',
        [fixture.contractor]), refused(['42501']));
    });
    assert.equal(Number(await one(
      'SELECT count(*) AS v FROM verification_requests WHERE account_id=$1',
      [fixture.contractor])), 1, 'the evidence behind the badge was destroyed');
  });

  test('and one national ID cannot be freed to verify a second account', async () => {
    // A deleted its binding, B inserted the same hmac, and
    // `accounts.nafath_verified_at` survived on A — one person, two verified
    // accounts, and that column gates property posting. `nafath_assert` is the
    // only legitimate writer and runs as owner, so the app needs neither.
    await asApp(fixture.customer, 'user', async (q) => {
      await assert.rejects(() => q('DELETE FROM account_identity WHERE account_id=$1',
        [fixture.customer]), refused(['42501']));
    });
    await asApp(fixture.stranger, 'user', async (q) => {
      await assert.rejects(() => q(
        `INSERT INTO account_identity (account_id, national_id_hmac)
         VALUES ($1, decode(repeat('cd', 32), 'hex'))`, [fixture.stranger]),
        refused(['42501']));
    });
    assert.equal(Number(await one(
      'SELECT count(*) AS v FROM account_identity WHERE account_id=$1', [fixture.customer])), 1);
  });

  test('and the name the state returned is not the user’s to rewrite', async () => {
    // `mokawlon-90`, `mokawlon-3a`: `full_name_ar` was the one column the lock
    // list left open, and the app rewrote a Nafath-asserted legal name, 1 row.
    // Production refuses every client write to the identity record.
    const before = await one('SELECT full_name_ar AS v FROM account_identity WHERE account_id=$1',
      [fixture.customer]);
    await asApp(fixture.customer, 'user', async (q) => {
      await assert.rejects(() => q(
        `UPDATE account_identity SET full_name_ar = 'اسم اختاره صاحب الحساب' WHERE account_id=$1`,
        [fixture.customer]), refused(['42501']), 'the app rewrote a Nafath-asserted name');
      // ...and the row is still the caller's to read.
      const { rows } = await q('SELECT count(*)::int AS n FROM account_identity WHERE account_id=$1',
        [fixture.customer]);
      assert.equal(rows[0].n, 1);
    });
    assert.equal(await one('SELECT full_name_ar AS v FROM account_identity WHERE account_id=$1',
      [fixture.customer]), before);
    assert.equal(await one(
      `SELECT has_column_privilege('mokawlon_app', 'account_identity', 'full_name_ar', 'UPDATE') AS v`),
      false);
  });

  test('and an approved quote outlives the wish of either party to remove it', async () => {
    // AN RLS REFUSAL ON DELETE DOES NOT RAISE — it deletes zero rows. So this
    // asserts the row survives rather than expecting 42501, which would pass
    // for the wrong reason or fail for no reason. The engagement it justified
    // survives by design, which is exactly why the application must too.
    for (const who of [fixture.contractor, fixture.customer]) {
      const gone = await asApp(who, 'user', async (q) => (await q(
        `DELETE FROM applications WHERE request_id=$1 AND status='approved'`,
        [fixture.mine])).rowCount);
      assert.equal(gone, 0, `the ${who === fixture.contractor ? 'contractor' : 'customer'} `
        + 'deleted an approved application');
    }
    assert.equal(Number(await one(
      `SELECT count(*) AS v FROM applications WHERE request_id=$1 AND status='approved'`,
      [fixture.mine])), 1);
  });
});

describe('a quote is decided by the customer who asked, through one door', () => {
  // Found three times over, as this role. A contractor could `UPDATE status`
  // on their own quote, so a REJECTED contractor could approve themselves and
  // take the job, auto-rejecting every rival (2f, 90, e6). And a customer could
  // not decide a quote at all, because `applications_own` only admits the
  // contractor and no function wrote the decision (e6). `status` is locked now,
  // and the decision is `application_decide`, the customer's alone.
  let req, mine, rivalApp, spare;
  before(async () => {
    const city = (await owner.query(
      "SELECT id, region_id FROM cities WHERE name_ar='الرياض'")).rows[0];
    const open = async () => (await owner.query(
      `INSERT INTO requests (customer_id, slug, details, city_id, region_id, status, published_at)
       VALUES ($1, 'ترميم-مطبخ-' || substr(md5(random()::text), 1, 6),
               'ترميم مطبخ كامل بحي الياسمين', $2, $3, 'open', now())
       RETURNING id`, [fixture.customer, city.id, city.region_id])).rows[0].id;
    req = await open();
    spare = await open();
    mine = (await owner.query(
      `INSERT INTO applications (request_id, contractor_id, price) VALUES ($1,$2,50000) RETURNING id`,
      [req, fixture.contractor])).rows[0].id;
    // A rival whose quote the platform already rejected: the self-hire case. Loaded the way the
    // ETL loads an old quote: `fixture.stranger` has no contractor profile, and since 0306 the gate
    // refuses a NEW quote from such an account — which is not what this block is about, and making
    // the shared stranger a contractor would change what every other block measures.
    await owner.query('BEGIN');
    try {
      await owner.query("SELECT set_config('app.role', 'etl', true)");
      rivalApp = (await owner.query(
        `INSERT INTO applications (request_id, contractor_id, price) VALUES ($1,$2,40000) RETURNING id`,
        [req, fixture.stranger])).rows[0].id;
      await owner.query('COMMIT');
    } catch (e) { await owner.query('ROLLBACK'); throw e; }
    await owner.query(
      `UPDATE applications SET status='rejected', decided_at=now() WHERE id=$1`, [rivalApp]);
  });

  test('a rejected contractor cannot hire themselves, by either route', async () => {
    await asApp(fixture.stranger, 'user', async (q) => {
      await assert.rejects(() => q(
        `UPDATE applications SET status='approved' WHERE id=$1`, [rivalApp]), refused(['42501']));
      await assert.rejects(() => q(
        `SELECT application_decide($1, 'approved')`, [rivalApp]),
        // BY THE CALLER CHECK, not by a missing grant. Since 0259 the door answers
        // «no such quote» 23503 `quote_is_yours` to a caller who is not the
        // customer — the same answer a missing quote gets, so the door cannot be
        // walked for ids — and a revoked EXECUTE would be 42501, so the two are
        // now told apart by CODE as well as by name. (Before 0259 both were
        // 42501 and only the message separated them, which is how three
        // plan_stage_move tests once stopped testing anything — mokawlon-e6.)
        (e) => e.code === '23503' && e.constraint === 'quote_is_yours');
    });
    assert.equal(await one('SELECT status::text AS v FROM applications WHERE id=$1', [rivalApp]),
      'rejected');
  });

  test('and a contractor cannot decide their own quote either', async () => {
    await asApp(fixture.contractor, 'user', async (q) => {
      await assert.rejects(() => q(
        `UPDATE applications SET status='withdrawn' WHERE id=$1`, [mine]), refused(['42501']));
      await assert.rejects(() => q(
        `SELECT application_decide($1, 'approved')`, [mine]),
        (e) => e.code === '23503' && e.constraint === 'quote_is_yours');
    });
  });

  test('the customer approves, and the approval does what approval does', async () => {
    await asApp(fixture.customer, 'user', async (q) => {
      assert.equal((await q(`SELECT application_decide($1, 'approved') AS v`, [mine])).rows[0].v,
        'approved');
      const eng = (await q(
        `SELECT id, cancelled_at FROM engagements WHERE request_id=$1 AND contractor_id=$2`,
        [req, fixture.contractor])).rows;
      assert.equal(eng.length, 1, 'approving did not create the engagement');
      assert.equal(eng[0].cancelled_at, null);
      // ...and un-approving records the person who actually did it.
      await q(`SELECT application_decide($1, 'pending')`, [mine]);
      const by = (await q(`SELECT cancelled_by FROM engagements WHERE id=$1`, [eng[0].id])).rows[0];
      assert.equal(by.cancelled_by, fixture.customer);
    });
  });

  test('and finishes a hire that never had a plan, which is most of them', async () => {
    // `request_complete` had two tests and both were refusals — and a refusal
    // is also what a missing grant looks like. This is the door working, as the
    // role that will call it: approve, finish, one credit. Since 0491 it finishes alone only once the contractor can no
    // longer answer (suspended here; while they can, the project closes when both agree).
    await asCustomerOnOwnerConnection(fixture.customer, async (q) => {
      await q(`SELECT application_decide($1, 'approved')`, [mine]);
      await suspendNow(q);
      await q('SELECT request_complete($1)', [req]);
      assert.equal((await q(`SELECT status::text AS v FROM requests WHERE id=$1`, [req])).rows[0].v,
        'completed');
      assert.equal((await q(
        `SELECT count(*)::int AS v FROM contractor_jobs_done
          WHERE account_id=$1 AND legacy_job_id = 'request:' || $2::text`,
        [fixture.contractor, req])).rows[0].v, 1);
    });
  });

  test('a contractor withdraws their own undecided quote, and nobody else can', async () => {
    const q2 = (await owner.query(
      `INSERT INTO applications (request_id, contractor_id, price) VALUES ($1,$2,30000) RETURNING id`,
      [spare, fixture.contractor])).rows[0].id;
    await asApp(fixture.customer, 'user', async (q) => {
      // THE ANSWER MOVED IN 0257 and so did what this asserts on. It used to be 42501 with
      // «only the contractor who filed», which told a caller the quote existed; it is now the
      // same 23503 `quote_is_yours` that a quote id which does not exist gets, so the door
      // cannot be walked. Matched on the CONSTRAINT rather than the message, because a
      // message match is a denylist over spellings — and it was a message match here that
      // made batch 30 rediscover this test instead of being warned by it.
      await assert.rejects(() => q(`SELECT application_withdraw($1)`, [q2]),
        (e) => e.code === '23503' && e.constraint === 'quote_is_yours');
    });
    await asApp(fixture.contractor, 'user', async (q) => {
      await q(`SELECT application_withdraw($1)`, [q2]);
      const r = (await q(`SELECT status::text AS s, withdrawn_at FROM applications WHERE id=$1`,
        [q2])).rows[0];
      assert.equal(r.s, 'withdrawn');
      assert.ok(r.withdrawn_at, 'withdrawing did not stamp withdrawn_at');
    });
  });

  test('a turned-down contractor does not quote again, nor one who withdrew (0510), and nothing moves', async () => {
    // Locking `status` made `rejected` and `withdrawn` terminal for the contractor's own UPDATE,
    // which `firestore.rules` never was (`mokawlon-3a`, by value), and the re-file door was the
    // way back. Since 0510 (the owner, 23 Nov 2026) a refused or a withdrawn quote is closed for
    // good, and since 0525 the re-file door is DROPPED: the contractor's own UPDATE of `status` is refused
    // (no grant on the column), and the row keeps its standing and its moment.
    await asApp(fixture.stranger, 'user', async (q) => {
      await assert.rejects(() => q("UPDATE applications SET status = 'pending' WHERE id = $1", [rivalApp]),
        (e) => e.code === '42501');
      const kept = (await q('SELECT status::text AS s, decided_at FROM applications WHERE id=$1',
        [rivalApp])).rows[0];
      assert.equal(kept.s, 'rejected');
      assert.ok(kept.decided_at, 'a refused re-file cleared the moment of the refusal');
    });
    // And a contractor who withdrew is not let back either.
    const another = (await owner.query(
      `INSERT INTO requests (customer_id, slug, details, status, published_at)
       VALUES ($1, 'دهان-فيلا-' || substr(md5(random()::text), 1, 6), 'دهان فيلا', 'open', now())
       RETURNING id`, [fixture.customer])).rows[0].id;
    const q3 = (await owner.query(
      `INSERT INTO applications (request_id, contractor_id, price) VALUES ($1,$2,20000) RETURNING id`,
      [another, fixture.contractor])).rows[0].id;
    await asApp(fixture.contractor, 'user', async (q) => {
      await q('SELECT application_withdraw($1)', [q3]);
      await assert.rejects(() => q("UPDATE applications SET status = 'pending' WHERE id = $1", [q3]),
        (e) => e.code === '42501');
      const kept = (await q('SELECT status::text AS s, withdrawn_at FROM applications WHERE id=$1',
        [q3])).rows[0];
      assert.equal(kept.s, 'withdrawn');
      assert.ok(kept.withdrawn_at, 'a refused re-file cleared the moment of the withdrawal');
    });
  });

  test('and nobody re-files for anyone: the door is gone (0525), for the customer, for the contractor and for a hired project\'s stranger alike', async () => {
    await asApp(fixture.customer, 'user', async (q) => {
      await assert.rejects(() => q('SELECT application_requote($1)', [rivalApp]), (e) => e.code === '42883');
    });
    await asApp(fixture.contractor, 'user', async (q) => {
      await assert.rejects(() => q('SELECT application_requote($1)', [mine]), (e) => e.code === '42883');
    });
    await asApp(fixture.customer, 'user', async (q) => {
      await q(`SELECT application_decide($1, 'approved')`, [mine]);
      await q("SELECT set_config('app.account_id',$1,true)", [fixture.stranger]);
      await assert.rejects(() => q("UPDATE applications SET status = 'pending' WHERE id = $1", [rivalApp]), (e) => e.code === '42501',
        'on a project that has hired, a refused quote still cannot be moved by its contractor');
    });
  });

  test('hiring needs a project that is open and not deleted', async () => {
    // An old pending quote approved on a closed project made a live hire on it,
    // and on a deleted one flipped the project back to `inProgress` with
    // `deleted_at` still set (`mokawlon-2f`).
    const shut = [];
    for (const how of [`status = 'closed'`, 'deleted_at = now()']) {
      const r = (await owner.query(
        `INSERT INTO requests (customer_id, slug, details, status, published_at)
         VALUES ($1, 'مستودع-' || substr(md5(random()::text), 1, 6), 'بناء مستودع', 'open', now())
         RETURNING id`, [fixture.customer])).rows[0].id;
      shut.push((await owner.query(
        `INSERT INTO applications (request_id, contractor_id, price) VALUES ($1,$2,70000) RETURNING id`,
        [r, fixture.contractor])).rows[0].id);
      await owner.query(`UPDATE requests SET ${how} WHERE id = $1`, [r]);
    }
    await asApp(fixture.customer, 'user', async (q) => {
      for (const a of shut) {
        await assert.rejects(() => q(`SELECT application_decide($1, 'approved')`, [a]),
          (e) => e.code === '23514' && e.constraint === 'project_open');
        // Turning a quote down creates nothing, so that stays possible.
        await q(`SELECT application_decide($1, 'rejected')`, [a]);
      }
    });
  });

  test('a second hire, and un-hiring a finished job, are refused in words', async () => {
    // Both were refused already — as a unique index's name and a CHECK
    // constraint's name, which is what reached the customer (`mokawlon-e6`). The job is finished by
    // the customer's door, which since 0491 finishes alone only for a contractor who can no longer
    // answer (suspended here).
    await asCustomerOnOwnerConnection(fixture.customer, async (q) => {
      await q(`SELECT application_decide($1, 'approved')`, [mine]);
      await suspendNow(q);
      await q(`SELECT application_decide($1, 'pending')`, [rivalApp]);
      assert.equal((await q('SELECT decided_at AS v FROM applications WHERE id=$1', [rivalApp]))
        .rows[0].v, null, 'a reconsidered quote kept the moment of the rejection it undid');
      await assert.rejects(() => q(`SELECT application_decide($1, 'approved')`, [rivalApp]),
        (e) => e.code === '23505' && e.constraint === 'request_already_hired');
      await q('SELECT request_complete($1)', [req]);
      await assert.rejects(() => q(`SELECT application_decide($1, 'pending')`, [mine]),
        (e) => e.code === '23514' && e.constraint === 'engagement_finished');
    });
  });

  test('a hired quote’s terms and milestones are frozen for the contractor', async () => {
    // After approval the contractor could raise the price on their own row while
    // the engagement kept the figure that was hired (`mokawlon-e6`, `mokawlon-2f`).
    await asApp(fixture.customer, 'user', async (q) => {
      await q(`SELECT application_decide($1, 'approved')`, [mine]);
      await q("SELECT set_config('app.account_id',$1,true)", [fixture.contractor]);
      await assert.rejects(() => q('UPDATE applications SET price = 900000 WHERE id = $1', [mine]),
        (e) => e.code === '23514' && /hired quote is the deal that was agreed/.test(e.message));
      await assert.rejects(() => q(
        `INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount)
         VALUES ($1, 1, 'extra', 'دفعة إضافية', 1)`, [mine]),
        (e) => e.code === '23514' && /schedule that was agreed/.test(e.message));
    });
    // Undecided, it is still the contractor's to edit.
    await asApp(fixture.contractor, 'user', async (q) => {
      assert.equal((await q('UPDATE applications SET price = 55000 WHERE id = $1', [mine])).rowCount, 1);
    });
  });

  test('a quote’s milestones are the contractor’s offer, not the customer’s to rewrite', async () => {
    // The policy shared with the rounds admits both parties, so the customer
    // could re-price the contractor's milestones, add their own or delete the
    // proposal — and then approve it (`mokawlon-2f`).
    await asApp(fixture.contractor, 'user', async (q) => {
      await q(`INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount)
               VALUES ($1, 1, 'p1', 'أساسات', 1500)`, [mine]);
      await q("SELECT set_config('app.account_id',$1,true)", [fixture.customer]);
      const theirs = (e) => e.code === '42501' && /the contractor's offer/.test(e.message);
      await assert.rejects(() => q(
        'UPDATE proposed_stages SET amount = 1 WHERE application_id = $1', [mine]), theirs);
      await assert.rejects(() => q(
        `INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount)
         VALUES ($1, 2, 'p2', 'إضافة من العميل', 0)`, [mine]), theirs);
      await assert.rejects(() => q(
        'DELETE FROM proposed_stages WHERE application_id = $1', [mine]), theirs);
    });
  });

  test('a re-hire is on the deal approved that time, not the first one', async () => {
    // The engagement is reused on a re-hire, and it kept the first hire's price
    // and duration after the customer had knowingly hired at new ones
    // (`mokawlon-2f`).
    await asApp(fixture.customer, 'user', async (q) => {
      await q(`SELECT application_decide($1, 'approved')`, [mine]);
      await q(`SELECT application_decide($1, 'pending')`, [mine]);
      await q("SELECT set_config('app.account_id',$1,true)", [fixture.contractor]);
      await q('UPDATE applications SET price = 80000, duration_days = 60 WHERE id = $1', [mine]);
      await q("SELECT set_config('app.account_id',$1,true)", [fixture.customer]);
      await q(`SELECT application_decide($1, 'approved')`, [mine]);
      const e = (await q(
        `SELECT agreed_price, agreed_duration_days FROM engagements
          WHERE request_id = $1 AND contractor_id = $2`, [req, fixture.contractor])).rows[0];
      assert.deepEqual([Number(e.agreed_price), e.agreed_duration_days], [80000, 60]);
    });
  });

  test('and its moment is its own', async () => {
    // Separate transactions, because `now()` is the transaction's and a re-hire
    // inside one would share the first hire's moment whatever the code did.
    const r = (await owner.query(
      `INSERT INTO requests (customer_id, slug, details, status, published_at)
       VALUES ($1, 'ملحق-' || substr(md5(random()::text), 1, 6), 'بناء ملحق', 'open', now())
       RETURNING id`, [fixture.customer])).rows[0].id;
    const a = (await owner.query(
      `INSERT INTO applications (request_id, contractor_id, price, duration_days)
       VALUES ($1, $2, 3000, 30) RETURNING id`, [r, fixture.contractor])).rows[0].id;
    const hire = () => owner.query(
      `UPDATE applications SET status = 'approved', decided_at = now() WHERE id = $1`, [a]);
    await hire();
    const first = (await owner.query(
      'SELECT hired_at FROM engagements WHERE request_id = $1', [r])).rows[0].hired_at;
    await owner.query(`UPDATE applications SET status = 'pending' WHERE id = $1`, [a]);
    await owner.query('UPDATE applications SET price = 5000, duration_days = 60 WHERE id = $1', [a]);
    await hire();
    const e = (await owner.query(
      `SELECT hired_at, agreed_price, agreed_duration_days, cancelled_at FROM engagements
        WHERE request_id = $1`, [r])).rows[0];
    assert.deepEqual([Number(e.agreed_price), e.agreed_duration_days, e.cancelled_at], [5000, 60, null]);
    assert.ok(e.hired_at > first, 'the re-hire kept the first hire’s moment');
  });

  test('and a negotiation round is offered in its maker’s own name — the door derives it, since 0262', async () => {
    // Until 0262 the app INSERTed rounds directly and `trg_rounds_frozen` checked the row's
    // `by_id`/`by_role` against the session. The app's direct INSERT is revoked now — a round
    // filed that way left the quote's `negotiation` and price stale and the other side untold —
    // and `application_round` derives who is filing from the session, so "offered AS somebody
    // else" is no longer a sentence a caller can write. What is left to assert: a party files in
    // their own name, and a stranger is told the quote does not exist.
    await asApp(fixture.contractor, 'user', async (q) => {
      await assert.rejects(() => q(
        `INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price)
         VALUES ($1, 1, $2, 'contractor', 'accepted', 1)`, [mine, fixture.contractor]), refused(['42501']));
      // 0263: an acceptance answers a counter by the other side, and there is none here — a counter
      // proves the same thing, that the door files in the session's own name.
      await q("SELECT application_round($1, 'counter', 1, 0, 'سعر جديد')", [mine]); // 0489: a counter carries a message
      const r = (await q('SELECT by_id, by_role::text AS role FROM negotiation_rounds WHERE application_id = $1', [mine])).rows[0];
      assert.deepEqual([r.by_id, r.role], [fixture.contractor, 'contractor']);
    });
    await asApp(fixture.stranger, 'user', async (q) => {
      await assert.rejects(() => q("SELECT application_round($1, 'counter', 1, 0, '')", [mine]),
        (e) => e.code === '23503' && e.constraint === 'quote_is_yours');
    });
  });
});
