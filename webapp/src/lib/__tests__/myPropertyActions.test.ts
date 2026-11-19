// منصة مقاولون — the owner's controls inside one of their ads' cards on «عقاراتي» (design C, the app's 696f76e2), as they
// render and as their menu is built: «تعديل» in sight («تعديل وإعادة الإرسال» over a refusal or a lapsed licence), the rest
// under «إجراءات». No «إعادة التشغيل» or «إيقاف مؤقت» over an ad whose licence lapsed or whose run is over (PILL-SIBLINGS,
// rev11's F1) — switching it on cures neither — nor over one its broker's FAL ending hid (650525ef, 0484: the server
// refuses it, fal_hidden, until the renewal); both over every other approved ad. The page's half (which ads are
// `runOver`) is myPropertyEngines.test.ts's.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock("@/components/nav/AppLink", async () => {
  const react = await import("react");
  return {
    AppLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) =>
      react.createElement("a", { href, className }, children),
  };
});

import { MyPropertyActions } from "@/components/properties/MyPropertyActions";
import type { MyPropertyRow } from "@/components/properties/myPropertyEngine";
import { actionsMenuOf } from "@/lib/models/myProperty";

const row = (over: Partial<MyPropertyRow> = {}): MyPropertyRow => ({
  id: "p-1", status: "approved", isActive: true, dealStatus: "available", views: null, runOver: false, falHidden: false, editLabel: "تعديل", ...over,
});
const html = (r: MyPropertyRow) => renderToStaticMarkup(createElement(MyPropertyActions, { property: r }));
const SRC = join(__dirname, "..", "..");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");

describe("the «إجراءات» menu on «عقاراتي»", () => {
  it("over an approved ad in its run: the switch, the deal, the delete — in the app's order", () => {
    expect(actionsMenuOf(row())).toEqual(["switch", "deal", "remove"]);
    expect(actionsMenuOf(row({ isActive: false }))).toEqual(["switch", "deal", "remove"]);
  });

  it("over one whose licence lapsed or whose run is over: no switch, switched on or off — the deal and the delete stay", () => {
    for (const isActive of [true, false]) expect(actionsMenuOf(row({ runOver: true, isActive }))).toEqual(["deal", "remove"]);
  });

  it("over one its broker's FAL ending hid: no switch either (fal_hidden), until the renewal", () => {
    expect(actionsMenuOf(row({ falHidden: true }))).toEqual(["deal", "remove"]);
    expect(actionsMenuOf(row({ falHidden: true, runOver: true }))).toEqual(["deal", "remove"]);
  });

  it("over one in review or refused: the delete alone", () => {
    expect(actionsMenuOf(row({ status: "pending" }))).toEqual(["remove"]);
    expect(actionsMenuOf(row({ status: "rejected", isActive: false }))).toEqual(["remove"]);
  });

  it("the app's menu reads the same three rules: the switch asks approved, not run over, not FAL-hidden; the deal asks approved", () => {
    const page = repo("mobile-app/lib/ui/pages/my_properties_page.dart");
    expect(page).toContain("if (property.status == PropertyStatus.approved && !runOver && !property.falHidden)");
    expect(page).toContain("value: 'toggleActive'");
    expect(page).toMatch(/if \(property\.status == PropertyStatus\.approved\)\s+PopupMenuItem<String>\(\s+value: 'deal'/);
  });
});

describe("the controls as they render", () => {
  it("«تعديل» to the composer by the ad's id, with the label the page chose, and «إجراءات» beside it; the menu shut", () => {
    const out = html(row({ id: "p 7", editLabel: "تعديل وإعادة الإرسال" }));
    expect(out).toContain('href="/me/properties/new?edit=p%207"');
    expect(out).toContain(">تعديل وإعادة الإرسال<");
    expect(out).toContain('aria-label="إجراءات"');
    expect(out).toContain('aria-expanded="false"');
    expect(out).not.toContain('role="menu"');
  });

  it("the switch's words are the pair the app writes, drawn from the menu's own rule", () => {
    const src = repo("webapp/src/components/properties/MyPropertyActions.tsx");
    expect(src).toContain('a === "switch" ? (');
    expect(src).toContain('{property.isActive ? "إيقاف مؤقت" : "إعادة التشغيل"}');
    expect(src).toContain("{actionsMenuOf(property).map((a) =>");
  });

  it("the delete asks first, in the app's words, and a failed deal says the app's line for it", () => {
    const src = repo("webapp/src/components/properties/MyPropertyActions.tsx");
    expect(src).not.toContain("window.confirm");
    for (const w of ["W.removeTitle", "W.removeBody", "W.removeConfirm", "W.cancel", "W.dealTitle"]) expect(src).toContain(`{${w}}`);
    expect(src).toContain("void write({ dealStatus: next }, W.dealFailed);");
  });
});
