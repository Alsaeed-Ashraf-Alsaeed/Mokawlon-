// منصة مقاولون — which triggers fire on UPDATE and never on INSERT, read out of the SQL.
//
// One definition, shared by the test that enforces the rule and by anything
// else that needs it, because two copies of a regex is two regexes that agree
// until one is fixed.
//
// This is the text witness. `pg_trigger` is the authoritative one and verifier
// `T` compares them — a regex over SQL can be fooled by formatting and has
// been: an uppercase-only character class once found nothing and reported that
// all four triggers had vanished.
//
// THE SET IS THE CATALOGUE'S, NOT A SPELLING OF IT (LB-6f F2). It was the
// triggers written `UPDATE OF <column>`: seven, where `pg_trigger`'s own bits
// named thirty-seven that fire on UPDATE and never on INSERT (thirty-eight since 0335, thirty-nine since 0370, forty-one since 0373, forty-two since 0396, forty-four since 0402, forty-six since 0413, forty-seven since 0424, fifty-one since 0447, fifty-eight since 0479, fifty-six since 0472, fifty-seven since 0476, fifty-nine since 0487, sixty-five since 0498, sixty-six since 0503) — a plain `BEFORE
// UPDATE` stamp, a guard on `DELETE OR UPDATE`, and three status transitions
// written with `WHEN` alone, which a loader inserting the final state skips
// exactly as it skips an `UPDATE OF`. So the events are read as Postgres reads
// them: UPDATE among them, INSERT not.
//
// PER TRIGGER, NOT PER TABLE (LB-6f F1). This returned table → trigger, so a
// second such trigger on a table overwrote the first, and every reader checked
// the plan a table at a time. Each entry is now one trigger, keyed by table and
// name, with the function it runs, because what a trigger does is its function.
import { readFileSync, readdirSync } from 'node:fs';

// `i` because lowercase DDL is otherwise invisible, and invisible is the
// silent direction — a fifth trigger written `create trigger …` would leave
// the count at exactly what is expected and pass.
//
// `(?:\w+\.)?` because `ON public.messages` otherwise captures the SCHEMA, and
// the failure then sends a reader looking for a table called `public`.
//
// `OR REPLACE` and `CONSTRAINT` because Postgres creates a trigger under either
// spelling, and a regex that cannot see one reports it absent.
//
// AND `DROP TRIGGER`, in the same pass and in file order, so a later migration
// that drops a trigger, or redefines it to fire on INSERT too, takes it out of
// the set the way it takes it out of the database.
//
// `[^;]` because one statement is all a trigger's definition spans: unbounded,
// a `CREATE TRIGGER` with no EXECUTE ran on into the next real one and took its
// name (mokawlon-2a's reviewer, T-2 F4).
const STATEMENT = new RegExp(
  String.raw`CREATE\s+(?:OR\s+REPLACE\s+)?(?:CONSTRAINT\s+)?TRIGGER\s+(\w+)\s+((?:BEFORE|AFTER|INSTEAD\s+OF)[^;]*?)\s+ON\s+(?:\w+\.)?(\w+)[^;]*?EXECUTE\s+(?:FUNCTION|PROCEDURE)\s+(?:\w+\.)?(\w+)`
  + String.raw`|DROP\s+TRIGGER\s+(?:IF\s+EXISTS\s+)?(\w+)\s+ON\s+(?:\w+\.)?(\w+)`,
  'gi');

// COMMENTS ARE PROSE, and this schema's prose names triggers: a comment reading
// «DROP TRIGGER real_one ON t» removed a real trigger from the set (T-2 F4). One
// pass, left to right, so a `/*` inside a `--` line — `generated/*.ts` is one —
// is part of that line and opens nothing.
const PROSE = /--[^\n]*|\/\*[\s\S]*?\*\//g;

/** `table.trigger` → { table, trigger, fn }, for triggers that fire on UPDATE and never on INSERT. */
export function scanSql(sql, into = new Map()) {
  const code = sql.replace(PROSE, ' ');
  STATEMENT.lastIndex = 0;
  let m;
  while ((m = STATEMENT.exec(code)) !== null) {
    const [, name, events, table, fn, dropped, droppedFrom] = m;
    if (dropped) { into.delete(`${droppedFrom}.${dropped}`); continue; }
    const key = `${table}.${name}`;
    if (/\bUPDATE\b/i.test(events) && !/\bINSERT\b/i.test(events)) into.set(key, { table, trigger: name, fn });
    else into.delete(key);
  }
  return into;
}

export function scanMigrations(dir) {
  const out = new Map();
  // Sorted, because the order a later file drops or redefines in is the order the database applied.
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    scanSql(readFileSync(new URL(f, dir), 'utf8'), out);
  }
  return out;
}
