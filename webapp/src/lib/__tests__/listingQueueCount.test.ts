// منصة مقاولون — the marketplace queue's «يعرض هذا الجدول …» counts its full page in the app's words: offersCountLabel
// («50 عرضًا»; «100 عرض» at the Firebase half's hundred), through arabicCount, where the site wrote «50 عرضاً» (the lead,
// 19 Nov 14:27, from E1h's sweep).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { offersCountLabel } from "@/lib/models/projectOffers";

const state = vi.hoisted(() => ({ gate: { state: "api" } as Record<string, unknown>, rows: [] as unknown[], firebase: [] as unknown[] }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); } }));
vi.mock("@/lib/auth/adminGate", () => ({ adminGate: async () => state.gate }));
// LISTING_PAGE's fifty is held by listingQueueApi.test.ts («fifty at most»).
vi.mock("@/lib/data/listingQueuePostgres", () => ({ LISTING_PAGE: 50, listingQueuePostgres: async () => state.rows }));
vi.mock("@/lib/data/listings", () => ({ listingsByStatus: async () => state.firebase }));
vi.mock("@/lib/data/queueHistoryPostgres", () => ({ queueHistoryPostgres: async () => null }));
vi.mock("@/components/admin/QueueHistory", () => ({ QueueHistory: () => null, QueueTabs: () => null }));
vi.mock("@/components/admin/ListingQueue", () => ({ ListingQueue: () => null }));
vi.mock("@/components/admin/ListingQueueApi", () => ({ ListingQueueApi: () => null }));
vi.mock("@/components/admin/AdminShell", () => ({ AdminShell: () => null, NotAllowed: () => null, NeedsElevationScreen: () => null }));

const REPO = join(__dirname, "..", "..", "..", "..");
const read = (p: string) => readFileSync(join(REPO, p), "utf8");
/** listing_queue_api_page.dart's listingQueueTruncated, with the site's offersCountLabel in the Dart's place. */
const APP_SENTENCE = (shown: number) => `يعرض هذا الجدول ${offersCountLabel(shown)} فقط، وقد يكون هناك المزيد. راجع المعروض لتظهر البقية.`;

type El = { type: unknown; props: Record<string, unknown> };
async function shell(): Promise<El> {
  const { default: Page } = await import("@/app/admin/listings/page");
  const { AdminShell } = await import("@/components/admin/AdminShell");
  const tree = (await Page({ searchParams: Promise.resolve({}) })) as El;
  expect(tree.type).toBe(AdminShell);
  return tree;
}
/** The sentence AdminShell draws from the two props (its template is pinned below). */
const drawn = (el: El) => `يعرض هذا الجدول ${el.props.truncatedAt} ${el.props.unit} فقط، وقد يكون هناك المزيد. راجع المعروض لتظهر البقية.`;

beforeEach(() => { state.gate = { state: "api" }; state.rows = []; state.firebase = []; });

describe("the marketplace queue's full page, counted as the app counts offers", () => {
  it("the app says it through offersCountLabel, and AdminShell writes the number before the word", () => {
    expect(read("mobile-app/lib/ui/pages/listing_queue_api_page.dart")).toContain(
      "'يعرض هذا الجدول ${offersCountLabel(shown)} فقط، وقد يكون هناك المزيد. راجع المعروض لتظهر البقية.'",
    );
    expect(read("mobile-app/lib/ui/widgets/project_card.dart")).toContain(
      "String offersCountLabel(int n) => arabicCounted(n, const <String>['عرض واحد', 'عرضان', 'عروض', 'عرضًا']);",
    );
    expect(read("webapp/src/components/admin/AdminShell.tsx").replace(/\s+/g, " ")).toContain(
      "يعرض هذا الجدول {truncatedAt} {unit} فقط، وقد يكون هناك المزيد. راجع المعروض لتظهر البقية.",
    );
  });

  it("on the new backend, a page of fifty: «يعرض هذا الجدول 50 عرضًا فقط»", async () => {
    state.rows = Array.from({ length: 50 }, (_, i) => ({ id: `l${i}` }));
    const el = await shell();
    expect(el.props.truncatedAt).toBe(50);
    expect(el.props.unit).toBe("عرضًا");
    expect(drawn(el)).toBe(APP_SENTENCE(50));
    expect(drawn(el)).toContain("يعرض هذا الجدول 50 عرضًا فقط");
  });

  it("fewer than fifty says nothing of a ceiling", async () => {
    state.rows = Array.from({ length: 49 }, (_, i) => ({ id: `l${i}` }));
    expect((await shell()).props.truncatedAt).toBeUndefined();
  });

  it("on Firebase, its hundred: «100 عرض», the noun after مئة without its tanween", async () => {
    state.gate = { state: "firebase", phone: "+9665XXXXXXXX" };
    state.firebase = Array.from({ length: 100 }, (_, i) => ({ id: `f${i}` }));
    const el = await shell();
    expect(el.props.truncatedAt).toBe(100);
    expect(el.props.unit).toBe("عرض");
    expect(drawn(el)).toBe(APP_SENTENCE(100));
  });

  it("no queue on the site still writes the word with a tanween on the alif («عرضاً»)", () => {
    expect(read("webapp/src/app/admin/listings/page.tsx")).not.toContain("عرضاً");
  });
});
