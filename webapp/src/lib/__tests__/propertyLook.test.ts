// منصة مقاولون — V6's look pass on the property pages (the lead, 19 Nov 2026): the board's heading has its noun («عقارات
// للبيع في السعودية», not «للبيع في السعودية»); on a phone an advert's price and «مراسلة» come right after its title, before
// its details, and the rail is still the second column at lg, sticky; the gallery never leaves one tile alone on its row
// on a phone, and from sm the tiles' column is exactly as tall as the first photo.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { drawGallery, mosaicTiles } from "@/components/properties/PropertyLiveParts";

const site = (f: string) => readFileSync(join(__dirname, "..", "..", f), "utf8");

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}
const text = (node: unknown): string => {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(text).join("");
  return node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";
};
const photos = (n: number) => Array.from({ length: n }, (_, i) => `https://files.invalid/${i + 1}.jpg`);
const cls = (el: El) => String(el.props.className ?? "");

describe("the board's heading", () => {
  it("is the offer's own title, a noun in each, as its <title> and its list say it", () => {
    const board = site("app/properties/(board)/page.tsx");
    // No title row since the app's a153f1b03 (owner, 20 Nov 2026): the heading is a crawler's and a screen reader's,
    // and still the offer's own title (propertyBoardTop.test.ts holds the rest of the board's top).
    expect(board).toContain('<h1 className="sr-only">{OFFER_SEO[offerGroup].title}</h1>');
    expect(board).not.toContain("{`${OFFER_GROUP_LABEL[offerGroup]} في السعودية`}");
    expect(board).toContain('title: "عقارات للبيع في السعودية"');
    expect(board).toContain('title: "عقارات للإيجار في السعودية"');
  });
});

describe("an advert's page, on a phone and at lg", () => {
  const page = site("app/properties/[id]/page.tsx");
  const at = (needle: string) => {
    const i = page.indexOf(needle);
    expect(i, needle).toBeGreaterThan(-1);
    return i;
  };

  it("the price and «مراسلة» first after the photos, then the title, the details, the invitation and the reports: DOM order is reading order (V8)", () => {
    const order = [
      at("<aside "),
      at("<LivePrice frame="),
      at(">\n                      مراسلة\n"),
      at('<header className="min-w-0 lg:col-start-1 lg:row-start-1">'),
      at('<DetailSection title="المواصفات">'),
      at('<DetailSection title="بيانات المعلن والترخيص">'),
      at("عندك عقار مثل هذا؟"),
      at("<ReportOrBlock"),
    ];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("at lg the rail is the second column beside the title and the details, sticky; the rest under it", () => {
    expect(page).toContain('<aside className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:self-start">');
    expect(page).toContain('<div className="min-w-0 space-y-9 lg:col-start-1 lg:row-start-2">');
    expect(page).toContain('<div className="min-w-0 space-y-5 lg:col-start-2 lg:row-start-3">');
    expect(page).toContain('lg:grid-cols-[minmax(0,1fr)_22rem]');
  });
});

describe("the gallery", () => {
  it("up to three tiles beside the first photo, one full row of them on a phone, never one alone on a row of two", () => {
    expect([1, 2, 3, 4, 5, 9].map(mosaicTiles)).toEqual([0, 1, 2, 3, 3, 3]);
    for (const n of [2, 3, 4, 5, 8]) {
      const tree = drawGallery(photos(n), "فيلا");
      const [mosaic] = all(tree, (el) => el.props["data-mosaic"] !== undefined);
      const tiles = mosaicTiles(n);
      expect(mosaic.props["data-mosaic"], `${n} photos`).toBe(tiles);
      const [row] = all(mosaic, (el) => el.type === "ul");
      const tokens = cls(row).split(/\s+/);
      expect(tokens, `${n} photos`).toContain(`grid-cols-${tiles}`);
      expect(tokens).toContain(`sm:grid-rows-${tiles}`);
      expect(tokens).toContain("sm:grid-cols-1");
      expect(all(row, (el) => el.type === "li")).toHaveLength(tiles);
    }
  });

  it("from sm the row's height is fixed and both sides fill it, so the tiles' column is never taller than the first photo", () => {
    const tree = drawGallery(photos(6), "فيلا");
    const [mosaic] = all(tree, (el) => el.props["data-mosaic"] !== undefined);
    expect(cls(mosaic)).toContain("sm:h-[26rem]");
    expect(cls(mosaic)).toContain("lg:h-[32rem]");
    // Its one row is the box's height (minmax(0, 1fr)), so `h-full` below is the box's: in an `auto` row the tiles drew as
    // squares at 1440 and the box cut the column after the first (C9's render, 19 Nov).
    expect(cls(mosaic).split(/\s+/)).toContain("sm:grid-rows-1");
    const images = all(mosaic, (el) => typeof el.props.src === "string");
    expect(cls(images[0])).toContain("sm:h-full");
    for (const tile of images.slice(1)) expect(cls(tile)).toContain("sm:h-full");
    const [row] = all(mosaic, (el) => el.type === "ul");
    expect(cls(row)).toContain("sm:h-full");
    // One photo: no row to fix, the photo at 16:9.
    const [alone] = all(drawGallery(photos(1), "فيلا"), (el) => el.props["data-mosaic"] !== undefined);
    expect(cls(alone)).not.toContain("sm:h-[26rem]");
    expect(cls(alone)).not.toContain("sm:grid-rows-1");
  });

  it("past the fourth photo: «+n صورة» on the last tile, and the rest below — one row on a phone, four a row from sm", () => {
    expect(text(drawGallery(photos(4), "فيلا"))).not.toContain("صورة");
    expect(all(drawGallery(photos(4), "فيلا"), (el) => el.props["data-more-photos"] !== undefined)).toEqual([]);
    const tree = drawGallery(photos(7), "فيلا");
    expect(text(tree)).toContain("+3 صورة");
    // Once, on the last tile.
    const [mosaic] = all(tree, (el) => el.props["data-mosaic"] !== undefined);
    const tiles = all(mosaic, (el) => el.type === "li");
    expect(tiles.map((li) => text(li).includes("+3 صورة"))).toEqual([false, false, true]);
    const below = (n: number) => {
      const [list] = all(drawGallery(photos(n), "فيلا"), (el) => el.props["data-more-photos"] !== undefined);
      const items = all(list, (el) => el.type === "li");
      expect(items, `${n} photos`).toHaveLength(n - 4);
      return {
        list: cls(list).split(/\s+/), style: list.props.style as Record<string, string> | undefined,
        items: items.map((li) => cls(li).split(/\s+/)),
        images: all(list, (el) => typeof el.props.src === "string").map((img) => cls(img).split(/\s+/).sort()),
      };
    };
    const PHOTO = ["aspect-[4/3]", "bg-tint", "object-cover", "rounded-2xl", "w-full"];
    // Three or more: V's snap row (globals.css `.snap-row`), each photo 44% of it so the next peeks; no grid-cols and no
    // col-span below sm, which as utilities would beat it; its top padding off, its bottom the rise-in's 8px.
    for (const n of [7, 10]) {
      const r = below(n);
      expect(r.list, `${n} photos`).toEqual(["mt-2.5", "grid", "gap-2.5", "sm:grid-cols-4", "snap-row", "max-sm:pt-0", "max-sm:pb-2"]);
      expect(r.style?.["--snap-item"]).toBe("44%");
      expect(r.items).toEqual(Array.from({ length: n - 4 }, () => ["rise-in"]));
      expect(r.images).toEqual(Array.from({ length: n - 4 }, () => PHOTO));
    }
    // Two: side by side, the row full. One: drawn across it at 2:1, one of four from sm.
    const two = below(6);
    expect([two.list, two.style, two.items, two.images]).toEqual([
      ["mt-2.5", "grid", "gap-2.5", "sm:grid-cols-4", "grid-cols-2"], undefined, [["rise-in"], ["rise-in"]], [PHOTO, PHOTO],
    ]);
    const one = below(5);
    expect([one.list, one.style, one.items, one.images]).toEqual([
      ["mt-2.5", "grid", "gap-2.5", "sm:grid-cols-4", "grid-cols-2"], undefined, [["rise-in", "col-span-2", "sm:col-span-1"]],
      [["aspect-[2/1]", "bg-tint", "object-cover", "rounded-2xl", "sm:aspect-[4/3]", "w-full"]],
    ]);
  });
});
