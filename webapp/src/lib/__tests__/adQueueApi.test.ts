// منصة مقاولون — the sponsored ads queue on the new backend (W-12c), and the decision rules every queue's half shares
// (adminDecision): core's I10 read in-process as the moderator, narrowed to what a row shows, each city by the catalogue's
// name; the decision to the API's I11 in the Firebase half's words; the page by build.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { staticReach } from "./codeScan";
import type { ApiResult } from "@/lib/api/client";
import { DECISION_FAILED, NOTE_MAX, decisionAnswered, decisionNote } from "@/lib/models/adminDecision";
import { AD_QUEUE_COPY, adDecisionAnswered, adDecisionBody, adRow } from "@/lib/models/adQueueApi";

const core = vi.hoisted(() => ({ asked: [] as unknown[], visitor: true }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => (core.visitor ? { value: await read({}) } : null),
}));
const QUEUED = vi.hoisted(() => ({
  id: "01890a5d-ac96-774b-bcce-b302099d0001", slug: "ad-1", title: "خصم على الدهانات", details: "تفاصيل", kind: "service",
  priceText: "", price: null, status: "pending", reviewNote: "", isActive: true, ownerVisible: true, cityId: 3,
  tradeIds: [7], photos: [{ uploadId: "u-1", url: "https://files.example/a.webp" }], postedAt: "2026-10-27T00:00:00.000Z",
  expiresAt: null, contactPhone: "+966590008012", publisherId: "01890a5d-ac96-774b-bcce-b302099d0002",
  publisherName: "مؤسسة البناء", updatedAt: "2026-10-27T00:00:00.000Z",
}));
vi.mock("../../../../backend/core/src/ad-write.ts", () => ({
  adQueue: async (_tx: unknown, opts: unknown) => (core.asked.push(opts), [QUEUED, { ...QUEUED, id: "x-2", cityId: null, contactPhone: null }]),
}));
vi.mock("@/lib/data/placeCatalogue", () => ({
  places: () => ({ cardPlaceNames: async ({ cityId }: { cityId: number | null }) => ({ city: cityId === 3 ? "الرياض" : null, district: null }) }),
}));

const SRC = join(__dirname, "..", "..");
const REPO = join(SRC, "..", "..");
const web = (p: string) => readFileSync(join(SRC, p), "utf8");
const APP = (p: string) => readFileSync(join(REPO, "mobile-app", p), "utf8");
const no = (status: number, code: string, reason?: string): ApiResult<unknown> => ({ ok: false, status, error: { code, reason } });
beforeEach(() => { Object.assign(core, { asked: [], visitor: true }); });

describe("the decision every queue's half shares (adminDecision)", () => {
  it("the note trimmed, cut at 300 between characters, none when empty — what every decision route takes", () => {
    expect(decisionNote("  سبب  ")).toBe("سبب");
    expect(decisionNote(" \n ")).toBeNull();
    const long = decisionNote(`${"ب".repeat(299)}😀😀`) ?? "";
    expect([Array.from(long).length, long.isWellFormed()]).toEqual([300, true]);
    expect(NOTE_MAX).toBe(300);
    for (const f of ["report-routes.ts", "ad-routes.ts"]) {
      expect(readFileSync(join(REPO, "backend/api/src", f), "utf8"), f).toContain("note: { type: ['string', 'null'], maxLength: 300 }");
    }
  });

  it("decided on 2xx; gone only for the codes the queue names, 404 by default; a lapsed step-up read again; else failed", () => {
    const copy = { gone: "gone" };
    expect(decisionAnswered({ ok: true, status: 200, data: {} }, copy)).toEqual({ kind: "decided" });
    expect(decisionAnswered(no(404, "not_found"), copy)).toEqual({ kind: "gone", message: "gone" });
    expect(decisionAnswered(no(409, "conflict"), copy)).toEqual({ kind: "failed", message: DECISION_FAILED });
    expect(decisionAnswered(no(409, "conflict"), { ...copy, goneCodes: ["not_found", "conflict"] })).toEqual({ kind: "gone", message: "gone" });
    expect(decisionAnswered(no(403, "forbidden", "not_elevated"), copy)).toEqual({ kind: "stepUp" });
    for (const r of [no(0, "network"), no(500, "internal"), no(401, "session_revoked"), no(400, "validation_failed")]) {
      expect(decisionAnswered(r, copy)).toEqual({ kind: "failed", message: DECISION_FAILED });
    }
  });
});

describe("the ads queue: I10 as the moderator, narrowed", () => {
  it("only what a row draws, with the city's name; never the publisher's id, the trades, the price or the review", () => {
    const row = adRow(QUEUED, "الرياض");
    expect(row).toEqual({
      id: QUEUED.id, title: QUEUED.title, details: QUEUED.details, photos: ["https://files.example/a.webp"], place: "الرياض",
      publisherName: "مؤسسة البناء", contactPhone: "+966590008012",
    });
    expect(JSON.stringify(row)).not.toContain(QUEUED.publisherId);
  });

  it("fifty at most, each city named from the catalogue, null where none; no sign-in reads nothing", async () => {
    const { adQueuePostgres, AD_PAGE } = await import("@/lib/data/adQueuePostgres");
    expect(AD_PAGE).toBe(50);
    const rows = await adQueuePostgres();
    expect(core.asked).toEqual([{ limit: 50 }]);
    expect(rows?.map((r) => [r.place, r.contactPhone])).toEqual([["الرياض", "+966590008012"], [null, ""]]);
    core.visitor = false;
    expect(await adQueuePostgres()).toBeNull();
    expect(readFileSync(join(REPO, "backend/api/src/ad-routes.ts"), "utf8")).toMatch(/app\.get\('\/api\/v1\/admin\/ads'[\s\S]*?limit: \{ type: 'integer', minimum: 1, maximum: 50 \}/);
  });
});

describe("a decision: I11, in the Firebase half's words", () => {
  it("the verdict and the note, the run left to the API's default; 404 alone is gone", () => {
    expect(adDecisionBody("approved", "  ")).toEqual({ status: "approved", note: null });
    expect(adDecisionBody("rejected", " صور غير واضحة ")).toEqual({ status: "rejected", note: "صور غير واضحة" });
    // An approval sends no note, whatever the refusal's field holds, as the app's `_approve` sends none.
    expect(adDecisionBody("approved", " صور غير واضحة ")).toEqual({ status: "approved", note: null });
    expect(adDecisionBody("rejected", "   ")).toEqual({ status: "rejected", note: null });
    expect(APP("lib/ui/pages/ad_queue_api_page.dart")).toContain("Future<bool> _approve(SponsoredAd ad) => _decide(ad, approve: true);");
    const route = readFileSync(join(REPO, "backend/api/src/ad-routes.ts"), "utf8");
    expect(route).toMatch(/app\.post\('\/api\/v1\/admin\/ads\/:id\/decision'[\s\S]*?status: \{ type: 'string', enum: \['approved', 'rejected'\] \}/);
    expect(route).toContain("decideAd(tx, id, body.status, body.note, body.runDays ?? 30)");
    for (const status of ["approved", "rejected"] as const) {
      expect(adDecisionAnswered(no(404, "not_found"), status)).toEqual({ kind: "gone", message: AD_QUEUE_COPY.gone });
      expect(adDecisionAnswered(no(403, "forbidden"), status)).toEqual({ kind: "stepUp" });
    }
    // A failure is said in the app's words for the decision taken (the Firebase half keeps `DECISION_FAILED`, below).
    for (const refused of [no(409, "conflict"), no(500, "internal"), no(0, "network")]) {
      expect(adDecisionAnswered(refused, "approved")).toEqual({ kind: "failed", message: "تعذر اعتماد الإعلان" });
      expect(adDecisionAnswered(refused, "rejected")).toEqual({ kind: "failed", message: "تعذر رفض الإعلان" });
    }
    expect(APP("lib/ui/pages/ad_queue_api_page.dart")).toContain("showAlertToast(approve ? 'تعذر اعتماد الإعلان' : 'تعذر رفض الإعلان', context);");
    expect([AD_QUEUE_COPY.approveFailed, AD_QUEUE_COPY.rejectFailed]).toEqual(["تعذر اعتماد الإعلان", "تعذر رفض الإعلان"]);
    // The half hands the decision it took to the answer, or every failure would say the approval's words.
    expect(web("components/admin/AdQueueApi.tsx")).toContain('adDecisionBody(status, notes[id] ?? "")), status);');
  });

  it("the Firebase half's words, each whole", () => {
    const fb = web("components/admin/AdQueue.tsx");
    const escaped = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const whole = (t: string) => new RegExp(`([">]|\\n\\s*)${escaped(t)}(["<]|\\s*\\n)`);
    for (const k of ["empty", "approve", "reject", "failed"] as const) expect(fb, k).toMatch(whole(AD_QUEUE_COPY[k]));
    expect(web("components/admin/ReportQueue.tsx")).toMatch(whole(DECISION_FAILED));
  });

  it("the refusal's field in the app's dialog's words: its title, its hint, its 300 (the parity sweep of 9 Nov)", () => {
    expect([AD_QUEUE_COPY.noteLabel, AD_QUEUE_COPY.notePlaceholder]).toEqual(["سبب الرفض", "يصل هذا النص لصاحب الإعلان — اشرح ما يجب تعديله"]);
    const dialog = APP("lib/ui/pages/ad_queue_api_page.dart");
    expect(dialog).toContain("'سبب الرفض',");
    expect(dialog).toContain("hintText: 'يصل هذا النص لصاحب الإعلان — اشرح ما يجب تعديله',");
    expect(dialog).toContain("maxLength: AdQueueApi.noteMax,");
    expect(APP("lib/data/api/ad_queue_api.dart")).toContain("static const int noteMax = 300;");
    expect(NOTE_MAX).toBe(300);
  });

  it("the half posts I11 at the path the API serves, writes no notice, and pulls in no Firebase; the page by build", () => {
    const half = web("components/admin/AdQueueApi.tsx");
    expect(half).toContain("apiPost(`/admin/ads/${encodeURIComponent(id)}/decision`, adDecisionBody(status, notes[id] ?? \"\"))");
    expect(half).toMatch(/if \(out\.kind === "stepUp"\) \{\s*router\.refresh\(\);/);
    expect(half).not.toMatch(/notify|sponsoredAd(Approved|Rejected)/);
    // The publisher is told by I11's own transaction: ad_review writes the notice (0253).
    expect(readFileSync(join(REPO, "backend/core/src/ad-write.ts"), "utf8")).toContain("I11. The decision, and the publisher is told in the same transaction (0253).");
    const isFirebase = (s: string) => s === "firebase" || s.startsWith("firebase/") || s.startsWith("@firebase/");
    expect([...staticReach(SRC, ["components/admin/AdQueueApi.tsx"]).packages.keys()].filter(isFirebase)).toEqual([]);
    const page = web("app/admin/ads/page.tsx");
    const api = page.slice(page.indexOf('if (gate.state === "api") {'), page.indexOf("const { phone } = gate;"));
    expect(api).toContain("const rows = await adQueuePostgres();");
    expect(api).toContain('if (!rows) redirect("/login?next=%2Fadmin%2Fads");');
    expect(api).not.toMatch(/adsByStatus|AdQueue initial/);
    // Fifty and unpaged: a full page says there may be more.
    expect(api).toContain('<AdminShell title="مراجعة الإعلانات" truncatedAt={rows.length >= AD_PAGE ? AD_PAGE : undefined} unit="إعلاناً">');
    expect(page).toContain('const ads = await adsByStatus("pending");');
  });
});
