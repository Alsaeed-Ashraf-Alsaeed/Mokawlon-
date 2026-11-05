// منصة مقاولون — PRE-2: no way to reach yourself — not on an advert you published (the owner's rule, 2 Nov 2026,
// decided by the server comparing both ids), and not on your own contractor profile (the owner's answer the same day).
// The read's answer and how it is asked; and every file under app/ that draws a way to reach somebody, each either a
// page that hides it from its own owner or declared not one, with why. And on a contractor's own profile, what makes
// no sense aimed at yourself (PRE-2c), as the app hides it.
//
// What this file reads of the pages is their SPELLING, so it finds which pages there are; it cannot see a link built by
// a helper, a constant or a component of its own (rev11's P-a on PRE-2). That each page draws its ways to reach its
// owner inside HiddenFromOwner is held by VALUE, on the rendered pages: ownerPagesReachByValue.test.ts.
import ts from "typescript";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { askIfMine } from "../api/ownAdvert";
import { isOwnersAnswer, ownerReadPath, type Owned } from "../models/ownAdvert";
import { filesWhere } from "./codeScan";

const ID = "01890a5d-ac96-774b-bcce-b302099e0001";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the owner-only read the page asks", () => {
  it("is the advert's own, by its id — H4a, the property's, I9 — and for a profile the visitor's own account, B1", () => {
    expect([{ listingId: ID }, { propertyId: ID }, { adId: ID }, { requestId: ID }, { accountId: ID }].map((o) => ownerReadPath(o as Owned))).toEqual([
      `/me/listings/${ID}`, `/me/properties/${ID}`, `/me/ads/${ID}`, `/me/requests/${ID}`, "/me",
    ]);
    // D10 is served, and is the customer's alone (signedIn, myRequestById).
    expect(readFileSync(join(__dirname, "..", "..", "..", "..", "backend", "api", "src", "request-routes.ts"), "utf8")).toContain("app.get('/api/v1/me/requests/:id'");
    expect(ownerReadPath({ listingId: "a/b?c" })).toBe("/me/listings/a%2Fb%3Fc");
  });

  it("says the advert is the visitor's on a 200 alone: a 404 is somebody else's, a refusal or no answer says nothing", () => {
    const advert: Owned = { listingId: ID };
    expect(isOwnersAnswer({ ok: true, status: 200, data: { id: ID } }, advert)).toBe(true);
    for (const [status, code] of [[404, "not_found"], [401, "unauthenticated"], [403, "forbidden"], [429, "rate_limited"],
      [500, "internal"], [0, "network"]] as const) {
      expect(isOwnersAnswer({ ok: false, status, error: { code } }, advert), code).toBe(false);
      expect(isOwnersAnswer({ ok: false, status, error: { code } }, { accountId: ID }), code).toBe(false);
    }
  });

  it("says a profile is the visitor's own when their account IS that one, and on nothing else", () => {
    const profile: Owned = { accountId: ID };
    expect(isOwnersAnswer({ ok: true, status: 200, data: { id: ID, name: "مقاول" } }, profile)).toBe(true);
    expect(isOwnersAnswer({ ok: true, status: 200, data: { id: "01890a5d-ac96-774b-bcce-b302099e0002" } }, profile)).toBe(false);
    expect(isOwnersAnswer({ ok: true, status: 200, data: {} }, profile)).toBe(false);
    expect(isOwnersAnswer({ ok: true, status: 200, data: null }, profile)).toBe(false);
  });

  it("is asked signed, past the browser's cache — and not at all once the browser holds no sign-in", async () => {
    const asked: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", (async (url: string, init: RequestInit) => {
      asked.push({ url, init });
      return new Response(JSON.stringify({ id: ID }), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch);
    vi.stubGlobal("document", { cookie: "mk_in=1" });
    expect(isOwnersAnswer(await askIfMine({ propertyId: ID }), { propertyId: ID })).toBe(true);
    expect(asked.map((a) => [a.url, a.init.method, a.init.cache])).toEqual([[`/api/v1/me/properties/${ID}`, "GET", "no-store"]]);

    vi.stubGlobal("document", { cookie: "" });
    const none = await askIfMine({ propertyId: ID });
    expect([none.ok, none.status, asked.length]).toEqual([false, 401, 1]);
  });

  it("is asked once by every place on a page that asks it at once, and afresh once it has answered (PRE-2c)", async () => {
    const asked: string[] = [];
    const answers: (() => void)[] = [];
    vi.stubGlobal("fetch", ((url: string) => {
      asked.push(url);
      return new Promise<Response>((done) => answers.push(() =>
        done(new Response(JSON.stringify({ id: ID }), { status: 200, headers: { "Content-Type": "application/json" } }))));
    }) as unknown as typeof fetch);
    vi.stubGlobal("document", { cookie: "mk_in=1" });
    const profile: Owned = { accountId: ID };
    const four = [askIfMine(profile), askIfMine(profile), askIfMine({ accountId: ID }), askIfMine(profile)];
    const advert = askIfMine({ listingId: ID });
    await vi.waitFor(() => expect(asked).toEqual(["/api/v1/me", `/api/v1/me/listings/${ID}`]));
    answers.forEach((answer) => answer());
    expect((await Promise.all(four)).map((r) => isOwnersAnswer(r, profile))).toEqual([true, true, true, true]);
    expect(isOwnersAnswer(await advert, { listingId: ID })).toBe(true);

    const next = askIfMine(profile);
    await vi.waitFor(() => expect(asked).toEqual(["/api/v1/me", `/api/v1/me/listings/${ID}`, "/api/v1/me"]));
    answers[2]();
    expect(isOwnersAnswer(await next, profile)).toBe(true);
  });
});

describe("every file under app/ that draws a way to reach somebody", () => {
  const SRC = join(__dirname, "..", "..");
  const parse = (path: string) =>
    ts.createSourceFile(path, readFileSync(join(SRC, path), "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const tagOf = (n: ts.Node): string | null =>
    ts.isJsxElement(n) ? n.openingElement.tagName.getText() : ts.isJsxSelfClosingElement(n) ? n.tagName.getText() : null;

  /** A way to reach somebody, in code: «مراسلة» on either build, a WhatsApp link, a call link. A comment is none. */
  function reaches(path: string): ts.Node[] {
    const found: ts.Node[] = [];
    const walk = (n: ts.Node): void => {
      const tag = tagOf(n);
      if (tag === "StartChatApi" || tag === "StartChatButton") found.push(n);
      if (ts.isJsxAttribute(n) && n.name.getText() === "href" && n.initializer && /wa\.me\/|^["'`{]*`?tel:/.test(n.initializer.getText())) {
        found.push(n);
      }
      ts.forEachChild(n, walk);
    };
    walk(parse(path));
    return found;
  }

  /**
   * The `<HiddenFromOwner>`s a node is drawn inside: the nearest one above it — or, for a node inside a component the
   * file declares and draws itself (the contractor page's `CallLinks`), the nearest above EVERY place it is drawn, each
   * followed the same way. Empty when any place it is drawn is not hidden.
   */
  function hiddenBy(n: ts.Node, seen = new Set<string>()): ts.JsxElement[] {
    for (let p: ts.Node | undefined = n.parent; p; p = p.parent) {
      if (ts.isJsxElement(p) && p.openingElement.tagName.getText() === "HiddenFromOwner") return [p];
      if (ts.isFunctionDeclaration(p) && p.name && !p.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) {
        const name = p.name.text;
        if (seen.has(name)) return [];
        const uses: ts.Node[] = [];
        const find = (m: ts.Node): void => { if (tagOf(m) === name) uses.push(m); ts.forEachChild(m, find); };
        find(n.getSourceFile());
        const hiders = uses.map((u) => hiddenBy(u, new Set([...seen, name])));
        return uses.length > 0 && hiders.every((h) => h.length > 0) ? hiders.flat() : [];
      }
    }
    return [];
  }

  // Written out, never derived: a page that comes to draw a way to reach somebody joins one list or the other, and
  // whoever adds it says which. A page hidden from its owner names what it is asked by.
  const OWNED: Record<string, "listingId" | "propertyId" | "adId" | "accountId"> = {
    "app/ads/[id]/page.tsx": "adId",
    "app/contractor/[address]/page.tsx": "accountId",
    "app/marketplace/[slug]/page.tsx": "listingId",
    "app/properties/[id]/page.tsx": "propertyId",
  };
  const NOBODYS: Record<string, string> = {
    "app/complaints/page.tsx": "the platform's support number",
    "app/complaints/track/page.tsx": "the platform's support number",
    "app/support/page.tsx": "the platform's support number",
  };

  const files = filesWhere(SRC, (abs) => /\.tsx$/.test(abs) && abs.includes(`${join(SRC, "app")}/`))
    .filter((p) => reaches(p).length > 0);

  it("is a page hidden from its owner or declared nobody's", () => {
    expect(files).toEqual([...Object.keys(OWNED), ...Object.keys(NOBODYS)].sort());
  });

  // What makes no sense aimed at yourself, on your own profile (PRE-2c): the app hides each there already. Each is
  // refused with 409 `self` behind it.
  const SELF_AIMED = ["InviteToBid", "SaveToggle", "ReportOrBlock"];
  it("app/contractor/[address]/page.tsx: its invitation to bid, its save and its report-or-block are each drawn inside HiddenFromOwner, asked by the accountId", () => {
    const page = "app/contractor/[address]/page.tsx";
    const found: ts.Node[] = [];
    const walk = (n: ts.Node): void => { if (SELF_AIMED.includes(tagOf(n) ?? "")) found.push(n); ts.forEachChild(n, walk); };
    walk(parse(page));
    expect(found.map((n) => tagOf(n)).sort()).toEqual([...SELF_AIMED].sort());
    for (const n of found) {
      const hiders = hiddenBy(n);
      expect(hiders.length, `${tagOf(n)} is hidden from its owner`).toBeGreaterThan(0);
      for (const hider of hiders) {
        const owned = hider.openingElement.attributes.properties.find((a) => ts.isJsxAttribute(a) && a.name.getText() === "owned");
        expect(owned?.getText() ?? "", "asked by the profile's account").toMatch(/\{\s*accountId:/);
      }
    }
  });

  for (const [path, kind] of Object.entries(OWNED)) {
    it(`${path}: each of its ways to reach its owner is drawn inside HiddenFromOwner, asked by the ${kind}`, () => {
      const found = reaches(path);
      expect(found.length, "it draws some").toBeGreaterThan(0);
      for (const n of found) {
        const hiders = hiddenBy(n);
        expect(hiders.length, `${n.getText().slice(0, 60)} is hidden from its owner`).toBeGreaterThan(0);
        for (const hider of hiders) {
          const owned = hider.openingElement.attributes.properties.find((a) => ts.isJsxAttribute(a) && a.name.getText() === "owned");
          expect(owned?.getText() ?? "", "asked by its own id").toMatch(new RegExp(`\\{\\s*${kind}:`));
        }
      }
    });
  }
});
