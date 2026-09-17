-- منصة مقاولون — the suspension sweep reads its due accounts in order from an index.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- `suspension_end_sweep` (0211) chose its accounts through `accounts_suspended`, the
-- partial index on `suspended_at`, then sorted every due row under the lock: the
-- Sort sits beneath LockRows, so the LIMIT cannot bound it. `mokawlon-3e` measured
-- both ends. Steady state, 50,000 accounts suspended forever and none due: 50,000
-- rows removed, 1,073 buffers, 4.6 ms. Catch-up, 3,000,000 due: every batch sorts all
-- of them, ~80 ms at default work_mem. With this index the plan is Limit → LockRows →
-- Index Scan, 1 buffer, and neither grows.
--
-- And the older sweep, `owner_visibility_sweep` (0205, 0206), is not to be scheduled.
-- Measured by 3e: once this sweep runs it ends every lapsed suspension, and
-- `trg_owner_visibility` restores the adverts in the same statement, so the older one
-- finds 0 candidates — while still costing a read proportional to the adverts hidden
-- for deleted owners, which only grow. It is kept, unscheduled, until a contract
-- migration drops it with its three partial indexes.

CREATE INDEX accounts_suspension_due ON accounts (suspended_until, id)
  WHERE suspended_until IS NOT NULL;

COMMENT ON FUNCTION owner_visibility_sweep(int) IS
  'Superseded by suspension_end_sweep (0211, 0213): do not schedule. Kept until a contract migration drops it.';
