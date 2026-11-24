// منصة مقاولون — G5 and G4 on the site: the four moderator queues' tabs, a history row, and the four pages drawing the
// tab asked for. The words are agreed with phone (7 Nov); the core reads and their order are the API suite's.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PROPERTY_QUEUE_COPY } from "@/lib/models/propertyQueueApi";
import { LISTING_QUEUE_COPY } from "@/lib/models/listingQueueApi";
import { AD_QUEUE_COPY } from "@/lib/models/adQueueApi";
import { PROJECT_QUEUE_COPY } from "@/lib/models/projectQueueApi";
import {
  HISTORY_COPY, HISTORY_VIEW_GONE, QUEUE_TABS, historyRow, isPublished, queueHref, queueTab, statusBadge, type HistoryRow,
} from "@/lib/models/queueHistory";
import { NAMES, queuedAd, queuedListing, queuedProperty, queuedRequest } from "./queueRows";

// The Firebase halves the pages still import initialise the client on import; nothing here reaches it.
vi.mock("@/lib/firebase/client", () => ({ db: "the-db", auth: "the-auth" }));

describe("the tabs and a row", () => {
  it("the tabs in the app's order and words (the fifth, «المكتملة», is the deal queues' own: queueCompletedTab.test.ts); anything else is «قيد المراجعة»", () => {
    expect(QUEUE_TABS.map((t) => [t.key, t.label])).toEqual([["all", "الكل"], ["pending", "قيد المراجعة"], ["published", "المنشورة"], ["completed", "المكتملة"], ["rejected", "المرفوضة"]]);
    expect([queueTab("all", "ad"), queueTab("published", "ad"), queueTab("rejected", "ad"), queueTab(undefined, "ad"), queueTab("approved", "ad"), queueTab(["all"], "ad")])
      .toEqual(["all", "published", "rejected", "pending", "pending", "pending"]);
    expect(HISTORY_COPY).toEqual({
      empty: "لا يوجد شيء في هذا التبويب", next: "الصفحة التالية", first: "أول القائمة", reason: "سبب الرفض:", view: "عرض",
      back: "العودة إلى القائمة",
    });
  });
  it("the view-gone sentence says each queue's OWN noun (LATER-3), the one its page says everywhere else: the app's «هذا الإعلان», «هذا العرض», «هذا المشروع»", () => {
    expect(HISTORY_VIEW_GONE).toEqual({
      property: "تعذر فتح الإعلان — ربما تغيّر مكانه في القائمة", listing: "تعذر فتح العرض — ربما تغيّر مكانه في القائمة",
      ad: "تعذر فتح الإعلان — ربما تغيّر مكانه في القائمة", request: "تعذر فتح المشروع — ربما تغيّر مكانه في القائمة",
    });
    const dart = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages", p), "utf8");
    expect(dart("property_queue_api_page.dart")).toContain("const String kPropertyQueueGone = 'لم يعد هذا الإعلان بانتظار المراجعة';");
    expect(dart("listing_queue_api_page.dart")).toContain("const String kListingQueueGone = 'لم يعد هذا العرض بانتظار المراجعة';");
    expect(dart("ad_queue_api_page.dart")).toContain("const String kAdQueueGone = 'لم يعد هذا الإعلان بانتظار المراجعة';");
    expect(dart("request_queue_api_page.dart")).toContain("const String kRequestQueueGone = 'لم يعد هذا المشروع بانتظار المراجعة';");
    // The site's own pages say the same noun in the sentence that a row is gone.
    expect([PROPERTY_QUEUE_COPY.gone, LISTING_QUEUE_COPY.gone, AD_QUEUE_COPY.gone, PROJECT_QUEUE_COPY.gone]).toEqual([
      "لم يعد هذا الإعلان بانتظار المراجعة", "لم يعد هذا العرض بانتظار المراجعة", "لم يعد هذا الإعلان بانتظار المراجعة", "لم يعد هذا المشروع بانتظار المراجعة",
    ]);
  });
  it("each queue's page; «قيد المراجعة» is the page itself; a page after a cursor", () => {
    expect(queueHref("listing", "pending")).toBe("/admin/listings");
    expect(queueHref("request", "rejected")).toBe("/admin/projects?tab=rejected");
    expect(queueHref("ad", "all", "a b")).toBe("/admin/ads?tab=all&cursor=a+b");
    expect(queueHref("property", "published")).toBe("/admin/properties?tab=published");
  });
  it("a view: the advert's id after the cursor the row was read under, and never taken from the question", () => {
    expect(queueHref("property", "published", null, {}, "ID-1")).toBe("/admin/properties?tab=published&view=ID-1");
    expect(queueHref("listing", "completed", "C 1", { q: "x" }, "ID-1")).toBe("/admin/listings?tab=completed&q=x&cursor=C+1&view=ID-1");
    expect(queueHref("property", "all", null, { view: "OTHER", tab: "x", cursor: "y" }, "ID-1")).toBe("/admin/properties?tab=all&view=ID-1");
    expect(queueHref("property", "published", "C", {}, null)).toBe("/admin/properties?tab=published&cursor=C");
    // `view` is the address's own name: a question that names one is never the view, with none asked or with another.
    expect(queueHref("property", "all", null, { view: "OTHER" })).toBe("/admin/properties?tab=all");
    expect(queueHref("property", "pending", null, { view: "OTHER", q: "x" })).toBe("/admin/properties?q=x");
  });
  it("badges: the moderation words for an advert, the app's words for a project", () => {
    expect(["pending", "approved", "rejected"].map((s) => statusBadge("listing", s))).toEqual(["قيد المراجعة", "منشور", "مرفوض"]);
    expect(["pending", "open", "inProgress", "completed", "closed", "rejected"].map((s) => statusBadge("request", s)))
      .toEqual(["قيد المراجعة", "مفتوح", "قيد التنفيذ", "مكتمل", "مغلق", "مرفوض"]);
    expect([isPublished("ad", "approved"), isPublished("request", "open"), isPublished("request", "approved"), isPublished("listing", "open")]).toEqual([true, true, false, false]);
  });
  it("a published row carries the hide and «عرض»; a rejected one its reason and nothing to do; a pending one its badge", () => {
    const published = historyRow("listing", queuedListing({ status: "approved", reviewNote: "قديم", title: "أسمنت" }), NAMES);
    expect(published).toMatchObject({ id: queuedListing().id, title: "أسمنت", status: "approved", badge: "منشور", reason: "", hide: true });
    expect(historyRow("property", queuedProperty({ status: "rejected", reviewNote: "  الصور غير واضحة ", title: "فيلا" }), NAMES))
      .toMatchObject({ title: "فيلا", status: "rejected", badge: "مرفوض", reason: "الصور غير واضحة", hide: false });
    expect(historyRow("ad", queuedAd({ status: "pending", reviewNote: "x" }), NAMES)).toMatchObject({ badge: "قيد المراجعة", reason: "", hide: false });
    const long = "ت".repeat(80);
    expect(historyRow("request", queuedRequest({ status: "open", details: `${long}\nسطر ثان` }), NAMES))
      .toMatchObject({ title: `${"ت".repeat(70)}…`, badge: "مفتوح", hide: true });
    expect(historyRow("request", queuedRequest({ status: "closed", details: "قصير" }), NAMES)).toMatchObject({ title: "قصير", badge: "مغلق", hide: false });
  });
});

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}

describe("the four pages draw the tab asked for", () => {
  const asked: unknown[][] = [];
  const PAGES = [["listings", "listing"], ["properties", "property"], ["ads", "ad"], ["projects", "request"]] as const;
  /** The one row the stand-in read answers, its own for each queue, so a page that hands the list another queue's rows, or none, is seen. */
  const rowOf = (kind: string): HistoryRow => ({
    ...historyRow("listing", queuedListing(), NAMES), id: `row-${kind}`, title: `صف ${kind}`,
  });
  beforeEach(() => {
    asked.length = 0;
    vi.doMock("@/lib/auth/adminGate", () => ({ adminGate: async () => ({ state: "api" }) }));
    vi.doMock("@/lib/data/queueHistoryPostgres", () => ({
      queueHistoryPostgres: async (...a: unknown[]) => { asked.push(a); return { rows: [rowOf(String(a[0]))], next: "NEXT", stale: false, sheet: null }; },
    }));
    // Every data module the four pages import, stood in: the real ones are server-only.
    vi.doMock("@/lib/data/listingQueuePostgres", () => ({ listingQueuePostgres: async () => [], LISTING_PAGE: 50 }));
    vi.doMock("@/lib/data/propertyQueuePostgres", () => ({ propertyQueuePostgres: async () => ({ rows: [], total: 0, totalCapped: false }), PROPERTY_PAGE: 50 }));
    vi.doMock("@/lib/data/adQueuePostgres", () => ({ adQueuePostgres: async () => [], AD_PAGE: 50 }));
    vi.doMock("@/lib/data/projectQueuePostgres", () => ({ projectQueuePostgres: async () => [], PROJECT_PAGE: 50 }));
    vi.doMock("@/lib/data/listings", () => ({ listingsByStatus: async () => [] }));
    vi.doMock("@/lib/data/properties", () => ({ propertiesByStatus: async () => [], QUEUE_LIMIT: 100 }));
    vi.doMock("@/lib/data/ads", () => ({ adsByStatus: async () => [] }));
    vi.doMock("@/lib/data/requests", () => ({ projectsForReview: async () => [], REVIEW_QUEUE_LIMIT: 100 }));
  });
  const MOCKED = ["@/lib/auth/adminGate", "@/lib/data/queueHistoryPostgres", "@/lib/data/listingQueuePostgres", "@/lib/data/propertyQueuePostgres",
    "@/lib/data/adQueuePostgres", "@/lib/data/projectQueuePostgres", "@/lib/data/listings", "@/lib/data/properties", "@/lib/data/ads", "@/lib/data/requests"];
  afterEach(() => { vi.resetModules(); for (const m of MOCKED) vi.doUnmock(m); });
  /** The tabs' props: the properties queue also carries the question «قيد المراجعة» is asking (none here: the default one); the other three have none. */
  const tabsProps = (kind: string, active: string) => (kind === "property" ? { kind, active, question: {} } : { kind, active });
  const render = async (dir: string, q: { tab?: string; cursor?: string }) =>
    (await import(`@/app/admin/${dir}/page`)).default({ searchParams: Promise.resolve(q) } as never);

  it("a history tab: the tabs with it current, its history by the page's kind and cursor, no queue", async () => {
    const { QueueHistory, QueueTabs } = await import("@/components/admin/QueueHistory");
    for (const [dir, kind] of PAGES) {
      const tree = await render(dir, { tab: "rejected", cursor: "C1" });
      expect(all(tree, (e) => e.type === QueueTabs).map((e) => e.props), dir).toEqual([tabsProps(kind, "rejected")]);
      expect(all(tree, (e) => e.type === QueueHistory).map((e) => [e.props.kind, e.props.tab, e.props.next, e.props.paged]), dir)
        .toEqual([[kind, "rejected", "NEXT", true]]);
    }
    expect(asked).toEqual(PAGES.map(([, kind]) => [kind, "rejected", "C1", null]));
  });
  it("INT-L1: a history tab hands the list the rows the read answered, on each of the four pages", async () => {
    const { QueueHistory } = await import("@/components/admin/QueueHistory");
    for (const [dir, kind] of PAGES) {
      const tree = await render(dir, { tab: "published" });
      const lists = all(tree, (e) => e.type === QueueHistory);
      expect(lists, dir).toHaveLength(1);
      // The rows the read gave, and not an empty list: the list is what a moderator sees and hides from.
      expect(lists[0].props.rows, dir).toEqual([rowOf(kind)]);
    }
  });
  it("«قيد المراجعة», asked or not: the tabs with it current over the queue as it was, and no history read", async () => {
    const { QueueHistory, QueueTabs } = await import("@/components/admin/QueueHistory");
    for (const [dir, kind] of PAGES) {
      for (const q of [{}, { tab: "pending" }, { tab: "approved" }]) {
        const tree = await render(dir, q);
        expect(all(tree, (e) => e.type === QueueTabs).map((e) => e.props), `${dir} ${JSON.stringify(q)}`).toEqual([tabsProps(kind, "pending")]);
        expect(all(tree, (e) => e.type === QueueHistory)).toEqual([]);
      }
    }
    expect(asked).toEqual([]);
  });
});
