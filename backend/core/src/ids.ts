// منصة مقاولون — the one spelling of an id in a route schema.
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A uuid as PostgreSQL's cast takes it: eight, four, four, four and twelve hex digits. The looser
// `^[0-9a-fA-F-]{36}$` this replaces admitted thirty-six hyphens, or thirty-six hex digits with none,
// and either passed the schema and died on the uuid cast (22P02) — a 500 for a malformed id, on every
// route that takes one, for any signed-in caller (an anonymous one met the sign-in refusal first).
// Found as a weak point on `uploadIds` (rev, H4i-1), and it was the whole set: 45 spellings in 16
// route files. It sits in core because the partition rule puts it there — served reads and writes import it — and
// the website's server code can hold an id to the same pattern. `backend/api`'s `uuid-patterns.test.ts` walks every route's schema and holds each
// id-shaped pattern to this behaviour by VALUE, so a new route cannot bring the loose one back.
export const UUID_PATTERN = '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
