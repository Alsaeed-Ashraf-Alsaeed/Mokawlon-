// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE BOARD CARD'S «OWN PROJECT» CONTEXT STARTS AS «NOT OWN» (the app's 1c1cf1cef, `viewerOwnsRequest`; pathwalk item 19). Only the board's
// doors (`BoardCardItem`) say a card is the visitor's own project, from the ONE read of their projects. Every other place a project
// card is drawn (the saved list «المحفوظات», the home rail, a profile's rows) sits under no provider, so it reads the context's own
// DEFAULT, and that default must be «not own»: a default of `true` would take the bookmark off every one of them. The review of the hG
// range (S2) found the default held by nothing, because the one test that read it stood in `useContext`. This one renders for real
// (react-dom/server, nothing mocked): a reader under no provider, then under the board's, and CardSaveButton's own source.
import { describe, expect, it } from "vitest";
import { createElement, useContext } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OwnCardContext } from "@/components/requests/ownCard";

const SRC = join(__dirname, "..", "..");

/** A reader of the context, as CardSaveButton is: what it says it reads, drawn into the markup. */
function Reader() {
  return createElement("i", { "data-own": String(useContext(OwnCardContext)) });
}

describe("OwnCardContext, rendered for real", () => {
  it("a card drawn under no provider (the saved list, the home rail, a profile's rows) is NOT its visitor's own project: the bookmark stays", () => {
    expect(renderToStaticMarkup(createElement(Reader))).toBe('<i data-own="false"></i>');
  });

  it("the board's doors say «own» for the visitor's own project's card, and «not own» for another's", () => {
    expect(renderToStaticMarkup(createElement(OwnCardContext.Provider, { value: true }, createElement(Reader)))).toBe('<i data-own="true"></i>');
    expect(renderToStaticMarkup(createElement(OwnCardContext.Provider, { value: false }, createElement(Reader)))).toBe('<i data-own="false"></i>');
  });

  it("the board says «waiting» while it has asked and not been answered", () => {
    expect(renderToStaticMarkup(createElement(OwnCardContext.Provider, { value: "waiting" }, createElement(Reader)))).toBe('<i data-own="waiting"></i>');
  });

  it("CardSaveButton reads that context (and nothing else) to leave the bookmark out of one's own project", () => {
    const button = readFileSync(join(SRC, "components/requests/CardSaveButton.tsx"), "utf8");
    expect(button).toContain("const own = useContext(OwnCardContext);");
    // Nothing mounted for «own»; «waiting» (the board has asked and not been answered) mounts it, told so, and it draws only for «not own».
    expect(button).toContain('if (builtSignIn !== "api" || own === true) return null;');
    expect(button).toContain("if (ids === null || own !== false) return null;");
    const card = readFileSync(join(SRC, "components/requests/ownCard.ts"), "utf8");
    expect(card).toContain("export const OwnCardContext = createContext<OwnCardState>(false);");
  });
});
