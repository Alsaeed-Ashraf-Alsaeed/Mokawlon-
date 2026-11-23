// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «مسار العرض»'s visit step names the day on RIYADH'S clock, to the customer and to the contractor alike: the site half of the
// app's 79cc060c6 (offrw; test group «the visit's step says Riyadh's day, on either side», negotiation_thread_test.dart). The
// instant 22:30 UTC on the 23rd is 01:30 on the 24th in Riyadh, so a step drawn from the UTC (or the browser's) date would say
// the 23rd. Held under browsers on several zones, since a local reading of the instant differs between them; and against the
// Dart, which now calls `riyadhClock` for it.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

import { NegotiationThread } from "@/components/offers/NegotiationThread";
import { applicationFromJson } from "@/lib/models/application";
import { offerPathSteps, type PathOffer } from "@/lib/models/offerPath";

const ROOT = join(__dirname, "..", "..", "..", "..");
const DART = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/quotes/negotiation_thread.dart"), "utf8");
const TEST = readFileSync(join(ROOT, "mobile-app/test/offer_path_closed_test.dart"), "utf8");

/** 22:30 UTC on the 23rd: the 24th, 01:30, in Riyadh. */
const VISIT_AT = "2026-11-23T22:30:00.000Z";
const NOW = new Date("2026-11-23T20:00:00.000Z");

/** The offer as the app's test builds it: pending, a visit at VISIT_AT in `status`, proposed by me or by the other side. */
const visitOffer = (status: "proposed" | "confirmed", byMe: boolean): PathOffer => ({
  ...applicationFromJson({
    status: "pending", price: 40000, durationDays: 0, message: "عرض", date: "2026-11-23T15:00:00.000Z",
    visitAt: VISIT_AT, visitStatus: status,
  }, ""),
  // The API's own flag (core's `visitProposedByMe`), set as the page sets it: the model's reader does not take it from the JSON.
  visitProposedByMe: byMe,
  apiId: "q",
  lostToHire: false,
});

/** The visit step's line under its title, from the model. */
const visitSub = (o: PathOffer, viewerIsCustomer: boolean): string | undefined =>
  offerPathSteps(o, viewerIsCustomer, { visit: true }, NOW).find((s) => s.key === "offerPathVisit")?.sub;

/** The same, as the card draws it: the words of the markup between the visit step's title and the next step. */
const drawnVisitSub = (o: PathOffer, viewerIsCustomer: boolean): string => {
  const html = renderToStaticMarkup(createElement(NegotiationThread, { offer: o, viewerIsCustomer, visit: createElement("i"), now: NOW }));
  const step = /<li data-step="offerPathVisit"[^]*?<\/li>/.exec(html)?.[0] ?? "";
  const lines = step.replace(/<[^>]+>/g, "|").split("|").map((s) => s.trim()).filter(Boolean);
  return lines[1] ?? "";
};

const was = process.env.TZ;
afterAll(() => {
  if (was === undefined) delete process.env.TZ;
  else process.env.TZ = was;
});

describe("the Dart's group, which this answers", () => {
  it("the app's test (offer_path_closed_test.dart) says «24 نوفمبر — بانتظار تأكيدك» and «24 نوفمبر» for the instant 22:30 UTC on the 23rd, on either side", () => {
    expect(TEST).toContain("group('the visit\\'s step says Riyadh\\'s day, on either side', () {");
    expect(TEST).toContain("'visitAt': '2026-11-23T22:30:00.000Z'");
    expect(TEST).toContain("'24 نوفمبر — بانتظار تأكيدك'");
    expect(TEST).toContain("'24 نوفمبر'");
    expect(TEST).toContain("for (final bool customer in <bool>[true, false])");
    // And the app draws that day by the clock, not by the instant's own fields.
    expect(DART).toContain("import '../../../data/riyadh_time.dart' show riyadhClock;");
    expect(DART).toContain("final DateTime? at = instant == null ? null : riyadhClock(instant);");
  });
});

for (const zone of ["UTC", "Asia/Riyadh", "Europe/Paris", "America/New_York", "Asia/Tokyo"] as const) {
  describe(`in a browser on ${zone}`, () => {
    beforeAll(() => {
      process.env.TZ = zone;
    });

    for (const customer of [true, false]) {
      const side = customer ? "the customer" : "the contractor";

      it(`${side}, proposed by the other side: «24 نوفمبر — بانتظار تأكيدك»`, () => {
        const offer = visitOffer("proposed", false);
        expect(visitSub(offer, customer)).toBe("24 نوفمبر — بانتظار تأكيدك");
        expect(drawnVisitSub(offer, customer)).toBe("24 نوفمبر — بانتظار تأكيدك");
      });

      it(`${side}, confirmed: «24 نوفمبر»`, () => {
        const offer = visitOffer("confirmed", true);
        expect(visitSub(offer, customer)).toBe("24 نوفمبر");
        expect(drawnVisitSub(offer, customer)).toBe("24 نوفمبر");
      });

      it(`${side}, proposed by me: the day is the 24th and the wait is the other side's`, () => {
        expect(visitSub(visitOffer("proposed", true), customer)).toBe(`24 نوفمبر — بانتظار رد ${customer ? "المقاول" : "العميل"}`);
      });
    }

    it("the zone is really the browser's: a local reading of that instant is not always the 24th", () => {
      // CONTROL: on a zone behind Riyadh the instant is still the 23rd, so a step drawn by the browser's own date would say so.
      const local = new Date(VISIT_AT).getDate();
      if (zone === "UTC" || zone === "America/New_York") expect(local).toBe(23);
      if (zone === "Asia/Riyadh" || zone === "Asia/Tokyo") expect(local).toBe(24);
      if (zone === "Europe/Paris") expect(local).toBe(23);
    });
  });
}
