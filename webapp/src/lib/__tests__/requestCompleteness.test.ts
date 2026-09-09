// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { askedServiceFromJson } from "@/lib/models/askedService";
import { requestCompleteness, READINESS_LABEL } from "@/lib/models/completeness";
import { PROJECT_TYPES, fieldsFor } from "@/lib/generated/projectSchema";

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
