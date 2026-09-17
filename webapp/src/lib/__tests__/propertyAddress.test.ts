// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { propertyAddressRedirect } from "@/lib/data/propertyAddress";
import { refuseBuildMismatch } from "@/lib/postgres/mode";

const ID = "01890a5d-ac96-774b-bcce-b302099a9001";
const SLUG = "فيلا-الرياض-7h3k9q";
function fakeDb(opts: { live?: boolean; legacy?: string | null } = {}) {
  const asked: string[] = [];
  const live = opts.live ?? true;
  return {
    asked,
    db: {
      query: async (sql: string, params: readonly unknown[] = []) => {
        asked.push(sql);
        if (/slug_resolve/.test(sql)) return { rows: [{ id: opts.legacy ?? null }] };
        if (/WHERE id = \$1::uuid/.test(sql)) return { rows: live && params[0] === ID ? [{ id: ID, slug: SLUG }] : [] };
        if (/WHERE slug = \$1/.test(sql)) return { rows: [] };
        throw new Error(sql);
      },
    },
  };
}

describe("the proxy's redirect for a property address that is not its slug", () => {
  it("a uuid redirects to the encoded slug", async () => {
    expect(await propertyAddressRedirect(fakeDb().db, ID)).toBe(`/properties/${encodeURIComponent(SLUG)}`);
  });
  it("an old Firestore id of a live advert redirects", async () => {
    expect(await propertyAddressRedirect(fakeDb({ legacy: ID }).db, "AbCdEfGhIj0123456789")).toBe(`/properties/${encodeURIComponent(SLUG)}`);
  });
  it("a slug costs no query at all, and is left to the page", async () => {
    const { db, asked } = fakeDb();
    expect(await propertyAddressRedirect(db, encodeURIComponent(SLUG))).toBeNull();
    expect(asked).toHaveLength(0);
  });
  it("an address whose advert is not live gets no redirect", async () => {
    expect(await propertyAddressRedirect(fakeDb({ live: false }).db, ID)).toBeNull();
    expect(await propertyAddressRedirect(fakeDb({ legacy: null }).db, "AbCdEfGhIj0123456789")).toBeNull();
  });
  it("a malformed escape is left to the page", async () => {
    expect(await propertyAddressRedirect(fakeDb().db, "%E0%A4%A")).toBeNull();
  });
});

describe("an image refuses to run in a mode it was not built for", () => {
  it("built for postgres, started for firestore: refused", () => {
    expect(() => refuseBuildMismatch({ MOKAWLON_BUILT_FOR_PUBLIC_READS: "postgres" })).toThrow(/built to read public pages from postgres/);
  });
  it("built for firestore, started for postgres: refused", () => {
    expect(() => refuseBuildMismatch({ MOKAWLON_BUILT_FOR_PUBLIC_READS: "firestore", MOKAWLON_PUBLIC_READS: "postgres" })).toThrow();
  });
  it("matching modes, and an image with no record, start", () => {
    expect(() => refuseBuildMismatch({ MOKAWLON_BUILT_FOR_PUBLIC_READS: "postgres", MOKAWLON_PUBLIC_READS: "postgres" })).not.toThrow();
    expect(() => refuseBuildMismatch({ MOKAWLON_BUILT_FOR_PUBLIC_READS: "firestore" })).not.toThrow();
    expect(() => refuseBuildMismatch({})).not.toThrow();
  });
});
