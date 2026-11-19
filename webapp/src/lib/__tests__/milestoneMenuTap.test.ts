// منصة مقاولون — the room's «+» menu (MilestoneMenu, the app's showChatPlanSheet): a press outside closes it and reaches nothing
// under it, as the app's modal sheet's barrier takes the tap that closes it. Here: the Dart's modal sheet; `swallowTap` (the click of
// that same press stopped before anything hears it, then let go: by that click, a press that never became one, the next press, a
// key); and the menu's wiring of it (heard first, the primary button only), with the «+» turned × closing rather than reading again.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { swallowTap } from "@/components/milestones/swallowTap";

const REPO = join(__dirname, "..", "..", "..", "..");
const SHEETS = readFileSync(join(REPO, "mobile-app/lib/ui/widgets/milestones/milestone_chat_cards.dart"), "utf8");
const MENU = readFileSync(join(REPO, "webapp/src/components/milestones/MilestoneMenu.tsx"), "utf8");

/** A document stand-in, armed first: its capture phase comes before anything under the press hears the click, which a listener
 *  added after the arming stands for (one EventTarget has no tree: its listeners run in the order they were added). */
function page(arm: (doc: EventTarget) => void) {
  const doc = new EventTarget();
  const heard: string[] = [];
  arm(doc);
  doc.addEventListener("click", () => heard.push("click"));
  const click = () => {
    const e = new Event("click", { cancelable: true });
    doc.dispatchEvent(e);
    return e.defaultPrevented;
  };
  return { doc, heard, click, send: (type: string) => doc.dispatchEvent(new Event(type)) };
}

describe("the press that closes the «+» menu reaches nothing under it", () => {
  it("the app's menu is a modal bottom sheet, whose barrier takes the tap that closes it", () => {
    expect(SHEETS).toContain("Future<ChatPlanChoice?> showChatPlanSheet(BuildContext context, {required String projectTitle, required String otherName}) =>\n    showModalBottomSheet<ChatPlanChoice>(");
  });

  it("the click of that press is stopped before anything hears it; the next one goes through", () => {
    const p = page(swallowTap);
    expect(p.click()).toBe(true);
    expect(p.heard).toEqual([]);
    expect(p.click()).toBe(false);
    expect(p.heard).toEqual(["click"]);
  });

  it("let go by a press that never became a click, by the next press and by a key: a later click is never eaten", () => {
    for (const release of ["pointercancel", "pointerdown", "keydown"]) {
      const p = page(swallowTap);
      p.send(release);
      expect(p.click(), release).toBe(false);
      expect(p.heard, release).toEqual(["click"]);
    }
  });

  it("and by its own letting go", () => {
    const p = page((doc) => swallowTap(doc)());
    expect(p.click()).toBe(false);
    expect(p.heard).toEqual(["click"]);
  });

  it("the menu: heard first, the primary button's press closes and takes its click; the «+» turned × closes it", () => {
    expect(MENU).toContain('document.addEventListener("pointerdown", away, true);');
    expect(MENU).toContain('document.removeEventListener("pointerdown", away, true);');
    expect(MENU).toMatch(/if \(e\.button === 0\) \{\s+e\.preventDefault\(\);\s+swallowTap\(document\);\s+\}\s+onChoose\(null\);/);
    expect(MENU).toContain("onClick={open ? () => onChoose(null) : onPlus}");
  });
});
