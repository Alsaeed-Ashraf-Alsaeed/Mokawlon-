// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// THE READ BEHIND «المكتملة» (round 17, batch A2): one bounded page of the tab through core's existing history read, as the site's other
// history tabs are read: `propertyHistory` and `listingHistory` in-process, the moderator's own sign-in, fifty rows, the cursor the tab's
// own (core mints it under the tab's name), a cursor core did not mint read as the tab's first page and said by `stale`. The core
// functions are stood in here; what is held is what the site asks of them and what it draws of the answer.
import { beforeEach, describe, expect, it, vi } from "vitest";

const core = vi.hoisted(() => ({
  asked: [] as { fn: string; tab: unknown; opts: unknown }[],
  items: { property: [] as unknown[], listing: [] as unknown[] },
  next: null as string | null,
  badCursorOnce: false,
  visitor: true,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (fn: (tx: unknown) => Promise<unknown>) => (core.visitor ? { value: await fn("tx") } : null),
}));
vi.mock("../../../../backend/core/src/property-write.ts", async () => {
  const { BadCursorError } = await import("../../../../backend/core/src/cursor.ts");
  return {
    propertyHistory: async (_tx: unknown, tab: unknown, opts: { cursor: string | null }) => {
      core.asked.push({ fn: "propertyHistory", tab, opts });
      if (core.badCursorOnce && opts.cursor) { core.badCursorOnce = false; throw new BadCursorError(); }
      return { items: core.items.property, nextCursor: core.next };
    },
  };
});
vi.mock("../../../../backend/core/src/listing-write.ts", async () => {
  const { BadCursorError } = await import("../../../../backend/core/src/cursor.ts");
  return {
    listingHistory: async (_tx: unknown, tab: unknown, opts: { cursor: string | null }) => {
      core.asked.push({ fn: "listingHistory", tab, opts });
      if (core.badCursorOnce && opts.cursor) { core.badCursorOnce = false; throw new BadCursorError(); }
      return { items: core.items.listing, nextCursor: core.next };
    },
  };
});
vi.mock("../../../../backend/core/src/ad-write.ts", () => ({ adHistory: async () => ({ items: [], nextCursor: null }) }));
// The catalogues name a row's city and district (the pending queues' own: a lookup in memory, no read of its own).
vi.mock("@/lib/data/placeCatalogue", () => ({
  places: () => ({ cardPlaceNames: async () => ({ city: "الرياض", district: "النرجس" }) }),
}));
vi.mock("@/lib/data/tradeCatalogue", () => ({ trades: () => ({ tradeNames: async () => [] }) }));
vi.mock("../../../../backend/core/src/request-admin.ts", () => ({ requestHistory: async () => ({ items: [], nextCursor: null }) }));

import { HISTORY_PAGE, queueHistoryPostgres } from "@/lib/data/queueHistoryPostgres";
import { queueTab } from "@/lib/models/queueHistory";
import { queuedListing, queuedProperty } from "./queueRows";

const property = (over: Parameters<typeof queuedProperty>[0] = {}) => queuedProperty({ status: "approved", dealStatus: "closed", title: "فيلا", ...over });
const listing = (over: Parameters<typeof queuedListing>[0] = {}) => queuedListing({ status: "approved", dealStatus: "sold", title: "أسمنت", ...over });

beforeEach(() => {
  Object.assign(core, { asked: [], items: { property: [], listing: [] }, next: null, badCursorOnce: false, visitor: true });
});

describe("one bounded page of «المكتملة», through core's own history read", () => {
  it("a property: core's propertyHistory is asked the tab, the cursor and fifty, once, and a done deal reaches the row as its badge", async () => {
    core.items.property = [property(), property({ id: "b", dealStatus: "available" })];
    core.next = "CURSOR-2";
    const page = await queueHistoryPostgres("property", "completed", "CURSOR-1");
    expect(HISTORY_PAGE).toBe(50);
    expect(core.asked).toEqual([{ fn: "propertyHistory", tab: "completed", opts: { cursor: "CURSOR-1", limit: 50 } }]);
    expect(page).toMatchObject({ next: "CURSOR-2", stale: false });
    // The deal is carried from core's row to the badge: a done one says it, an open one (only «الكل» can show it) says «منشور».
    expect(page!.rows.map((r) => r.badge)).toEqual(["تم البيع / التأجير", "منشور"]);
  });

  it("a good: core's listingHistory is asked the same, and «sold» is the done word", async () => {
    core.items.listing = [listing(), listing({ id: "b", dealStatus: "reserved" })];
    const page = await queueHistoryPostgres("listing", "completed", null);
    expect(core.asked).toEqual([{ fn: "listingHistory", tab: "completed", opts: { cursor: null, limit: 50 } }]);
    expect(page!.rows.map((r) => r.badge)).toEqual(["تم البيع", "منشور"]);
    expect(page!.next).toBeNull();
  });

  it("the other tabs read as they did: the same function, the same page, a deal on the row changing nothing but the done word", async () => {
    core.items.property = [property({ status: "rejected", reviewNote: "x" })];
    await queueHistoryPostgres("property", "rejected", null);
    await queueHistoryPostgres("property", "all", "C");
    expect(core.asked.map((a) => [a.fn, a.tab, (a.opts as { limit: number }).limit])).toEqual([["propertyHistory", "rejected", 50], ["propertyHistory", "all", 50]]);
  });

  it("a cursor core did not mint (an edited address) is the tab's first page, said by `stale`: two reads at most, never an error", async () => {
    core.items.property = [property()];
    core.badCursorOnce = true;
    const page = await queueHistoryPostgres("property", "completed", "FORGED");
    expect(core.asked.map((a) => (a.opts as { cursor: string | null }).cursor)).toEqual(["FORGED", null]);
    expect(page).toMatchObject({ stale: true });
    expect(page!.rows).toHaveLength(1);
  });

  it("TYPES (checked by `tsc --noEmit`, the gate): «المكتملة» is no history tab of the sponsored adverts or the projects, where core throws for it", () => {
    const never = false as boolean;
    if (never) {
      // @ts-expect-error the sponsored adverts have no deal, and so no such tab
      void queueHistoryPostgres("ad", "completed", null);
      // @ts-expect-error nor have the projects
      void queueHistoryPostgres("request", "completed", null);
      void queueHistoryPostgres("property", "completed", null);
      void queueHistoryPostgres("listing", "completed", null);
      for (const kind of ["ad", "request"] as const) void queueHistoryPostgres(kind, "published", null);
      // A tab read out of an address is typed by the queue it was read for: the ads' cannot be «المكتملة».
      const adsTab: "pending" | "all" | "published" | "rejected" = queueTab("completed", "ad");
      const goodsTab: "pending" | "all" | "published" | "completed" | "rejected" = queueTab("completed", "listing");
      // @ts-expect-error a goods' tab is not an ads' tab
      const wrong: "pending" | "all" | "published" | "rejected" = queueTab("completed", "listing");
      void adsTab; void goodsTab; void wrong;
    }
    // At run time, what the address says is what the type promised.
    expect([queueTab("completed", "ad"), queueTab("completed", "request"), queueTab("completed", "property"), queueTab("completed", "listing")])
      .toEqual(["pending", "pending", "completed", "completed"]);
  });

  it("no sign-in that reaches the database is null, as for every tab", async () => {
    core.visitor = false;
    expect(await queueHistoryPostgres("listing", "completed", null)).toBeNull();
  });
});
