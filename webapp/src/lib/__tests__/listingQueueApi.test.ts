// منصة مقاولون — the marketplace queue on the new backend (W-12d): core's H10 read in-process as the moderator, narrowed
// to what a row shows and labelled as the site's cards label core's listings; the decision to the API's H11 — a run on
// an approval, a catalogue reason on a refusal and none without one — in the Firebase half's words; the page by build.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { staticReach } from "./codeScan";
import type { ApiResult } from "@/lib/api/client";
import { LISTING_DURATION_DAYS, LISTING_REJECT_REASONS } from "@/lib/generated/listingSchema";
import {
  LISTING_QUEUE_COPY, RUN_OPTIONS, listingDecisionAnswered, listingDecisionBody, listingRow,
} from "@/lib/models/listingQueueApi";
import { DECISION_FAILED } from "@/lib/models/adminDecision";

const core = vi.hoisted(() => ({ asked: [] as unknown[], visitor: true }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => (core.visitor ? { value: await read({}) } : null),
}));
const QUEUED = vi.hoisted(() => ({
  id: "01890a5d-ac96-774b-bcce-b302099d0001", slug: "cement-50", title: "أسمنت بورتلاندي", description: "تسليم فوري",
  categoryKey: "cement", offerType: "sale", price: 22.5, priceText: "", priceUnit: "perUnit", quantity: 50, unitKey: "كيس",
  unitRaw: null, condition: "isNew", status: "pending", reviewNote: "", cityId: 3, photos: ["https://files.example/a.webp", "https://files.example/b.webp"],
  sellerId: "01890a5d-ac96-774b-bcce-b302099d0002", sellerName: "مؤسسة البناء", postedAt: "2026-10-27T00:00:00.000Z",
  updatedAt: "2026-10-27T00:00:00.000Z",
}));
vi.mock("../../../../backend/core/src/listing-write.ts", () => ({
  listingQueue: async (_tx: unknown, opts: unknown) => (core.asked.push(opts), [QUEUED]),
}));
vi.mock("@/lib/data/placeCatalogue", () => ({
  places: () => ({ cardPlaceNames: async ({ cityId }: { cityId: number | null }) => ({ city: cityId === 3 ? "الرياض" : null, district: null }) }),
}));

const SRC = join(__dirname, "..", "..");
const REPO = join(SRC, "..", "..");
const web = (p: string) => readFileSync(join(SRC, p), "utf8");
const APP = (p: string) => readFileSync(join(REPO, "mobile-app", p), "utf8");
const no = (status: number, code: string): ApiResult<unknown> => ({ ok: false, status, error: { code } });
beforeEach(() => { Object.assign(core, { asked: [], visitor: true }); });

describe("what a row carries to the browser", () => {
  it("what an approval vouches for, labelled as the cards label core's listings; never the seller's id or the review", () => {
    const row = listingRow(QUEUED, "الرياض");
    expect(row).toEqual({
      id: QUEUED.id, title: QUEUED.title, description: QUEUED.description,
      cover: "https://files.example/a.webp", photoCount: 2, typeLabel: row.typeLabel, offerLabel: row.offerLabel,
      price: "22 ريال / كيس", quantity: "50 كيس", condition: "جديد", city: "الرياض", sellerName: "مؤسسة البناء",
    });
    expect(row.typeLabel).not.toBe("");
    expect(row.offerLabel).not.toBe("");
    expect(JSON.stringify(row)).not.toContain(QUEUED.sellerId);
    // Nothing stated: no quantity, no condition, the price on request, no cover.
    const bare = listingRow({ ...QUEUED, price: null, priceUnit: null, quantity: null, unitKey: null, condition: null, photos: [] }, null);
    expect([bare.quantity, bare.condition, bare.price, bare.cover, bare.photoCount]).toEqual([null, null, "السعر عند الطلب", null, 0]);
    expect(listingRow({ ...QUEUED, unitKey: null, unitRaw: "طن" }, null).quantity).toBe("50 طن");
  });

  it("core's queue serves what the row reads: the four facts beside the photographs, and 0090's 0 quantity read as none", () => {
    const core = readFileSync(join(REPO, "backend/core/src/listing-write.ts"), "utf8");
    expect(core).toContain("l.price_unit::text AS price_unit, l.quantity, l.unit_key, l.unit_raw,");
    expect(core).toContain("l.condition::text AS condition,");
    expect(core).toContain("quantity: r.quantity === null || r.quantity === undefined || Number(r.quantity) === 0 ? null : Number(r.quantity),");
    const route = readFileSync(join(REPO, "backend/api/src/listing-routes.ts"), "utf8");
    for (const k of ["priceUnit", "quantity", "unitKey", "unitRaw", "condition"]) expect(route, k).toMatch(new RegExp(`${k}: \\{ type: \\[`));
  });

  it("fifty at most, each city by name; no sign-in reads nothing", async () => {
    const { listingQueuePostgres, LISTING_PAGE } = await import("@/lib/data/listingQueuePostgres");
    expect(LISTING_PAGE).toBe(50);
    expect((await listingQueuePostgres())?.map((r) => r.city)).toEqual(["الرياض"]);
    expect(core.asked).toEqual([{ limit: 50 }]);
    core.visitor = false;
    expect(await listingQueuePostgres()).toBeNull();
  });
});

describe("a decision: H11, in the Firebase half's words", () => {
  it("an approval for its run; a refusal for its reason, and none sent without one", () => {
    expect(listingDecisionBody("approved", "سبب", 30)).toEqual({ ok: true, body: { status: "approved", runDays: 30 } });
    expect(listingDecisionBody("rejected", LISTING_REJECT_REASONS[0], 90)).toEqual({ ok: true, body: { status: "rejected", note: LISTING_REJECT_REASONS[0] } });
    expect(listingDecisionBody("rejected", "  ", 90)).toEqual({ ok: false, message: LISTING_QUEUE_COPY.needsReason });
    const route = readFileSync(join(REPO, "backend/api/src/listing-routes.ts"), "utf8");
    expect(route).toMatch(/runDays: \{ type: 'integer', minimum: 1, maximum: 365 \}/);
    expect(route).toContain("note: { type: ['string', 'null'], maxLength: 300 }");
    for (const r of LISTING_REJECT_REASONS) expect(Array.from(r).length, r).toBeLessThanOrEqual(300);
    for (const d of RUN_OPTIONS) expect(d >= 1 && d <= 365, String(d)).toBe(true);
  });

  it("404 alone is gone; the rest the app's words for the decision taken (the Firebase half keeps its own line, with its full stop)", () => {
    for (const status of ["approved", "rejected"] as const) {
      expect(listingDecisionAnswered(no(404, "not_found"), status)).toEqual({ kind: "gone", message: LISTING_QUEUE_COPY.gone });
      expect(listingDecisionAnswered(no(403, "forbidden"), status)).toEqual({ kind: "stepUp" });
    }
    for (const refused of [no(409, "conflict"), no(500, "internal"), no(0, "network")]) {
      expect(listingDecisionAnswered(refused, "approved")).toEqual({ kind: "failed", message: "تعذر اعتماد العرض" });
      expect(listingDecisionAnswered(refused, "rejected")).toEqual({ kind: "failed", message: "تعذر رفض العرض" });
    }
    expect(APP("lib/ui/pages/listing_queue_api_page.dart")).toContain("showAlertToast(approve ? 'تعذر اعتماد العرض' : 'تعذر رفض العرض', context);");
    expect([LISTING_QUEUE_COPY.approveFailed, LISTING_QUEUE_COPY.rejectFailed]).toEqual(["تعذر اعتماد العرض", "تعذر رفض العرض"]);
    expect(LISTING_QUEUE_COPY.failed).toBe(`${DECISION_FAILED}.`);
    // The half hands the decision it took to the answer, or every failure would say the approval's words.
    expect(web("components/admin/ListingQueueApi.tsx")).toContain("/decision`, asked.body), status);");
  });

  it("the Firebase half's words, each whole, and its runs", () => {
    const fb = web("components/admin/ListingQueue.tsx");
    const escaped = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const whole = (t: string) => new RegExp(`([">]|\\n\\s*)${escaped(t)}(["<]|\\s*\\n)`);
    for (const k of ["empty", "approve", "reject", "noPhoto", "untitled", "run", "needsReason", "failed"] as const) {
      expect(fb, k).toMatch(whole(LISTING_QUEUE_COPY[k]));
    }
    expect(fb).toContain("const RUN_OPTIONS = [14, 30, LISTING_DURATION_DAYS, 180] as const;");
    expect(RUN_OPTIONS).toEqual([14, 30, LISTING_DURATION_DAYS, 180]);
  });

  it("the refusal's field in the app's dialog's words: its title, its hint, its 300 (the parity sweep of 9 Nov)", () => {
    expect([LISTING_QUEUE_COPY.noteLabel, LISTING_QUEUE_COPY.notePlaceholder]).toEqual(["سبب الرفض", "يصل هذا النص لصاحب العرض — اشرح ما يجب تعديله"]);
    const page = APP("lib/ui/pages/listing_queue_api_page.dart");
    expect(page).toContain("title: Text('سبب الرفض',");
    expect(page).toContain("hintText: 'يصل هذا النص لصاحب العرض — اشرح ما يجب تعديله',");
    expect(page).toContain("maxLength: ListingQueueApi.noteMax,");
    // A chip fills the field, which stays the moderator's to write in.
    expect(page).toContain("_reason.text = reason;");
    expect(APP("lib/data/api/listing_queue_api.dart")).toContain("static const int noteMax = 300;");
  });
});

describe("the half and the page", () => {
  it("the half posts H11 at the path the API serves, sends nothing without a reason, and pulls in no Firebase", () => {
    const half = web("components/admin/ListingQueueApi.tsx");
    expect(half).toContain("apiPost(`/admin/listings/${encodeURIComponent(id)}/decision`, asked.body)");
    expect(half).toMatch(/if \(!asked\.ok\) \{\s*setError\(\{ id, message: asked\.message \}\);\s*return;/);
    expect(half).toMatch(/if \(out\.kind === "stepUp"\) \{\s*router\.refresh\(\);/);
    expect(readFileSync(join(REPO, "backend/api/src/listing-routes.ts"), "utf8")).toContain("app.post('/api/v1/admin/listings/:id/decision'");
    const isFirebase = (s: string) => s === "firebase" || s.startsWith("firebase/") || s.startsWith("@firebase/");
    expect([...staticReach(SRC, ["components/admin/ListingQueueApi.tsx"]).packages.keys()].filter(isFirebase)).toEqual([]);
  });

  it("no link to the listing's page: on the new backend it reads listings_live, approved only, so a waiting one is «not found»", () => {
    expect(web("components/admin/ListingQueueApi.tsx")).not.toMatch(/href=|\/marketplace/);
    const detail = readFileSync(join(REPO, "backend/core/src/listing-detail.ts"), "utf8");
    expect(detail.match(/FROM listings\w*/g)).toEqual(expect.arrayContaining(["FROM listings_live"]));
    expect(detail).not.toMatch(/FROM listings\s/);
  });

  it("the page on the new backend reads core's queue, never Firebase's, under the same guidance", () => {
    const page = web("app/admin/listings/page.tsx");
    const api = page.slice(page.indexOf('if (gate.state === "api") {'), page.indexOf("const pending = await listingsByStatus"));
    expect(api).toContain("const rows = await listingQueuePostgres();");
    expect(api).toContain('if (!rows) redirect("/login?next=%2Fadmin%2Flistings");');
    expect(api).toContain("lede={LEDE}");
    // Fifty and unpaged: a full page says there may be more, as the Firebase half's does.
    expect(api).toContain("truncatedAt={rows.length >= LISTING_PAGE ? LISTING_PAGE : undefined}");
    expect(api).not.toMatch(/listingsByStatus|ListingQueue initial/);
    // The Firebase half, the queue, and G5's history tabs: the same guidance above each.
    expect(page.match(/lede=\{LEDE\}/g)).toHaveLength(3);
  });
});
