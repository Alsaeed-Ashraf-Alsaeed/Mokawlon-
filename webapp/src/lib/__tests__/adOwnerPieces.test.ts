// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What an advert's page shows its owner, as sponsored_ad_page.dart shows it, on both of the site's ways onto it: their own
// page of an advert off the board, drawn by the server from the one read that drew the page (`ownAdDetail`), and a live
// advert's cached page, where every owner piece is drawn in the browser on the one owner-only read they all share.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OwnAdBanner } from "@/components/AdOwnerLine";

const ROOT = join(__dirname, "..", "..", "..", "..");
const SRC = join(__dirname, "..", "..");
const APP_PAGE = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/sponsored_ad_page.dart"), "utf8");
const BANNER_DART = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/own_content_banner.dart"), "utf8");
const PAGE = readFileSync(join(SRC, "app/ads/[id]/page.tsx"), "utf8");
const B_BANNER = readFileSync(join(SRC, "components/marketplace/OwnAdvertBanner.tsx"), "utf8");

describe("«إعلانك» on the owner's own page", () => {
  it("is the app's banner: first on the page, to its publisher by the row or by the server's word", () => {
    expect(APP_PAGE).toContain("if (_isMine || _mineOnServer) const OwnContentBanner.advert(),");
    const body = APP_PAGE.slice(APP_PAGE.indexOf("body: ListView("));
    expect(body.indexOf("const OwnContentBanner.advert()")).toBeLessThan(body.indexOf("_disclosure()"));
  });

  it("the server draws it from the page's own read, under the breadcrumbs, beside the live page's asked one", () => {
    const crumbs = PAGE.indexOf("<Breadcrumbs");
    const live = PAGE.indexOf(`<OwnAdvertBanner owned={{ adId: ad.advertKey }} className="mt-6" />`);
    const own = PAGE.indexOf(`{ad.ownerLine && <OwnAdBanner className="mt-6" />}`);
    const grid = PAGE.indexOf(`<div className="mt-7 grid`);
    expect(crumbs).toBeGreaterThan(-1);
    expect(live).toBeGreaterThan(crumbs);
    expect(own).toBeGreaterThan(live);
    expect(grid).toBeGreaterThan(own);
  });

  it("in the app's words and the live banner's box, asking nothing", () => {
    const words = BANNER_DART.match(/const String kOwnAdvertBanner = '([^']+)';/)?.[1];
    expect(words).toBe("إعلانك");
    const html = renderToStaticMarkup(createElement(OwnAdBanner, { className: "mt-6" }));
    expect(html).toMatch(/^<p data-own-advert="true" class="[^"]* mt-6"><svg aria-hidden="true"[\s\S]*<\/svg>إعلانك<\/p>$/);
    // Box for box: the class list B's asked banner draws, with only the caller's class after it.
    const theirs = /data-own-advert\s+className=\{`([^`$]+)\$\{className\}`\}/.exec(B_BANNER)?.[1];
    expect(theirs, "OwnAdvertBanner's box").toBeDefined();
    expect(html).toContain(`class="${theirs}mt-6"`);
  });
});
