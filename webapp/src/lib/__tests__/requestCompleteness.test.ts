// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { askedServiceFromJson } from "@/lib/models/askedService";
import { hasSiteLocation, requestCompleteness, READINESS_LABEL } from "@/lib/models/completeness";
import { PROJECT_TYPES, fieldsFor } from "@/lib/generated/projectSchema";
import { requestFromMine } from "@/lib/data/myRequestDetail";
import type { MyRequest } from "../../../../backend/core/src/request-write.ts";

/**
 * The web half of the readiness score.
 *
 * The numbers asserted here are the same ones
 * `mobile-app/test/request_completeness_test.dart` asserts against the same
 * inputs — 18 for a photo, 12 for a budget, 10 for a map link, 8 for the
 * trades, 7 for the words, 45 for the brief, and buckets at 40 and 75. A
 * request that reads «مفصّل» on the phone and «مختصر» in the browser is two
 * products disagreeing about one document, so the weights are pinned twice.
 */
const request = (over: Record<string, unknown> = {}) =>
  askedServiceFromJson(
    {
      customerName: "عميل",
      serviceDetails: "ترميم حمام",
      location: "الرياض",
      ...over,
    },
    { id: "2026-09-09 01:00:00.000000", customerPhone: "+966500000001" },
  );

/** Every question a bathroom under توريد وتنفيذ asks, answered. */
function fullBathroom(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fieldsFor(PROJECT_TYPES.bathroom, "supplyAndInstall")) {
    switch (f.kind) {
      case "integer":
      case "decimal":
        out[f.key] = f.min ?? 1;
        break;
      case "boolean":
        out[f.key] = true;
        break;
      case "choice":
        out[f.key] = f.options![0];
        break;
      case "multiChoice":
        out[f.key] = [f.options![0]];
        break;
      default:
        out[f.key] = "نص";
    }
  }
  return out;
}

describe("requestCompleteness", () => {
  it("the back catalogue scores as thin, and says why", () => {
    const c = requestCompleteness(request());
    expect(c.percent).toBe(0);
    expect(c.readiness).toBe("thin");
    expect(READINESS_LABEL[c.readiness]).toBe("مختصر");
    expect(c.topGap?.label).toBe("نوع المشروع وتفاصيله");
    expect(c.topGap?.weight).toBe(45);
  });

  it("a fully answered request scores 100 and reads as quotable", () => {
    const c = requestCompleteness(
      request({
        projectType: "bathroom",
        contractScope: "supplyAndInstall",
        specs: fullBathroom(),
        images: ["https://x/a.webp"],
        budgetMin: 20000,
        budgetMax: 40000,
        locationUrl: "https://maps.app.goo.gl/abc",
        services: ["سباك"],
        serviceDetails:
          "ترميم حمامين في شقة مسكونة مع تغيير السباكة بالكامل وعزل مائي " +
          "جديد وتبديل الأطقم والخلاطات كلها قبل نهاية الشهر القادم",
      }),
    );
    expect(c.percent).toBe(100);
    expect(c.gaps).toEqual([]);
    expect(c.readiness).toBe("quotable");
    expect(c.topGap).toBeNull();
  });

  it("a half-answered brief earns half of its weight, not none", () => {
    const fields = fieldsFor(PROJECT_TYPES.bathroom, "supplyAndInstall");
    const full = fullBathroom();
    const half: Record<string, unknown> = {};
    for (const f of fields.slice(0, Math.floor(fields.length / 2))) {
      half[f.key] = full[f.key];
    }
    const c = requestCompleteness(
      request({
        projectType: "bathroom",
        contractScope: "supplyAndInstall",
        specs: half,
      }),
    );
    expect(c.percent).toBe(Math.floor((45 * Object.keys(half).length) / fields.length));
    expect(c.gaps.some((g) => g.label === "بقية أسئلة المشروع")).toBe(true);
  });

  it("each fact is worth exactly what the Dart says it is", () => {
    const only = (over: Record<string, unknown>) =>
      requestCompleteness(request(over)).percent;

    expect(only({ images: ["https://x/a.webp"] })).toBe(18);
    expect(only({ budgetMin: 5000 })).toBe(12);
    expect(only({ locationUrl: "https://maps.app.goo.gl/abc" })).toBe(10);
    expect(only({ services: ["سباك"] })).toBe(8);
    expect(only({ serviceDetails: Array(15).fill("كلمة").join(" ") })).toBe(7);
    // Fourteen words is not fifteen.
    expect(only({ serviceDetails: Array(14).fill("كلمة").join(" ") })).toBe(0);
  });

  it("a rejected maps link counts as no link", () => {
    // `safeMapsUrl` drops anything that is not a known maps host on the way in,
    // so a phishing URL cannot buy a request ten points.
    expect(only(request({ locationUrl: "https://evil.example/x" }))).toBe(0);
    function only(r: ReturnType<typeof request>) {
      return requestCompleteness(r).percent;
    }
  });

  it("the bucket boundaries are exactly 40 and 75", () => {
    // 18 + 12 + 8 = 38 → still thin.
    expect(
      requestCompleteness(
        request({
          images: ["https://x/a.webp"],
          budgetMin: 5000,
          services: ["سباك"],
        }),
      ).readiness,
    ).toBe("thin");
    // 18 + 12 + 10 = 40 → detailed.
    expect(
      requestCompleteness(
        request({
          images: ["https://x/a.webp"],
          budgetMin: 5000,
          locationUrl: "https://maps.app.goo.gl/abc",
        }),
      ).readiness,
    ).toBe("detailed");
  });
});

describe("a pin is a place (00a0fd7f; the owner, 10 Nov 2026: «google map link remove it»)", () => {
  const dart = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib", p), "utf8");

  it("the app's rule, word for word: both coordinates, or a usable link; the score reads it", () => {
    expect(dart("data/models/asked_service_model.dart")).toContain(
      "bool get hasSiteLocation => (lat != null && lng != null) || mapsUrlOrEmpty(locationUrl).isNotEmpty;",
    );
    expect(dart("data/models/request_completeness.dart")).toMatch(/if \(request\.hasSiteLocation\) \{\s*score \+= 10;/);
  });

  it("a project with a pin and no link earns the ten points; one coordinate is not a place (the app's own cases)", () => {
    const pinned = request({ lat: 24.7136, lng: 46.6753 });
    expect(hasSiteLocation(pinned)).toBe(true);
    expect(requestCompleteness(pinned).percent).toBe(10);
    expect(requestCompleteness(pinned).gaps.map((g) => g.label)).not.toContain("موقع المشروع على الخرائط");
    const half = request({ lat: 24.7136 });
    expect(hasSiteLocation(half)).toBe(false);
    expect(requestCompleteness(half).percent).toBe(0);
    expect(hasSiteLocation(request({ lng: 46.6753 }))).toBe(false);
    // A pin at 0 is still both coordinates.
    expect(hasSiteLocation(request({ lat: 0, lng: 0 }))).toBe(true);
    // The link alone still counts, and the two together are worth ten, not twenty.
    expect(hasSiteLocation(request({ locationUrl: "https://maps.app.goo.gl/abc" }))).toBe(true);
    expect(requestCompleteness(request({ lat: 24.7, lng: 46.6, locationUrl: "https://maps.app.goo.gl/abc" })).percent).toBe(10);
  });

  it("the model reads a coordinate only as a number, as the app's fromJson does (`e['lat'] is num`)", () => {
    for (const bad of ["24.7", null, undefined, Number.NaN, Number.POSITIVE_INFINITY, {}]) {
      const r = request({ lat: bad, lng: 46.6753 });
      expect(r.lat, String(bad)).toBeNull();
      expect(hasSiteLocation(r), String(bad)).toBe(false);
    }
    expect(request().lat).toBeNull();
    expect(request().lng).toBeNull();
  });

  it("the customer's own project (D10/D9) carries its pin onto the model, and its readiness scores the pin", () => {
    const m = (lat: number | null, lng: number | null): MyRequest => ({
      id: "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b", slug: "s", details: "ترميم حمام", status: "open", reviewNote: "",
      cityId: 1, districtId: null, projectTypeKey: null, contractScope: null, budgetMin: 5000, budgetMax: 0, isUrgent: false,
      applicationsCount: 0, views: 0, tradeIds: [3], sitePhotos: [{ uploadId: null, url: "https://x/a.webp" }],
      inspirationPhotos: [], locationUrl: "", lat, lng, specs: {}, postedAt: "2026-10-23T06:00:00.000Z",
      publishedAt: null, completedAt: null, cancelledAt: null, takenDown: false,
    });
    const labels = new Map([[3, "سباك"]]);
    const placed = requestFromMine(m(24.7136, 46.6753), "الرياض", labels, "");
    expect([placed.request.lat, placed.request.lng]).toEqual([24.7136, 46.6753]);
    // 18 (a photo) + 12 (a budget) + 8 (a trade) = 38, «مختصر»; the pin's ten make it 48, «مفصّل». Read from the scorer
    // itself: «مشاريعي»'s row carries no readiness since G7's 31dfd996 (nothing on that list draws it).
    const scored = (lat: number | null, lng: number | null) =>
      requestCompleteness(requestFromMine(m(lat, lng), "الرياض", labels, "").request).readiness;
    expect(scored(24.7136, 46.6753)).toBe("detailed");
    expect(scored(null, null)).toBe("thin");
    expect(scored(24.7136, null)).toBe("thin");
  });
});
