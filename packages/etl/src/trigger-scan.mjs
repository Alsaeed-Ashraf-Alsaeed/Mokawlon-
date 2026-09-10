// منصة مقاولون — which triggers fire only on UPDATE, read out of the SQL.
//
// One definition, shared by the test that enforces the rule and by anything
// else that needs it, because two copies of a regex is two regexes that agree
// until one is fixed.
//
// This is the text witness. `pg_trigger` is the authoritative one and verifier
// `T` compares them — a regex over SQL can be fooled by formatting and has
// been: an uppercase-only character class once found nothing and reported that
// all four triggers had vanished.
import { readFileSync, readdirSync } from 'node:fs';

// `i` because lowercase DDL is otherwise invisible, and invisible is the
// silent direction — a fifth trigger written `create trigger …` would leave
// the count at exactly what is expected and pass.
//
// `(?:\w+\.)?` because `ON public.messages` otherwise captures the SCHEMA, and
// the failure then sends a reader looking for a table called `public`.
const TRIGGER = /CREATE TRIGGER\s+(\w+)\s+((?:BEFORE|AFTER|INSTEAD OF)[\s\S]*?)\s+ON\s+(?:\w+\.)?(\w+)/gi;

/** table → trigger name, for triggers that fire on UPDATE and never on INSERT. */
export function scanSql(sql, into = new Map()) {
  TRIGGER.lastIndex = 0;
  let m;
  while ((m = TRIGGER.exec(sql)) !== null) {
    const [, name, events, table] = m;
    if (/UPDATE OF/i.test(events) && !/\bINSERT\b/i.test(events)) into.set(table, name);
  }
  return into;
}

export function scanMigrations(dir) {
  const out = new Map();
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql'))) {
    scanSql(readFileSync(new URL(f, dir), 'utf8'), out);
  }
  return out;
}
