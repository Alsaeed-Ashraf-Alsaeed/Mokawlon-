// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// منصة مقاولون — the customer's offers list draws a contractor with no photo as a CONTRACTOR (the app's 242a6c549, the path walk's
// item 13: the offers card drew owner1.png, the customer's man in the white thobe, for every contractor, which read as an older
// photo of the same man). Never a customer's picture for a contractor; his own photo when he has one.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));
vi.mock("@/lib/auth/builtSignIn", () => ({ builtSignIn: "api" }));
vi.mock("next/image", async () => {
  const react = await import("react");
  return { default: ({ src, alt }: { src: string; alt: string }) => react.createElement("img", { src, alt }) };
});
import { OffersList } from "@/components/me/OffersList";
import { applicationFromJson, type Application } from "@/lib/models/application";
import { CONTRACTOR_PICTURE, CUSTOMER_PICTURE } from "@/lib/personPicture";
import { STORE_ORIGIN, STORE_PUBLIC_PATH } from "@/lib/safe";

const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a77";
const at = new Date(Date.now() - 3_600_000).toISOString().replace("T", " ").replace("Z", "000");
// Declared numbers (backend/etl/fixtures/known-numbers.txt), written whole.
const PHONES = ["+966590008001", "+966590008002", "+966590008003"];
const offer = (n: number, extra: Partial<Application> = {}): Application => ({
  ...applicationFromJson({ contractorPhone: PHONES[n], contractorName: `مقاول ${n}`, message: `عرض ${n}`, date: at, status: "pending", price: 15000 + n }),
  apiId: `01a16810-0000-7e4f-8a9b-0c1d2e3f4a0${n}`,
  contractorId: `01a1aaaa-c0c0-7000-8000-00000000000${n}`,
  ...extra,
});
const draw = (offers: Application[]) => renderToStaticMarkup(createElement(OffersList, {
  offers, customerPhone: "+966590008020", serviceDate: P, requestIsOpen: true, projectStatus: "open",
}));
const photos = (html: string) => [...html.matchAll(/<article[\s\S]*?<img src="([^"]*)"/g)].map((m) => m[1]);

describe("the customer's offers list", () => {
  it("two contractors with no photo draw the contractor's picture twice and the customer's never", () => {
    const html = draw([offer(0), offer(1)]);
    expect(photos(html)).toEqual([CONTRACTOR_PICTURE, CONTRACTOR_PICTURE]);
    expect(html).not.toContain(CUSTOMER_PICTURE);
    expect(html).not.toContain("/brand/default.png");
  });

  it("a contractor with a photo of his own draws it, beside one with none", () => {
    const own = `${STORE_ORIGIN}${STORE_PUBLIC_PATH}photos/sabaka.webp`;
    expect(photos(draw([offer(0, { contractorImageUrl: own }), offer(1)]))).toEqual([own, CONTRACTOR_PICTURE]);
  });

  it("the app's offers card draws the contractor's picture as the fallback", () => {
    const dart = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/widgets/applications_section.dart"), "utf8");
    expect(dart).toContain("url: application.contractorImageUrl,\n                      radius: 22.r,\n                      backgroundColor: MyStyles.c1,\n                      // The contractor's picture, as on his own «حسابي» and his page: it drew the customer's (item 13, 22 Nov).\n                      fallbackAsset: kContractorPictureAsset,");
  });
});
