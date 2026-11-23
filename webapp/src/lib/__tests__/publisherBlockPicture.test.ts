// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// منصة مقاولون — a project's poster with no photo is drawn with the CUSTOMER's picture (the app's 242a6c549, full_asked_service_page.dart:
// fallbackAsset: kCustomerPictureAsset): the man in the white thobe, not the first letter of the name the block used to draw; their own
// photo when they have one; never a contractor's picture for the one who posted a project.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/image", async () => {
  const react = await import("react");
  return { default: ({ src, alt }: { src: string; alt: string }) => react.createElement("img", { src, alt }) };
});
import { PublisherBlock } from "@/components/project/ProjectSections";
import { CONTRACTOR_PICTURE, CUSTOMER_PICTURE } from "@/lib/personPicture";
import { STORE_ORIGIN, STORE_PUBLIC_PATH } from "@/lib/safe";

const draw = (picture: string | null) => renderToStaticMarkup(createElement(PublisherBlock, {
  heading: "سعد", picture, offers: "٣ عروض", views: 12, start: null, posted: null, href: null,
}));

describe("the project's poster block", () => {
  it("no photo, or an empty one, or one the site does not serve: the customer's picture, not a letter", () => {
    for (const none of [null, "", "http://insecure.example/a.webp", "https://elsewhere.example/a.webp"]) {
      const html = draw(none);
      expect(html, String(none)).toContain(`<img src="${CUSTOMER_PICTURE}"`);
      expect(html, String(none)).not.toContain(CONTRACTOR_PICTURE);
      expect(html, String(none)).not.toContain("font-extrabold text-accent\">س<");
    }
  });

  it("their own photo, when they have one", () => {
    const own = `${STORE_ORIGIN}${STORE_PUBLIC_PATH}photos/saad.webp`;
    const html = draw(own);
    expect(html).toContain(`<img src="${own}"`);
    expect(html).not.toContain(CUSTOMER_PICTURE);
  });

  it("the app's project page draws the poster with the customer's picture as the fallback", () => {
    const dart = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/full_asked_service_page.dart"), "utf8");
    expect(dart).toContain("url: projectPosterPicture(s, usersCubit.currentUserModel),\n                      radius: 22.r,\n                      backgroundColor: AppTheme.tint,\n                      fallbackAsset: kCustomerPictureAsset,");
  });
});
