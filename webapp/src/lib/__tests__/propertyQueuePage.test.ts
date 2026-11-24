// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The server page of «مراجعة العقارات» reads the question out of its address (the owner, 10 Nov 2026): G13's own names, one read
// of core's `propertyQueuePage` for each, none for a question G13 would refuse, none on a history tab; and it hands the half the
// rows, the count and the question as the server understood it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/firebase/client", () => ({ db: "the-db", auth: "the-auth" }));

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}

describe("the properties page, «قيد المراجعة», by its address", () => {
  const asked: unknown[] = [];
  let read: unknown;
  beforeEach(() => {
    asked.length = 0;
    read = { rows: [{ id: "A" }], total: 120, totalCapped: false };
    vi.doMock("@/lib/auth/adminGate", () => ({ adminGate: async () => ({ state: "api" }) }));
    vi.doMock("@/lib/data/queueHistoryPostgres", () => ({
      queueHistoryPostgres: async (...a: unknown[]) => { asked.push(["history", ...a]); return { rows: [], next: null, stale: false }; },
    }));
    vi.doMock("@/lib/data/propertyQueuePostgres", () => ({
      propertyQueuePostgres: async (filter: unknown) => { asked.push(["queue", filter]); return read; },
      PROPERTY_PAGE: 50,
    }));
    vi.doMock("@/lib/data/properties", () => ({ propertiesByStatus: async () => [], QUEUE_LIMIT: 100 }));
    vi.doMock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect:${to}`); } }));
  });
  afterEach(() => {
    vi.resetModules();
    for (const m of ["@/lib/auth/adminGate", "@/lib/data/queueHistoryPostgres", "@/lib/data/propertyQueuePostgres", "@/lib/data/properties", "next/navigation"]) vi.doUnmock(m);
  });
  const render = async (q: Record<string, string | string[] | undefined>) =>
    (await import("@/app/admin/properties/page")).default({ searchParams: Promise.resolve(q) } as never);
  const half = async (q: Record<string, string | string[] | undefined>) => {
    const { PropertyQueueApi } = await import("@/components/admin/PropertyQueueApi");
    return all(await render(q), (e) => e.type === PropertyQueueApi)[0]?.props;
  };

  it("the default address asks the default question once, and hands the half the rows and G13's count", async () => {
    const props = await half({});
    expect(asked).toHaveLength(1);
    expect(asked[0]).toEqual(["queue", expect.objectContaining({ q: "", sort: "oldest", licence: null, priceMin: null })]);
    expect(props).toMatchObject({ initial: [{ id: "A" }], total: 120, totalCapped: false, refused: false });
  });

  it("each name of the address is the filter's, read as G13 reads it: the numbers numbers, the flags flags, the sort one of the nine", async () => {
    const props = await half({
      q: "فيلا", propertyType: "villa", licence: "lapsed", hasPhotos: "false", priceMin: "100", priceMax: "1500000.5",
      cityId: "7", districtId: "70", waitingOverDays: "3", sort: "ownerAsc",
    });
    expect(asked).toEqual([["queue", expect.objectContaining({
      q: "فيلا", propertyType: "villa", licence: "lapsed", hasPhotos: false, priceMin: 100, priceMax: 1500000.5,
      cityId: 7, districtId: 70, waitingOverDays: 3, sort: "ownerAsc",
    })]]);
    expect(props).toMatchObject({ refused: false, filter: expect.objectContaining({ sort: "ownerAsc", hasPhotos: false }) });
  });

  it("a name the page does not own (the tab, a tag) is none of the question's", async () => {
    await half({ tab: "pending", utm_source: "x" });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toEqual(["queue", expect.objectContaining({ q: "", sort: "oldest" })]);
  });

  it("a question G13 would refuse is not asked, and the half says so, with the bar showing what was readable", async () => {
    for (const q of [{ sort: "bogus" }, { priceMin: "9", priceMax: "1" }, { q: "\u0640" }, { waitingOverDays: "3651" }, { hasPhotos: "yes" }]) {
      asked.length = 0;
      const props = await half({ q: "فيلا", ...q });
      expect(asked, JSON.stringify(q)).toEqual([]);
      expect(props, JSON.stringify(q)).toMatchObject({ initial: [], total: null, totalCapped: false, refused: true });
    }
  });

  it("a search the cut would empty (fifty-nine marks and a letter outside the BMP) is refused, not asked: core would throw on it", async () => {
    const q = String.fromCharCode(0x64e).repeat(59) + String.fromCodePoint(0x1d400);
    const props = await half({ q });
    expect(asked).toEqual([]);
    expect(props).toMatchObject({ initial: [], total: null, refused: true });
  });

  it("a history tab takes no filter: its own read, the question never asked", async () => {
    const { PropertyQueueApi } = await import("@/components/admin/PropertyQueueApi");
    const tree = await render({ tab: "published", q: "فيلا", licence: "lapsed" });
    expect(all(tree, (e) => e.type === PropertyQueueApi)).toEqual([]);
    expect(asked).toEqual([["history", "property", "published", null, null]]);
  });

  it("no sign-in that reaches the database is the login page, as it was", async () => {
    read = null;
    await expect(render({ q: "فيلا" })).rejects.toThrow("redirect:/login?next=%2Fadmin%2Fproperties");
  });
});
