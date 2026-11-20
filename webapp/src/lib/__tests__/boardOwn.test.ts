// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The board's own doors, as asked_services_page.dart's `_row` draws them under a card of the visitor's own project: «حذف»
// (its customer's alone) and then «تعديل» while ownerMayEdit lets it (E-a), the question before a withdrawal and the box
// that edits the description alone — every word read back from the Dart. Which cards are the visitor's is ONE read of
// their own projects for the whole board, and a guest asks nothing.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// React's useState stood in, so the doors run as a function and a tap is the handler the browser calls.
const hooks = vi.hoisted(() => ({ slots: new Map<number, unknown>(), i: 0 }));
// And useSyncExternalStore: the server's answer (or the test's mark), each subscription recorded.
const stores = vi.hoisted(() => ({ subscribed: [] as unknown[], api: false, marked: false }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useSyncExternalStore: (subscribe: { name?: string }, snapshot: () => unknown, server?: () => unknown) => {
    stores.subscribed.push(subscribe);
    if (subscribe.name === "subscribeToMark") return stores.marked;
    return (server ?? snapshot)();
  },
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!hooks.slots.has(k)) hooks.slots.set(k, typeof initial === "function" ? (initial as () => unknown)() : initial);
    return [hooks.slots.get(k), (v: unknown) => {
      hooks.slots.set(k, typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.slots.get(k)) : v);
    }];
  },
}));
const engine = vi.hoisted(() => ({
  asked: [] as string[],
  withdraw: { ok: true } as unknown,
  edit: { ok: true } as unknown,
}));
vi.mock("@/components/me/apiRequestEngine", () => ({
  apiRequestEngine: {
    withdraw: async (p: { id: string }) => {
      engine.asked.push(`withdraw ${p.id}`);
      return engine.withdraw;
    },
  },
  editDetails: async (id: string, details: string) => {
    engine.asked.push(`edit ${id} ${details}`);
    return engine.edit;
  },
}));
const said = vi.hoisted(() => ({ toasts: [] as string[][], refreshed: 0, reads: 0 }));
vi.mock("@/components/properties/sayToast", () => ({
  sayDone: (m: string) => said.toasts.push(["done", m]),
  sayAlert: (m: string) => said.toasts.push(["alert", m]),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => { said.refreshed++; }, push: () => {}, replace: () => {} }),
}));
vi.mock("@/components/ui/Dialog", () => ({ Dialog: () => null }));
vi.mock("@/lib/auth/builtSignIn", () => ({ get builtSignIn() { return stores.api ? "api" : "firebase"; } }));
vi.mock("motion/react", async (original) => ({ ...(await original<object>()), useReducedMotion: () => false }));
const d9 = vi.hoisted(() => ({ answer: { ok: true, status: 200, data: { items: [] } } as unknown }));
vi.mock("@/lib/api/requests", async (original) => ({
  ...(await original<object>()),
  myRequestsOnBoard: async () => {
    said.reads++;
    return d9.answer;
  },
}));

import { BoardCardItem, OwnDoors, ownProjects } from "@/components/requests/BoardOwnDoors";
import { RequestCard } from "@/components/RequestCard";
import { Dialog } from "@/components/ui/Dialog";
import {
  BOARD_DELETE_ASK, BOARD_DELETE_FAILED, BOARD_OWN, EDIT_DETAILS, EDIT_DETAILS_MAX, EDIT_DETAILS_MIN, boardDoors,
  detailsCount, detailsEditBody, detailsProblem, detailsValid, ownProjectsFrom, type MineWhole, type OwnProject,
} from "@/lib/models/boardOwn";
import type { RequestCardView } from "@/lib/models/requestCard";

const ROOT = join(__dirname, "..", "..", "..", "..");
const repo = (p: string) => readFileSync(join(ROOT, p), "utf8");
const BOARD = repo("mobile-app/lib/ui/pages/asked_services_page.dart");
/** The Dart between two markers. */
const between = (src: string, from: string, to: string) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));
const ROW = between(BOARD, "Widget _row(", "Widget _cardAction(");
const ID = "01890a5d-ac96-774b-bcce-b302099e0042";

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (e: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) {
    for (const n of node) all(n, pick, out);
    return out;
  }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  if (el.props.actions) all(el.props.actions, pick, out);
  return out;
}
const text = (node: unknown): string => {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(text).join("");
  return node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";
};
const settle = async () => { for (let n = 0; n < 5; n++) await new Promise((r) => setTimeout(r, 0)); };

/** The doors drawn now, for a project in `own`'s state, as the browser draws them after the last tap. */
const drawn = (own: OwnProject = { status: "open", cancelled: false }, details = "ترميم واجهة الفيلا كاملة") => {
  hooks.i = 0;
  return OwnDoors({ projectId: ID, details, own, reduced: false, onWithdrawn: () => { said.toasts.push(["left", ID]); } }) as unknown;
};
const doors = (tree: unknown) => all(tree, (e) => typeof e.props["data-own-door"] === "string").map((e) => e.props["data-own-door"]);
const door = (tree: unknown, which: string) => all(tree, (e) => e.props["data-own-door"] === which)[0];
const dialogs = (tree: unknown) => all(tree, (e) => e.type === Dialog);
const answer = (dialog: El, words: string) => all(dialog.props.actions, (e) => text(e.props.children) === words)[0];

beforeEach(() => {
  hooks.slots.clear();
  engine.asked = [];
  engine.withdraw = { ok: true };
  engine.edit = { ok: true };
  said.toasts = [];
  said.refreshed = 0;
  said.reads = 0;
  ownProjects.reset();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the app's words and order (asked_services_page.dart)", () => {
  it("«حذف» for the card's customer alone, then «تعديل» while ownerMayEdit lets it, under the card", () => {
    expect(ROW).toContain("final bool canDelete = isMine;");
    expect(ROW).toContain("final bool mayEdit = isMine && ownerMayEdit(askedService);");
    const del = ROW.indexOf(`label: '${BOARD_OWN.delete}'`);
    const edit = ROW.indexOf(`label: '${BOARD_OWN.edit}'`);
    expect(del).toBeGreaterThan(ROW.indexOf("ProjectCard("));
    expect(edit).toBeGreaterThan(del);
    expect(ROW).toMatch(/label: 'حذف',\n\s+icon: Icons\.delete_outline,\n\s+color: Colors\.red\.shade700,/);
    expect(ROW).toMatch(/label: 'تعديل',\n\s+icon: Icons\.edit_outlined,\n\s+color: AppTheme\.accent,/);
  });

  it("the question before a withdrawal, its two answers, and its refusal's line", () => {
    const ask = between(BOARD, "Future<void> _confirmDelete(", "Future<void> _editDetails(");
    expect(ask).toContain(`'${BOARD_DELETE_ASK.question}'`);
    expect(ask).not.toContain("title:");
    expect(ask).toContain(`child: Text('${BOARD_DELETE_ASK.no}',`);
    expect(ask).toContain(`child: Text('${BOARD_DELETE_ASK.yes}',`);
    expect(ask).toContain(`otherwise: '${BOARD_DELETE_FAILED}'`);
    // No toast on success: the cubit drops the project from the list.
    expect(ask).not.toContain("showDoneToast");
    // The engine's withdrawal says the same line (its `withdraw` is what «نعم» sends).
    expect(repo("webapp/src/components/me/apiRequestEngine.ts")).toContain(`export const WITHDRAW_FAILED = "${BOARD_DELETE_FAILED}";`);
  });

  it("the description's box: its title, answers, errors, bounds, and both toasts", () => {
    const box = between(BOARD, "class _EditDetailsDialogState", "\n}\n");
    expect(box).toContain(`'${EDIT_DETAILS.title}'`);
    expect(box).toContain(`child: Text('${EDIT_DETAILS.cancel}',`);
    expect(box).toContain(`child: Text('${EDIT_DETAILS.publish}',`);
    expect(box).toContain(`? '${EDIT_DETAILS.required}'`);
    expect(box).toContain(`? '${EDIT_DETAILS.short}'`);
    expect(box).toContain(`static const int _maxLength = ${EDIT_DETAILS_MAX};`);
    expect(box).toContain(`final bool valid = text.length >= ${EDIT_DETAILS_MIN} && text.length <= _maxLength;`);
    expect(box).toContain("final String text = widget.controller.text.trim();");
    const edit = between(BOARD, "Future<void> _editDetails(", "Widget _buildFilterSelector(");
    expect(edit).toContain(`showDoneToast('${EDIT_DETAILS.done}', context);`);
    expect(edit).toContain(`otherwise: '${EDIT_DETAILS.failed}'`);
    expect(edit).toContain("if (usersCubit.lastRequestFailure == 'edit_hired') await readAgain();");
  });
});

describe("the rules", () => {
  it("whose doors: none for a card not the visitor's, «حذف» for theirs, «تعديل» only before a hire", () => {
    expect(boardDoors(undefined)).toEqual({ canDelete: false, mayEdit: false });
    for (const status of ["open", "closed", "pending", "rejected"]) {
      expect(boardDoors({ status, cancelled: false }), status).toEqual({ canDelete: true, mayEdit: true });
    }
    for (const status of ["inProgress", "completed"]) {
      expect(boardDoors({ status, cancelled: false }), status).toEqual({ canDelete: true, mayEdit: false });
    }
    // Closed by hand is edited; closed by a cancel is not (0390).
    expect(boardDoors({ status: "closed", cancelled: true })).toEqual({ canDelete: true, mayEdit: false });
  });

  it("the box's text: trimmed, then required, too short, or taken between 10 and 1000", () => {
    expect(detailsProblem("")).toBe(EDIT_DETAILS.required);
    expect(detailsProblem("   ")).toBe(EDIT_DETAILS.required);
    expect(detailsProblem("  ١٢٣٤٥٦٧٨٩  ")).toBe(EDIT_DETAILS.short);
    expect(detailsProblem("1234567890")).toBeNull();
    expect(detailsValid(" 123456789 ")).toBe(false);
    expect(detailsValid("1234567890")).toBe(true);
    expect(detailsValid("x".repeat(1000))).toBe(true);
    expect(detailsValid("x".repeat(1001))).toBe(false);
    expect(detailsCount("  ترميم  ")).toBe("5/1000");
  });

  it("D9's answer, by id: the state and whether it was cancelled; a refusal or another shape is none", () => {
    const own = ownProjectsFrom({ ok: true, status: 200, data: { items: [
      { id: "a", status: "open", cancelledAt: null },
      { id: "b", status: "closed", cancelledAt: "2026-11-18T10:00:00.000Z" },
      { id: 7, status: "open" },
    ] } } as never);
    expect([...(own ?? new Map())]).toEqual([["a", { status: "open", cancelled: false }], ["b", { status: "closed", cancelled: true }]]);
    expect(ownProjectsFrom({ ok: false, status: 401, error: { code: "unauthenticated" } } as never)).toBeNull();
    expect(ownProjectsFrom({ ok: true, status: 200, data: { rows: [] } } as never)).toBeNull();
  });

  it("D4's body is the project as D10 read it with the new description and nothing else changed", () => {
    const whole: MineWhole = {
      cityId: 10, districtId: 77, lat: 24.7, lng: 46.6, locationUrl: " https://maps.google.com/?q=1 ",
      projectTypeKey: "villa_renovation", contractScope: " ", budgetMin: 20000, budgetMax: 40000, isUrgent: true,
      specs: { floors: 2 }, tradeIds: [3, 5, 3],
      sitePhotos: [{ uploadId: "u1", url: "https://f/1.jpg" }, { uploadId: null, url: "https://f/old.jpg" }],
      inspirationPhotos: [{ uploadId: null, url: "https://f/old.jpg" }, { uploadId: "u2", url: "https://f/2.jpg" }],
    };
    expect(detailsEditBody(whole, "  وصف جديد للمشروع كاملًا  ")).toEqual({
      details: "وصف جديد للمشروع كاملًا", cityId: 10, districtId: 77, lat: 24.7, lng: 46.6,
      locationUrl: "https://maps.google.com/?q=1", projectTypeKey: "villa_renovation", contractScope: null,
      budgetMin: 20000, budgetMax: 40000, isUrgent: true, specs: { floors: 2 }, tradeIds: [3, 5],
      // A migrated address held in both galleries is sent once, the site's copy kept (requestFromMine's rule).
      sitePhotos: [{ uploadId: "u1" }, { keep: "https://f/old.jpg" }],
      inspirationPhotos: [{ uploadId: "u2" }],
    });
    expect(detailsEditBody({ ...whole, locationUrl: "https://example.com/x" }, "x".repeat(12)).locationUrl).toBe("");
  });
});

describe("the doors under the card", () => {
  it("«حذف» then «تعديل» for an open project; «حذف» alone once hired", () => {
    expect(doors(drawn())).toEqual(["delete", "edit"]);
    expect(doors(drawn({ status: "inProgress", cancelled: false }))).toEqual(["delete"]);
    expect(doors(drawn({ status: "closed", cancelled: true }))).toEqual(["delete"]);
    expect(text(door(drawn(), "delete").props.children)).toBe(BOARD_OWN.delete);
    expect(text(door(drawn(), "edit").props.children)).toBe(BOARD_OWN.edit);
  });

  it("each door answers a 44px finger on a phone (below 640px) and stays the 36px pill from 640px up; a press shrinks it", () => {
    for (const which of ["delete", "edit"]) {
      const classes = String(door(drawn(), which).props.className).split(/\s+/);
      expect(classes).toContain("max-sm:min-h-11");
      expect(classes).toContain("min-h-9");
      // The press's `scale` plays only while the transition names it (Tailwind v4; transitionMoves.test.ts).
      expect(classes).toContain("active:scale-[0.97]");
      expect(classes.find((c) => c.startsWith("transition-["))?.slice(12, -1).split(",")).toContain("scale");
    }
  });

  it("«حذف» asks first in the app's words; «لا» sends nothing, «نعم» withdraws it and the card leaves", async () => {
    (door(drawn(), "delete").props.onClick as () => void)();
    const ask = dialogs(drawn()).find((d) => d.props.open === true) as El;
    expect(ask.props.title).toBe(BOARD_DELETE_ASK.question);
    expect(ask.props.tone).toBe("danger");
    expect(answer(ask, BOARD_DELETE_ASK.no)).toBeDefined();
    (answer(ask, BOARD_DELETE_ASK.no).props.onClick as () => void)();
    expect(engine.asked).toEqual([]);
    (door(drawn(), "delete").props.onClick as () => void)();
    const again = dialogs(drawn()).find((d) => d.props.open === true) as El;
    (answer(again, BOARD_DELETE_ASK.yes).props.onClick as () => void)();
    await settle();
    expect(engine.asked).toEqual([`withdraw ${ID}`]);
    expect(said.toasts).toEqual([["left", ID]]);
    expect(said.refreshed).toBe(1);
    expect(ownProjects.isGone(ID)).toBe(true);
  });

  it("a refused withdrawal is the app's alert toast, and the card stays", async () => {
    engine.withdraw = { ok: false, message: BOARD_DELETE_FAILED };
    (door(drawn(), "delete").props.onClick as () => void)();
    const ask = dialogs(drawn()).find((d) => d.props.open === true) as El;
    (answer(ask, BOARD_DELETE_ASK.yes).props.onClick as () => void)();
    await settle();
    expect(said.toasts).toEqual([["alert", BOARD_DELETE_FAILED]]);
    expect(said.refreshed).toBe(0);
    expect(ownProjects.isGone(ID)).toBe(false);
  });

  it("«تعديل» opens the box on the card's description; «نشر» waits for ten characters and sends the trimmed text", async () => {
    (door(drawn(), "edit").props.onClick as () => void)();
    let box = dialogs(drawn()).find((d) => d.props.title === EDIT_DETAILS.title) as El;
    expect(box.props.open).toBe(true);
    const field = all(box.props.children, (e) => e.type === "textarea")[0];
    expect(field.props.value).toBe("ترميم واجهة الفيلا كاملة");
    expect(field.props.maxLength).toBe(EDIT_DETAILS_MAX);
    (field.props.onChange as (e: unknown) => void)({ target: { value: "قصير" } });
    box = dialogs(drawn()).find((d) => d.props.title === EDIT_DETAILS.title) as El;
    expect(text(box.props.children)).toContain(EDIT_DETAILS.short);
    const publish = all(box.props.actions, (e) => e.props.doneLabel === EDIT_DETAILS.done)[0];
    expect(publish.props.disabled).toBe(true);
    // And it looks it: the site's .btn draws a disabled button as an enabled one, so «نشر» fades itself (sG14's shot).
    expect(String(publish.props.className).split(/\s+/)).toContain("disabled:opacity-60");
    (all(box.props.children, (e) => e.type === "textarea")[0].props.onChange as (e: unknown) => void)({ target: { value: "  ترميم الواجهة والسور  " } });
    box = dialogs(drawn()).find((d) => d.props.title === EDIT_DETAILS.title) as El;
    const ready = all(box.props.actions, (e) => e.props.doneLabel === EDIT_DETAILS.done)[0];
    expect(ready.props.disabled).toBe(false);
    (ready.props.onClick as () => void)();
    await settle();
    expect(engine.asked).toEqual([`edit ${ID}   ترميم الواجهة والسور  `]);
    expect(said.toasts).toEqual([["done", EDIT_DETAILS.done]]);
    expect(said.refreshed).toBe(1);
    expect((dialogs(drawn()).find((d) => d.props.title === EDIT_DETAILS.title) as El).props.open).toBe(false);
  });

  it("an edit refused as edit_hired says so and reads the board again; «إلغاء» sends nothing", async () => {
    engine.edit = { ok: false, message: "لا يمكن تعديل المشروع بعد قبول أحد العروض", hired: true };
    (door(drawn(), "edit").props.onClick as () => void)();
    const box = dialogs(drawn()).find((d) => d.props.title === EDIT_DETAILS.title) as El;
    (all(box.props.actions, (e) => e.props.doneLabel === EDIT_DETAILS.done)[0].props.onClick as () => void)();
    await settle();
    expect(said.toasts).toEqual([["alert", "لا يمكن تعديل المشروع بعد قبول أحد العروض"]]);
    expect(said.refreshed).toBe(1);
    expect(said.reads).toBe(1);
    engine.asked = [];
    (door(drawn(), "edit").props.onClick as () => void)();
    const again = dialogs(drawn()).find((d) => d.props.title === EDIT_DETAILS.title) as El;
    (answer(again, EDIT_DETAILS.cancel).props.onClick as () => void)();
    expect(engine.asked).toEqual([]);
  });
});

describe("ONE read for the whole board", () => {
  it("every card asks the same copy: the visitor's own projects read once, however many cards", async () => {
    d9.answer = { ok: true, status: 200, data: { items: [{ id: ID, status: "open", cancelledAt: null }] } };
    const stop = [1, 2, 3, 4, 5].map(() => ownProjects.subscribe(() => {}));
    await settle();
    expect(said.reads).toBe(1);
    expect(ownProjects.snapshot()?.get(ID)).toEqual({ status: "open", cancelled: false });
    stop.forEach((s) => s());
  });

  const CARD: RequestCardView = {
    href: "/requests/villa", title: "ترميم فيلا", placeLine: "الرياض", details: "ترميم واجهة الفيلا كاملة", price: null,
    cover: null, trades: [], postedAt: null, status: "open", isUrgent: false, applicationsCount: 0, views: 0, photoCount: 0,
    start: null, saveId: ID,
  };

  it("the board's card is drawn as every other card for whoever the server draws it for: no door, no read", () => {
    const plain = renderToStaticMarkup(createElement(RequestCard, { request: CARD }));
    const board = renderToStaticMarkup(createElement(RequestCard, { request: CARD, ownDoors: true }));
    // The card's own HTML, byte for byte, inside the board's two-row <li>: the doors' row under it, drawn empty.
    const inner = plain.replace(/^<li class="rise-in" style="--i:0">/, "").replace(/<\/li>$/, "");
    expect(inner).not.toBe(plain);
    expect(board.startsWith('<li class="rise-in row-span-2 grid grid-rows-subgrid" style="--i:0"><div')).toBe(true);
    expect(board).toContain(`${inner}<div data-doors-row="" class="pb-6"></div></div></li>`);
    expect(board).not.toContain("data-own-door");
    expect(said.reads).toBe(0);
  });

  it("each card is two rows of the board's grid, shared with the card beside it: the card's, then the doors' with the 24px under it", () => {
    const board = renderToStaticMarkup(createElement(RequestCard, { request: CARD, ownDoors: true }));
    const classes = (html: string) => [...html.matchAll(/<(li|div)\b[^>]*?class="([^"]*)"/g)].map((m) => [m[1], m[2].split(/\s+/)] as const);
    const [item, motion] = classes(board);
    // The <li> and the motion layer between it and the card each span the two rows and take the board's own (subgrid),
    // so a card beside one of the visitor's keeps the height of the cards, where it stretched by the doors' height.
    for (const [, c] of [item, motion]) {
      expect(c).toEqual(expect.arrayContaining(["row-span-2", "grid", "grid-rows-subgrid"]));
      expect(c.filter((k) => k.startsWith("h-") || k.startsWith("grid-rows-["))).toEqual([]);
    }
    expect(item[0]).toBe("li");
    // The doors' row is the layer's last child, under every card, and spaces the rows: the list has no row gap of its own.
    expect(board).toMatch(/<div data-doors-row="" class="pb-6"><\/div><\/div><\/li>$/);
    const page = repo("webapp/src/app/requests/(board)/page.tsx");
    const list = page.match(/listClassName="([^"]*)"/)?.[1].split(/\s+/) ?? [];
    expect(list).toEqual(expect.arrayContaining(["grid", "grid-cols-1", "xl:grid-cols-2", "gap-x-6"]));
    expect(list.filter((k) => /^(?:[a-z-]+:)*gap-(?:y-)?\d/.test(k))).toEqual([]);
    // ... and gives the last row's 24px back to what follows: the same 6 as the doors' row's.
    expect(list).toContain("-mb-6");
  });

  it("a guest's card subscribes to nothing; a signed-in visitor's to the board's one copy", () => {
    const item = () => {
      hooks.i = 0;
      stores.subscribed = [];
      BoardCardItem({ projectId: ID, details: "", index: 0, children: "x" });
      return stores.subscribed;
    };
    expect(item()).not.toContain(ownProjects.subscribe);
    stores.api = true;
    expect(item()).not.toContain(ownProjects.subscribe);
    stores.marked = true;
    expect(item()).toContain(ownProjects.subscribe);
    stores.api = false;
    stores.marked = false;
  });

  it("a card the visitor withdrew here is drawn no more, whatever an older page still lists", () => {
    hooks.i = 0;
    expect(BoardCardItem({ projectId: ID, details: "", index: 0, children: "x" })).not.toBeNull();
    ownProjects.forget(ID);
    hooks.slots.clear();
    hooks.i = 0;
    expect(BoardCardItem({ projectId: ID, details: "", index: 0, children: "x" })).toBeNull();
  });

  it("every board card goes through the doors' item, so the board's rows are spaced alike; no other list's card does", () => {
    expect((RequestCard({ request: CARD }) as El).type).toBe("li");
    expect((RequestCard({ request: CARD, ownDoors: true }) as El).type).toBe(BoardCardItem);
    expect((RequestCard({ request: CARD, ownDoors: true, compact: true }) as El).type).toBe("li");
    // A Firebase card carries no project's id: the board's item all the same, under an id no project has.
    const firebase = RequestCard({ request: { ...CARD, saveId: null }, ownDoors: true }) as El;
    expect(firebase.type).toBe(BoardCardItem);
    expect(firebase.props.projectId).toBe("");
  });

  it("a card no project's id names asks nothing, even for a signed-in visitor of the API build", () => {
    const item = (projectId: string) => {
      hooks.i = 0;
      stores.subscribed = [];
      BoardCardItem({ projectId, details: "", index: 0, children: "x" });
      return stores.subscribed;
    };
    stores.api = true;
    stores.marked = true;
    expect(item("")).not.toContain(ownProjects.subscribe);
    // CONTROL: the same visitor's card with an id asks.
    expect(item(ID)).toContain(ownProjects.subscribe);
    stores.api = false;
    stores.marked = false;
  });

  it("only the board asks for the doors: the home's strip and «المحفوظات» draw the card alone", () => {
    const page = repo("webapp/src/app/requests/(board)/page.tsx");
    expect(page.match(/<RequestCard key=\{c\.href\} request=\{c\} index=\{i\} ownDoors \/>/g)).toHaveLength(2);
    for (const other of ["webapp/src/components/home/HomeProjects.tsx", "webapp/src/app/me/saved/page.tsx", "webapp/src/components/ratings/profileCardRows.tsx"]) {
      expect(repo(other), other).not.toContain("ownDoors");
    }
  });
});
