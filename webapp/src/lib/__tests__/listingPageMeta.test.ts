// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it, vi } from "vitest";

/**
 * The marketplace page's metadata for a hidden listing (PILL-SIBLINGS b). The page shows a listing the board does not
 * to its seller — and on Firebase to a moderator — and its title must not reach a <title> or an og: tag, which a shared
 * or cached tab carries. Nothing ran generateMetadata before this: a mutant dropping the `hidden` arm survived the whole
 * suite. The loader is stood in; what is under test is the page's decision.
 */
const state = vi.hoisted(() => ({ found: null as unknown }));
vi.mock("@/lib/data/listingPage", () => ({ loadListingPage: async () => state.found }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));

import { generateMetadata } from "@/app/marketplace/[slug]/page";
import { detailFromListing } from "@/lib/models/listingDetail";
import { listingFromJson } from "@/lib/models/listing";

const view = (over: Record<string, unknown> = {}) => detailFromListing(listingFromJson({
  title: "خلاطة خرسانة", category: "cement", offerType: "sale", offerGroup: "sale", status: "approved",
  dealStatus: "available", isActive: true, ...over,
}, "FsDocId0000000000001"));
const meta = (found: unknown) => {
  state.found = found;
  return generateMetadata({ params: Promise.resolve({ slug: "x" }) } as never);
};

describe("the marketplace page's metadata", () => {
  it("a hidden listing, for whatever reason, has no title and is never indexed", async () => {
    for (const over of [{ status: "pending" }, { dealStatus: "sold" }, { isActive: false }, { expiresAt: "2020-01-01T00:00:00.000Z" }]) {
      const v = view(over);
      expect(v.hidden, JSON.stringify(over)).not.toBeNull();
      expect(await meta({ kind: "page", view: v }), JSON.stringify(over))
        .toEqual({ title: "غير موجود", robots: { index: false, follow: false } });
    }
  });

  it("CONTROL: a listing the board shows has its own title", async () => {
    const m = await meta({ kind: "page", view: view() });
    expect(String(m.title)).toContain("خلاطة خرسانة");
  });
});
