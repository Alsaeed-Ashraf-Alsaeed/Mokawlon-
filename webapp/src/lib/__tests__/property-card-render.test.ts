// منصة مقاولون — the property card as it RENDERS.
//
// property-card.test.ts pins the model; nothing rendered the component, so three
// of its conditionals could be broken with the suite green — the «محجوز» chip
// never showing, the cover never showing, and a card with no city printing
// "null · النرجس". The last matters most: Firestore's "" cannot reach the
// component as null today, but the Postgres mapper (5d) hands it real nulls, and
// the component's own `?? ""` is then the only thing between a card and the word
// "null". (`mokawlon-2f`, who measured all three surviving.)
//
// So this renders `PropertyCard` to static markup, for every fixture, twice — as a
// public surface shows it and as «عقاراتي» does — and reads the RESULT against the
// frozen oracle. The link and image components are replaced by plain <a> and <img>:
// they need a running Next, and what is under test is the card's own decisions
// about what to pass them and whether to render them at all.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("@/components/nav/CardLink", async () => {
  const react = await import("react");
  return {
    CardLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) =>
      react.createElement("a", { href, className }, children),
  };
});
vi.mock("next/image", async () => {
  const react = await import("react");
  return { default: ({ src, alt }: { src: string; alt: string }) => react.createElement("img", { src, alt }) };
});

import { PropertyCard } from "@/components/PropertyCard";
import { ownerStatusOf, type OwnerStatus } from "@/lib/models/property";
import { VERIFIED_AD, cardFromProperty, verifiedAdLine, type PropertyCardView } from "@/lib/models/propertyCard";
import {
  FIXTURES, LEGACY_TONE_CLASS, TITLE, fixtureProperty, legacyHref, legacyPlace, legacyReservedChip, unitShown,
} from "./property-card-oracle";

const render = (card: PropertyCardView, status?: OwnerStatus) =>
  renderToStaticMarkup(createElement("ul", null, createElement(PropertyCard, { property: card, index: 0, status })));

/** The text inside the one element whose opening tag ends with `openTagEnd`, or null when it is absent. */
function textAfter(html: string, openTagEnd: string, close: string): string | null {
  const at = html.indexOf(openTagEnd);
  if (at === -1) return null;
  const start = at + openTagEnd.length;
  return html.slice(start, html.indexOf(close, start));
}

/** React escapes these in text; the fixtures' strings contain none, which this checks rather than assumes. */
const plain = (s: string) => {
  expect(s, `a fixture string needs escaping: ${s}`).not.toMatch(/[&<>"']/);
  return s;
};

const STATUS_BADGE = /backdrop-blur-sm (bg-accent text-white|bg-black\/55 text-white|bg-white\/90 text-accent)">([^<]*)<\/span>/g;

describe("the card as it renders, against the written-out expectations", () => {
  for (const fixture of FIXTURES) {
    for (const owner of [false, true]) {
      it(`${fixture.name}${owner ? " — on «عقاراتي»" : ""}`, () => {
        const p = fixtureProperty(fixture);
        const html = render(cardFromProperty(p), owner ? ownerStatusOf(p) : undefined);

        expect(html).not.toMatch(/\bnull\b|\bundefined\b|NaN/);
        expect(html).toContain(`<a href="${legacyHref(p)}"`);
        expect(textAfter(html, '<h3 class="line-clamp-2 text-[17px] font-bold leading-snug">', "</h3>")).toBe(plain(TITLE));

        // The photo, or the drawn placeholder — never both, never neither.
        const imgs = html.match(/<img /g)?.length ?? 0;
        expect(imgs).toBe(fixture.cover ? 1 : 0);
        if (fixture.cover) expect(html).toContain(`src="${fixture.cover}"`);

        expect(textAfter(html, "font-bold text-accent shadow-sm backdrop-blur-sm\">", "</span>")).toBe(fixture.offer);
        expect(textAfter(html, "font-medium text-white backdrop-blur-sm\">", "</span>")).toBe(fixture.type);

        expect(html.includes(">محجوز</span>")).toBe(legacyReservedChip(p, owner));
        const badges = [...html.matchAll(STATUS_BADGE)];
        if (owner) {
          expect(badges.map((b) => [b[1], b[2]])).toEqual([[LEGACY_TONE_CLASS[fixture.status.tone], fixture.status.label]]);
        } else {
          expect(badges).toEqual([]);
        }

        expect(textAfter(html, '<p class="mt-2 line-clamp-1 text-sm text-ink-muted">', "</p>"))
          .toBe(fixture.meta === "" ? null : plain(fixture.meta));
        expect(textAfter(html, '<span class="truncate">', "</span>")).toBe(plain(legacyPlace(p)));

        expect(textAfter(html, '<span class="text-xl font-extrabold text-accent">', "</span>")).toBe(fixture.price);
        expect(textAfter(html, '<span class="text-xs text-ink-faint">', "</span>")).toBe(unitShown(fixture) ? fixture.unit : null);

        // The licence line is the app's since 18 Nov 2026 (property_card.dart, `verifiedAdLine`): «إعلان موثّق ·
        // ترخيص <number>», the number read; the old «ترخيص الإعلان:» is gone.
        expect(html.includes(`${VERIFIED_AD} · ترخيص `)).toBe(Boolean(p.adLicenseNumber));
        if (p.adLicenseNumber) {
          expect(html).toContain(`${VERIFIED_AD} · ترخيص <span dir="ltr">${plain(p.adLicenseNumber)}</span>`);
        }
        expect(html.includes("ترخيص الإعلان:")).toBe(false);
      });
    }
  }

  it("CONTROL — the fixtures reach every rendered branch: chip, badge tones, photo and placeholder, unit, licence, empty place and scan line", () => {
    const properties = FIXTURES.map(fixtureProperty);
    expect(properties.some((p) => legacyReservedChip(p, false))).toBe(true);
    expect(new Set(FIXTURES.map((f) => f.status.tone)).size).toBe(3);
    expect(FIXTURES.some((f) => f.cover) && FIXTURES.some((f) => !f.cover)).toBe(true);
    expect(FIXTURES.some((f) => f.cover === "/brand/default.png"), "no fixture reaches the fallback photo").toBe(true);
    expect(FIXTURES.some((f) => f.cover?.startsWith("https://")), "no fixture renders a served photo").toBe(true);
    expect(FIXTURES.some(unitShown) && FIXTURES.some((f) => !unitShown(f))).toBe(true);
    expect(FIXTURES.some((f) => f.unit !== "ريال"), "no fixture has a unit of its own").toBe(true);
    expect(properties.some((p) => p.adLicenseNumber) && properties.some((p) => !p.adLicenseNumber)).toBe(true);
    expect(properties.some((p) => legacyPlace(p) === "")).toBe(true);
    expect(properties.some((p) => !p.city && p.district)).toBe(true);
    expect(FIXTURES.some((f) => f.meta === ""), "no fixture renders without a scan line").toBe(true);
    // Both sides of each branch, not only the rarer one: reached today by the
    // fixture set, and pinned so that editing the set cannot quietly lose one.
    // (`mokawlon-3a`.)
    expect(FIXTURES.some((f) => f.meta !== ""), "no fixture renders a scan line").toBe(true);
    expect(properties.some((p) => p.city && !p.district), "no fixture has a city without a district").toBe(true);
  });
});

describe("a card with real nulls — the shape the Postgres mapper will hand it (5d)", () => {
  const bare: PropertyCardView = {
    href: "/properties/bare-4492",
    title: "إعلان بلا تفاصيل",
    coverImage: null,
    propertyType: null,
    offerType: null,
    offerGroup: "sale",
    dealStatus: "available",
    city: null,
    district: null,
    price: null,
    rooms: null,
    bedrooms: null,
    bathrooms: null,
    floors: null,
    area: null,
    adLicenseNumber: null,
  };

  it("prints no null, undefined or NaN, and falls back where the Firestore card did", () => {
    for (const card of [bare, { ...bare, district: "النرجس" }, { ...bare, city: "الرياض" }]) {
      const html = render(card);
      expect(html).not.toMatch(/\bnull\b|\bundefined\b|NaN/);
      expect(html.match(/<img /g)).toBeNull();
      expect(textAfter(html, "font-medium text-white backdrop-blur-sm\">", "</span>")).toBe("عقار");
      expect(textAfter(html, "font-bold text-accent shadow-sm backdrop-blur-sm\">", "</span>")).toBe("للبيع");
      expect(textAfter(html, '<span class="text-xl font-extrabold text-accent">', "</span>")).toBe("على السوم");
      expect(textAfter(html, '<span class="text-xs text-ink-faint">', "</span>")).toBeNull();
      expect(textAfter(html, '<p class="mt-2 line-clamp-1 text-sm text-ink-muted">', "</p>")).toBeNull();
      expect(html.includes("ترخيص الإعلان:")).toBe(false);
      expect(html.includes(VERIFIED_AD)).toBe(false);
    }
    expect(textAfter(render({ ...bare, district: "النرجس" }), '<span class="truncate">', "</span>")).toBe(" · النرجس");
    expect(textAfter(render({ ...bare, city: "الرياض" }), '<span class="truncate">', "</span>")).toBe("الرياض");
    expect(textAfter(render(bare), '<span class="truncate">', "</span>")).toBe("");
  });
});

describe("the licence line's words are the app's card's", () => {
  // Read off the Dart, never retyped: `kVerifiedAd` and `verifiedAdLine` (property_card.dart, 650525ef).
  const dart = readFileSync(join(process.cwd(), "../mobile-app/lib/ui/widgets/properties/property_card.dart"), "utf8");

  it("«إعلان موثّق» is kVerifiedAd", () => {
    expect(dart).toContain(`const String kVerifiedAd = '${VERIFIED_AD}';`);
  });

  it("the line is verifiedAdLine: the mark, a middle dot, «ترخيص» and the number", () => {
    expect(dart).toContain("String verifiedAdLine(String number) => '$kVerifiedAd · ترخيص $number';");
    expect(verifiedAdLine("7200012345")).toBe("إعلان موثّق · ترخيص 7200012345");
    // The card renders the same words, the number in its own left-to-right run.
    const html = render({ ...cardFromProperty(fixtureProperty(FIXTURES[0])), adLicenseNumber: "7200012345" });
    expect(html.replace(/<span dir="ltr">([^<]*)<\/span>/, "$1")).toContain(verifiedAdLine("7200012345"));
  });
});
