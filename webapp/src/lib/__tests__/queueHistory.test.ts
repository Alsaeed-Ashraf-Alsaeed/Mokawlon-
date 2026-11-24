// منصة مقاولون — G5 and G4 on the site: the four moderator queues' tabs, a history row, and the four pages drawing the
// tab asked for. The words are agreed with phone (7 Nov); the core reads and their order are the API suite's.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import {
  HISTORY_COPY, QUEUE_TABS, historyRow, isPublished, queueHref, queueTab, statusBadge, type HistoryRow,
} from "@/lib/models/queueHistory";

// The Firebase halves the pages still import initialise the client on import; nothing here reaches it.
vi.mock("@/lib/firebase/client", () => ({ db: "the-db", auth: "the-auth" }));

describe("the tabs and a row", () => {
  it("the tabs in the app's order and words (the fifth, «المكتملة», is the deal queues' own: queueCompletedTab.test.ts); anything else is «قيد المراجعة»", () => {
    expect(QUEUE_TABS.map((t) => [t.key, t.label])).toEqual([["all", "الكل"], ["pending", "قيد المراجعة"], ["published", "المنشورة"], ["completed", "المكتملة"], ["rejected", "المرفوضة"]]);
    expect([queueTab("all", "ad"), queueTab("published", "ad"), queueTab("rejected", "ad"), queueTab(undefined, "ad"), queueTab("approved", "ad"), queueTab(["all"], "ad")])
      .toEqual(["all", "published", "rejected", "pending", "pending", "pending"]);
    expect(HISTORY_COPY).toEqual({ empty: "لا يوجد شيء في هذا التبويب", next: "الصفحة التالية", first: "أول القائمة", reason: "سبب الرفض:", view: "عرض" });
  });
  it("each queue's page; «قيد المراجعة» is the page itself; a page after a cursor", () => {
    expect(queueHref("listing", "pending")).toBe("/admin/listings");
    expect(queueHref("request", "rejected")).toBe("/admin/projects?tab=rejected");
    expect(queueHref("ad", "all", "a b")).toBe("/admin/ads?tab=all&cursor=a+b");
    expect(queueHref("property", "published")).toBe("/admin/properties?tab=published");
  });
  it("badges: the moderation words for an advert, the app's words for a project", () => {
    expect(["pending", "approved", "rejected"].map((s) => statusBadge("listing", s))).toEqual(["قيد المراجعة", "منشور", "مرفوض"]);
    expect(["pending", "open", "inProgress", "completed", "closed", "rejected"].map((s) => statusBadge("request", s)))
      .toEqual(["قيد المراجعة", "مفتوح", "قيد التنفيذ", "مكتمل", "مغلق", "مرفوض"]);
    expect([isPublished("ad", "approved"), isPublished("request", "open"), isPublished("request", "approved"), isPublished("listing", "open")]).toEqual([true, true, false, false]);
  });
  it("a published row links its page and carries the hide; a rejected one its reason and nothing to do; a pending one its badge", () => {
    const ID = "01890a5d-ac96-774b-bcce-b302099e0001";
    expect(historyRow("listing", { id: ID, status: "approved", reviewNote: "قديم", title: "أسمنت", dealStatus: "available" }))
      .toEqual({ id: ID, title: "أسمنت", status: "approved", badge: "منشور", reason: "", href: `/marketplace/${ID}`, hide: true, pin: null });
    expect(historyRow("property", { id: ID, status: "rejected", reviewNote: "  الصور غير واضحة ", title: "فيلا" }))
      .toEqual({ id: ID, title: "فيلا", status: "rejected", badge: "مرفوض", reason: "الصور غير واضحة", href: null, hide: false, pin: null });
    expect(historyRow("ad", { id: ID, status: "pending", reviewNote: "", title: "خصم" })).toMatchObject({ badge: "قيد المراجعة", reason: "", href: null, hide: false });
    const long = "ت".repeat(80);
    expect(historyRow("request", { id: ID, status: "open", reviewNote: "", details: `${long}\nسطر ثان` }))
      .toMatchObject({ title: `${"ت".repeat(70)}…`, badge: "مفتوح", href: `/requests/${ID}`, hide: true });
    expect(historyRow("request", { id: ID, status: "closed", reviewNote: "", details: "قصير" })).toMatchObject({ title: "قصير", badge: "مغلق", hide: false, href: null });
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
    id: `row-${kind}`, title: `صف ${kind}`, status: "approved", badge: "منشور", reason: "", href: `/x/${kind}`, hide: true, pin: null,
  });
  beforeEach(() => {
    asked.length = 0;
    vi.doMock("@/lib/auth/adminGate", () => ({ adminGate: async () => ({ state: "api" }) }));
    vi.doMock("@/lib/data/queueHistoryPostgres", () => ({
      queueHistoryPostgres: async (...a: unknown[]) => { asked.push(a); return { rows: [rowOf(String(a[0]))], next: "NEXT", stale: false }; },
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
    expect(asked).toEqual(PAGES.map(([, kind]) => [kind, "rejected", "C1"]));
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
