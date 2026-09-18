// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { contractorAddressRedirect } from "@/lib/data/contractorAddress";

/**
 * THE PROXY'S REDIRECT FOR A CONTRACTOR ADDRESS THAT IS NOT THEIR NAME SLUG (8c) — the twin
 * of `requestAddress.test.ts`. The old address is a PHONE, and the owner's decision is that
 * no address on the new platform carries one (18 September 2026), so what it redirects to
 * is read for the number as well as for the slug.
 */
const ID = "01890a5d-ac96-774b-bcce-b302099d0001";
const SLUG = "moassasat-albinaa-7h3k9q";
// Declared in backend/etl/fixtures/known-numbers.txt.
const PHONE = "+966552170008";

/** A reader counting what it is asked; `legacy` is the id the old address resolves to. */
function reader(opts: {
  live?: boolean; legacy?: string | null; slugShaped?: string; failWith?: Error; readerFails?: boolean;
} = {}) {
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
      // The directory's say on where a legacy address went: admitted only if live.
      if (/WHERE id = \$1/.test(sql)) return { rows: live && params[0] === ID ? [{ id: ID, slug: SLUG }] : [] };
      throw new Error(sql);
    },
  };
  return { asked, get: async () => { if (opts.readerFails) throw new Error("no database"); return db; } };
}

describe("the proxy's redirect for a contractor address that is not their name slug", () => {
  const to = `/contractor/${encodeURIComponent(SLUG)}`;

  it("a uuid redirects to the slug", async () => {
    expect(await contractorAddressRedirect(reader().get, ID)).toBe(to);
  });

  it("THE OLD PHONE ADDRESS redirects to the name, in every spelling a link carried", async () => {
    for (const address of [PHONE, encodeURIComponent(PHONE), PHONE.slice(1)]) {
      const r = reader({ legacy: ID });
      const dest = await contractorAddressRedirect(r.get, address);
      expect(dest, address).toBe(to);
      // And the destination carries no number.
      expect(dest).not.toMatch(/552170008/);
    }
  });

  it("a phone address whose contractor the directory no longer shows is no redirect", async () => {
    // Suspended, deleted, or a customer planted in the table: the page answers 404.
    expect(await contractorAddressRedirect(reader({ legacy: ID, live: false }).get, PHONE)).toBeNull();
    expect(await contractorAddressRedirect(reader({ legacy: null }).get, PHONE)).toBeNull();
  });

  it("A SLUG THAT LOOKS LIKE AN ADDRESS IS THE PAGE ITSELF: no redirect, never a loop", async () => {
    expect(await contractorAddressRedirect(reader({ slugShaped: "966552170008" }).get, "966552170008")).toBeNull();
  });

  it("an ordinary slug, and anything not a uuid or a phone, cost no query at all", async () => {
    for (const address of [encodeURIComponent(SLUG), "abu-ahmad", "12345", "+96655217000812345678", "%E0%A4%A"]) {
      const r = reader();
      expect(await contractorAddressRedirect(r.get, address), address).toBeNull();
      expect(r.asked, address).toEqual([]);
    }
  });

  it("a failure is no redirect, never a throw", async () => {
    expect(await contractorAddressRedirect(reader({ failWith: new Error("down") }).get, ID)).toBeNull();
    expect(await contractorAddressRedirect(reader({ readerFails: true }).get, PHONE)).toBeNull();
  });
});
