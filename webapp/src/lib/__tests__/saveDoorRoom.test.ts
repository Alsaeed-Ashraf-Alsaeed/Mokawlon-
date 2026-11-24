// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE ROOM A SAVE DOOR HOLDS IN THE SERVER'S HTML (the Opus review of batch G, L3; the lead's call). Before G a guest's server HTML had no door, and it
// still has none (it is drawn once the browser says who is looking); but now that a guest SEES the heart, its arrival on hydration moved what is
// beside it: «مشاركة» halved its width in the row it shares with the heart on the property, listing and contractor pages, and the project page's
// save panel (`empty:hidden` on the server) appeared after the page was drawn. The gate (`SaveToggle`) now puts `SaveDoorRoom` in the server's HTML:
// an inert, invisible box of the door's own size, hidden from assistive technology; the door that takes its place is drawn right after it and
// `globals.css` takes the room away at that moment. Held here: the room's markup, the server's HTML of each door, that room and door are the same
// size, the CSS rule (unlayered, so it beats `.btn`), the doors' marker, and the pages' rows the room is reserved in.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = join(__dirname, "..", "..");
const site = (p: string) => readFileSync(join(SRC, p), "utf8");
const ID = "01890a5d-ac96-774b-bcce-b302099e0001";

vi.mock("next/dynamic", () => ({ default: () => function Lazy() { return null; } }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** The tokens of a class attribute of the first element that has one. */
const classesOf = (html: string) => (/class="([^"]*)"/.exec(html)?.[1] ?? "").split(/\s+/);

describe("the room itself", () => {
  it("is inert, invisible and hidden from assistive technology, takes the door's place by size, and is not empty", async () => {
    const { SaveDoorRoom } = await import("@/components/save/SaveDoorRoom");
    const room = renderToStaticMarkup(createElement(SaveDoorRoom, {}));
    expect(room).toContain('data-save-room=""');
    expect(room).toContain('aria-hidden="true"');
    expect(room).toContain('inert=""');
    const tokens = classesOf(room);
    for (const t of ["btn", "invisible", "flex-1", "border", "text-sm"]) expect(tokens, t).toContain(t);
    // Not a button, not a link, nothing a reader or a keyboard can reach; and a child, so the project's `empty:hidden` box is not empty.
    expect(room).not.toMatch(/<(button|a|input)\b|tabindex|role=/i);
    expect(room).toMatch(/^<span[^>]*><span class="size-4"><\/span>حفظ<\/span>$/);
    const compact = renderToStaticMarkup(createElement(SaveDoorRoom, { compact: true }));
    expect(classesOf(compact)).toEqual(expect.arrayContaining(["invisible", "size-9"]));
    expect(compact).toContain('inert=""');
  });

  it("is the same size as the door it makes way for: the page's toggle and the page's heart carry every class the room does that sizes it", async () => {
    const { SaveDoorRoom } = await import("@/components/save/SaveDoorRoom");
    const { SaveToggleButton } = await import("@/components/SaveToggleButton");
    const { HeartButton } = await import("@/components/contractors/ContractorHeart");
    const sizing = ["btn", "flex-1", "border", "text-sm"];
    const roomTokens = classesOf(renderToStaticMarkup(createElement(SaveDoorRoom, {})));
    const toggle = classesOf(renderToStaticMarkup(createElement(SaveToggleButton, { kind: "savedProperties", saved: false, onPress: () => {} })));
    const heart = classesOf(renderToStaticMarkup(createElement(HeartButton, { saved: false, look: "page", onPress: () => {} })));
    for (const t of sizing) {
      expect(roomTokens, `room ${t}`).toContain(t);
      expect(toggle, `toggle ${t}`).toContain(t);
      expect(heart, `heart ${t}`).toContain(t);
    }
  });

  it("each door marks itself `data-save-door`, the marker the room makes way for", async () => {
    const { SaveToggleButton } = await import("@/components/SaveToggleButton");
    const { HeartButton } = await import("@/components/contractors/ContractorHeart");
    expect(renderToStaticMarkup(createElement(SaveToggleButton, { kind: "savedGoods", saved: false, onPress: () => {} }))).toContain('<button type="button" data-save-door=""');
    expect(renderToStaticMarkup(createElement(HeartButton, { saved: false, look: "page", onPress: () => {} }))).toContain('data-save-door=""');
  });
});

describe("the server's HTML of the gate", () => {
  async function server(kind: string, itemId = ID) {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "api");
    vi.resetModules();
    const { SaveToggle } = await import("@/components/SaveToggle");
    return renderToString(createElement(SaveToggle, { kind: kind as never, itemId }));
  }

  it("holds the room, and no door, for each of the four kinds in a build for the new backend", async () => {
    for (const kind of ["savedProperties", "savedGoods", "savedRequests", "saved"]) {
      const html = await server(kind);
      expect(html, kind).toContain('data-save-room=""');
      expect(html, kind).not.toMatch(/<button|aria-label=|aria-pressed|data-save-door/);
    }
  });

  it("holds nothing for an item with no id, and nothing in a Firebase build (its door is a signed-in visitor's alone, as it was)", async () => {
    expect(await server("savedProperties", "")).toBe("");
    expect(await server("saved", "")).toBe("");
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "");
    vi.resetModules();
    const { SaveToggle } = await import("@/components/SaveToggle");
    expect(renderToString(createElement(SaveToggle, { kind: "savedProperties", itemId: ID }))).toBe("");
  });

  it("the project page's box is not empty on the server, so it is not `empty:hidden` and its panel is not hidden", async () => {
    const html = renderToStaticMarkup(createElement("div", { className: "mt-3 flex gap-2.5 first:mt-0 empty:hidden" }, createElement("span", null, await server("savedRequests"))));
    expect(html).toContain("data-save-room");
    // The box the page draws it in, and the panel's own rule, are as the pages have them (the page row below pins them).
    const page = site("app/requests/[slug]/page.tsx");
    expect(page).toContain('<div className="mt-3 flex gap-2.5 first:mt-0 empty:hidden">');
    expect(page).toContain("[&:not(:has(>:not(:empty)))]:hidden");
  });
});

describe("the CSS: the room goes when the door is beside it, and it must beat `.btn`", () => {
  const css = site("app/globals.css");
  const rule = "[data-save-room]:has(~ [data-save-door]) {\n  display: none;\n}";

  it("is one rule, and it is not inside a layer (an unlayered rule beats `.btn`'s layered `display`)", () => {
    expect(css).toContain(rule);
    expect(css.split(rule)).toHaveLength(2);
    // Brace depth at the rule: 0 means at the top level, in no `@layer`.
    const before = css.slice(0, css.indexOf(rule)).replace(/\/\*[\s\S]*?\*\//g, "");
    const depth = [...before].reduce((d, c) => d + (c === "{" ? 1 : c === "}" ? -1 : 0), 0);
    expect(depth).toBe(0);
    expect(css).toMatch(/\.btn \{\s+display: inline-flex;/);
  });
});

describe("the rows the room is reserved in", () => {
  it("«مشاركة» shares each row with the door and takes the rest (`flex-1`), so a door that arrives late is what moved it", () => {
    expect(site("app/properties/[id]/page.tsx")).toContain('<div className="flex gap-2.5">');
    expect(site("app/properties/[id]/page.tsx")).toContain('<ShareButton title={p.title} className="btn btn-quiet flex-1" />');
    expect(site("app/marketplace/[slug]/page.tsx")).toContain('<div className="mt-3 flex flex-wrap items-center gap-3">');
    expect(site("app/marketplace/[slug]/page.tsx")).toContain('className="flex-1"');
    expect(site("app/contractor/[address]/page.tsx")).toContain('<div className="flex gap-2.5">');
    expect(site("app/contractor/[address]/page.tsx")).toContain('className="btn btn-quiet flex-1"');
  });

  it("the gate is the one that holds the room (not each page), in this order: the room first, the door after it", () => {
    const gate = site("components/SaveToggle.tsx");
    expect(gate).toContain('const room = builtSignIn === "api" && props.itemId ? <SaveDoorRoom compact={props.compact} /> : null;');
    expect(gate).toContain('<>{room}<Heart id={props.itemId} look="page" /></>');
    expect(gate).toContain("hydrated ? <>{room}<GuestToggle {...props} /></> : room");
    expect(gate).toContain("return <>{room}<Live {...props} /></>;");
  });
});
