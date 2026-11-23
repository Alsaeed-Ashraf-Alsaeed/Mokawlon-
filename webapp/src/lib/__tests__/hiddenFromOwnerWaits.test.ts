// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// HiddenFromOwner's `waits`: what makes no sense on one's own item (the heart, the report menu, a moderator's
// «إخفاء المحتوى»; the app's `ownHeld`, pathwalk item 19 and its review points A-C) is not drawn for the moment before the owner-only
// read has answered, and after it only when the answer says the item is not the visitor's, or when the silence has lasted the
// hold (3 s; the clock itself is ownHold.test.ts's); what does not wait («مراسلة», a profile's contact) is drawn until the answer says it is
// theirs. A guest is nobody's owner: asked nothing, everything drawn at once. The component run with its hooks stood in (the
// sign-in mark, the answer and the hold's end held in state), asked what it draws.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";

// `answer` and `holdOver` are what the test says each state HAS BEEN SET TO; undefined is «not set yet»: the stand-in then hands back
// the component's OWN start value, so what the component starts as is read, not stood in (the review of the hG range, S2: a start of
// `false` instead of `null` drew the heart of one's own item for the moment before the answer, and nothing failed).
const seen = vi.hoisted(() => ({ marked: true, answer: undefined as boolean | null | undefined, holdOver: undefined as boolean | undefined, call: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  // AskedOnce's two states, in the order it asks for them: the answer, then the hold's end.
  useState: (initial: unknown) => {
    const set = seen.call++ === 0 ? seen.answer : seen.holdOver;
    return [set === undefined ? initial : set, () => {}];
  },
  useEffect: () => {},
  useSyncExternalStore: () => seen.marked,
}));
vi.mock("@/lib/api/ownAdvert", () => ({ askIfMine: () => new Promise(() => {}) }));

import { HiddenFromOwner } from "@/components/HiddenFromOwner";

const OWNED = { propertyId: "01890a5d-ac96-774b-bcce-b302099e0001" };
const KID = "the heart";

/** What `HiddenFromOwner` draws, its own component followed one level (the asking half is the one it hands the item to). */
function drawn(owned: typeof OWNED | null, waits?: boolean): unknown {
  seen.call = 0;
  const top = HiddenFromOwner({ owned, waits, children: KID }) as ReactElement<Record<string, unknown>>;
  if (isValidElement(top) && typeof top.type === "function") return (top.type as (p: unknown) => ReactNode)(top.props);
  return top;
}
/** The children a draw holds, or null for nothing. */
const kids = (node: unknown): unknown =>
  node === null ? null : isValidElement(node) ? (node as ReactElement<{ children?: unknown }>).props.children : node;

beforeEach(() => { seen.marked = true; seen.answer = undefined; seen.holdOver = undefined; seen.call = 0; });

describe("a signed-in visitor, before the owner-only read has answered", () => {
  it("what waits draws nothing; the contact is drawn", () => {
    expect(drawn(OWNED, true)).toBeNull();
    expect(kids(drawn(OWNED))).toBe(KID);
    expect(kids(drawn(OWNED, false))).toBe(KID);
  });
});

describe("a signed-in visitor, the owner-only read silent for the whole hold", () => {
  it("what waits is drawn as for a stranger's (a dead network must not hold it back), and so is the contact", () => {
    seen.holdOver = true;
    expect(kids(drawn(OWNED, true))).toBe(KID);
    expect(kids(drawn(OWNED))).toBe(KID);
  });

  it("a late «it is his» takes it away again, the hold over or not", () => {
    seen.holdOver = true;
    seen.answer = true;
    expect(drawn(OWNED, true)).toBeNull();
    expect(drawn(OWNED)).toBeNull();
  });
});

describe("after the answer", () => {
  it("«it is not his»: both are drawn", () => {
    seen.answer = false;
    expect(kids(drawn(OWNED, true))).toBe(KID);
    expect(kids(drawn(OWNED))).toBe(KID);
  });

  it("«it is his»: neither is", () => {
    seen.answer = true;
    expect(drawn(OWNED, true)).toBeNull();
    expect(drawn(OWNED)).toBeNull();
  });
});

describe("nobody to ask", () => {
  it("a guest is nobody's owner: everything is drawn at once, what waits too", () => {
    seen.marked = false;
    expect(kids(drawn(OWNED, true))).toBe(KID);
    expect(kids(drawn(OWNED))).toBe(KID);
  });

  it("a page with nothing to ask about draws it as before (a Firebase build, a page with no id)", () => {
    expect(kids(drawn(null, true))).toBe(KID);
    expect(kids(drawn(null))).toBe(KID);
  });
});
