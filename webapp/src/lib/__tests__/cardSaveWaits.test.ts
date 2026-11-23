// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// WHILE THE BOARD ASKS WHOSE A CARD IS, ONLY THE DRAWING OF ITS BOOKMARK WAITS, NOT THE VISITOR'S SAVED LIST (the Opus review of batch P,
// S1). The board says «waiting» to a card (OwnCardContext) from the moment the first card asks for the visitor's own projects until the
// answer, a failure or three seconds. The bookmark is not drawn then, so that it never flashes on one's own card; but the saved list
// (`GET /me/saved/request`, read by whoever subscribes to `savedProjects`, which is `Live`) must go out beside that read and not after it,
// or every signed-in visitor's bookmarks would arrive a round trip later for a case that almost never happens. Held by value: the button
// and its `Live` run as functions with React's hooks stood in (a state keeps its value; the store hook SUBSCRIBES, as React's does), the
// saved read counted at its door, and what each draws asked for.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";

const hooks = vi.hoisted(() => ({ marked: true, context: false as boolean | "waiting", reads: 0, ids: ["p1"] as string[], offs: [] as Array<() => void> }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useContext: () => hooks.context,
  useState: (initial: unknown) => [initial, () => {}],
  // As React's: the store is subscribed when the component mounts (this is what starts the saved read), and the snapshot is read.
  useSyncExternalStore: (subscribe: ((l: () => void) => () => void) & { name?: string }, snapshot: () => unknown) => {
    if (subscribe.name === "subscribeToMark") return hooks.marked;
    hooks.offs.push(subscribe(() => {}));
    return snapshot();
  },
}));
vi.mock("motion/react", () => ({
  AnimatePresence: ({ children }: { children: ReactNode }) => children,
  motion: { button: "button", span: "span", svg: "svg", div: "div" },
  useReducedMotion: () => false,
}));
vi.mock("@/lib/auth/builtSignIn", () => ({ builtSignIn: "api" }));
vi.mock("@/lib/api/saved", () => ({
  savedIds: vi.fn(async () => {
    hooks.reads += 1;
    return { ok: true, data: { ids: hooks.ids } };
  }),
  saveItem: vi.fn(async () => ({ ok: true, data: {} })),
  unsaveItem: vi.fn(async () => ({ ok: true, data: {} })),
}));
vi.mock("@/lib/guestSaved", async (original) => ({ ...(await original<object>()), handGuestSavedOnce: async () => 0 }));

import { CardSaveButton, savedProjects } from "@/components/requests/CardSaveButton";

type El = ReactElement<Record<string, unknown>>;
type Fn = (props: Record<string, unknown>) => unknown;
/** What the button comes to when drawn: the button itself, then the component it hands the card to (`Live`), run in place. */
function drawn(): unknown {
  const top = CardSaveButton({ projectId: "p1" }) as unknown as El | null;
  if (!isValidElement(top)) return top;
  return (top.type as Fn)(top.props);
}
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  hooks.marked = true;
  hooks.context = false;
  hooks.reads = 0;
  hooks.ids = ["p1"];
  vi.stubGlobal("document", { cookie: "mk_in=1" });
});
afterEach(() => {
  hooks.offs.splice(0).forEach((off) => off());
  savedProjects.reset();
  vi.unstubAllGlobals();
});

describe("a signed-in visitor's saved list is read at once, whatever the board's own read says", () => {
  it("while the board is WAITING: the saved read is already out, and nothing is drawn", async () => {
    hooks.context = "waiting";
    expect(drawn(), "the bookmark is held back").toBeNull();
    await settle();
    expect(hooks.reads, "the saved read did not wait for the board's").toBe(1);
    expect([...(savedProjects.snapshot() ?? [])]).toEqual(["p1"]);
  });

  it("and what it read is drawn the moment the board stops waiting, with no second read: another's card gets its bookmark, saved as read", async () => {
    hooks.context = "waiting";
    drawn();
    await settle();
    expect(drawn(), "the list is in, the board still waiting: still nothing").toBeNull();
    hooks.context = false;
    const bookmark = drawn() as El;
    expect(isValidElement(bookmark)).toBe(true);
    expect(JSON.stringify(bookmark, (_k, v) => (typeof v === "function" ? "fn" : v))).toContain('"aria-pressed":true');
    expect(hooks.reads, "one read for the whole board").toBe(1);
  });

  it("CONTROL: on a card the board says is not the visitor's the read goes out in the same way, and the bookmark is drawn once it is in", async () => {
    hooks.context = false;
    expect(drawn(), "the list is not in yet").toBeNull();
    await settle();
    expect(hooks.reads).toBe(1);
    expect(isValidElement(drawn())).toBe(true);
  });

  it("the visitor's OWN card mounts nothing and starts no read of its own (the board's other cards read it)", async () => {
    hooks.context = true;
    expect(drawn()).toBeNull();
    await settle();
    expect(hooks.reads).toBe(0);
  });

  it("a guest's card, which is never told «waiting», still reads its own browser's list and draws no network read", async () => {
    hooks.marked = false;
    hooks.context = false;
    drawn();
    await settle();
    expect(hooks.reads).toBe(0);
  });
});
