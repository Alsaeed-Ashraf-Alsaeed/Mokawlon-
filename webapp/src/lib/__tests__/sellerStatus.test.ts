// منصة مقاولون — how a seller's own listing is labelled on «عروضي في السوق», and the notice under one whose run is over.
//
// The site drew the listing's review status alone: an approved listing read «منشور» whether it was sold, paused or
// past its run, where the app's ListingStatusPill reads «تم البيع», «متوقف مؤقتاً» and «منتهي الصلاحية». The
// expectations are written out, not computed, so a change to a label, to the order, or to how the run's end is read
// turns them red. Both end shapes are here: the Firebase build's Riyadh stamp and the new backend's ISO instant.
//
// The run is read BEFORE the pause (rev11, PILL-SIBLINGS): the worker's sweep switches an ended listing off, so a
// pause-first label said «متوقف مؤقتاً» of every ended listing one interval after its run ended, and offered
// «استئناف», which the next sweep undid. The sweep's own row is here, read from the fixture worker.db.test.ts holds
// the sweep to.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/components/nav/AppLink", async () => {
  const react = await import("react");
  return {
    AppLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) =>
      react.createElement("a", { href, className }, children),
  };
});

import { listingFromJson, sellerStatusOf, type SellerStatus } from "@/lib/models/listing";
import { MyListingActions } from "@/components/me/MyListingActions";
import type { MyListingRow } from "@/components/me/myListingEngine";

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");

// 31 October 2026, 12:00 in Riyadh: the Firebase stamp «2026-10-31 12:00:00.000000» and the instant
// «2026-10-31T09:00:00.000Z» are both exactly now.
const NOW = Date.UTC(2026, 9, 31, 9, 0, 0);

interface Case {
  what: string;
  status: string;
  dealStatus: string;
  isActive: boolean;
  expiresAt: string;
  want: SellerStatus;
}

const SWEPT = (JSON.parse(repo("backend/api/test/fixtures/swept-rows.json")) as {
  listing: { status: string; dealStatus: string; isActive: boolean };
}).listing;

const LIVE: SellerStatus = { label: "منشور", tone: "live", runEnded: false, runOver: false };
const ENDED: SellerStatus = { label: "منتهي الصلاحية", tone: "other", runEnded: true, runOver: true };
const SOLD: SellerStatus = { label: "تم البيع", tone: "other", runEnded: false, runOver: false };
// Sold past its run: the sale's label and no notice, as before, and no switch either (rev22's F1 on PILL-SIBLINGS).
const SOLD_OVER: SellerStatus = { label: "تم البيع", tone: "other", runEnded: false, runOver: true };
const PAUSED: SellerStatus = { label: "متوقف مؤقتاً", tone: "other", runEnded: false, runOver: false };
const PENDING: SellerStatus = { label: "قيد المراجعة", tone: "other", runEnded: false, runOver: false };
const REJECTED: SellerStatus = { label: "مرفوض", tone: "rejected", runEnded: false, runOver: false };

const CASES: Case[] = [
  { what: "no end at all", status: "approved", dealStatus: "available", isActive: true, expiresAt: "", want: LIVE },
  { what: "a Firebase end still ahead", status: "approved", dealStatus: "available", isActive: true, expiresAt: "2026-11-30 12:00:00.000000", want: LIVE },
  { what: "an ISO end still ahead", status: "approved", dealStatus: "available", isActive: true, expiresAt: "2026-11-30T09:00:00.000Z", want: LIVE },
  { what: "a Firebase end passed", status: "approved", dealStatus: "available", isActive: true, expiresAt: "2020-01-01 00:00:00.000000", want: ENDED },
  { what: "an ISO end passed", status: "approved", dealStatus: "available", isActive: true, expiresAt: "2020-01-01T00:00:00.000Z", want: ENDED },
  { what: "a Firebase end at this instant", status: "approved", dealStatus: "available", isActive: true, expiresAt: "2026-10-31 12:00:00.000000", want: ENDED },
  { what: "an ISO end at this instant", status: "approved", dealStatus: "available", isActive: true, expiresAt: "2026-10-31T09:00:00.000Z", want: ENDED },
  { what: "an ISO end a millisecond ahead", status: "approved", dealStatus: "available", isActive: true, expiresAt: "2026-10-31T09:00:00.001Z", want: LIVE },
  { what: "an end nobody can read (errs open)", status: "approved", dealStatus: "available", isActive: true, expiresAt: "not a date", want: LIVE },
  { what: "reserved, its run ahead", status: "approved", dealStatus: "reserved", isActive: true, expiresAt: "2026-11-30T09:00:00.000Z", want: LIVE },
  { what: "reserved, its run over", status: "approved", dealStatus: "reserved", isActive: true, expiresAt: "2020-01-01T00:00:00.000Z", want: ENDED },
  { what: "sold, its run ahead", status: "approved", dealStatus: "sold", isActive: true, expiresAt: "2026-11-30T09:00:00.000Z", want: SOLD },
  { what: "sold, its run over", status: "approved", dealStatus: "sold", isActive: true, expiresAt: "2020-01-01 00:00:00.000000", want: SOLD_OVER },
  { what: "sold and paused, its run over", status: "approved", dealStatus: "sold", isActive: false, expiresAt: "2020-01-01T00:00:00.000Z", want: SOLD_OVER },
  { what: "paused, its run ahead", status: "approved", dealStatus: "available", isActive: false, expiresAt: "2026-11-30T09:00:00.000Z", want: PAUSED },
  { what: "paused, its run over", status: "approved", dealStatus: "available", isActive: false, expiresAt: "2020-01-01T00:00:00.000Z", want: ENDED },
  { what: "the row the worker's sweep leaves (swept-rows.json)", ...SWEPT, expiresAt: "2026-10-31T08:55:00.000Z", want: ENDED },
  { what: "paused, a Firebase end passed", status: "approved", dealStatus: "available", isActive: false, expiresAt: "2020-01-01 00:00:00.000000", want: ENDED },
  { what: "reserved and paused, its run over", status: "approved", dealStatus: "reserved", isActive: false, expiresAt: "2020-01-01T00:00:00.000Z", want: ENDED },
  { what: "paused, an end nobody can read (errs open)", status: "approved", dealStatus: "available", isActive: false, expiresAt: "not a date", want: PAUSED },
  { what: "sold and paused", status: "approved", dealStatus: "sold", isActive: false, expiresAt: "", want: SOLD },
  { what: "in review, its old run over", status: "pending", dealStatus: "available", isActive: true, expiresAt: "2020-01-01T00:00:00.000Z", want: PENDING },
  { what: "in review", status: "pending", dealStatus: "available", isActive: true, expiresAt: "2026-11-30 12:00:00.000000", want: PENDING },
  { what: "refused, its run over", status: "rejected", dealStatus: "available", isActive: true, expiresAt: "2020-01-01 00:00:00.000000", want: REJECTED },
];

const listingOf = (c: Case) =>
  listingFromJson({ title: "خلاطة خرسانة", status: c.status, dealStatus: c.dealStatus, isActive: c.isActive, expiresAt: c.expiresAt }, "l-1");

// The owner's answer, 1 Nov 2026: no day count — the moderator picks 14, 30, 90 or 180 days at the approval.
const NOTICE = "انتهت مدة عرض هذا الإعلان فتوقف ظهوره في السوق — عدّله وأعد إرساله ليُعرض من جديد.";
const TONE_CLASS = { live: "bg-accent/10 text-accent", rejected: "bg-red-50 text-red-700", other: "bg-tint text-ink-muted" };

describe("the seller's label, in the app's order", () => {
  for (const c of CASES) {
    it(`${c.what}: «${c.want.label}»`, () => {
      expect(sellerStatusOf(listingOf(c), NOW)).toEqual(c.want);
    });
  }

  it("takes its clock from the caller, and the page's own by default", () => {
    const ended = listingOf(CASES[3]);
    expect(sellerStatusOf(ended, Date.UTC(2019, 0, 1))).toEqual(LIVE);
    expect(sellerStatusOf(ended)).toEqual(ENDED);
  });
});

describe("the controls as they render", () => {
  const render = (c: Case) => {
    const l = listingOf(c);
    const row: MyListingRow = {
      id: l.id, status: l.status, isActive: l.isActive, dealStatus: l.dealStatus, reviewNote: "", sellerStatus: c.want,
    };
    return renderToStaticMarkup(createElement(MyListingActions, { listing: row }));
  };

  for (const c of CASES) {
    it(`${c.what}: the label it is handed, in its tone, the notice only for an unsold run that is over, and no pause over any`, () => {
      const html = render(c);
      const badge = /<span class="rounded-full px-2\.5 py-1 text-xs ([^"]*)">([^<]*)<\/span>/.exec(html);
      expect(badge?.[2]).toBe(c.want.label);
      expect(badge?.[1]).toBe(TONE_CLASS[c.want.tone]);
      expect(html.includes(NOTICE), html).toBe(c.want.runEnded);
      // «إعادة التشغيل» cannot bring an ended run back (the API refuses it, `run_ended`): neither switch is offered over
      // one, sold or not (rev22's F1).
      const toggle = html.includes(">إعادة التشغيل<") || html.includes(">إيقاف مؤقت<");
      expect(toggle, html).toBe(!c.want.runOver);
      expect(html.includes(c.isActive ? ">إيقاف مؤقت<" : ">إعادة التشغيل<"), html).toBe(!c.want.runOver);
    });
  }
});

describe("the page hands the controls the server's answer", () => {
  it("rowOf asks sellerStatusOf of the listing it read, on both builds' reads", () => {
    const page = read("app/me/goods/page.tsx");
    expect(page).toContain("sellerStatus: sellerStatusOf(l),");
    expect(page).toContain("<MyListingActions listing={rowOf(l)} />");
    // The new backend's read carries the run's end into the model, as an empty string when there is none.
    expect(page).toContain('expiresAt: m.expiresAt ?? ""');
  });
});

describe("drift against the app: the gap the phone lane closes", () => {
  // The site reads the run before the pause and its notice carries no day count (rev11's F1 and the owner's answer on
  // F4, 1 Nov 2026). The app's ListingStatusPill read the pause first, and my_listings_page asked `isActive` and said
  // «ليعمل 90 يوماً أخرى»; these three arms were `it.fails` while it did, and the phone lane's PILL-SIBLINGS commit,
  // which brought the app to the site's reading, turned them into `it` — so the two cannot drift apart again unseen.
  const card = repo("mobile-app/lib/ui/widgets/marketplace/listing_card.dart");
  const pill = /class ListingStatusPill[\s\S]*?\n\}/.exec(card)?.[0] ?? "";

  it("the app's pill reads the review, then the sale, before anything else, as the site does", () => {
    const at = ["listing.status == ListingStatus.rejected", "listing.status == ListingStatus.pending",
      "listing.dealStatus == ListingDealStatus.sold"].map((s) => pill.indexOf(s));
    expect(at.every((i) => i >= 0), JSON.stringify(at)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("the app's pill names an ended run before the pause («منتهي الصلاحية» above «متوقف مؤقتاً»)", () => {
    const ended = pill.indexOf("label = 'منتهي الصلاحية';"), paused = pill.indexOf("label = 'متوقف مؤقتاً';");
    const sold = pill.indexOf("listing.dealStatus == ListingDealStatus.sold");
    expect([sold >= 0, ended > sold, paused > ended]).toEqual([true, true, true]);
  });

  it("the app's PropertyStatusPill names a lapsed licence or an ended run before the pause, as ownerStatusOf does", () => {
    const prop = repo("mobile-app/lib/ui/widgets/properties/property_card.dart");
    const p = /class PropertyStatusPill[\s\S]*?\n\}/.exec(prop)?.[0] ?? "";
    const closed = p.indexOf("property.dealStatus == PropertyDealStatus.closed");
    const ended = p.indexOf("label = 'منتهي الصلاحية';"), paused = p.indexOf("label = 'متوقف مؤقتًا';");
    expect([closed >= 0, ended > closed, paused > ended]).toEqual([true, true, true]);
  });

  it("the app's notice under the card: the site's sentence, and a condition that does not ask isActive", () => {
    const page = repo("mobile-app/lib/ui/pages/my_listings_page.dart");
    // Dart's adjacent literals joined, as the sentence reads on screen.
    const joined = page.replace(/'\s*\n\s*'/g, "");
    expect(joined).toContain(`'${NOTICE}'`);
    const at = page.indexOf("انتهت مدة عرض هذا الإعلان");
    const cond = page.slice(page.lastIndexOf("if (", at), at);
    expect(cond).not.toContain("isActive");
  });

  it("the site's notice is the app's sentence, which carried a day count, with the count dropped and nothing else", () => {
    const page = repo("mobile-app/lib/ui/pages/my_listings_page.dart");
    expect(page).toContain("'انتهت مدة عرض هذا الإعلان فتوقف ظهوره في السوق — عدّله '");
    expect(NOTICE.startsWith("انتهت مدة عرض هذا الإعلان فتوقف ظهوره في السوق — عدّله وأعد إرساله")).toBe(true);
  });
});
