// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A good's page in the site's detail-page look (19 Nov 2026; the owner: «the looks the site should look as a modern site
// with animations»), with the app's listing page's fields, words and order (listing_page.dart): the lit side card first
// (the offer, where the deal stands, the title, the price, «مراسلة», the heart and «مشاركة», the seller, the age line),
// then the photos, the facts in the app's order, the specs BEFORE the description as the app has them, and the note.
import { describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

const state = vi.hoisted(() => ({ found: null as unknown }));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => "api" }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/data/listingPage", () => ({ loadListingPage: async () => state.found }));
vi.mock("@/components/chat/StartChatApi", () => ({
  StartChatApi: ({ children }: { children: ReactNode }) => createElement("x-start-chat", null, children),
}));
vi.mock("next/image", () => ({
  default: ({ src, alt, sizes }: { src: string; alt: string; sizes?: string }) => createElement("img", { src, alt, "data-sizes": sizes }),
}));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<object>()),
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
  usePathname: () => "/marketplace/x",
  useSearchParams: () => new URLSearchParams(),
}));

import ListingPage from "@/app/marketplace/[slug]/page";
import { advertAgeLine } from "@/lib/models/advertAge";
import { listingShareText } from "@/lib/models/listingShare";
import { ListingGallery } from "@/components/marketplace/ListingGallery";
import { OWN_ADVERT_BANNER, OwnAdvertBanner } from "@/components/marketplace/OwnAdvertBanner";
import type { ListingDetailView } from "@/lib/models/listingDetail";

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (f: string) => readFileSync(join(ROOT, "mobile-app/lib", f), "utf8");

const view = (over: Partial<ListingDetailView> = {}): ListingDetailView => ({
  title: "أسمنت مقاوم للأملاح", category: "cement", offerType: "sale", dealStatus: "available", quantity: 50, unit: "طن",
  condition: "new", brand: "اليمامة", deliveryScope: "region", price: 22, priceUnit: "perUnit", priceText: null,
  city: "الرياض", canonicalPath: "/marketplace/asmant-riyadh-7h3k9q", description: "DESCRIPTION-SENTINEL",
  images: ["https://files.example/a.webp", "https://files.example/b.webp", "https://files.example/c.webp"],
  model: "MODEL-SENTINEL", minOrder: 5, priceNegotiable: true, vatIncluded: false, district: "النرجس", contactDigits: "",
  specs: { cementType: "مقاوم للأملاح (SRC)" }, postedAt: new Date(Date.now() - 3 * 86_400_000), views: 12, hidden: null,
  report: null, advertiserName: "مؤسسة البناء", advertiserRatings: null, advertiserImageUrl: "",
  advertKey: "0d7f9c1e-1111-4222-8333-944455556666", ...over,
});
const draw = async (v: ListingDetailView) => {
  state.found = { kind: "page", view: v };
  return renderToStaticMarkup(await ListingPage({ params: Promise.resolve({ slug: "asmant-riyadh-7h3k9q" }) }));
};
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
/** Where each of [marks] first appears in [html]; -1 when it does not. */
const at = (html: string, ...marks: string[]) => marks.map((m) => html.indexOf(m));
const ascending = (xs: number[]) => xs.every((x, k) => x >= 0 && (k === 0 || x > xs[k - 1]));

describe("the age line is the app's advertAgeLine", () => {
  it("each of its four sentences is the Dart's", () => {
    const src = dart("data/advert_age.dart");
    for (const s of ["'بانتظار المراجعة'", "'نُشر $ago'", "'بانتظار المراجعة — أُرسل $ago'", "'أُرسل $ago'"]) expect(src, s).toContain(s);
    expect(dart("ui/pages/listing_page.dart")).toContain("fallback: 'عرض في السوق',");
  });

  it("approved, pending, neither, and no date", () => {
    expect(advertAgeLine({ approved: true, pending: false, ago: "منذ 3 أيام", fallback: "عرض في السوق" })).toBe("نُشر منذ 3 أيام");
    expect(advertAgeLine({ approved: false, pending: true, ago: "منذ ساعة", fallback: "x" })).toBe("بانتظار المراجعة — أُرسل منذ ساعة");
    expect(advertAgeLine({ approved: false, pending: false, ago: "منذ ساعة", fallback: "x" })).toBe("أُرسل منذ ساعة");
    expect(advertAgeLine({ approved: true, pending: false, ago: null, fallback: "عرض في السوق" })).toBe("عرض في السوق");
    expect(advertAgeLine({ approved: false, pending: true, ago: null, fallback: "عرض في السوق" })).toBe("بانتظار المراجعة");
  });
});

describe("«مشاركة» sends the app's message", () => {
  it("line for line as `_share` writes it", () => {
    const src = dart("ui/pages/listing_page.dart");
    for (const s of ["<String>['عرض من سوق مقاولون:', '']", "'الموقع: ${listing.city}'", "' — ${listing.district}'", "'السعر: ${listing.priceLabel}'"]) {
      expect(src, s).toContain(s);
    }
    const facts = { title: "أسمنت", city: "الرياض", district: "النرجس", priceLabel: "22 ريال / طن" };
    expect(listingShareText(facts, "https://mokawlon.com/marketplace/x")).toBe(
      "عرض من سوق مقاولون:\n\nأسمنت\nالموقع: الرياض — النرجس\nالسعر: 22 ريال / طن\n\nhttps://mokawlon.com/marketplace/x",
    );
    expect(listingShareText({ ...facts, district: " " }, "u")).toContain("\nالموقع: الرياض\n");
    expect(listingShareText({ ...facts, city: null }, "u")).not.toContain("الموقع");
  });
});

describe("the page, in the site's look and the app's order", () => {
  it("the side card comes first: the offer, the title, the price with «قابل للتفاوض», «مراسلة», the heart and «مشاركة», the seller, the age", async () => {
    const html = await draw(view());
    expect(ascending(at(html, ">للبيع<", "<h1", "22 ريال / طن", "قابل للتفاوض", ">مراسلة<", "مشاركة", "المعلن: ", "نُشر منذ 3 أيام", "data-listing-gallery"))).toBe(true);
    expect(text(html)).toContain("12 مشاهدة");
    expect(html).toMatch(/class="[^"]*lg:col-start-2 lg:row-start-1[^"]*"/);
  });

  it("then the photos, the facts in the app's order, the specs before the description, and the platform's note", async () => {
    const html = await draw(view());
    const facts = ["الكمية", "أقل كمية للطلب", "الحالة", "الماركة", "الموديل", "الموقع", "التوصيل"].map((f) => `<dt class="text-xs text-ink-faint">${f}</dt>`);
    expect(ascending(at(html, "data-listing-gallery", ...facts, '<h2 class="text-h3 font-bold">المواصفات</h2>', '<h2 class="text-h3 font-bold">الوصف</h2>', ">DESCRIPTION-SENTINEL</p>", "المنصة وسيط عرض فقط"))).toBe(true);
    expect(text(html)).toContain("النرجس، الرياض");
  });

  it("where the deal stands when it is not open, as the app's headline says it", async () => {
    expect(text(await draw(view({ dealStatus: "reserved" })))).toContain("محجوز");
    expect(text(await draw(view({ dealStatus: "available" })))).not.toMatch(/محجوز|تم البيع/);
  });

  it("no offer chip for an offer nobody can name, and «السعر عند الطلب» drawn as no price", async () => {
    const html = await draw(view({ offerType: null, price: null, priceText: null, priceNegotiable: false }));
    expect(html).not.toContain("bg-deep px-3 py-1");
    expect(html).toContain('<span class="text-xl font-bold text-ink-muted">السعر عند الطلب</span>');
  });

  it("a listing awaiting review says so on its age line", async () => {
    const html = await draw(view({ hidden: { status: "pending", reviewNote: "" } }));
    expect(text(html)).toContain("بانتظار المراجعة — أُرسل منذ 3 أيام");
  });

  it("«الموقع» from the district alone when no city is known, as the app's facts join whichever is given", async () => {
    expect(dart("ui/pages/listing_page.dart")).toContain("<String>[listing.district, listing.city]");
    expect(text(await draw(view({ city: null })))).toMatch(/الموقع النرجس(?!،)/);
    expect(await draw(view({ city: null, district: null }))).not.toContain('<dt class="text-xs text-ink-faint">الموقع</dt>');
  });

  it("the footer line is the app's: the age at the start, the views with their eye at the end", async () => {
    const footer = dart("ui/pages/listing_page.dart").slice(dart("ui/pages/listing_page.dart").indexOf("Widget _footerLine()"));
    expect(footer).toMatch(/Icons\.schedule[\s\S]*const Spacer\(\)[\s\S]*Icons\.visibility_outlined[\s\S]*'\$\{listing\.views\} مشاهدة'/);
    const html = await draw(view());
    const line = html.slice(html.lastIndexOf("<p", html.indexOf("data-advert-age")), html.indexOf("</p>", html.indexOf("data-advert-views")));
    expect(line).toMatch(/^<p class="[^"]*\bjustify-between\b/);
    expect(ascending(at(line, "data-advert-age", "نُشر منذ 3 أيام", "data-advert-views"))).toBe(true);
    const views = line.slice(line.indexOf("data-advert-views"));
    expect(ascending(at(views, "<svg", "12 مشاهدة"))).toBe(true);
    expect(await draw(view({ views: 0 }))).not.toContain("data-advert-views");
  });

  it("no photos: no gallery and no words for their absence, as the app draws none", async () => {
    const html = await draw(view({ images: [] }));
    expect(html).not.toContain("data-listing-gallery");
    expect(html).not.toContain("بدون صور");
  });
});

describe("the gallery", () => {
  it("one photo at the column's width, the app's «1 / 3», and a row of small ones, each its own way there", () => {
    const html = renderToStaticMarkup(createElement(ListingGallery, { photos: ["/a.webp", "/b.webp", "/c.webp"], alt: "أسمنت" }));
    expect(html.match(/data-sizes="\(min-width: 1024px\) 58vw, 100vw"/g)).toHaveLength(1);
    expect(html.match(/data-sizes="80px"/g)).toHaveLength(3);
    expect(text(html)).toContain("1 / 3");
    expect(html).toContain('aria-label="الصورة 2 / 3"');
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
  });

  it("the row of small ones leaves room for the chosen one's ring and a hover's lift: nothing of them is clipped", () => {
    const html = renderToStaticMarkup(createElement(ListingGallery, { photos: ["/a.webp", "/b.webp"], alt: "أسمنت" }));
    const row = /<ul class="([^"]*)"/.exec(html.slice(html.indexOf("data-photo-count")))?.[1] ?? "";
    // The scroll box clips on every side; the chosen thumbnail draws ring-2 + ring-offset-2 (4px) around itself.
    expect(row.split(" ")).toEqual(expect.arrayContaining(["overflow-x-auto", "-m-1", "p-1"]));
    expect(html).toMatch(/aria-current="true" class="[^"]*\bring-2\b[^"]*\bring-offset-2\b/);
  });

  it("a single photo: no arrows, no counter, no row", () => {
    const html = renderToStaticMarkup(createElement(ListingGallery, { photos: ["/a.webp"], alt: "أسمنت" }));
    expect(html).not.toContain("الصورة التالية");
    expect(html).not.toContain("data-photo-count");
    expect(html).not.toContain('data-sizes="80px"');
  });
});

describe("«إعلانك»", () => {
  it("is the app's word, and the server draws nothing: only the owner's answer, in the browser, shows it", () => {
    expect(dart("ui/widgets/own_content_banner.dart")).toContain(`const String kOwnAdvertBanner = '${OWN_ADVERT_BANNER}';`);
    expect(renderToStaticMarkup(createElement(OwnAdvertBanner, { owned: { listingId: "0d7f9c1e-1111-4222-8333-944455556666" } }))).toBe("");
    expect(renderToStaticMarkup(createElement(OwnAdvertBanner, { owned: null }))).toBe("");
  });
});
