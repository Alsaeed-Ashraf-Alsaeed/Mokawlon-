// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import * as events from "@/lib/notifications/events";
import type { NotificationEvent } from "@/lib/notifications/events";

/**
 * The catalogue's two drift risks, both of which have already bitten this repo
 * once:
 *
 * 1. **Copy that disagrees with the app.** The same event phrased two ways
 *    depending on which front end the actor happened to use. `events.ts` is a
 *    hand port of `notification_events.dart` and nothing propagates on its own.
 *
 * 2. **A type or target the database refuses.** `firestore.rules` allowlists
 *    both `type` and `targetType`. `listingUpdate` sat in the app's enum and
 *    missing from the rules for weeks, which meant the marketplace doorbell was
 *    refused by the database and swallowed by a catch — a notification the code
 *    composed and nobody ever received.
 *
 * Both are checked against the real files rather than a copy of their contents.
 */

const dart = readFileSync(
  join(
    process.cwd(),
    "../mobile-app/lib/data/notifications/notification_events.dart",
  ),
  "utf8",
);

const dartModel = readFileSync(
  join(process.cwd(), "../mobile-app/lib/data/models/notification_model.dart"),
  "utf8",
);

const rules = readFileSync(join(process.cwd(), "../firestore.rules"), "utf8");

/** Sentinels, so a body can be split back into its literal halves. */
const NAME = "%NAME%";
const TITLE = "%TITLE%";
const PHONE = "+966500000001";
const OTHER = "+966500000002";
const DATE = "2026-01-01 10:00:00.000";
const ID = "abc123";

/** Every event this site can raise, built once. */
const built: Record<string, NotificationEvent> = {
  reviewReplied: events.reviewReplied({
    contractorName: NAME,
    contractorPhone: PHONE,
    reply: TITLE,
  }),
  contractorContacted: events.contractorContacted({
    customerName: NAME,
    customerPhone: OTHER,
    workerPhone: PHONE,
  }),
  goodInterest: events.goodInterest({
    interestedName: NAME,
    interestedPhone: OTHER,
    goodName: TITLE,
    ownerPhone: PHONE,
    goodDate: DATE,
  }),
  applicationFiledPriced: events.applicationFiled({
    contractorName: NAME,
    contractorPhone: PHONE,
    customerPhone: OTHER,
    serviceDate: DATE,
    price: 420000,
  }),
  applicationFiledUnpriced: events.applicationFiled({
    contractorName: NAME,
    contractorPhone: PHONE,
    customerPhone: OTHER,
    serviceDate: DATE,
  }),
  applicationApproved: events.applicationApproved({
    customerName: NAME,
    customerPhone: OTHER,
    serviceDate: DATE,
  }),
  applicationRejected: events.applicationRejected({
    customerName: NAME,
    customerPhone: OTHER,
    serviceDate: DATE,
  }),
  offerWithdrawn: events.offerWithdrawn({
    contractorName: NAME,
    contractorPhone: PHONE,
    customerPhone: OTHER,
    serviceDate: DATE,
  }),
  counterOfferProposed: events.counterOfferProposed({
    byName: NAME,
    byPhone: PHONE,
    customerPhone: OTHER,
    serviceDate: DATE,
    price: 1000,
  }),
  counterOfferSettledYes: events.counterOfferSettled({
    accepted: true,
    byName: NAME,
    byPhone: PHONE,
    customerPhone: OTHER,
    serviceDate: DATE,
  }),
  counterOfferSettledNo: events.counterOfferSettled({
    accepted: false,
    byName: NAME,
    byPhone: PHONE,
    customerPhone: OTHER,
    serviceDate: DATE,
  }),
  requestEdited: events.requestEdited({
    customerName: NAME,
    customerPhone: OTHER,
    serviceDate: DATE,
  }),
  planProposedFirst: events.planProposed({
    isFirstDraft: true,
    customerPhone: OTHER,
    serviceDate: DATE,
  }),
  planProposedAgain: events.planProposed({
    isFirstDraft: false,
    customerPhone: OTHER,
    serviceDate: DATE,
  }),
  planAccepted: events.planAccepted({
    contractorName: NAME,
    contractorPhone: PHONE,
    customerPhone: OTHER,
    serviceDate: DATE,
  }),
  stageSubmitted: events.stageSubmitted({
    stageTitle: TITLE,
    contractorPhone: PHONE,
    customerPhone: OTHER,
    serviceDate: DATE,
  }),
  stageApproved: events.stageApproved({
    stageTitle: TITLE,
    customerPhone: OTHER,
    serviceDate: DATE,
  }),
  stagePaid: events.stagePaid({
    stageTitle: TITLE,
    customerPhone: OTHER,
    serviceDate: DATE,
  }),
  sponsoredAdSubmitted: events.sponsoredAdSubmitted({
    adId: ID,
    title: TITLE,
    publisherName: NAME,
    publisherPhone: PHONE,
  }),
  sponsoredAdApproved: events.sponsoredAdApproved({ adId: ID, title: TITLE }),
  sponsoredAdRejectedBare: events.sponsoredAdRejected({ adId: ID, title: TITLE }),
  sponsoredAdRejectedNoted: events.sponsoredAdRejected({
    adId: ID,
    title: TITLE,
    reason: NAME,
  }),
  propertySubmitted: events.propertySubmitted({
    propertyId: ID,
    title: TITLE,
    ownerName: NAME,
    ownerPhone: PHONE,
  }),
  listingSubmitted: events.listingSubmitted({
    listingId: ID,
    title: TITLE,
    ownerName: NAME,
    ownerPhone: PHONE,
  }),
  welcomeCustomer: events.welcome({ name: NAME, isCustomer: true }),
  welcomeContractor: events.welcome({ name: NAME, isCustomer: false }),
};

/**
 * One factory's source, as written in the Dart.
 *
 * Compared per factory rather than against the whole file: a body that was
 * reworded in the app but left alone here has to fail, and a match found in
 * some *other* event's copy would hide exactly that.
 */
function dartSource(factory: string): string {
  const start = dart.indexOf(`static NotificationEvent ${factory}(`);
  if (start < 0) return "";
  const next = dart.indexOf("static NotificationEvent ", start + 1);
  return dart.slice(start, next < 0 ? dart.length : next);
}

/**
 * The words a piece of copy is made of.
 *
 * Interpolations, digits and punctuation are dropped from both sides — the
 * Dart writes `${_name(customerName)}` where this writes the value — leaving
 * the literal Arabic, which is the thing that must not drift. Words shorter
 * than three characters (a preposition, a stray letter) carry no signal.
 */
function words(text: string): string[] {
  return text
    .replace(/\$\{[^}]*\}/g, " ")
    .replace(/[%A-Za-z0-9_,."'«»:؟?!()\[\]{}\/\\-]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

/** Produced by the shared `riyals` helper rather than by any factory's own
 *  literal, so it is absent from the Dart source the factory is compared
 *  against. The formatting itself has its own case below. */
const HELPER_WORDS = new Set(["ريال"]);

describe("the wire values the database will actually accept", () => {
  const allowedTypes = new Set(
    (rules.match(/request\.resource\.data\.type in \[([\s\S]*?)\]/) ?? [
      "",
      "",
    ])[1]
      .split(",")
      .map((s) => s.trim().replace(/^'|'$/g, ""))
      .filter(Boolean),
  );

  const allowedTargets = new Set(
    (rules.match(/isOneOfOrNull\('targetType',\s*\[([\s\S]*?)\]\)/) ?? [
      "",
      "",
    ])[1]
      .split(",")
      .map((s) => s.trim().replace(/^'|'$/g, ""))
      .filter(Boolean),
  );

  it("reads both allowlists out of firestore.rules", () => {
    // A regex that silently matched nothing would make every case below pass.
    expect(allowedTypes.size).toBeGreaterThan(5);
    expect(allowedTargets.size).toBeGreaterThan(3);
  });

  for (const [key, event] of Object.entries(built)) {
    it(`${key} carries a type and target the rules admit`, () => {
      expect(allowedTypes.has(event.type), `type ${event.type}`).toBe(true);
      if (event.targetType) {
        expect(
          allowedTargets.has(event.targetType),
          `targetType ${event.targetType}`,
        ).toBe(true);
      }
    });
  }
});

describe("the rules' own size limits", () => {
  for (const [key, event] of Object.entries(built)) {
    it(`${key} fits isString('title', 200) and isString('body', 1000)`, () => {
      expect(event.title.length).toBeGreaterThan(0);
      expect(event.title.length).toBeLessThanOrEqual(200);
      expect(event.body.length).toBeLessThanOrEqual(1000);
    });
  }
});

describe("copy parity with mobile-app/lib/data/notifications/notification_events.dart", () => {
  // Several factories have two branches (priced / unpriced, accepted /
  // declined), and both are built above; they share one Dart source.
  const factoryOf = (key: string) =>
    key
      .replace(/(Priced|Unpriced|Yes|No|First|Again|Bare|Noted)$/, "")
      .replace(/(Customer|Contractor)$/, (m, w) =>
        key.startsWith("welcome") ? "" : w,
      );

  for (const [key, event] of Object.entries(built)) {
    it(`${key} says the same thing as the app`, () => {
      const source = dartSource(factoryOf(key));
      expect(source, `no factory named ${factoryOf(key)} in the Dart`).not.toBe(
        "",
      );

      const theirs = new Set(words(source));
      for (const word of words(`${event.title} ${event.body}`)) {
        if (HELPER_WORDS.has(word)) continue;
        expect(theirs.has(word), `«${word}» is not in the app's ${factoryOf(key)}`)
          .toBe(true);
      }
    });
  }

  it("formats riyals the way the app does, with a thousands separator", () => {
    expect(built.applicationFiledPriced.body).toContain("420,000 ريال");
  });

  it("falls back to the app's «أحد المستخدمين» for a nameless actor", () => {
    const anonymous = events.applicationApproved({
      customerName: "   ",
      customerPhone: OTHER,
      serviceDate: DATE,
    });
    expect(anonymous.body).toContain("أحد المستخدمين");
    expect(dart).toContain("أحد المستخدمين");
  });
});

describe("deep links", () => {
  it("composes a request target as the app's NotificationTarget.compose does", () => {
    expect(events.composeTarget(OTHER, DATE)).toBe(`${OTHER}/${DATE}`);
    expect(built.applicationApproved.targetId).toBe(`${OTHER}/${DATE}`);
    // Defined in the model rather than the catalogue, on both sides.
    expect(dartModel).toContain(
      "static String compose(String ownerPhone, String date) =>",
    );
  });

  it("leaves a top-level collection's id bare", () => {
    // `sponsoredAd`, `property` and `listing` are top-level, so the id alone is
    // the whole path — composing them would resolve to nothing.
    expect(built.sponsoredAdApproved.targetId).toBe(ID);
    expect(built.propertySubmitted.targetId).toBe(ID);
    expect(built.listingSubmitted.targetId).toBe(ID);
  });

  it("signs an actor-driven event and leaves a verdict unsigned", () => {
    // `firestore.rules` pins `actorPhone` to the session, so an event that
    // names one may only be written by that account. A moderator's verdict
    // names nobody and is admitted under `isModerator()` instead.
    expect(built.applicationFiledPriced.actorPhone).toBe(PHONE);
    expect(built.sponsoredAdApproved.actorPhone).toBeUndefined();
    expect(built.sponsoredAdRejectedBare.actorPhone).toBeUndefined();
    // The welcome notice is the one event a user gets about their own action;
    // unsigned, so `isOwner` is what admits it.
    expect(built.welcomeCustomer.actorPhone).toBeUndefined();
  });
});
