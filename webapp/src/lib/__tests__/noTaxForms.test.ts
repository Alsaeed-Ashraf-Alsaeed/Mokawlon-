// منصة مقاولون — no tax in the project and goods forms, the site half of the app's 36c9ebfd (the owner, 18 Nov 2026,
// first-hand: «can you remove them all? without affecting a single thing in the app?», then «yes»). The two generated
// catalogues mirror the Dart (project.test.ts and listingSchema's drift test hold that); this holds what the forms and the
// project page do with what is left: a goods edit keeps the advert's `vatIncluded`, a new one files none, and a project
// stored with «شهادة زكاة» reads without it.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { RETIRED_PROJECT_ANSWERS, answerText } from "@/lib/models/requestDetail";

const REPO = join(__dirname, "..", "..", "..", "..");
const read = (p: string) => readFileSync(join(REPO, p), "utf8");

describe("no tax is asked", () => {
  it("neither catalogue asks one, as neither Dart catalogue does", () => {
    const project = read("webapp/src/lib/generated/projectSchema.ts");
    const listing = read("webapp/src/lib/generated/listingSchema.ts");
    for (const key of ["invoiceRequired", "vatIncluded", "hasInvoice"]) {
      expect(project, key).not.toContain(`"key": "${key}"`);
      expect(listing, key).not.toContain(`"key": "${key}"`);
    }
    expect(project).not.toContain("شهادة زكاة");
    // CONTROL: the parse finds a key that is there.
    expect(project).toContain('"key": "contractorRequirements"');
    expect(read("mobile-app/lib/data/projects/project_schema.dart")).not.toContain("key: 'invoiceRequired'");
    expect(read("mobile-app/lib/data/marketplace/listing_schema.dart")).not.toContain("key: 'vatIncluded'");
  });

  it("a goods edit keeps what the advert held, and a new one files none, as listing_form_page.dart does", () => {
    const form = read("webapp/src/components/me/ListingForm.tsx");
    expect(form).toContain("vatIncluded: existing?.vatIncluded ?? false,");
    expect(form).not.toContain("specs.vatIncluded");
    expect(read("mobile-app/lib/ui/pages/listing_form_page.dart")).toContain("vatIncluded: existing?.vatIncluded ?? false,");
  });
});

describe("a retired answer is left out of what a project page prints", () => {
  it("the set is the app's kRetiredProjectAnswers, word for word", () => {
    const dart = read("mobile-app/lib/data/projects/project_schema.dart");
    const body = dart.slice(dart.indexOf("const Set<String> kRetiredProjectAnswers"), dart.indexOf("};", dart.indexOf("kRetiredProjectAnswers")));
    const words = [...body.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect(words.length).toBeGreaterThan(0);
    expect([...RETIRED_PROJECT_ANSWERS]).toEqual(words);
  });

  it("a list without it, nothing where it was the only answer, and every other answer as before", () => {
    expect(answerText(["سجل تجاري", "شهادة زكاة", "شهادة سعودة"])).toBe("سجل تجاري، شهادة سعودة");
    expect(answerText(["شهادة زكاة"])).toBe("");
    expect(answerText(true)).toBe("نعم");
    expect(answerText(false)).toBe("لا");
    expect(answerText(12, "م²")).toBe("12 م²");
    expect(answerText("  ")).toBe("");
  });
});

describe("no tax is shown on an advert", () => {
  it("the advert page draws no «الضريبة» fact, as the app's listing page draws none, and the answer is still not replayed", () => {
    const page = read("webapp/src/app/marketplace/[slug]/page.tsx");
    expect(page).not.toContain("الضريبة");
    expect(page).toContain('const LIFTED_TO_FACTS = new Set(["condition", "deliveryScope", "vatIncluded"]);');
    const dart = read("mobile-app/lib/ui/pages/listing_page.dart");
    expect(dart).not.toContain("الضريبة");
    expect(dart).toMatch(/_liftedToFacts = <String>\{\s+'condition',\s+'deliveryScope',\s+'vatIncluded',/);
  });
});
