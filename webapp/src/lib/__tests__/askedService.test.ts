// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import {
  hasBrief,
  scopeOf,
  specOf,
  askedServiceFromJson,
  budgetLabel,
  isOpen,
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
import { MAX_PROJECT_SPEC_ENTRIES } from "@/lib/generated/projectSchema";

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

  // The trap both request forms used to sit on: they read `isOpen` off the raw
  // document and never looked at `status`, so a request closed by a writer that
  // set only `status` would still have counted as an open duplicate and warned
  // the customer off publishing. Both now route through this parser and
  // `isOpen`, so the semantics live here and in exactly one place.
  it("reads a status-only document as closed, with no isOpen to help", () => {
    expect(askedServiceFromJson({ status: "completed" }).status).toBe("completed");
    expect(isOpen(askedServiceFromJson({ status: "completed" }))).toBe(false);
    expect(isOpen(askedServiceFromJson({ status: "inProgress" }))).toBe(false);
    expect(isOpen(askedServiceFromJson({ status: "open" }))).toBe(true);
    // The raw check the forms used to make would have said "open" for all three.
    for (const status of ["completed", "inProgress", "open"]) {
      const raw = { status } as Record<string, unknown>;
      expect(raw.isOpen !== false).toBe(true);
    }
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
    // A made-up number. This test used a REAL customer's — one that is in the
    // production users collection — which is the same shape as a fixture in
    // the ETL package that copied a real number out of an export while testing
    // that real numbers are not printed.
    //
    // Two independent instances is a mechanism rather than a coincidence: when
    // you write a test about redaction you reach for a realistic value, and
    // the most realistic one to hand is a real one. A check for sequential
    // fixtures will not catch it, because the number looks real because it is.
    const r = base({ date: "2026-07-15 19:33:53.661033", customerPhone: "+966500000001" });
    const slug = requestSlugFor(r.date);
    expect(slug).not.toContain("966500000001");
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

/**
 * The three fields that turn a paragraph into a brief.
 *
 * The mirror of `mobile-app/test/asked_service_brief_test.dart`: every request
 * in production predates all of this, and none of them may render differently,
 * throw, or lose an answer on a round trip through a build that does not know
 * the type they name.
 */
describe("the project brief", () => {
  const bare = (extra: Record<string, unknown> = {}) =>
    askedServiceFromJson(
      {
        customerName: "سعيد",
        serviceDetails: "ترميم حمام",
        location: "الرياض",
        ...extra,
      },
      { id: "2026-09-09 01:00:00.000000", customerPhone: "+966500000001" },
    );

  it("a request written before the catalogue reads as a brief-less one", () => {
    const r = bare();
    expect(r.projectType).toBe("");
    expect(r.contractScope).toBe("");
    expect(r.specs).toEqual({});
    expect(specOf(r)).toBeNull();
    expect(hasBrief(r)).toBe(false);
    // Not a crash and not a guess: the widest question set, so nothing hides.
    expect(scopeOf(r)).toBe("supplyAndInstall");
  });

  it("a type this build does not know is kept, not dropped", () => {
    // A request written by a newer build must survive a round trip through an
    // older one. Rendering nothing is right; erasing the field is not, because
    // the next write would send the erasure back to the server.
    const r = bare({ projectType: "somethingNewer", specs: { unknownKey: "قيمة" } });
    expect(r.projectType).toBe("somethingNewer");
    expect(specOf(r)).toBeNull();
    expect(r.specs.unknownKey).toBe("قيمة");
  });

  it("specs parsing fails closed", () => {
    // Every document here is writable by any signed-in user, and an array
    // reaching `specs[field.key]` breaks somebody else's screen.
    expect(bare({ specs: ["a", "b"] }).specs).toEqual({});
    expect(bare({ specs: "nonsense" }).specs).toEqual({});
    expect(bare({ specs: 42 }).specs).toEqual({});
    expect(bare({ specs: null }).specs).toEqual({});
  });

  it("nulls are dropped, so a cleared answer costs no entry", () => {
    const r = bare({ specs: { propertyKind: "شقة", floors: null } });
    expect("floors" in r.specs).toBe(false);
    expect(r.specs.propertyKind).toBe("شقة");
  });

  it("a map larger than the rules will store is truncated, not refused", () => {
    const huge: Record<string, unknown> = {};
    for (let i = 0; i < MAX_PROJECT_SPEC_ENTRIES + 25; i++) huge[`k${i}`] = i;
    expect(Object.keys(bare({ specs: huge }).specs).length).toBe(
      MAX_PROJECT_SPEC_ENTRIES,
    );
  });

  it("round-trips a brief, and agrees with the Dart on every default", () => {
    const r = bare({
      projectType: "bathroom",
      contractScope: "labourOnly",
      specs: { bathroomCount: 2, stripToSlab: true },
    });
    expect(specOf(r)?.key).toBe("bathroom");
    expect(scopeOf(r)).toBe("labourOnly");
    expect(hasBrief(r)).toBe(true);
    expect(r.specs.bathroomCount).toBe(2);
  });

  it("a stored scope this build does not know degrades to the superset", () => {
    const r = bare({ contractScope: "somethingNewer" });
    expect(r.contractScope).toBe("somethingNewer");
    expect(scopeOf(r)).toBe("supplyAndInstall");
  });
});
