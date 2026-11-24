// منصة مقاولون — the property queue on the new backend (W-12e): core's G13 read in-process as the moderator, narrowed to
// what a row shows — the compliance facts an approval vouches for among them — and labelled as the site's cards label
// core's advertisements; the decision to the API's G14 — a run on an approval, a reason or none on a refusal — in the
// Firebase half's words; the page by build.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { staticReach } from "./codeScan";
import type { ApiResult } from "@/lib/api/client";
import { PROPERTY_DURATION_DAYS, PROPERTY_REJECT_REASONS } from "@/lib/generated/propertySchema";
import {
  PROPERTY_QUEUE_COPY, RUN_OPTIONS, licenceLine, propertyDecisionAnswered, propertyDecisionBody, propertyQueueChecks, propertyRow,
  queueCheckText,
} from "@/lib/models/propertyQueueApi";
import { DECISION_FAILED } from "@/lib/models/adminDecision";
import { queueFilter } from "@/lib/models/propertyQueueFilter";
import type { QueuedProperty } from "../../../../backend/core/src/property-write.ts";

const core = vi.hoisted(() => ({ asked: [] as unknown[], visitor: true }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => (core.visitor ? { value: await read({}) } : null),
}));
const QUEUED = vi.hoisted((): QueuedProperty => ({
  id: "01890a5d-ac96-774b-bcce-b302099d0011", slug: "villa-narjis", title: "فيلا واسعة في حي النرجس",
  description: "أربع غرف ومجلس", propertyType: "villa", offerType: "sale", offerGroup: "sale", price: 1800000, area: 400,
  rooms: 5, bedrooms: null, bathrooms: 4, floors: 2, status: "pending", dealStatus: "available", reviewNote: "ملاحظة سابقة", cityId: 3, districtId: 7, lat: 24.8075, lng: 46.6355,
  contactPhone: "+966552170093", hasDisputes: true, rightsNotes: "نزاع على حد الأرض مع الجار",
  adLicenseNumber: "7000012345", adLicenseExpiry: "2027-06-30", licenceLapsed: false,
  checks: { adLicenceChecked: true, falVerified: false, nafathVerified: true, falHidden: false }, advertiserRole: "broker",
  falLicenseNumber: "1100012345", photos: ["https://files.example/p1.webp", "https://files.example/p2.webp"],
  ownerId: "01890a5d-ac96-774b-bcce-b302099d0012", ownerName: "مكتب النرجس العقاري", ownerImageUrl: null,
  postedAt: "2026-10-27T00:00:00.000Z", updatedAt: "2026-10-27T00:00:00.000Z",
}));
vi.mock("../../../../backend/core/src/property-write.ts", () => ({
  propertyQueuePage: async (_tx: unknown, opts: unknown) => (core.asked.push(opts), { items: [QUEUED], total: 1, totalCapped: false }),
}));
vi.mock("@/lib/data/placeCatalogue", () => ({
  places: () => ({
    cardPlaceNames: async ({ cityId, districtId }: { cityId: number | null; districtId: number | null }) =>
      ({ city: cityId === 3 ? "الرياض" : null, district: districtId === 7 ? "النرجس" : null }),
  }),
}));

const SRC = join(__dirname, "..", "..");
const REPO = join(SRC, "..", "..");
const web = (p: string) => readFileSync(join(SRC, p), "utf8");
const APP = (p: string) => readFileSync(join(REPO, "mobile-app", p), "utf8");
const no = (status: number, code: string): ApiResult<unknown> => ({ ok: false, status, error: { code } });
beforeEach(() => { Object.assign(core, { asked: [], visitor: true }); });

describe("what a row carries to the browser", () => {
  it("what an approval vouches for, labelled as the cards label core's advertisements; never the owner's id or the review", () => {
    const row = propertyRow(QUEUED, { city: "الرياض", district: "النرجس" });
    expect(row).toEqual({
      id: QUEUED.id, title: QUEUED.title, description: QUEUED.description, photos: QUEUED.photos,
      typeLabel: "فيلا", offerLabel: row.offerLabel, city: "الرياض", district: "النرجس",
      price: "1,800,000", meta: "5 غرف · 4 دورات مياه · 400 م²", advertiser: "مكتب النرجس العقاري (وسيط عقاري)",
      contactPhone: "+966552170093", licence: { lapsed: false, number: "7000012345", until: "2027-06-30" },
      pin: { lat: 24.8075, lng: 46.6355, title: null, zoom: 16, mapsUrl: "https://www.google.com/maps/search/?api=1&query=24.8075%2C46.6355" },
      fal: "1100012345", falVerified: false, dispute: "نزاع على حد الأرض مع الجار",
      checks: [{ label: "نفاذ", ok: true }, { label: "ترخيص الإعلان لدى الهيئة", ok: true }, { label: "فال", ok: false }],
    });
    expect(row.offerLabel).not.toBeNull();
    for (const withheld of [QUEUED.ownerId, QUEUED.reviewNote, QUEUED.slug]) expect(JSON.stringify(row)).not.toContain(withheld);
  });

  it("each fact's absence: a «مطلوب» needs no licence, a lapsed one says so, no name, no role, a dispute without words", () => {
    const at = (over: Partial<typeof QUEUED>) => propertyRow({ ...QUEUED, ...over }, { city: null, district: null });
    expect(at({ offerType: "wanted", offerGroup: "wanted", licenceLapsed: false }).licence).toBeNull();
    expect(at({ licenceLapsed: true }).licence).toEqual({ lapsed: true });
    expect(at({ adLicenseExpiry: null }).licence).toEqual({ lapsed: true });
    expect(at({ ownerName: " ", advertiserRole: "owner" }).advertiser).toBe("بدون اسم (مالك العقار)");
    expect(at({ advertiserRole: "landlord" }).advertiser).toBe("مكتب النرجس العقاري");
    expect(at({ rightsNotes: "" }).dispute).toBe("بدون تفاصيل");
    expect(at({ hasDisputes: false }).dispute).toBeNull();
    const bare = at({ rooms: null, bathrooms: null, floors: null, area: 0, price: null, contactPhone: null, falLicenseNumber: "" });
    expect([bare.meta, bare.price, bare.contactPhone, bare.fal, bare.city, bare.district]).toEqual(["", "على السوم", null, null, null, null]);
  });

  it("THE PIN rides the row (23 Nov 2026): the moderator who approves an advert sees where it is; none or half of one is none; a «مطلوب» is the district it looks in", () => {
    const at = (over: Partial<typeof QUEUED>) => propertyRow({ ...QUEUED, ...over }, { city: null, district: null });
    // Latitude first in the link, longitude first in the column: a swap puts the pin in the Arabian Sea.
    expect(at({}).pin).toEqual({ lat: 24.8075, lng: 46.6355, title: null, zoom: 16, mapsUrl: "https://www.google.com/maps/search/?api=1&query=24.8075%2C46.6355" });
    expect(at({ lat: null, lng: null }).pin).toBeNull();
    expect(at({ lat: 24.8, lng: null }).pin).toBeNull();
    expect(at({ lat: null, lng: 46.6 }).pin).toBeNull();
    expect(at({ offerType: "wanted", offerGroup: "wanted" }).pin).toMatchObject({ title: "الموقع المطلوب", zoom: 13 });
    // The raw point column never reaches the row, and no pin means no word of one.
    expect(JSON.stringify(at({}))).not.toContain("location");
    // The app reads the same two numbers off the same row (propertyJsonFromApi), both or neither.
    expect(APP("lib/data/api/property_queue_api.dart")).toContain("propertyJsonFromApi(<String, dynamic>{...a, 'images': a['photos']}, names)");
    expect(APP("lib/data/api/properties_api.dart")).toContain("'lat': a['lat'] is num && a['lng'] is num ? a['lat'] : null,");
  });

  it("core's queue serves what the row reads, each from the advertisement's own row, and the route serves it", () => {
    const src = readFileSync(join(REPO, "backend/core/src/property-write.ts"), "utf8");
    // The queue's row is one constant both the pending queue and its history read (G5): from it to the decision.
    const queue = src.slice(src.indexOf("const PROPERTY_QUEUE_SELECT"), src.indexOf("export async function decideProperty("));
    expect(queue).toContain("p.offer_group, p.price,");
    // The pin (23 Nov 2026, server commit 1836c18da): a point is (lng, lat), both or neither, never the raw column.
    expect(queue).toContain("p.district_id, p.contact_phone,\n            -- A point is (lng, lat): location[0] is the longitude.\n            (p.location)[1] AS lat, (p.location)[0] AS lng,\n            p.has_disputes, p.rights_notes,");
    expect(queue).toContain("lat: r.lat === null || r.lat === undefined || r.lng === null || r.lng === undefined ? null : Number(r.lat),");
    expect(queue).toContain("lng: r.lat === null || r.lat === undefined || r.lng === null || r.lng === undefined ? null : Number(r.lng),");
    expect(queue).toContain("${publishedCount('rooms')} AS rooms, ${publishedCount('bedrooms')} AS bedrooms,");
    expect(queue).toContain("${publishedCount('bathrooms')} AS bathrooms, ${publishedCount('floors')} AS floors,");
    expect(queue).toContain("hasDisputes: r.has_disputes === true,");
    const route = readFileSync(join(REPO, "backend/api/src/property-routes.ts"), "utf8");
    const schema = route.slice(route.indexOf("const QUEUED = {"), route.indexOf("app.get('/api/v1/admin/properties'"));
    for (const k of ["rooms", "bedrooms", "bathrooms", "floors", "districtId", "contactPhone"]) {
      expect(schema, k).toMatch(new RegExp(`${k}: \\{ type: \\[`));
    }
    for (const k of ["offerGroup: { type: 'string' }", "hasDisputes: { type: 'boolean' }", "rightsNotes: { type: 'string' }",
      "lat: { type: ['number', 'null'] }, lng: { type: ['number', 'null'] }"]) {
      expect(schema, k).toContain(k);
    }
  });

  it("fifty at most, each city and district by name; no sign-in reads nothing", async () => {
    const { propertyQueuePostgres, PROPERTY_PAGE } = await import("@/lib/data/propertyQueuePostgres");
    expect(PROPERTY_PAGE).toBe(50);
    const read = await propertyQueuePostgres();
    expect(read?.rows.map((r) => [r.city, r.district])).toEqual([["الرياض", "النرجس"]]);
    // The count rides the same read (propertyQueuePage), and the default question is the one the queue always asked.
    expect([read?.total, read?.totalCapped]).toEqual([1, false]);
    expect(core.asked).toEqual([{ limit: 50, filter: {}, sort: "oldest" }]);
    core.visitor = false;
    expect(await propertyQueuePostgres()).toBeNull();
  });

  it("THE QUESTION reaches core: the filter under G13's own names (the search trimmed, only what is set), the order as asked, the page's fifty", async () => {
    const { propertyQueuePostgres } = await import("@/lib/data/propertyQueuePostgres");
    const read = await propertyQueuePostgres(queueFilter({ q: "  فيلا ", cityId: 7, hasPhotos: false, sort: "newest" }));
    expect(core.asked).toEqual([{ limit: 50, filter: { q: "فيلا", cityId: 7, hasPhotos: false }, sort: "newest" }]);
    expect(read?.rows).toHaveLength(1);
    // Another question, another read: nothing of the first is kept, and the default order is asked by its name.
    await propertyQueuePostgres(queueFilter({ licence: "lapsed", priceMax: 1500000.5, waitingOverDays: 3, sort: "areaDesc" }));
    expect(core.asked.at(-1)).toEqual({ limit: 50, filter: { licence: "lapsed", priceMax: 1500000.5, waitingOverDays: 3 }, sort: "areaDesc" });
    expect(core.asked).toHaveLength(2);
  });
});

describe("what the publisher checks say (0484, the app's 650525ef): ✓ checked, ✗ not", () => {
  const line = (over: Partial<typeof QUEUED>) => propertyQueueChecks({ ...QUEUED, ...over }).map(queueCheckText).join(" · ");
  const checks = (c: Partial<typeof QUEUED.checks>) => ({ checks: { ...QUEUED.checks, ...c } });

  it("نفاذ always; the ad licence at REGA but on a «مطلوب»; a broker's FAL, not on a «مطلوب»; the FAL's end as a state", () => {
    expect(line({})).toBe("✓ نفاذ · ✓ ترخيص الإعلان لدى الهيئة · ✗ فال");
    expect(line({ ...checks({ nafathVerified: false, adLicenceChecked: false, falVerified: true }) })).toBe("✗ نفاذ · ✗ ترخيص الإعلان لدى الهيئة · ✓ فال");
    expect(line({ advertiserRole: "owner" })).toBe("✓ نفاذ · ✓ ترخيص الإعلان لدى الهيئة");
    // Each mark from its own check: one checked beside one not (a mark read from its neighbour's check agrees nowhere here).
    expect(line({ ...checks({ adLicenceChecked: false }) })).toBe("✓ نفاذ · ✗ ترخيص الإعلان لدى الهيئة · ✗ فال");
    expect(line({ ...checks({ nafathVerified: false, falVerified: true }) })).toBe("✗ نفاذ · ✓ ترخيص الإعلان لدى الهيئة · ✓ فال");
    expect(line({ offerGroup: "wanted", offerType: "wanted" })).toBe("✓ نفاذ");
    expect(line({ ...checks({ falHidden: true }) })).toBe("✓ نفاذ · ✓ ترخيص الإعلان لدى الهيئة · ✗ فال · مخفي حتى تجديد رخصة فال");
    expect(propertyQueueChecks({ ...QUEUED, ...checks({ falHidden: true }) }).at(-1)).toEqual({ label: "مخفي حتى تجديد رخصة فال", ok: null });
  });

  it("the app's words and rules, each one, read from its page; its API reader carries the four", () => {
    const page = APP("lib/ui/pages/property_queue_api_page.dart");
    const fn = page.slice(page.indexOf("String propertyQueueChecks(Property p) {"));
    for (const w of [`'\${mark(p.nafathVerified)} ${PROPERTY_QUEUE_COPY.checkNafath}',`,
      `if (!wanted) '\${mark(p.adLicenceChecked)} ${PROPERTY_QUEUE_COPY.checkAdLicence}',`,
      `if (p.advertiserRole == AdvertiserRole.broker && !wanted) '\${mark(p.falVerified)} ${PROPERTY_QUEUE_COPY.checkFal}',`,
      `if (p.falHidden) '${PROPERTY_QUEUE_COPY.falHidden}',`, "].join(' · ');", "String mark(bool ok) => ok ? '✓' : '✗';"]) {
      expect(fn, w).toContain(w);
    }
    const api = APP("lib/data/api/property_queue_api.dart");
    for (const k of ["adLicenceChecked", "falVerified", "falHidden", "nafathVerified"]) expect(api).toContain(`doc['${k}'] = checks['${k}'] == true;`);
  });

  it("the queue draws each mark as a chip among the compliance facts, after the FAL's number and before the dispute; the numbers stay", () => {
    const half = web("components/admin/PropertyQueueApi.tsx");
    const at = ["{p.fal && <p>فال: {p.fal}</p>}", "{p.checks.map((c) => (", "{queueCheckText(c)}", "{p.dispute && <p>"].map((s) => half.indexOf(s));
    expect(at.every((i) => i >= 0), JSON.stringify(at)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(half).toContain("licenceLine(p.licence)");
  });
});

describe("a decision: G14, in the Firebase half's words", () => {
  it("an approval for its run; a refusal with its reason, or none, as the Firebase half sends", () => {
    expect(propertyDecisionBody("approved", "سبب", 30)).toEqual({ status: "approved", runDays: 30 });
    expect(propertyDecisionBody("rejected", PROPERTY_REJECT_REASONS[0], 90)).toEqual({ status: "rejected", note: PROPERTY_REJECT_REASONS[0] });
    expect(propertyDecisionBody("rejected", "  ", 90)).toEqual({ status: "rejected", note: null });
    const route = readFileSync(join(REPO, "backend/api/src/property-routes.ts"), "utf8");
    expect(route).toContain("runDays: { type: 'integer', minimum: 1, maximum: 365 }");
    expect(route).toContain("note: { type: ['string', 'null'], maxLength: 300 }");
    // A refusal without a reason still tells the owner: property_review's own sentence for an empty note.
    const review = readFileSync(join(REPO, "backend/db/migrations/0249_property_decision_tells_the_owner.sql"), "utf8");
    expect(review).toContain(`'" لم يُقبل. يمكنك تعديله وإعادة إرساله'`);
    for (const r of PROPERTY_REJECT_REASONS) expect(Array.from(r).length, r).toBeLessThanOrEqual(300);
    for (const d of RUN_OPTIONS) expect(d >= 1 && d <= 365, String(d)).toBe(true);
  });

  it("404 alone is gone; the step-up read again; the rest the app's words for the decision taken", () => {
    for (const status of ["approved", "rejected"] as const) {
      expect(propertyDecisionAnswered(no(404, "not_found"), status)).toEqual({ kind: "gone", message: PROPERTY_QUEUE_COPY.gone });
      expect(propertyDecisionAnswered(no(403, "forbidden"), status)).toEqual({ kind: "stepUp" });
      expect(propertyDecisionAnswered({ ok: true, status: 200, data: { status } }, status)).toEqual({ kind: "decided" });
    }
    for (const refused of [no(409, "conflict"), no(422, "licence_expired"), no(500, "internal"), no(0, "network")]) {
      expect(propertyDecisionAnswered(refused, "approved")).toEqual({ kind: "failed", message: "تعذر اعتماد الإعلان" });
      expect(propertyDecisionAnswered(refused, "rejected")).toEqual({ kind: "failed", message: "تعذر رفض الإعلان" });
    }
    // The app's line, word for word, and the site's copy of it.
    expect(APP("lib/ui/pages/property_queue_api_page.dart")).toContain("showAlertToast(approve ? 'تعذر اعتماد الإعلان' : 'تعذر رفض الإعلان', context);");
    expect([PROPERTY_QUEUE_COPY.approveFailed, PROPERTY_QUEUE_COPY.rejectFailed]).toEqual(["تعذر اعتماد الإعلان", "تعذر رفض الإعلان"]);
    // The half hands the decision it took to the answer, or every failure would say the approval's words.
    expect(web("components/admin/PropertyQueueApi.tsx")).toContain("/decision`, body), status);");
  });

  it("the Firebase half's words, each whole, and its runs", () => {
    const fb = web("components/admin/PropertyQueue.tsx");
    const escaped = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const whole = (t: string) => new RegExp(`([">]|\\n\\s*)${escaped(t)}(["<]|\\s*\\n)`);
    // The refusal's hint is the app's dialog's (the parity sweep of 9 Nov), held below.
    expect(PROPERTY_QUEUE_COPY.notePlaceholder).toBe("يصل هذا النص لصاحب الإعلان — اشرح ما يجب تعديله");
    expect(APP("lib/ui/pages/property_queue_api_page.dart")).toContain("hintText: 'يصل هذا النص لصاحب الإعلان — اشرح ما يجب تعديله',");
    for (const k of ["empty", "approve", "reject", "run", "noteLabel", "noName", "noDetails", "licenceLapsed"] as const) {
      expect(fb, k).toMatch(whole(PROPERTY_QUEUE_COPY[k]));
    }
    expect(fb).toContain(`<p>${PROPERTY_QUEUE_COPY.disputePrefix}{p.rightsNotes`);
    expect(fb).toContain("`الترخيص: ${p.adLicenseNumber} حتى ${");
    expect(licenceLine({ number: "7000012345", until: "2027-06-30" })).toBe("الترخيص: 7000012345 حتى 2027-06-30");
    expect(fb).toContain(`setError("${DECISION_FAILED}");`);
    expect(fb).toContain("const RUN_OPTIONS = [7, 14, 30, PROPERTY_DURATION_DAYS, 90, 180] as const;");
    expect(RUN_OPTIONS).toEqual([7, 14, 30, PROPERTY_DURATION_DAYS, 90, 180]);
  });
});

describe("the half and the page", () => {
  it("the half posts G14 at the path the API serves, reads the step-up again, and pulls in no Firebase", () => {
    const half = web("components/admin/PropertyQueueApi.tsx");
    expect(half).toContain("apiPost(`/admin/properties/${encodeURIComponent(id)}/decision`, body)");
    expect(half).toContain("propertyDecisionBody(status, notes[id] ?? \"\", runDays[id] ?? PROPERTY_DURATION_DAYS)");
    expect(half).toMatch(/if \(out\.kind === "stepUp"\) \{\s*router\.refresh\(\);/);
    expect(readFileSync(join(REPO, "backend/api/src/property-routes.ts"), "utf8")).toContain("app.post('/api/v1/admin/properties/:id/decision'");
    const isFirebase = (s: string) => s === "firebase" || s.startsWith("firebase/") || s.startsWith("@firebase/");
    expect([...staticReach(SRC, ["components/admin/PropertyQueueApi.tsx"]).packages.keys()].filter(isFirebase)).toEqual([]);
  });

  it("no link to the advertisement's page: on the new backend it reads properties_live, approved only", () => {
    const half = web("components/admin/PropertyQueueApi.tsx");
    expect(half).not.toMatch(/href=|[`"']\/properties\//);
    expect(half).toContain("`/admin/properties/"); // CONTROL: the pattern's own path, which is the API's, not a page
    const detail = readFileSync(join(REPO, "backend/core/src/property-detail.ts"), "utf8");
    expect(detail.match(/FROM properties\w*/g)).toEqual(expect.arrayContaining(["FROM properties_live"]));
    // 0484: the one read of the base table is the ad-licence mark, a scalar subquery keyed by the LIVE row's own id, so
    // a page still resolves approved ads only. Any other read of `properties` would open a pending one.
    expect(detail.match(/FROM properties\s[^)]*/g)).toEqual(["FROM properties q WHERE q.id = p.id"]);
  });

  it("the page on the new backend reads core's queue, never Firebase's, under the same guidance, and says how full it is", () => {
    const page = web("app/admin/properties/page.tsx");
    const api = page.slice(page.indexOf('if (gate.state === "api") {'), page.indexOf("const { phone } = gate;"));
    expect(api).toContain("const read = refused ? undefined : await propertyQueuePostgres(filter);");
    expect(api).toContain('if (read === null) redirect("/login?next=%2Fadmin%2Fproperties");');
    // The count line (the app's «يظهر 50 من 120») replaces the shell's «يعرض هذا الجدول …»: the server counts, so a full page is said how full.
    expect(api).not.toContain("truncatedAt");
    expect(api).toContain("<PropertyQueueApi initial={read?.rows ?? []} filter={filter} total={read ? read.total : null} totalCapped={read?.totalCapped ?? false} refused={refused} />");
    expect(api).not.toMatch(/propertiesByStatus|PropertyQueue initial/);
    // The Firebase half, the queue, and G5's history tabs: the same guidance above each.
    expect(page.match(/lede=\{LEDE\}/g)).toHaveLength(3);
    expect(page).toContain('const pending = await propertiesByStatus(phone, "pending");');
  });
});
