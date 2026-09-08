// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import {
  askedServiceFromJson,
  budgetLabel,
  locationLabel,
  parseRequestSlug,
  postedLabel,
  requestDate,
  requestSlugFor,
  requestTitle,
  parseStamp,
  riyadhStamp,
  type AskedServiceModel,
} from "@/lib/models/askedService";

const base = (over: Partial<AskedServiceModel> = {}): AskedServiceModel => ({
  ...askedServiceFromJson({}, { id: "2026-01-02 03:04:05.000000", customerPhone: "+966500000000" }),
  ...over,
});

describe("askedServiceFromJson", () => {
  it("derives status from isOpen for documents written before the lifecycle", () => {
    expect(askedServiceFromJson({ isOpen: true }).status).toBe("open");
    expect(askedServiceFromJson({ isOpen: false }).status).toBe("closed");
    // No status and no isOpen at all: the whole back catalogue reads as open.
    expect(askedServiceFromJson({}).status).toBe("open");
  });

  it("prefers an explicit status over the boolean", () => {
    expect(askedServiceFromJson({ isOpen: true, status: "completed" }).status).toBe(
      "completed",
    );
    // An unrecognised status from a newer build falls back to the boolean
    // rather than inventing a state this build cannot render.
    expect(askedServiceFromJson({ isOpen: false, status: "archived" }).status).toBe(
      "closed",
    );
  });

  it("treats a negative or absent budget as unstated", () => {
    const r = askedServiceFromJson({ budgetMin: -1, budgetMax: "0" });
    expect(r.budgetMin).toBe(0);
    expect(r.budgetMax).toBe(0);
  });

  it("drops list members that are not usable strings, and caps the rest", () => {
    const r = askedServiceFromJson({
      services: ["كهربائي", 3, "  سباك  ", "", null, "أ", "ب", "ج", "د"],
      images: ["a", "b", "c", "d", "e", "f", "g", "h"],
    });
    expect(r.services).toEqual(["كهربائي", "سباك", "أ", "ب", "ج"]);
    expect(r.images).toHaveLength(6);
  });

  it("rejects a locationUrl that is not a known maps host", () => {
    expect(askedServiceFromJson({ locationUrl: "javascript:alert(1)" }).locationUrl).toBe("");
    expect(askedServiceFromJson({ locationUrl: "https://evil.example/maps" }).locationUrl).toBe("");
    expect(
      askedServiceFromJson({ locationUrl: "https://maps.app.goo.gl/abc" }).locationUrl,
    ).toBe("https://maps.app.goo.gl/abc");
  });

  it("keeps a blank location blank rather than inventing a city", () => {
    // This used to fall back to الرياض. A request stored with no city is not in
    // Riyadh, and saying it is renders a city whose filter can never return it.
    expect(askedServiceFromJson({ location: "   " }).location).toBe("");
    expect(askedServiceFromJson({ location: "جدة" }).location).toBe("جدة");
  });

  it("labels a blank location as unspecified for display", () => {
    expect(locationLabel(askedServiceFromJson({ location: "  " }))).toBe(
      "مدينة غير محددة",
    );
    expect(locationLabel(askedServiceFromJson({ location: " جدة " }))).toBe("جدة");
  });

  it("takes the owner from the path, not the payload", () => {
    const r = askedServiceFromJson(
      { customerPhone: "+966511111111" },
      { customerPhone: "+966522222222" },
    );
    expect(r.customerPhone).toBe("+966522222222");
  });
});

describe("requestTitle", () => {
  it("leads with the trades when there are any", () => {
    expect(requestTitle(base({ services: ["كهربائي", "سباك"] }))).toBe("كهربائي · سباك");
  });

  it("falls back to the first line of the details", () => {
    expect(
      requestTitle(base({ services: [], serviceDetails: "ترميم حمام\nالدور الثالث" })),
    ).toBe("ترميم حمام");
  });

  it("never returns an empty heading", () => {
    expect(requestTitle(base({ services: [], serviceDetails: "" }))).toBe("طلب مشروع");
  });
});

describe("budgetLabel", () => {
  it("is null when nothing was stated", () => {
    expect(budgetLabel(base())).toBeNull();
  });

  it("renders a single stated bound as the statement it is", () => {
    expect(budgetLabel(base({ budgetMax: 50000 }))?.startsWith("حتى")).toBe(true);
    expect(budgetLabel(base({ budgetMin: 50000 }))?.startsWith("من")).toBe(true);
  });

  it("renders a range", () => {
    const label = budgetLabel(base({ budgetMin: 10000, budgetMax: 20000 }));
    expect(label).toContain("–");
    expect(label).toContain("ريال");
  });
});

describe("requestDate", () => {
  it("parses the Dart timestamp, whose separator is a space and not a T", () => {
    const d = requestDate(base({ date: "2026-07-15 19:33:53.661033" }));
    expect(d).not.toBeNull();
    expect(d!.getFullYear()).toBe(2026);
  });

  it("returns null rather than an Invalid Date", () => {
    expect(requestDate(base({ date: "" }))).toBeNull();
    expect(requestDate(base({ date: "not a date" }))).toBeNull();
  });
});

describe("postedLabel", () => {
  const now = new Date("2026-09-02T12:00:00Z");
  const at = (iso: string) => postedLabel(base({ date: iso }), now);

  it("uses the Arabic dual for two, and a plural for more", () => {
    expect(at("2026-09-02 08:00:00.000000")).toBe("اليوم");
    expect(at("2026-09-01 08:00:00.000000")).toBe("أمس");
    expect(at("2026-08-31 08:00:00.000000")).toBe("منذ يومين");
    expect(at("2026-08-28 08:00:00.000000")).toBe("منذ 5 أيام");
  });

  it("never reports a future request as negative days old", () => {
    expect(at("2026-12-01 08:00:00.000000")).toBe("اليوم");
  });
});

describe("riyadhStamp", () => {
  it("writes the shape Dart's DateTime.toString() writes", () => {
    const stamp = riyadhStamp(new Date("2026-09-02T12:00:00.123Z"));
    expect(stamp).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{6}$/);
  });

  it("is Riyadh time regardless of the machine's zone", () => {
    // 12:00Z is 15:00 in Riyadh (UTC+3, no daylight saving).
    expect(riyadhStamp(new Date("2026-09-02T12:00:00.000Z"))).toBe(
      "2026-09-02 15:00:00.000000",
    );
  });

  it("round-trips through the parser that reads it back", () => {
    const now = new Date("2026-09-02T12:00:00.000Z");
    const parsed = requestDate(base({ date: riyadhStamp(now) }));
    expect(parsed).not.toBeNull();
  });

  it("sorts lexicographically in chronological order", () => {
    const earlier = riyadhStamp(new Date("2026-09-02T09:59:59.000Z"));
    const later = riyadhStamp(new Date("2026-09-02T10:00:00.000Z"));
    expect(earlier < later).toBe(true);
  });
});

describe("request slugs", () => {
  it("carry the date and never the owner", () => {
    const r = base({ date: "2026-07-15 19:33:53.661033", customerPhone: "+966530915030" });
    const slug = requestSlugFor(r.date);
    expect(slug).not.toContain("966530915030");
    expect(parseRequestSlug(slug)).toBe(r.date);
  });

  it("refuse a slug that is not a plausible date", () => {
    expect(parseRequestSlug("")).toBeNull();
    expect(parseRequestSlug(encodeURIComponent("x".repeat(60)))).toBeNull();
  });
});

/**
 * Two timestamp shapes are in circulation and they mean different things: Dart
 * and `riyadhStamp` write local Riyadh time with no zone, while earlier web
 * builds wrote UTC with a `Z`. Read unqualified, the first is interpreted in
 * whatever zone the runtime happens to be in — UTC on Vercel — which put every
 * phone-written request three hours in the past and kept expired ads live.
 */
describe("parseStamp", () => {
  it("reads a zone-less stamp as Riyadh, not as the runtime's zone", () => {
    expect(parseStamp("2026-09-02 15:00:00.000000")?.toISOString()).toBe(
      "2026-09-02T12:00:00.000Z",
    );
  });

  it("leaves a stamp that states its own zone alone", () => {
    expect(parseStamp("2026-09-02 12:00:00.000Z")?.toISOString()).toBe(
      "2026-09-02T12:00:00.000Z",
    );
    expect(parseStamp("2026-09-02T12:00:00.000+00:00")?.toISOString()).toBe(
      "2026-09-02T12:00:00.000Z",
    );
  });

  it("round-trips what riyadhStamp writes", () => {
    const now = new Date("2026-09-02T12:00:00.000Z");
    expect(parseStamp(riyadhStamp(now))?.toISOString()).toBe(now.toISOString());
  });

  it("returns null rather than an Invalid Date", () => {
    expect(parseStamp("")).toBeNull();
    expect(parseStamp(null)).toBeNull();
    expect(parseStamp("not a date")).toBeNull();
  });
});
