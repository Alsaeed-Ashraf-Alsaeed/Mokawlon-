// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { requestAddressRedirect } from "@/lib/data/requestAddress";

/**
 * THE PROXY'S REDIRECT FOR A REQUEST ADDRESS THAT IS NOT ITS SLUG (7d) — the twin of
 * `propertyAddress.test.ts`. The module closed a real gap the body check found, and
 * `mokawlon-47` then found it had no tests of its own: three mutants survived the whole
 * suite, including the redirect-to-itself loop the other two boards pin.
 */
const ID = "01890a5d-ac96-774b-bcce-b302099c0001";
const SLUG = "sabaka-riyadh-7h3k9q";
const DATE = "2026-09-04 09:15:22.418000";

/** A reader counting what it is asked; `slugShaped` makes the address itself a live slug. */
function reader(opts: { live?: boolean; legacy?: string | null; slugShaped?: string; failWith?: Error; readerFails?: boolean } = {}) {
  const asked: string[] = [];
  const live = opts.live ?? true;
  const db = {
    query: async (sql: string, params: readonly unknown[] = []) => {
      asked.push(sql);
      if (opts.failWith) throw opts.failWith;
      if (/slug_resolve/.test(sql)) return { rows: [{ id: opts.legacy ?? null }] };
      if (/WHERE id = \$1::uuid/.test(sql)) return { rows: live && params[0] === ID ? [{ id: ID, slug: SLUG }] : [] };
      if (/WHERE slug = \$1/.test(sql)) {
        return { rows: opts.slugShaped && params[0] === opts.slugShaped ? [{ id: ID, slug: opts.slugShaped }] : [] };
      }
      throw new Error(sql);
    },
  };
  return { asked, get: async () => { if (opts.readerFails) throw new Error("no database"); return db; } };
}

describe("the proxy's redirect for a request address that is not its slug", () => {
  const to = `/requests/${encodeURIComponent(SLUG)}`;

  it("a uuid redirects to the slug", async () => {
    expect(await requestAddressRedirect(reader().get, ID)).toBe(to);
  });

  it("the OLD POSTING-DATE address redirects, encoded or not", async () => {
    expect(await requestAddressRedirect(reader({ legacy: ID }).get, DATE)).toBe(to);
    expect(await requestAddressRedirect(reader({ legacy: ID }).get, encodeURIComponent(DATE))).toBe(to);
    // The seconds' fraction is optional; the separator is a space.
    expect(await requestAddressRedirect(reader({ legacy: ID }).get, "2026-09-04 09:15:22")).toBe(to);
  });

  it("A SLUG THAT LOOKS LIKE AN ADDRESS IS THE PAGE ITSELF: no redirect, never a loop", async () => {
    expect(await requestAddressRedirect(reader({ slugShaped: DATE }).get, encodeURIComponent(DATE))).toBeNull();
    // A uuid is resolved as an ID before any slug lookup, so it is not this case: a uuid
    // address redirects to the slug even when the slug column could hold one.
    expect(await requestAddressRedirect(reader({ slugShaped: ID }).get, ID)).toBe(to);
  });

  it("an ordinary slug, a `T` spelling and a bare date cost no query at all", async () => {
    // The published form carries a space; `legacy_slugs` holds that form, so a `T` could
    // never redirect and must not cost a lookup.
    for (const address of [encodeURIComponent(SLUG), "sabaka-riyadh", "2026-09-04T09:15:22.418000", "2026-09-04"]) {
      const r = reader();
      expect(await requestAddressRedirect(r.get, address), address).toBeNull();
      expect(r.asked, address).toHaveLength(0);
    }
  });

  it("an address whose request is not on the board gets no redirect", async () => {
    expect(await requestAddressRedirect(reader({ live: false }).get, ID)).toBeNull();
    expect(await requestAddressRedirect(reader({ legacy: null }).get, DATE)).toBeNull();
  });

  it("A DATABASE THAT IS DOWN IS NO REDIRECT, NEVER A 500 — the page answers", async () => {
    expect(await requestAddressRedirect(reader({ readerFails: true }).get, ID)).toBeNull();
    expect(await requestAddressRedirect(reader({ failWith: new Error("ECONNREFUSED") }).get, DATE)).toBeNull();
  });

  it("a malformed escape is left to the page", async () => {
    expect(await requestAddressRedirect(reader().get, "%E0%A4%A")).toBeNull();
  });
});
