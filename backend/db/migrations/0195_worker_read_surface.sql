-- منصة مقاولون — the worker's read surface, in a file that will actually run.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why this is its own file and not two more lines in `0180_grants.sql`
--
-- `node-pg-migrate` MATCHES APPLIED MIGRATIONS BY NAME and keeps no checksum —
-- the property `0170_config.sql` builds `migration_files` to work around. So a
-- statement added to an already-applied migration reaches a fresh database and
-- no other. `0180_grants` and `0190_rls` are applied everywhere.
--
-- I put the revoke in `0180` and the `project_plans` grant in `0190`, and
-- `mokawlon-fa` ran the real deploy path rather than a transaction probe: a
-- database built at 342d386, then 695c2d3's `migrations/` and `sql/` on disk
-- exactly as a deploy would place them, then the migrate step.
--
--     npx node-pg-migrate up -m migrations   ->  "No migrations to run!"
--
--                                    FRESH | UPGRADED
--       worker relations                 1 | 109
--       worker reads totp_secret_enc     f | t
--
-- Re-running `bootstrap.sql` does not help either, and that was the remedy I
-- would have reached for: `ALTER DEFAULT PRIVILEGES` binds tables created AFTER
-- it runs, and every table in an existing database already exists.
--
-- So the fix has to be a file with a name nothing has applied yet. This is that
-- file, and it is the third attempt at the same finding — bootstrap only reached
-- databases that did not exist yet, `0180` only reached databases that had never
-- been migrated. Each attempt was narrower than the claim made for it, and each
-- time the suite was green because every test database is built from empty.
--
-- ## What it does
--
-- `bootstrap.sql` stopped granting `mokawlon_worker` a blanket default SELECT;
-- the paragraph there has the argument and the measurement. These statements are
-- the same decision applied to databases that already exist. On a fresh one the
-- revokes are no-ops and only the grant does anything, which is why the two
-- states end up identical — `fa`'s check, and the one worth keeping: a remedied
-- database must AGREE WITH a fresh one, not merely move the number in the right
-- direction. Measured, both are 11 column grants on one table, `project_plans`.

-- Up Migration

-- Forward: the same subtraction `bootstrap.sql` makes, carried where the drift
-- pin can see it and where restoring an older dump cannot lose it.
ALTER DEFAULT PRIVILEGES FOR ROLE mokawlon_owner IN SCHEMA public
  REVOKE SELECT ON TABLES FROM mokawlon_worker;

-- Backward: every table that already exists. This is the line the previous two
-- attempts were missing, and on a fresh database it removes nothing.
REVOKE SELECT ON ALL TABLES IN SCHEMA public FROM mokawlon_worker;

-- And the one read it genuinely has. `project_plans_party` in `0190_rls.sql`
-- names `mokawlon_worker`, so without this the policy admits nobody. It is
-- granted HERE rather than beside the policy because a grant beside the policy
-- does not reach a database that has already applied `0190` — the same trap this
-- file exists for. The policy carries a pointer to this line instead of a second
-- copy of it, because two copies with no link is how the last one went stale.
GRANT SELECT ON project_plans TO mokawlon_worker;
