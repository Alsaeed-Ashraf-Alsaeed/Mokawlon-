// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Every door that publishes or contacts asks for Nafath FIRST, before anything is written, and only those (the app's
// nafath_guard_test.dart D, c4013f8db; the owner, 20 Nov 2026: «no one can publish a project or a good or contacting anyone
// without nafath verficatIon»). Each door's gate is held here before the write it guards. The list is written out, never
// derived from the code: a door added or lost changes it, and whoever changes it reads the new one. What takes something
// down or turns something away is never asked: the gate's own condition says so, and is held word for word.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..", "..");
const APP = join(SRC, "..", "..", "mobile-app", "lib");
const read = (path: string) => readFileSync(join(SRC, path), "utf8");

/** [the door's file, the gate line as written, what it must come before, the app's door]. */
const DOORS: ReadonlyArray<readonly [string, string, string, string]> = [
  // Contact.
  ["components/chat/StartChatApi.tsx", "if (!(await requireNafath())) return setState(\"idle\");", "await openChat(to, projectSummary)",
    "property_page, listing_page, sponsored_ad_page, each_worker_page; the applicant's «مراسلة»"],
  ["components/chat/ChatRoomApi.tsx", "if (!(await requireNafath())) return;", "const refused = body ? rejectionReason(body) : null;", "chat_room_page _send"],
  ["components/me/myOffers/MessageCustomer.tsx", "if (!(await requireNafath())) return setPhase(\"idle\");", "await openChatByHire(",
    "my_offers_page _messageCustomer; applications_section _openCustomerChat"],
  ["components/InviteToBidApi.tsx", "onClick={async () => { if (await requireNafath()) await open(); }}", "", "each_worker_page _openInviteSheet"],
  ["components/OfferFormLive.tsx", "if (!(await requireNafath())) return;", "setOpen(true);", "applications_section _openApplySheet (new)"],
  ["components/quote/EditMyOffer.tsx", "if (!(await requireNafath())) return;", "setOpen(true);", "applications_section _openApplySheet (edit)"],
  ["components/offers/PriceTalkActions.tsx", "if (!(await requireNafath())) return;", "await file({ kind: \"accepted\"", "_acceptPrice"],
  ["components/offers/PriceTalkActions.tsx", "if (kind !== \"stages\" && !(await requireNafath())) return;", "setSheet((now) =>",
    "_declinePrice, _openCounterSheet"],
  ["components/offers/SiteVisitCard.tsx", "if (status !== \"declined\" && !(await requireNafath())) return;", ".setVisit(", "the visit, a decline never"],
  ["components/me/OffersList.tsx", "if (!(await requireNafath())) return;", "setAsking({ offer: chosen", "the hire, before its questions"],
  // Publish.
  ["components/me/RequestForm.tsx", "if (!(await requireNafath())) return;", "await copyUnsent(", "request_form_page _submit"],
  // The public funnel (QuoteRequestForm) writes no project since 0511: it signs a visitor in and draws the project form above, whose door is
  // the one «request_form_page _submit» line.
  ["components/me/MyRequestActions.tsx", "if (open && !(await requireNafath())) return;", ".setOpen(project, open)", "toggleProjectOpen, a close never"],
  ["components/me/ListingForm.tsx", "if (!(await requireNafath())) return;", "await engine.publish(sending, phone)", "listing_form_page"],
  ["components/me/MyListingActions.tsx", "if (sold && !(await requireNafath())) return;", "{ dealStatus: sold ? \"available\" : \"sold\" }",
    "my_listings_page: taken back from sold"],
  ["components/me/MyListingActions.tsx", "if (!listing.isActive && !(await requireNafath())) return;", "{ isActive: !listing.isActive }",
    "my_listings_page: switched back on"],
  ["components/properties/MyPropertyActions.tsx",
    "if ((flags.isActive === true || (flags.dealStatus !== undefined && property.dealStatus === \"closed\")) && !(await requireNafath())) return;",
    ".setFlags(property.id, flags)", "my_properties_page: switched back on, taken back from closed"],
  ["components/me/AdForm.tsx", "if (!(await requireNafath())) return;", "await engine.publish(fields, owner)", "sponsored_ad_form_page"],
  ["components/me/MyAdActions.tsx", "if (isActive && !(await requireNafath())) return;", ".setActive(ad.id, isActive)", "my_sponsored_ads_page: «تشغيل»"],
  ["components/me/MyAdActions.tsx", "if (!(await requireNafath())) return;", "engine.renew(ad.id)", "my_sponsored_ads_page _renew"],
];

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) {
      if (name !== "__tests__") files(abs, out);
    } else if (/\.tsx?$/.test(name)) out.push(abs);
  }
  return out;
}

describe("every door asks for Nafath before it writes (the app's D)", () => {
  it("each door's gate stands before the write it guards", () => {
    for (const [file, gate, before, door] of DOORS) {
      const src = read(file);
      const at = src.indexOf(gate);
      expect(at, `${file}: the gate (${door})`).toBeGreaterThan(-1);
      expect(src, `${file} imports the gate`).toContain('import { requireNafath } from "@/components/me/nafath/requireNafath";');
      if (before) expect(src.indexOf(before, at), `${file}: «${before}» after the gate (${door})`).toBeGreaterThan(at);
    }
  });

  it("these doors and no others call it: a door added is a line here", () => {
    const calls = files(SRC)
      .filter((abs) => !abs.endsWith("components/me/nafath/requireNafath.tsx"))
      .flatMap((abs) => {
        const n = [...readFileSync(abs, "utf8").matchAll(/\brequireNafath\(\)/g)].length;
        return n > 0 ? [`${relative(SRC, abs)} ×${n}`] : [];
      })
      .sort();
    const listed = [...new Set(DOORS.map(([file]) => file))]
      .map((file) => `${file} ×${DOORS.filter(([f]) => f === file).length}`)
      .sort();
    expect(calls).toEqual(listed);
  });

  it("what takes something down or happens inside a hire asks nothing: the close, a quote turned down, the steps of a hire", () => {
    for (const file of ["components/me/hireCloseSteps.ts", "components/me/CompleteProject.tsx", "components/project/ProjectOwnerActions.tsx",
      "components/requests/BoardOwnDoors.tsx", "components/AdOwnerDelete.tsx"]) {
      expect(read(file), file).not.toContain("requireNafath");
    }
    // The app's own exemptions, which the conditions above copy.
    const offers = readFileSync(join(APP, "ui/widgets/applications_section.dart"), "utf8");
    expect(offers).toContain("if (status != SiteVisitStatus.declined && (!await requireNafath(context) || !mounted)) return;");
    expect(readFileSync(join(APP, "ui/pages/my_listings_page.dart"), "utf8"))
      .toContain("if (listing.dealStatus == ListingDealStatus.sold && (!await requireNafath(context) || !mounted)) return;");
    expect(readFileSync(join(APP, "ui/pages/my_properties_page.dart"), "utf8"))
      .toContain("if (property.dealStatus == PropertyDealStatus.closed && (!await requireNafath(context) || !mounted)) return;");
    expect(readFileSync(join(APP, "ui/pages/my_sponsored_ads_page.dart"), "utf8"))
      .toContain("if (!ad.isActive && (!await requireNafath(context) || !mounted)) return;");
  });
});
