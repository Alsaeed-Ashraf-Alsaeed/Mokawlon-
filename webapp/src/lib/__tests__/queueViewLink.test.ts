// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// «عرض» LEADS ONLY WHERE THE PUBLIC PAGE CAN OPEN (round 17, the Opus review of batch A2, SHOULD-A2-1; the lead's choice (a)). The
// moderators' history rows offered «عرض» on every approved row. The site's page for a property or a good is read through the live views
// (`properties_live`, `listings_live`, 0207), which hold an advert that is approved, with its deal still open, not paused or hidden by its
// owner, not past its end, and (a property) with a licence that has not lapsed; a done deal is in neither, so the link led to the site's
// 404, on every row of «المكتملة» and on a done deal under «الكل». The app opens the advert from the queue's own row; a moderator's view of
// any advert by id is a later batch. The takedown stays on every approved row.
//
// What the row can say is held, one test per state, and the rule is held to the migration it copies and to core's own SQL. What the row
// cannot say (paused, hidden, expired: core's queue row does not carry them) is held by a tripwire, so that the day core sends them this
// file says so.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { QueueHistory } from "@/components/admin/QueueHistory";
import { hasPublicPage, historyRow, isPublished, type QueueKind } from "@/lib/models/queueHistory";

// The hide is a client component with its own reads; this draws rows, and says where it would be.
vi.mock("@/components/ModeratorTakedown", async () => {
  const { createElement: h } = await import("react");
  return { ModeratorTakedown: function Takedown() { return h("i", { "data-takedown": "" }); } };
});

const ROOT = join(__dirname, "..", "..", "..", "..");
const ID = "01890a5d-ac96-774b-bcce-b302099e0001";
const row = (kind: QueueKind, over: Record<string, unknown> = {}) =>
  historyRow(kind, { id: ID, status: "approved", reviewNote: "", title: "x", details: "x", dealStatus: "available", licenceLapsed: false, ...over });
const PAGE = { property: `/properties/${ID}`, listing: `/marketplace/${ID}`, ad: `/ads/${ID}`, request: `/requests/${ID}` } as const;

describe("a property: the page opens for an approved advert, with its deal open and its licence in force", () => {
  it.each([["available"], ["reserved"]])("an approved property whose deal is %s, licence in force: «عرض» and the takedown", (dealStatus) => {
    expect(row("property", { dealStatus })).toMatchObject({ href: PAGE.property, hide: true });
  });
  it("a «مطلوب» has no licence to lapse: core says `licenceLapsed: false` for it, and it links", () => {
    expect(row("property", { offerGroup: "wanted", licenceLapsed: false })).toMatchObject({ href: PAGE.property, hide: true });
  });
  it("a done deal («تم البيع / التأجير», under «المكتملة» and «الكل»): the takedown, and no link to a page that is not there", () => {
    expect(row("property", { dealStatus: "closed" })).toMatchObject({ href: null, hide: true, badge: "تم البيع / التأجير" });
  });
  it("a lapsed licence: out of the live view, so no link; the takedown stays", () => {
    expect(row("property", { licenceLapsed: true })).toMatchObject({ href: null, hide: true });
  });
  it("a deal word the views do not list (a state added later) hides, as the views' own list does", () => {
    expect(row("property", { dealStatus: "on_hold" })).toMatchObject({ href: null, hide: true });
  });
  it("a row that does not say its deal, or its licence, has no link: a missing fact hides", () => {
    expect(row("property", { dealStatus: undefined })).toMatchObject({ href: null, hide: true });
    expect(row("property", { licenceLapsed: undefined })).toMatchObject({ href: null, hide: true });
  });
  it("a waiting or a refused property has no page, and no takedown", () => {
    for (const status of ["pending", "rejected"]) expect(row("property", { status }), status).toMatchObject({ href: null, hide: false });
  });
});

describe("a good: the page opens for an approved good with its deal open", () => {
  it.each([["available"], ["reserved"]])("an approved good whose deal is %s: «عرض» and the takedown", (dealStatus) => {
    expect(row("listing", { dealStatus })).toMatchObject({ href: PAGE.listing, hide: true });
  });
  it("a sold good: the takedown, no link", () => {
    expect(row("listing", { dealStatus: "sold" })).toMatchObject({ href: null, hide: true, badge: "تم البيع" });
  });
  it("a good has no licence: `licenceLapsed` is not its rule", () => {
    expect(row("listing", { licenceLapsed: true })).toMatchObject({ href: PAGE.listing });
    expect(row("listing", { licenceLapsed: undefined })).toMatchObject({ href: PAGE.listing });
  });
  it("an unknown deal word, or none, hides; a waiting or refused good has no page", () => {
    expect(row("listing", { dealStatus: "on_hold" })).toMatchObject({ href: null, hide: true });
    expect(row("listing", { dealStatus: undefined })).toMatchObject({ href: null, hide: true });
    for (const status of ["pending", "rejected"]) expect(row("listing", { status }), status).toMatchObject({ href: null, hide: false });
  });
  it("each queue's own done word is its badge's, and only the list of open deals opens the page: the other queue's word is no open deal, so it hides, and says nothing of a deal", () => {
    expect(row("listing", { dealStatus: "closed" })).toMatchObject({ href: null, badge: "منشور" });
    expect(row("property", { dealStatus: "sold" })).toMatchObject({ href: null, badge: "منشور" });
  });
});

describe("the sponsored adverts and the projects keep what they had", () => {
  it("an approved ad and an open project link; nothing else does; whatever deal fields the row carries are not their rule", () => {
    expect(row("ad")).toMatchObject({ href: PAGE.ad, hide: true });
    expect(row("ad", { dealStatus: "closed", licenceLapsed: true })).toMatchObject({ href: PAGE.ad, hide: true });
    expect(row("ad", { dealStatus: undefined, licenceLapsed: undefined })).toMatchObject({ href: PAGE.ad });
    expect(row("ad", { status: "pending" })).toMatchObject({ href: null, hide: false });
    expect(row("request", { status: "open", dealStatus: undefined })).toMatchObject({ href: PAGE.request, hide: true });
    expect(row("request", { status: "closed" })).toMatchObject({ href: null, hide: false });
    expect(row("request", { status: "approved" })).toMatchObject({ href: null, hide: false });
  });
  it("a link implies a hide, never the reverse: `hasPublicPage` is a part of `isPublished`", () => {
    for (const kind of ["property", "listing", "ad", "request"] as const) {
      for (const status of ["pending", "approved", "rejected", "open", "closed"]) {
        for (const dealStatus of ["available", "reserved", "closed", "sold", undefined]) {
          for (const licenceLapsed of [true, false, undefined]) {
            if (hasPublicPage(kind, { status, dealStatus, licenceLapsed })) expect(isPublished(kind, status), `${kind} ${status} ${dealStatus} ${licenceLapsed}`).toBe(true);
          }
        }
      }
    }
  });
});

describe("drawn: «عرض» is a link only where the page can open", () => {
  const draw = (rows: ReturnType<typeof row>[], kind: "property" | "listing" = "property") =>
    renderToStaticMarkup(createElement(QueueHistory, { kind, tab: "all", rows, next: null, paged: false }));
  it("a live row draws the link and the takedown; a done deal and a lapsed licence draw the takedown alone", () => {
    const live = draw([row("property")]);
    expect(live).toContain(`href="${PAGE.property}"`);
    expect(live).toContain(">عرض</a>");
    expect(live).toContain("data-takedown");
    for (const over of [{ dealStatus: "closed" }, { licenceLapsed: true }]) {
      const html = draw([row("property", over)]);
      expect(html, JSON.stringify(over)).not.toContain(">عرض</a>");
      expect(html, JSON.stringify(over)).not.toContain("href=");
      expect(html, JSON.stringify(over)).toContain("data-takedown");
    }
  });
  it("one row of three is live: one link", () => {
    const html = draw([row("listing"), row("listing", { id: "b", dealStatus: "sold" }), row("listing", { id: "c", status: "rejected", reviewNote: "x" })], "listing");
    expect(html.match(/>عرض<\/a>/g)).toHaveLength(1);
    expect(html.match(/data-takedown/g)).toHaveLength(2);
  });
});

describe("THE RULE, held to what it copies", () => {
  const migrations = readdirSync(join(ROOT, "backend/db/migrations")).filter((f) => f.endsWith(".sql")).sort();
  const squash = (s: string) => s.replace(/\s+/g, " ");
  /** The migration that last (re)defined a view, and its WHERE clause, whitespace squeezed. */
  function lastDefinition(view: string): { file: string; where: string } {
    const pattern = new RegExp(`(?:CREATE OR REPLACE VIEW|CREATE VIEW) ${view}\\b`);
    const files = migrations.filter((f) => pattern.test(readFileSync(join(ROOT, "backend/db/migrations", f), "utf8")));
    const file = files[files.length - 1];
    const text = readFileSync(join(ROOT, "backend/db/migrations", file), "utf8");
    const from = text.search(pattern);
    const rest = text.slice(from);
    const end = rest.indexOf(";");
    const whole = rest.slice(0, end);
    return { file, where: squash(whole.slice(whole.indexOf("WHERE") + 5)) };
  }

  it("the views' last definition is 0207's, and holds exactly the conditions the site copies, with the ones it cannot copy named", () => {
    const properties = lastDefinition("properties_live");
    const listings = lastDefinition("listings_live");
    // If a later migration redefines a view, this fails: read it, and move the site's rule with it.
    expect([properties.file, listings.file]).toEqual(["0207_board_views_deal_status_in.sql", "0207_board_views_deal_status_in.sql"]);
    // Held by the site (the row carries them): approved, the open deals, the licence.
    expect(properties.where).toContain("p.status = 'approved'");
    expect(properties.where).toContain("p.deal_status IN ('available', 'reserved')");
    expect(properties.where).toContain("(p.offer_group = 'wanted' OR (p.ad_license_expiry IS NOT NULL AND p.ad_license_expiry > (now() AT TIME ZONE 'Asia/Riyadh')::date))");
    expect(listings.where).toContain("l.status = 'approved'");
    expect(listings.where).toContain("l.deal_status IN ('available', 'reserved')");
    // NOT held (core's row does not carry them): paused, hidden by the owner, past its end.
    for (const w of [properties.where, listings.where]) {
      expect(w).toContain(".is_active");
      expect(w).toContain(".owner_visible");
      expect(w).toContain(".expires_at IS NULL OR");
    }
  });

  it("the licence word core sends is that rule's negation, in core's own SQL", () => {
    const core = readFileSync(join(ROOT, "backend/core/src/property-write.ts"), "utf8");
    expect(squash(core)).toContain("const LICENCE_LAPSED_SQL = `(p.offer_group <> 'wanted' AND (p.ad_license_expiry IS NULL OR p.ad_license_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date))`;");
    expect(core).toContain("${LICENCE_LAPSED_SQL} AS licence_lapsed, ${LICENCE_CHECKS_SQL},\n            coalesce((SELECT array_agg(i.url ORDER BY i.ordinal)\n                        FROM property_images i WHERE i.property_id = p.id), '{}') AS photos\n       FROM properties p JOIN accounts a ON a.id = p.owner_id`;");
    expect(core).toContain("licenceLapsed: boolean;");
  });

  it("TRIPWIRE: the queue's row carries neither `is_active`, `owner_visible` nor `expires_at` (so a paused, hidden or expired advert keeps its link)", () => {
    for (const [file, name, end] of [
      ["backend/core/src/property-write.ts", "const PROPERTY_QUEUE_SELECT = `", "FROM properties p JOIN accounts a ON a.id = p.owner_id`;"],
      ["backend/core/src/listing-write.ts", "const LISTING_QUEUE_SELECT = `", "FROM listings l JOIN accounts a ON a.id = l.owner_id`;"],
    ] as const) {
      const text = readFileSync(join(ROOT, file), "utf8");
      const select = text.slice(text.indexOf(name), text.indexOf(end, text.indexOf(name)));
      expect(select.length, file).toBeGreaterThan(300);
      // When core sends them, hold them in `hasPublicPage` and say so in the rule above: this fails to say it is time.
      for (const column of [".is_active", ".owner_visible", ".expires_at"]) expect(select, `${file} ${column}`).not.toContain(column);
    }
  });
});
