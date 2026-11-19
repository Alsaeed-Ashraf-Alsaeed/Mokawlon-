// منصة مقاولون — the property map's cards and camera: the app's (map_card_image.dart, properties_map_page.dart,
// image_variants.dart), in numbers read off the Dart and expectations written out by hand.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CARD, MAX_CARDS, MIN_TILT_ZOOM, cardFace, densestGroup, pitchFor, placeCards, smallPhoto,
} from "@/components/map/mapCards";
import { PITCH_3D } from "@/lib/mapbox/gl";

const dart = (path: string) => readFileSync(join(process.cwd(), "../mobile-app/lib", path), "utf8");
const cardDart = dart("ui/widgets/properties/map_card_image.dart");
const pageDart = dart("ui/pages/properties_map_page.dart");
const variantsDart = dart("data/images/image_variants.dart");
const board = readFileSync(join(process.cwd(), "src/components/map/PropertiesMap.tsx"), "utf8");

describe("the card is the app's", () => {
  it("measures what MapCardSize measures", () => {
    const size = (name: string) => Number(cardDart.match(new RegExp(`static const double ${name} = ([\\d.]+);`))?.[1]);
    expect([CARD.width, CARD.height, CARD.photo, CARD.tail]).toEqual([size("width"), size("height"), size("photo"), size("tail")]);
  });

  it("says the price, its unit (none beside «على السوم»), the title and how it is offered; a need in blue", () => {
    const pin = { price: "900,000", amount: 900000, priceUnit: "ريال / سنويًا", title: "  شقة في النرجس ", offer: "إيجار سنوي", offerGroup: "rent" };
    expect(cardFace(pin)).toEqual({ price: "900,000", unit: "ريال / سنويًا", title: "شقة في النرجس", offer: "إيجار سنوي", wanted: false });
    expect(cardFace({ ...pin, price: "على السوم", amount: null })).toMatchObject({ price: "على السوم", unit: "" });
    expect(cardFace({ ...pin, offerGroup: "wanted" }).wanted).toBe(true);
    expect(cardDart).toContain("unit: p.priceOnRequest ? '' : p.offerType.priceUnitLabel,");
    expect(cardDart).toContain("face.wanted ? const Color(0xFF2E6FA8) : AppTheme.accent");
  });
});

describe("which dots get a card", () => {
  const at = (id: string, x: number, y: number, rank: number) => ({ id, x, y, rank });

  it("the newest first, a card that would cover a better one left out", () => {
    // b and a collide (40px apart); c stands clear. a is newer than b.
    expect(placeCards([at("b", 140, 300, 1), at("a", 100, 300, 0), at("c", 600, 300, 2)], null)).toEqual(["a", "c"]);
  });

  it("the card last opened before every other", () => {
    expect(placeCards([at("b", 140, 300, 1), at("a", 100, 300, 0)], "b")).toEqual(["b"]);
  });

  it("two cards one above the other clear each other only by a card's height and its tail", () => {
    const h = CARD.height + CARD.tail + CARD.gap;
    expect(placeCards([at("a", 100, 300, 0), at("b", 100, 300 - h, 1)], null)).toEqual(["a", "b"]);
    expect(placeCards([at("a", 100, 300, 0), at("b", 100, 300 - h + 1, 1)], null)).toEqual(["a"]);
  });

  it("no more than the app's forty", () => {
    const many = Array.from({ length: 60 }, (_, i) => at(`p${i}`, (i % 6) * 400, Math.floor(i / 6) * 200, i));
    expect(placeCards(many, null)).toHaveLength(MAX_CARDS);
    expect(pageDart).toContain(`_cards.want(ids.take(${MAX_CARDS}));`);
  });
});

describe("a card's photo is the small size", () => {
  it("a photo stored with its sizes is fetched at its small one, `_s` beside it", () => {
    expect(variantsDart).toContain("suffix: '_s',");
    expect(smallPhoto("https://files.mokawlon.com/public/images/t2_abc.webp")).toBe("https://files.mokawlon.com/public/images/t2_abc_s.webp");
    expect(smallPhoto("https://firebasestorage.googleapis.com/v0/b/mokawlon-2c4da.appspot.com/o/images%2Ft2_1.webp?alt=media&token=x"))
      .toBe("https://firebasestorage.googleapis.com/v0/b/mokawlon-2c4da.appspot.com/o/images%2Ft2_1_s.webp?alt=media");
  });

  it("any other through the image optimiser at 128px — never the original on a 48px square", () => {
    const old = "https://firebasestorage.googleapis.com/v0/b/mokawlon-2c4da.appspot.com/o/images%2F1.webp?alt=media";
    expect(smallPhoto(old)).toBe(`/_next/image?url=${encodeURIComponent(old)}&w=128&q=70`);
    // Already a size: deriving from it would compound the suffix.
    expect(smallPhoto("https://files.mokawlon.com/public/images/t2_abc_m.webp")).toMatch(/^\/_next\/image\?url=/);
  });

  it("no photo, or the fallback the server put in an unsafe one's place, is the house mark", () => {
    expect(smallPhoto("")).toBeNull();
    expect(smallPhoto("/brand/default.png")).toBeNull();
  });
});

describe("the camera is the app's", () => {
  it("is flat to zoom 9, fully tilted from 14, ramps between, and held tilted once 3D is asked for", () => {
    expect(pageDart).toContain("const double flatBelow = 9, fullAt = 14;");
    expect(pitchFor(5, false)).toBe(0);
    expect(pitchFor(9, false)).toBe(0);
    expect(pitchFor(11.5, false)).toBeCloseTo(PITCH_3D / 2);
    expect(pitchFor(14, false)).toBe(PITCH_3D);
    expect(pitchFor(5, true)).toBe(PITCH_3D);
  });

  it("3D from further out than 12 moves in to the largest knot of listings", () => {
    expect(pageDart).toContain(`static const double _minTilt = ${MIN_TILT_ZOOM};`);
    const riyadh = [{ lat: 24.71, lng: 46.67 }, { lat: 24.72, lng: 46.68 }, { lat: 24.69, lng: 46.7 }];
    const jeddah = [{ lat: 21.54, lng: 39.17 }];
    expect(densestGroup([...jeddah, ...riyadh])).toEqual(riyadh);
    expect(densestGroup([])).toEqual([]);
  });

  it("clusters as the app does, and never asks the device where it is", () => {
    expect(pageDart).toContain("clusterRadius: 56,");
    expect(pageDart).toContain("clusterMaxZoom: 15,");
    expect(board).toContain("clusterMaxZoom: 15,");
    expect(board).toContain("clusterRadius: 56,");
    expect(board).not.toMatch(/navigator\.geolocation/);
  });
});
