// منصة مقاولون — a LIVE advert's public page tells its owner which state it is in (sponsored_ad_page.dart's `_ownerNote`,
// in `_ownerStatusLine`'s words): the page is one cached page for every visitor, so the line is drawn in the browser, on
// the owner-only read's 200 (`askIfMine`, as HiddenFromOwner asks it), in «مراسلة»'s place; a guest is asked nothing, a
// stranger's 404 draws nothing, and the server reads nothing more for it. The words are read from the Dart.
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const hooks = vi.hoisted(() => ({
  marked: false,
  line: null as string | null,
  effects: [] as (() => unknown)[],
  asked: [] as unknown[],
  answer: null as unknown,
}));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useSyncExternalStore: () => hooks.marked,
  useState: (initial: unknown) => [hooks.line ?? initial, (v: string | null) => { hooks.line = v; }],
  useEffect: (effect: () => unknown) => { hooks.effects.push(effect); },
}));
vi.mock("@/lib/api/ownAdvert", () => ({
  askIfMine: (owned: unknown) => {
    hooks.asked.push(owned);
    return Promise.resolve(hooks.answer);
  },
}));

import { AdOwnerLineBox, LiveAdOwnerLine } from "@/components/AdOwnerLine";
import { ownerLineOfRead } from "@/lib/models/adDetail";

const ROOT = join(__dirname, "..", "..", "..", "..");
const APP_PAGE = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/sponsored_ad_page.dart"), "utf8");
const STATUS_LINE = APP_PAGE.slice(APP_PAGE.indexOf("String _ownerStatusLine() {"));
/** The app's line for a run that never ends, and its days-left line with `$days` in it. */
const ALWAYS = STATUS_LINE.match(/days == null\s*\?\s*'([^']+)'/)?.[1] ?? "<none in the Dart>";
const DAYS = STATUS_LINE.match(/:\s*'([^']*\$days[^']*)';/)?.[1] ?? "<none in the Dart>";
const PAUSED = STATUS_LINE.match(/if \(!ad\.isActive\) \{\s*return '([^']+)';/)?.[1] ?? "<none in the Dart>";
const PAGE = readFileSync(join(__dirname, "..", "..", "app/ads/[id]/page.tsx"), "utf8");
const PART = readFileSync(join(__dirname, "..", "..", "components/AdOwnerLine.tsx"), "utf8");

const AD_ID = "01890a5d-ac96-774b-bcce-b302099e0001";
/** The owner-only read's 200 for a live advert (core's MyAd, as GET /me/ads/:id sends it), the standing fields with it. */
const LIVE = { id: AD_ID, status: "approved", reviewNote: "", isActive: true, expiresAt: null, views: 4, title: "خصم على العزل" };
const mine = (over: Record<string, unknown> = {}) => ({ ok: true, status: 200, data: { ...LIVE, ...over } });
const THEIRS = { ok: false, status: 404, error: { code: "not_found" } };

// The tab the helpers listen on: visible, with no sign-in cookie read through it here (the mark is stood in above).
(globalThis as { document?: unknown }).document = {
  visibilityState: "visible", cookie: "", addEventListener: () => {}, removeEventListener: () => {},
};
const settle = () => new Promise((r) => setTimeout(r, 0));
function fresh(marked: boolean, answer: unknown) {
  Object.assign(hooks, { marked, answer, line: null, effects: [], asked: [] });
}
async function drawn(): Promise<string> {
  renderToStaticMarkup(createElement(LiveAdOwnerLine, { adId: AD_ID }));
  for (const effect of hooks.effects.splice(0)) effect();
  await settle();
  return renderToStaticMarkup(createElement(LiveAdOwnerLine, { adId: AD_ID }));
}

describe("the line from the owner's read, in the app's words", () => {
  it("the Dart's lines are found", () => {
    for (const w of [ALWAYS, DAYS, PAUSED]) expect(w).not.toMatch(/^</);
  });

  it("a live advert with no end, with days left, paused: `_ownerStatusLine`'s words", () => {
    const now = Date.parse("2026-11-19T10:00:00.000Z");
    expect(ownerLineOfRead(mine() as never, now)).toBe(ALWAYS);
    expect(ownerLineOfRead(mine({ expiresAt: "2026-11-22T09:00:00.000Z" }) as never, now)).toBe(DAYS.replace("$days", "3"));
    expect(ownerLineOfRead(mine({ isActive: false }) as never, now)).toBe(PAUSED);
  });

  it("anything but the owner's 200 with an advert's standing in it is no line", () => {
    expect(ownerLineOfRead(THEIRS as never)).toBeNull();
    expect(ownerLineOfRead({ ok: true, status: 202, data: LIVE } as never)).toBeNull();
    expect(ownerLineOfRead({ ok: true, status: 200, data: null } as never)).toBeNull();
    expect(ownerLineOfRead({ ok: true, status: 200, data: {} } as never)).toBeNull();
    expect(ownerLineOfRead({ ok: true, status: 200, data: { status: "approved" } } as never)).toBeNull();
  });
});

describe("drawn in the browser, to the owner alone", () => {
  it("the cached page carries nothing: on the server the mark is never held, so nothing is drawn and nothing asked", () => {
    fresh(false, mine());
    expect(renderToStaticMarkup(createElement(LiveAdOwnerLine, { adId: AD_ID }))).toBe("");
    expect(hooks.effects).toHaveLength(0);
  });

  it("a guest: asked nothing, shown nothing", async () => {
    fresh(false, mine());
    expect(await drawn()).toBe("");
    expect(hooks.asked).toEqual([]);
  });

  it("its owner: the advert's own read is asked by its id, and its 200 draws the line in its box, rising in", async () => {
    fresh(true, mine());
    const html = await drawn();
    expect(hooks.asked).toEqual([{ adId: AD_ID }]);
    expect(html).toContain("data-owner-line");
    expect(html).toContain(ALWAYS);
    expect(html).toMatch(/class="[^"]*rise-in mt-8/);
  });

  it("anybody else: the 404 draws nothing", async () => {
    fresh(true, THEIRS);
    expect(await drawn()).toBe("");
    expect(hooks.asked).toEqual([{ adId: AD_ID }]);
  });

  it("the box: the line after its info mark", () => {
    const html = renderToStaticMarkup(createElement(AdOwnerLineBox, { line: ALWAYS, className: "mb-5" }));
    expect(html).toMatch(/^<p data-owner-line="" class="[^"]* mb-5"><svg aria-hidden="true"[\s\S]*<\/svg><span class="min-w-0">/);
    expect(html).toContain(ALWAYS);
  });
});

describe("the page", () => {
  it("mounts the live line on a public advert of the new backend, right after «مراسلة» which its owner never sees", () => {
    const guard = PAGE.indexOf(`{signInFrom(process.env) === "api" && ad.advertKey && (\n              <>`);
    const chat = PAGE.indexOf("<HiddenFromOwner owned={{ adId: ad.advertKey }}>", guard);
    const close = PAGE.indexOf("</HiddenFromOwner>", chat);
    const line = PAGE.indexOf("<LiveAdOwnerLine adId={ad.advertKey} />");
    expect(guard).toBeGreaterThan(-1);
    expect(chat).toBeGreaterThan(guard);
    expect(PAGE.slice(chat, close)).toContain("<StartChatApi");
    expect(line).toBeGreaterThan(close);
    expect(PAGE.slice(close, line)).toBe("</HiddenFromOwner>\n                ");
  });

  it("asks nothing on the server: the part reads no data and no visitor, only the browser's owner-only read", () => {
    expect(PART).toMatch(/^"use client";$/m);
    for (const server of ["@/lib/data", "asVisitor", "@/lib/auth/account", "backend/core"]) expect(PART, server).not.toContain(server);
    expect(PART).toContain(`askAndReadOnReturn({ adId }, (r) => ownerLineOfRead(r), setLine)`);
  });
});
