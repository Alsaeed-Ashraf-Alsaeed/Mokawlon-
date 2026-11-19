// منصة مقاولون — no readiness to the project's own publisher (the owner, 16 Nov 2026, first-hand: «remove the card with
// open in maps … and remove the ready for deciding»; full_asked_service_page.dart `if (!(_isOwner || _mineOnServer))`).
// A contractor keeps it («2-yes»), as the app's card: its label over its hint. On the public page it is drawn for everyone
// and taken away on the server's word that the project is the visitor's (HiddenFromOwner, the read the report menu already
// asks); the publisher's own page draws none.
import { describe, expect, it, vi } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const stood = vi.hoisted(() => ({ mode: "api" as "api" | "firebase", found: null as unknown, mine: null as unknown }));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => stood.mode }));
vi.mock("@/lib/data/requestPage", () => ({ loadRequestPage: async () => stood.found }));
vi.mock("@/lib/data/myProjectOffers", () => ({ readMyProject: async () => stood.mine }));

import RequestPage from "@/app/requests/[slug]/page";
import MyRequestPage from "@/app/me/requests/[date]/page";
import { HiddenFromOwner } from "@/components/HiddenFromOwner";
import { ReadinessCard } from "@/components/project/ProjectSections";
import { READINESS_HINT, READINESS_LABEL } from "@/lib/models/completeness";
import { detailFromRequest, requestDetailFromCore } from "@/lib/models/requestDetail";
import { askedServiceFromJson } from "@/lib/models/askedService";
import type { RequestDetail as CoreDetail } from "../../../../backend/core/src/request-detail.ts";

const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5f";
const dart = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/full_asked_service_page.dart"), "utf8");
const core: CoreDetail = {
  id: P, slug: "sabaka-riyadh", details: "ترميم دورة مياه", cityId: 1, regionId: 1, districtId: null, projectTypeKey: null,
  contractScope: null, budgetMin: 5000, budgetMax: 9000, isUrgent: false, status: "open", applicationsCount: 0, views: 0,
  publishedAt: "2026-10-20T09:00:00.000Z", specs: {}, trades: [7], sitePhotos: ["https://x/a.webp"], inspirationPhotos: [],
  posterFirstName: "سعد", posterImageUrl: null, customerBlockedByCaller: false, posterRating: { average: null, count: 0 },
  posterReviews: { items: [], nextCursor: null }, cancelledAt: null, siteLocation: null,
};

type El = ReactElement<Record<string, unknown>>;
/** Each ReadinessCard in the tree, with the HiddenFromOwner it is drawn inside (null when none). */
function cards(n: unknown, hidden: El | null = null, out: { card: El; hidden: El | null }[] = []) {
  if (Array.isArray(n)) { for (const c of n) cards(c, hidden, out); return out; }
  if (!isValidElement(n)) return out;
  const el = n as El;
  if (el.type === ReadinessCard) out.push({ card: el, hidden });
  const inside = el.type === HiddenFromOwner ? el : hidden;
  for (const v of Object.values(n.props as Record<string, unknown>)) if (Array.isArray(v) || isValidElement(v)) cards(v, inside, out);
  return out;
}
/** Every string the tree carries, in children and props. */
function words(n: unknown, out: string[] = []): string[] {
  if (Array.isArray(n)) { for (const c of n) words(c, out); return out; }
  if (typeof n === "string") { out.push(n); return out; }
  if (!isValidElement(n)) return out;
  for (const v of Object.values(n.props as Record<string, unknown>)) {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v) || isValidElement(v)) words(v, out);
  }
  return out;
}
const publicPage = async () => (await RequestPage({ params: Promise.resolve({ slug: "sabaka-riyadh" }) })) as ReactNode;

describe("the app's rule", () => {
  it("the readiness card is drawn to everyone but the publisher — by the row or by the server's word", () => {
    expect(dart).toMatch(/if \(!\(_isOwner \|\| _mineOnServer\)\) \.\.\.<Widget>\[\s*_readinessCard\(\),/);
    expect(dart.match(/_readinessCard\(\)/g)).toHaveLength(2);
    // Its words: the label over the hint (the owner's top gap is the publisher's, who no longer sees the card).
    expect(dart).toContain("Text(c.readiness.label,");
    expect(dart).toContain(": c.readiness.hint,");
  });
});

describe("the public page", () => {
  it("on the new backend: the card in the app's words, inside HiddenFromOwner by the project's id", async () => {
    stood.mode = "api";
    stood.found = { kind: "page", view: requestDetailFromCore(core, { trades: ["سباك"], city: "الرياض" }) };
    const found = cards(await publicPage());
    expect(found.map((f) => f.card.props)).toEqual([{ readiness: "thin" }]);
    expect(found[0].hidden?.props.owned).toEqual({ requestId: P });
    const html = renderToStaticMarkup(found[0].card);
    expect(html).toContain(READINESS_LABEL.thin);
    expect(html).toContain(READINESS_HINT.thin);
    expect(html).not.toContain("اكتمال الطلب");
  });

  it("a Firestore page, which names nobody to ask about: the card for everyone, as before", async () => {
    stood.mode = "firebase";
    stood.found = {
      kind: "page",
      view: detailFromRequest(askedServiceFromJson({
        serviceDetails: "ترميم دورة مياه", location: "الرياض", status: "open", services: ["سباك"], images: ["https://x/a.webp"],
        budgetMin: 5000, locationUrl: "https://maps.app.goo.gl/abc", date: "2026-07-15 19:33:53.661033",
      }, { customerPhone: "+9665XXXXXXXX", id: "2026-07-15 19:33:53.661033" })),
    };
    const found = cards(await publicPage());
    expect(found.map((f) => [f.card.props.readiness, f.hidden?.props.owned])).toEqual([["detailed", null]]);
  });

  it("the card's look: a check for «جاهز للتسعير», the accent on its label; an info mark otherwise", () => {
    const quotable = renderToStaticMarkup(createElement(ReadinessCard, { readiness: "quotable" }));
    expect(quotable).toContain('data-readiness="quotable"');
    expect(quotable).toMatch(/class="font-bold text-accent">جاهز للتسعير</);
    expect(quotable).toContain(READINESS_HINT.quotable);
    const detailed = renderToStaticMarkup(createElement(ReadinessCard, { readiness: "detailed" }));
    expect(detailed).toMatch(/class="font-bold text-ink">مفصّل</);
    // The app's Icons.verified_outlined for quotable, Icons.info_outline otherwise.
    expect(dart).toContain("quotable ? Icons.verified_outlined : Icons.info_outline,");
    expect(quotable).toContain("M12 3l7 3v5");
    expect(quotable).not.toContain("M12 11v5");
    expect(detailed).toContain("M12 11v5");
    expect(detailed).not.toContain("M12 3l7 3v5");
  });
});

describe("the publisher's own page", () => {
  it("draws no readiness, whatever the row scored", async () => {
    stood.mode = "api";
    for (const readiness of ["thin", "detailed", "quotable"] as const) {
      stood.mine = {
        phone: "", next: null, approved: null, offers: [], total: 0, budget: { budgetMin: 0, budgetMax: 0 }, hasTrades: true,
        picture: "", district: null,
        request: {
          id: P, serviceDetails: "ترميم حمامين", location: "الرياض", date: "2026-10-20T09:00:00.000Z", isOpen: true,
          status: "open", applicationsCount: 0, views: 3, services: ["سباك"], isUrgent: false, reviewNote: "",
          publicPath: "/requests/sabaka-riyadh", cancelled: false, readiness,
        },
        mine: { sitePhotos: [], inspirationPhotos: [], budgetMin: 0, budgetMax: 0, contractScope: null, projectTypeKey: null, specs: {} },
      };
      const tree = await MyRequestPage({ params: Promise.resolve({ date: P }) });
      expect(cards(tree), readiness).toEqual([]);
      const text = words(tree).join(" ");
      // The control: the walk reads the page's words.
      expect(text).toContain("ترميم حمامين");
      for (const w of [...Object.values(READINESS_LABEL), ...Object.values(READINESS_HINT), "اكتمال الطلب"]) {
        expect(text, `${readiness}: ${w}`).not.toContain(w);
      }
    }
  });
});
