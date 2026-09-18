// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Where an inbox row points.
//
// This was inline in the component and untested, which is how the `request` arm
// came to pass a composed `{customerPhone}/{date}` where a bare date was
// expected — a dead link on every request notification, with the customer's
// phone in the href.
//
// THREE OF THE SIX HREFS CARRY A PHONE and the rule is about the ADDRESS, not
// about composedness: `worker` keeps one because `/contractor/{phone}` IS the
// canonical, sitemapped URL; `good` keeps one because the legacy slug the ETL
// stored is `{ownerPhone}__{date}`; `request` must not, because its slug is the
// date alone. Both directions are asserted below — a test that only forbade
// phones would invite someone to strip `worker`'s and break every legacy link.
import { describe, it, expect } from "vitest";
import { notificationHref } from "@/lib/models/notification";
import { requestSlugFor, parseRequestSlug } from "@/lib/models/askedService";


/** Phone-SHAPED and deliberately not dialable: the X's are not digits. */
const PHONE = "+9665XXXXXXXX";
const DATE = "2024-03-11 09:42:17.123456";

const row = (targetType: string, targetId: string) => ({ targetType, targetId });

describe("a request notification links to the request", () => {
  it("SENDS THE DATE, WHICH IS WHAT THE SLUG IS", () => {
    const to = notificationHref(row("request", `${PHONE}/${DATE}`));
    expect(to).toBe(`/requests/${requestSlugFor(DATE)}`);
    // And the round trip the page actually performs returns the date, which is
    // the assertion that says the link resolves rather than merely differs.
    const slug = to!.slice("/requests/".length);
    expect(parseRequestSlug(slug)).toBe(DATE);
  });

  it("DOES NOT PUT THE CUSTOMER'S PHONE IN THE HREF", () => {
    // `firestore.rules` records this as a design property: the request slug is
    // the date, never the phone, so no URL carries one.
    const to = notificationHref(row("request", `${PHONE}/${DATE}`))!;
    expect(to).not.toContain("XXXX");
    expect(to).not.toContain(encodeURIComponent(PHONE));
  });

  it("and the old form linked to nothing, which is why this exists", () => {
    // The pre-fix behaviour, written out so the failure is legible: the whole
    // composite as a slug, which `parseRequestSlug` returns verbatim and no
    // request's date ever equals.
    const broken = decodeURIComponent(encodeURIComponent(`${PHONE}/${DATE}`));
    expect(parseRequestSlug(encodeURIComponent(broken))).not.toBe(DATE);
  });

  it("an id with no owner half links nowhere rather than guessing", () => {
    expect(notificationHref(row("request", DATE))).toBeNull();
    expect(notificationHref(row("request", "/"))).toBeNull();
    expect(notificationHref(row("request", `${PHONE}/`))).toBeNull();
  });
});

describe("a good notification keeps the phone, because its slug is built from it", () => {
  it("composes the legacy {owner}__{date} slug", () => {
    expect(notificationHref(row("good", `${PHONE}/${DATE}`)))
      .toBe(`/marketplace/${encodeURIComponent(`${PHONE}__${DATE}`)}`);
  });

  it("THE PHONE IS THERE ON PURPOSE, unlike request's", () => {
    // The legacy slug the ETL stored IS `{ownerPhone}__{date}`, so a link to a
    // pre-rebuild good cannot be built without it. Asserted so the contrast with
    // `request` is a decision on the record rather than an inconsistency.
    expect(notificationHref(row("good", `${PHONE}/${DATE}`))).toContain("XXXX");
  });

  it("the two composed types split identically", () => {
    // One helper, because the same shape handled correctly once and wrongly the
    // other time is what this file is about.
    for (const bad of ["", "/", `${PHONE}/`, "/x", "nosep"]) {
      expect(notificationHref(row("good", bad))).toBeNull();
      expect(notificationHref(row("request", bad))).toBeNull();
    }
  });
});

describe("a worker link keeps the phone, because the phone IS the address", () => {
  it("KEEPS IT, and this direction is pinned too", () => {
    // The mirror of the `request` guard, and it exists because the danger is
    // symmetric. On the Firestore path `/contractor/{phone}` is the canonical URL — the
    // view's `canonicalPath` in `detailFromUser`, which the page sets as its canonical,
    // and what `sitemap.ts` submits. On Postgres the same address 308s to the name slug
    // (8c), so a legacy worker link still lands. A reader who
    // takes "no URL carries a phone" as a general rule and helpfully strips it
    // here would break every legacy worker link and contradict the sitemap.
    // (`mokawlon-2f`, who checked the route before reporting the href as a leak.)
    const to = notificationHref(row("worker", PHONE))!;
    expect(to).toBe(`/contractor/${encodeURIComponent(PHONE)}`);
    expect(to).toContain("XXXX");
  });
});

describe("the uncomposed types pass their id through whole", () => {
  it.each([
    ["worker", "/contractor/"],
    ["property", "/properties/"],
    ["listing", "/marketplace/"],
  ])("%s -> %s", (type, prefix) => {
    expect(notificationHref(row(type, "abc123"))).toBe(`${prefix}abc123`);
  });

  it("a sponsoredAd is unlinked, because the site has no page for one", () => {
    expect(notificationHref(row("sponsoredAd", "abc123"))).toBeNull();
  });

  it("an unknown type and a missing id are unlinked", () => {
    expect(notificationHref(row("chat", "a_b"))).toBeNull();
    expect(notificationHref(row("worker", ""))).toBeNull();
  });
});
