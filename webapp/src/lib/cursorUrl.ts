// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The same board URL, moved to a different cursor.
 *
 * Exists because of one rule about Server Functions: everything an inline
 * `"use server"` closure captures has to be serialisable, and the boards' own
 * `qs()` helper is a **function** defined inside the page component. Closing
 * over it throws at render — "Functions cannot be passed directly to Client
 * Components" — for every board at once, before a single row is drawn.
 *
 * So the page computes its base URL as a plain string, and the action does the
 * one thing it needs afterwards: put a cursor on it. A module-level helper is
 * not captured state; it is imported by the action's own module.
 */
export function withCursor(url: string, cursor: string): string {
  const [path, query = ""] = url.split("?");
  const params = new URLSearchParams(query);
  params.set("after", cursor);
  return `${path}?${params.toString()}`;
}
