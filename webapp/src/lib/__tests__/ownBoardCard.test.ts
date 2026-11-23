// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// NO BOOKMARK ON ONE'S OWN PROJECT'S BOARD CARD (the app's 1c1cf1cef, `viewerOwnsRequest`; pathwalk item 19; the owner, 23 Nov
// 2026: saving your own item has no use). The app's board row names no customer, so its card cannot say and keeps the
// bookmark (a backend batch of its own); the site's board already knows which cards are the visitor's, from the ONE read of the
// visitor's own projects its doors stand on (BoardCardItem), so it says it to the card (OwnCardContext) and the bookmark is not
// drawn there, with no read more. Everywhere else — the saved list, a profile's rows, a guest's board — no read says it, and the
// bookmark stays, as in the app. Held by value: the doors' item run with its hooks stood in, then the button asked what it draws.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The browser's half stood in: the sign-in mark and the visitor's own projects are what the test says, a state holds its first
// value, and the context is the one the card is drawn inside.
const seen = vi.hoisted(() => ({
  marked: true, own: new Map<string, unknown>(), context: false, ownSnapshot: null as unknown,
}));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [typeof initial === "function" ? (initial as () => unknown)() : initial, () => {}],
  useRef: (initial: unknown) => ({ current: initial }),
  useContext: () => seen.context,
  // The mark is what the test says, the visitor's own projects are what the test says when the doors ask the store for them
  // (a guest's card asks nothing: its snapshot is `nobody`).
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => {
    if (snapshot === seen.ownSnapshot) return seen.own;
    const value = snapshot();
    return typeof value === "boolean" ? seen.marked : value;
  },
}));
vi.mock("@/lib/auth/builtSignIn", () => ({ builtSignIn: "api" }));
vi.mock("motion/react", () => ({
  motion: { div: "div" },
  AnimatePresence: ({ children }: { children: ReactNode }) => children,
  useReducedMotion: () => false,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }) }));

import { BoardCardItem, ownProjects } from "@/components/requests/BoardOwnDoors";
import { CardSaveButton } from "@/components/requests/CardSaveButton";
import { OwnCardContext } from "@/components/requests/ownCard";

const dart = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/widgets/viewer_is.dart"), "utf8");
const SAVE = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/widgets/request/save_request_button.dart"), "utf8");

type El = ReactElement<Record<string, unknown>>;
/** Each OwnCardContext provider in the unrendered tree, with what it says. */
function providers(n: unknown, out: unknown[] = []): unknown[] {
  if (Array.isArray(n)) { for (const c of n) providers(c, out); return out; }
  if (!isValidElement(n)) return out;
  const el = n as El;
  if (el.type === OwnCardContext.Provider || (el.type as unknown) === OwnCardContext) out.push(el.props.value);
  for (const v of Object.values(el.props)) if (Array.isArray(v) || isValidElement(v)) providers(v, out);
  return out;
}

beforeEach(() => {
  seen.marked = true;
  seen.own = new Map();
  seen.context = false;
  seen.ownSnapshot = ownProjects.snapshot;
  vi.stubGlobal("document", { cookie: "mk_in=1" });
});

describe("the app's rule", () => {
  it("none where the card's row says the project is the viewer's; a board's row names no customer, so it keeps it", () => {
    expect(SAVE).toContain("if (viewerOwnsRequest(context, askedService)) return const SizedBox.shrink();");
    expect(dart).toContain("return me.phone.isNotEmpty && request.customerPhone.isNotEmpty && me.phone == request.customerPhone;");
    expect(dart).toContain("A board's row never does (the API withholds the");
  });

  it("the app's card SELECTs the account, so one drawn before the account loaded re-checks when it arrives; the site's follows its one read the same way (boardOwn.test.ts: the card subscribes to the store, the store tells it when the read lands), and its contractor cards draw no heart to re-check", () => {
    expect(dart).toContain("return context.select<UsersCubit, UserModel?>((UsersCubit cubit) => cubit.currentUserModel);");
    expect(dart).not.toContain("context.read<UsersCubit>().currentUserModel");
  });
});

describe("the board's doors say, from the one read of the visitor's own projects, whether the card is theirs", () => {
  const item = (projectId: string) => BoardCardItem({ projectId, details: "ترميم", index: 0, children: "card" }) as unknown;

  it("a project the read names is the visitor's own: the card is drawn inside «mine»", () => {
    seen.own = new Map([["p1", { status: "open" }]]);
    expect(providers(item("p1"))).toEqual([true]);
  });

  it("a project it does not name is another's: the card is drawn inside «not mine»", () => {
    seen.own = new Map([["p1", { status: "open" }]]);
    expect(providers(item("p2"))).toEqual([false]);
  });

  it("before the read has answered, and for a guest, nothing is claimed: the bookmark stays", () => {
    expect(providers(item("p1"))).toEqual([false]);
    seen.marked = false;
    seen.own = new Map([["p1", { status: "open" }]]);
    // A guest's card subscribes to nothing (`asks` is false), so whatever the store held is not read.
    expect(providers(item("p1"))).toEqual([false]);
  });
});

describe("the card's bookmark", () => {
  it("is drawn on another's project and on a card no read has said is the visitor's", () => {
    seen.context = false;
    const drawn = CardSaveButton({ projectId: "p1" }) as unknown as El | null;
    expect(isValidElement(drawn)).toBe(true);
    expect(drawn?.props.projectId).toBe("p1");
  });

  it("is not drawn on one's own project", () => {
    seen.context = true;
    expect(CardSaveButton({ projectId: "p1" })).toBeNull();
  });
});
