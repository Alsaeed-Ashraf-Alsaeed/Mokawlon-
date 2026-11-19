// منصة مقاولون — «N مشاهدة» under each row of «إعلاناتي» and «بضائعي» is one component (ViewsChip), in the app's words
// (my_sponsored_ads_page.dart's `_statusLine`, sponsored_ad_page.dart's `_facts`: `'${ad.views} مشاهدة'`), drawn only
// once somebody has opened the advert (the app's `views > 0`), the figure as the app writes it.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { VIEWS_WORD, ViewsChip, viewsLabel } from "@/components/me/ViewsChip";

const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");
const draw = (views: number) => renderToStaticMarkup(createElement(ViewsChip, { views }));

describe("the views chip", () => {
  it("says the app's words: «إعلاناتي»'s line and the owner's chip on the advert's page", () => {
    expect(repo("mobile-app/lib/ui/pages/my_sponsored_ads_page.dart")).toContain(`'\${ad.views} ${VIEWS_WORD}',`);
    expect(repo("mobile-app/lib/ui/pages/sponsored_ad_page.dart")).toContain(`AppChip(label: '\${ad.views} ${VIEWS_WORD}'`);
    expect(viewsLabel(4)).toBe(`4 ${VIEWS_WORD}`);
  });

  it("is drawn only once somebody has opened it, with the figure as the app writes it", () => {
    expect(draw(0)).toBe("");
    expect(draw(-1)).toBe("");
    expect(draw(Number.NaN)).toBe("");
    expect(draw(1)).toMatch(/^<span data-views="" class="[^"]*tabular-nums"><svg aria-hidden="true"[\s\S]*<\/svg>1 /);
    expect(draw(1)).toContain(`>1 ${VIEWS_WORD}</span>`);
    // Plain digits, no grouping: the app's `${ad.views}`.
    expect(draw(1200)).toContain(`>1200 ${VIEWS_WORD}</span>`);
  });

  it("«إعلاناتي» and «بضائعي» each draw it once under the row, and neither draws its own any more", () => {
    for (const [path, row] of [["webapp/src/app/me/ads/page.tsx", "a"], ["webapp/src/app/me/goods/page.tsx", "l"]] as const) {
      const page = repo(path);
      expect(page.match(/<ViewsChip /g), path).toHaveLength(1);
      expect(page, path).toContain(`<ViewsChip views={${row}.views} />`);
      expect(page, path).not.toContain(VIEWS_WORD);
      expect(page, path).not.toContain(".views > 0");
    }
  });
});
