// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// منصة مقاولون — a person with no photo is drawn with their ROLE's picture on every page where the role is known (the app's
// 242a6c549; the path walk of 22 Nov 2026, item 13, the owner's «13 -fix it»): a contractor with the worker holding plans, a customer
// with the man in the white thobe, the same one on every page, so one contractor is never two photos. Where the role is unknown (a
// rater, a replier, an ad's publisher, a chat's other party) the site draws what it drew, as the app draws the icon or the letter.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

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

import { ContractorCard } from "@/components/ContractorCard";
import { contractorCardFromCore } from "@/lib/models/contractorCard";
import { CONTRACTOR_PICTURE, CUSTOMER_PICTURE, personPhoto, personPicture, roleOfKind } from "@/lib/personPicture";
import { STORE_ORIGIN, STORE_PUBLIC_PATH } from "@/lib/safe";
import type { ContractorCard as CoreCard } from "../../../../backend/core/src/contractors.ts";

const SRC = join(__dirname, "..", "..");
const WEBAPP = join(SRC, "..");
const ROOT = join(WEBAPP, "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");

/** Every non-test source file of the site, by path under src. */
function sources(dir = SRC, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) { if (name !== "__tests__") sources(full, out); }
    else if (/\.(ts|tsx)$/.test(name)) out.push(relative(SRC, full));
  }
  return out;
}

describe("one picture per role, the app's two", () => {
  it("the app names them in one place, remote_image.dart, and its two files are the welcome screen's roles", () => {
    const dart = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/home/remote_image.dart"), "utf8");
    expect(dart).toContain("const String kContractorPictureAsset = 'assets/images/const.png';");
    expect(dart).toContain("const String kCustomerPictureAsset = 'assets/images/owner1.png';");
    expect(dart).toContain("String personPictureAsset({required bool contractor}) => contractor ? kContractorPictureAsset : kCustomerPictureAsset;");
    for (const f of ["const.png", "owner1.png"]) expect(existsSync(join(ROOT, "mobile-app/assets/images", f)), f).toBe(true);
  });

  it("the site's two are WebP copies of them, small, and different from each other", () => {
    const files = [CONTRACTOR_PICTURE, CUSTOMER_PICTURE].map((p) => readFileSync(join(WEBAPP, "public", p)));
    for (const bytes of files) {
      expect(bytes.subarray(0, 4).toString("latin1")).toBe("RIFF");
      expect(bytes.subarray(8, 12).toString("latin1")).toBe("WEBP");
      // The app's originals are 227 KB and 76 KB; an avatar of 144 px at most is drawn from them.
      expect(bytes.length).toBeLessThan(60 * 1024);
    }
    expect(files[0].equals(files[1])).toBe(false);
    expect(CONTRACTOR_PICTURE).not.toBe(CUSTOMER_PICTURE);
  });

  it("personPicture picks by role; personPhoto keeps the person's own photo where the site serves it, and their role's picture otherwise", () => {
    expect([personPicture("contractor"), personPicture("customer")]).toEqual([CONTRACTOR_PICTURE, CUSTOMER_PICTURE]);
    const own = `${STORE_ORIGIN}${STORE_PUBLIC_PATH}photos/me.webp`;
    expect(personPhoto(own, "contractor")).toBe(own);
    expect(personPhoto(own, "customer")).toBe(own);
    for (const none of ["", "   ", null, undefined, "http://insecure.example/a.webp", "https://elsewhere.example/a.webp", "not a url"]) {
      expect(personPhoto(none, "contractor"), String(none)).toBe(CONTRACTOR_PICTURE);
      expect(personPhoto(none, "customer"), String(none)).toBe(CUSTOMER_PICTURE);
    }
    expect([roleOfKind("contractor"), roleOfKind("customer"), roleOfKind(""), roleOfKind(undefined), roleOfKind("moderator")])
      .toEqual(["contractor", "customer", "customer", "customer", "customer"]);
  });

  it("no page names either file: each goes through the one place that says whose it is", () => {
    const naming = sources().filter((f) => f !== "lib/personPicture.ts" && /people\/(contractor|customer)\.|const\.png|owner1\.png/.test(read(f)));
    expect(naming).toEqual([]);
    // CONTROL: the scan reads files that do draw avatars.
    expect(sources().length).toBeGreaterThan(300);
  });
});

describe("every avatar that knows its person's role draws through it", () => {
  // File, and the line that draws the person: a contractor's in the contractor's directory card and page, a profile's by its kind,
  // the account's own by its role (the app's contractor card, his page, the public profile, «حسابي»).
  const KNOWN: Array<[string, string]> = [
    ["components/ContractorCard.tsx", 'src={personPhoto(worker.imageUrl, "contractor")}'],
    ["app/contractor/[address]/page.tsx", 'src={personPhoto(worker.imageUrl, "contractor")}'],
    ["app/people/[door]/[key]/page.tsx", "src={personPhoto(url, roleOfKind(kind))}"],
    ["app/people/[door]/[key]/page.tsx", "<ProfilePhoto url={(p.imageUrl ?? \"\").trim()} name={p.name} kind={p.kind} />"],
    ["components/me/ProfileEditor.tsx", 'src={personPhoto(imageUrl, user.wasCustomer ? "customer" : "contractor")}'],
    // The idea photo's contractor (idea_photo_page.dart: RemoteAvatar(url: _photo.contractorImageUrl, …, fallbackAsset: kContractorPictureAsset)).
    ["app/ideas/[id]/page.tsx", 'src={personPhoto(photo.maker.imageUrl, "contractor")}'],
    // The customer's offers list and a project's poster: offersPicture.test.ts and publisherBlockPicture.test.ts draw them.
    ["components/me/OffersList.tsx", 'src={personPhoto(o.contractorImageUrl, "contractor")}'],
    ["components/project/ProjectSections.tsx", 'const shown = personPhoto(picture, "customer");'],
  ];
  for (const [file, line] of KNOWN) {
    it(`${file}: ${line}`, () => { expect(read(file)).toContain(line); });
  }

  it("the directory's card with no photo draws the contractor's picture, never the customer's, never the site's default", () => {
    const core: CoreCard = {
      id: "01890a5d-ac96-774b-bcce-b302099d0001", slug: "moassasat-albinaa-7h3k", name: "مؤسسة البناء", imageUrl: "", aboutMe: "", cityId: 1,
      regionId: 1, verified: true, isAvailable: true, ratingCount: 4, ratingAvg: 4.5, overall: { count: 4, avg: 4.5 }, trades: [7], portfolioCount: 3,
      responseMinutes: 42.5, joinedAt: "2025-01-02",
    };
    const names = { trades: ["سباك"], city: "الرياض" };
    const html = renderToStaticMarkup(createElement("ul", null, createElement(ContractorCard, { worker: contractorCardFromCore(core, names), index: 0 })));
    expect(html).toContain(`src="${CONTRACTOR_PICTURE}"`);
    expect(html).not.toContain(CUSTOMER_PICTURE);
    expect(html).not.toContain("/brand/default.png");
    // With a photo of their own, that photo.
    const own = `${STORE_ORIGIN}${STORE_PUBLIC_PATH}photos/me.webp`;
    const withPhoto = renderToStaticMarkup(createElement("ul", null, createElement(ContractorCard, { worker: contractorCardFromCore({ ...core, imageUrl: own }, names), index: 0 })));
    expect(withPhoto).toContain(`src="${own}"`);
    expect(withPhoto).not.toContain(CONTRACTOR_PICTURE);
  });

  it("where the role is unknown the site draws what it drew: a rater, a replier, an ad's publisher, a chat's other party, a moderator's row", () => {
    // The app left these on the person icon or the first letter (RemoteAvatar with no fallbackAsset; the chat's _PersonAvatar).
    for (const f of [
      "components/ratings/RatingTile.tsx", "components/ratings/PublisherLine.tsx", "components/chat/PersonAvatar.tsx",
      "components/chat/ChatCard.tsx", "components/chat/ChatRoomApi.tsx", "lib/models/chatCard.ts", "app/ads/[id]/page.tsx",
    ]) expect(read(f), f).not.toContain("personPicture");
    const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");
    expect(dart("ui/pages/idea_photo_page.dart")).toContain("RemoteAvatar(url: _photo.contractorImageUrl, radius: 20.r, fallbackAsset: kContractorPictureAsset),");
    expect(dart("ui/pages/property_page.dart")).not.toContain("fallbackAsset");
    expect(dart("ui/pages/listing_page.dart")).not.toContain("fallbackAsset");
    expect(dart("ui/widgets/moderation/queue_person_line.dart")).not.toContain("fallbackAsset");
    expect(dart("ui/widgets/reviews/review_widgets.dart")).not.toContain("fallbackAsset");
    const chat = dart("ui/pages/chat_room_page.dart");
    expect(chat.slice(chat.indexOf("class _PersonAvatar"))).toContain("fallbackIcon: Icons.person");
    expect(chat).not.toContain("PictureAsset");
  });
});
