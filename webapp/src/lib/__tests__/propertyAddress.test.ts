// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { propertyAddressRedirect } from "@/lib/data/propertyAddress";
import { refuseBuildMismatch } from "@/lib/postgres/mode";

const ID = "01890a5d-ac96-774b-bcce-b302099a9001";
const SLUG = "فيلا-الرياض-7h3k9q";
const FS_ID = "AbCdEfGhIj0123456789";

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
      if (/WHERE slug = \$1/.test(sql)) return { rows: opts.slugShaped && params[0] === opts.slugShaped ? [{ id: ID, slug: opts.slugShaped }] : [] };
      throw new Error(sql);
    },
  };
  return { asked, get: async () => { if (opts.readerFails) throw new Error("no database"); return db; } };
}

describe("the proxy's redirect for a property address that is not its slug", () => {
  it("a uuid redirects to the encoded slug, for now: the id is the owner's own page once the ad leaves the board", async () => {
    expect(await propertyAddressRedirect(reader().get, ID)).toEqual({ to: `/properties/${encodeURIComponent(SLUG)}`, permanent: false });
  });
  it("an old Firestore id of a live advert redirects, for good", async () => {
    expect(await propertyAddressRedirect(reader({ legacy: ID }).get, FS_ID)).toEqual({ to: `/properties/${encodeURIComponent(SLUG)}`, permanent: true });
  });
  it("A SLUG THAT LOOKS LIKE AN ID IS THE PAGE ITSELF: no redirect, never a loop", async () => {
    expect(await propertyAddressRedirect(reader({ slugShaped: FS_ID }).get, FS_ID)).toBeNull();
  });
  it("an ordinary slug, and a 21-character id, cost no query at all", async () => {
    for (const address of [encodeURIComponent(SLUG), "villa-sale-riyadh-7h3k9q", "AbCdEfGhIj01234567890"]) {
      const r = reader();
      expect(await propertyAddressRedirect(r.get, address)).toBeNull();
      expect(r.asked, address).toHaveLength(0);
    }
  });
  it("an address whose advert is not live gets no redirect", async () => {
    expect(await propertyAddressRedirect(reader({ live: false }).get, ID)).toBeNull();
    expect(await propertyAddressRedirect(reader({ legacy: null }).get, FS_ID)).toBeNull();
  });
  it("A DATABASE THAT IS DOWN IS NO REDIRECT, NEVER A 500 — the page answers", async () => {
    expect(await propertyAddressRedirect(reader({ readerFails: true }).get, ID)).toBeNull();
    expect(await propertyAddressRedirect(reader({ failWith: new Error("ECONNREFUSED") }).get, FS_ID)).toBeNull();
  });
  it("a malformed escape is left to the page", async () => {
    expect(await propertyAddressRedirect(reader().get, "%E0%A4%A")).toBeNull();
  });
});

describe("an image refuses to run in a mode it was not built for", () => {
  it("built for postgres, started for firestore: refused", () => {
    expect(() => refuseBuildMismatch({ MOKAWLON_BUILT_FOR_PUBLIC_READS: "postgres" })).toThrow(/built to read public pages from postgres/);
  });
  it("built for firestore, started for postgres: refused", () => {
    expect(() => refuseBuildMismatch({ MOKAWLON_BUILT_FOR_PUBLIC_READS: "firestore", MOKAWLON_PUBLIC_READS: "postgres" })).toThrow();
  });
  it("A PRODUCTION IMAGE WITH NO RECORD WAS BUILT FOR FIRESTORE: refused in postgres mode, runs in firestore", () => {
    expect(() => refuseBuildMismatch({ NODE_ENV: "production", MOKAWLON_PUBLIC_READS: "postgres" })).toThrow(/built to read public pages from firestore/);
    expect(() => refuseBuildMismatch({ NODE_ENV: "production", MOKAWLON_BUILT_FOR_PUBLIC_READS: "", MOKAWLON_PUBLIC_READS: "postgres" })).toThrow();
    expect(() => refuseBuildMismatch({ NODE_ENV: "production" })).not.toThrow();
  });
  it("matching modes start; a dev server or a test with no record is not checked", () => {
    expect(() => refuseBuildMismatch({ MOKAWLON_BUILT_FOR_PUBLIC_READS: "postgres", MOKAWLON_PUBLIC_READS: "postgres" })).not.toThrow();
    expect(() => refuseBuildMismatch({ MOKAWLON_BUILT_FOR_PUBLIC_READS: "firestore" })).not.toThrow();
    expect(() => refuseBuildMismatch({ MOKAWLON_PUBLIC_READS: "postgres" })).not.toThrow();
  });
});
