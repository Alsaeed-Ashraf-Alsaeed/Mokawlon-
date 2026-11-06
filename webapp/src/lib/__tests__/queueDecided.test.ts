// منصة مقاولون — a moderator's decision on an advert, a property or a listing is confirmed (MODERATOR-IN-ADVERT; owner,
// 6 Nov 2026: "the admin can accept or reject when they open the advertise card, the buttons should be inside; when
// accept or reject show a toast confirmation"). The site's queue card already IS the opened item — its words, its
// pictures, its place and contact, the buttons inside it — so what it lacked was the confirmation: the card left and
// nothing was said. Each queue now says the app's showDoneToast sentence where the card stood, as a status.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AD_QUEUE_COPY } from "@/lib/models/adQueueApi";
import { PROPERTY_QUEUE_COPY } from "@/lib/models/propertyQueueApi";
import { LISTING_QUEUE_COPY } from "@/lib/models/listingQueueApi";

const SRC = join(__dirname, "..", "..");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const web = (p: string) => readFileSync(join(SRC, p), "utf8");

const QUEUES = [
  { name: "adverts", copy: AD_QUEUE_COPY, dart: "ad_queue_api_page.dart", half: "AdQueueApi.tsx" },
  { name: "properties", copy: PROPERTY_QUEUE_COPY, dart: "property_queue_api_page.dart", half: "PropertyQueueApi.tsx" },
  { name: "listings", copy: LISTING_QUEUE_COPY, dart: "listing_queue_api_page.dart", half: "ListingQueueApi.tsx" },
] as const;

describe("a decision that lands is confirmed, in the app's words", () => {
  for (const q of QUEUES) {
    it(`${q.name}: «${q.copy.approved}» / «${q.copy.rejected}» are the app's showDoneToast pair`, () => {
      const m = /showDoneToast\(approve \? '([^']+)' : '([^']+)', context\);/.exec(repo(`mobile-app/lib/ui/pages/${q.dart}`));
      expect(m, q.dart).not.toBeNull();
      expect([q.copy.approved, q.copy.rejected]).toEqual([m![1], m![2]]);
    });

    it(`${q.name}: said where the decided card stood, as a status — and above the empty list when it was the last`, () => {
      const half = web(`components/admin/${q.half}`);
      expect(half).toContain(
        'setError({ id: "", message: status === "approved" ? COPY.approved : COPY.rejected, done: true, at: rows.findIndex((x) => x.id === id) });');
      expect(half).toContain("message: error.message, done: error.done }");
      expect(half).toMatch(/role=\{left\.done \? "status" : "alert"\}/);
    });
  }

  it("the row's place draws a done sentence as a status, in green (LeftRow)", () => {
    const row = web("components/admin/LeftRow.tsx");
    expect(row).toContain('role={left.done ? "status" : "alert"}');
    expect(row).toContain('left.done ? "text-emerald-700" : "text-red-700"');
  });
});
