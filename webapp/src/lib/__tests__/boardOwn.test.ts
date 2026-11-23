// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The board's own doors, as asked_services_page.dart's `_row` draws them under a card of the visitor's own project: «حذف»
// (its customer's alone) or, while the work is under way, «إلغاء المشروع» in its place (the app's ba3d5395d: the server refuses a
// hired project's delete), and then «تعديل» while ownerMayEdit lets it (E-a), the question before a withdrawal, the two steps of
// the cancel and the box that edits the description alone — every word read back from the Dart. Which cards are the visitor's is ONE read of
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
  // A ref keeps its object between draws, as React's does: a latch set by one tap is seen by the next.
  useRef: (initial: unknown) => {
    const k = hooks.i++;
    if (!hooks.slots.has(k)) hooks.slots.set(k, { current: initial });
    return hooks.slots.get(k);
  },
}));
const engine = vi.hoisted(() => ({
  asked: [] as string[],
  withdraw: { ok: true } as unknown,
  /** The withdrawal waits for this before it answers: a test holds it to keep the write in flight. */
  gate: Promise.resolve() as Promise<void>,
  edit: { ok: true } as unknown,
  /** The contractor the project's offers name as hired ('' when that read fails or nobody is hired). */
  hired: "شركة البناء الحديث",
  cancel: { ok: true, status: 200, data: { status: "closed" } } as unknown,
}));
// The two doors the cancel uses: D11 (the hire's name) and the cancel door (0390), recorded; the words and answers are the real ones.
vi.mock("@/lib/api/offers", async (original) => ({
  ...(await original<object>()),
  hiredContractor: async (project: string) => {
    engine.asked.push(`hired ${project}`);
    return engine.hired;
  },
  cancelProject: async (project: string) => {
    engine.asked.push(`cancel ${project}`);
    return engine.cancel;
  },
}));
vi.mock("@/components/me/apiRequestEngine", () => ({
  apiRequestEngine: {
    withdraw: async (p: { id: string }) => {
      engine.asked.push(`withdraw ${p.id}`);
      await engine.gate;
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
const d9 = vi.hoisted(() => ({
  answer: { ok: true, status: 200, data: { items: [] } } as unknown,
  /** The read waits for this before it answers: a test holds it to keep the read out. */
  gate: Promise.resolve() as Promise<void>,
}));
vi.mock("@/lib/api/requests", async (original) => ({
  ...(await original<object>()),
  myRequestsOnBoard: async () => {
    said.reads++;
    await d9.gate;
    return d9.answer;
  },
}));

import { BoardCardItem, OwnDoors, ownProjects } from "@/components/requests/BoardOwnDoors";
import { RequestCard } from "@/components/RequestCard";
import { CANCEL_FAILED, CANCEL_PROJECT_BACK, CANCEL_PROJECT_BUTTON, CANCEL_PROJECT_CONFIRM, CANCEL_PROJECT_CONTINUE, CANCEL_PROJECT_DONE,
  CANCEL_PROJECT_FINAL_BODY, CANCEL_PROJECT_FINAL_TITLE, CANCEL_PROJECT_RATE_NOTE, CANCEL_PROJECT_TITLE, cancelProjectWarning,
} from "@/components/me/CancelProject";
import { SIGN_IN_CONFLICTS } from "@/lib/api/messages";
import { Dialog } from "@/components/ui/Dialog";
import {
  BOARD_CANCEL_FAILED, BOARD_DELETE_ASK, BOARD_DELETE_FAILED, BOARD_OWN, EDIT_DETAILS, EDIT_DETAILS_MAX, EDIT_DETAILS_MIN, boardDoors,
  detailsCount, detailsEditBody, detailsProblem, detailsValid, ownProjectsFrom, type MineWhole, type OwnProject,
} from "@/lib/models/boardOwn";
import type { RequestCardView } from "@/lib/models/requestCard";

const ROOT = join(__dirname, "..", "..", "..", "..");
const repo = (p: string) => readFileSync(join(ROOT, p), "utf8");
const BOARD = repo("mobile-app/lib/ui/pages/asked_services_page.dart");
/** The Dart between two markers. */
const between = (src: string, from: string, to: string) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));
const ROW = between(BOARD, "Widget _row(", "Widget _cardAction(");
const SECTION = repo("mobile-app/lib/ui/widgets/applications_section.dart");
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
const UNDER_WAY: OwnProject = { status: "inProgress", cancelled: false };
const doors = (tree: unknown) => all(tree, (e) => typeof e.props["data-own-door"] === "string").map((e) => e.props["data-own-door"]);
const door = (tree: unknown, which: string) => all(tree, (e) => e.props["data-own-door"] === which)[0];
const dialogs = (tree: unknown) => all(tree, (e) => e.type === Dialog);
const answer = (dialog: El, words: string) => all(dialog.props.actions, (e) => text(e.props.children) === words)[0];

beforeEach(() => {
  hooks.slots.clear();
  engine.asked = [];
  engine.withdraw = { ok: true };
  engine.gate = Promise.resolve();
  engine.edit = { ok: true };
  engine.hired = "شركة البناء الحديث";
  engine.cancel = { ok: true, status: 200, data: { status: "closed" } };
  said.toasts = [];
  said.refreshed = 0;
  said.reads = 0;
  d9.gate = Promise.resolve();
  d9.answer = { ok: true, status: 200, data: { items: [] } };
  ownProjects.reset();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the app's words and order (asked_services_page.dart)", () => {
  it("«حذف» for the card's customer while the work is not under way, «إلغاء المشروع» in its place while it is, then «تعديل» while ownerMayEdit lets it, under the card", () => {
    expect(ROW).toContain("final bool underWay = isMine && askedService.isInProgress;");
    expect(ROW).toContain("final bool canDelete = isMine && !underWay;");
    expect(ROW).toContain("final bool mayEdit = isMine && ownerMayEdit(askedService);");
    expect(ROW).toContain("if (mayEdit || canDelete || underWay)");
    const del = ROW.indexOf(`label: '${BOARD_OWN.delete}'`);
    const cancel = ROW.indexOf("label: kCancelProjectButton,");
    const edit = ROW.indexOf(`label: '${BOARD_OWN.edit}'`);
    expect(del).toBeGreaterThan(ROW.indexOf("ProjectCard("));
    expect(cancel).toBeGreaterThan(del);
    expect(edit).toBeGreaterThan(cancel);
    // «إلغاء المشروع» is its own word, the Dart's const, in red like «حذف», and what its tap runs is `_cancel`.
    expect(SECTION).toContain(`const String kCancelProjectButton = '${BOARD_OWN.cancel}';`);
    expect(BOARD_OWN.cancel).toBe(CANCEL_PROJECT_BUTTON);
    expect(ROW).toMatch(/if \(underWay\)\n\s+_cardAction\(\n\s+label: kCancelProjectButton,\n\s+icon: Icons\.cancel_outlined,\n\s+color: Colors\.red\.shade700,\n\s+onTap: \(\) => _cancel\(askedService\),/);
    expect(ROW).toMatch(/label: 'حذف',\n\s+icon: Icons\.delete_outline,\n\s+color: Colors\.red\.shade700,/);
    expect(ROW).toMatch(/label: 'تعديل',\n\s+icon: Icons\.edit_outlined,\n\s+color: AppTheme\.accent,/);
  });

  it("«إلغاء المشروع» is ONE helper, `cancelProjectFromCard`: the offers read once for the hire's name, the two steps, the door, a toast; the board's card and «مشاريعي»'s menu both run it", () => {
    const helper = between(SECTION, "Future<bool> cancelProjectFromCard(", "/// The profile a quote from the API opens");
    const at = (s: string) => helper.indexOf(s);
    const order = [
      "cubit.loadAskedServiceApplications(project)",
      "contractor = page.approved?.contractorName ?? '';",
      "confirmCancelProject(context, contractorName: contractor)",
      "cubit.cancelAskedServiceFromCubit(project)",
      "showDoneToast(kCancelProjectDone, context);",
      "showAlertToast(writeFailureText(cubit.lastRequestFailure, otherwise: kCancelProjectFailed), context);",
    ].map(at);
    expect(order.every((n) => n > -1), "every step is in the helper").toBe(true);
    expect([...order].sort((a, b) => a - b), "in the app's order").toEqual(order);
    // A read that fails names nobody («المقاول»): the cancel is still the owner's to make.
    expect(helper).toMatch(/\} catch \(_\) \{\n\s+\/\/ Named «المقاول»/);
    // The board's `_cancel` runs it, and says nothing of its own.
    expect(between(BOARD, "Future<void> _cancel(", "Future<void> _editDetails(")).toContain("await cancelProjectFromCard(context, askedService);");
    expect(repo("mobile-app/lib/ui/pages/my_requests_page.dart")).toContain("cancelProjectFromCard(context, askedService, busy:");
    expect(CANCEL_FAILED).toBe("تعذر إلغاء المشروع، حاول مرة أخرى");
    // The card's own copy of that line, for the one time the cancel's words did not load (askCancel's catch): the same words.
    expect(BOARD_CANCEL_FAILED).toBe(CANCEL_FAILED);
    expect(helper).toContain(`otherwise: kCancelProjectFailed`);
    expect(SECTION).toContain(`const String kCancelProjectFailed = '${CANCEL_FAILED}';`);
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
  it("whose doors: none for a card not the visitor's, «حذف» for theirs, «إلغاء المشروع» in its place while the work is under way, «تعديل» only before a hire", () => {
    expect(boardDoors(undefined)).toEqual({ canDelete: false, canCancel: false, mayEdit: false });
    for (const status of ["open", "closed", "pending", "rejected"]) {
      expect(boardDoors({ status, cancelled: false }), status).toEqual({ canDelete: true, canCancel: false, mayEdit: true });
    }
    // Under way: the server refuses a hired project's delete (request_hired), so the card offers the cancel in its place.
    expect(boardDoors({ status: "inProgress", cancelled: false })).toEqual({ canDelete: false, canCancel: true, mayEdit: false });
    // Finished is not under way: «حذف», no cancel.
    expect(boardDoors({ status: "completed", cancelled: false })).toEqual({ canDelete: true, canCancel: false, mayEdit: false });
    // Closed by hand is edited; closed by a cancel is not (0390), and «حذف» is back once it is cancelled.
    expect(boardDoors({ status: "closed", cancelled: true })).toEqual({ canDelete: true, canCancel: false, mayEdit: false });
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
  it("«حذف» then «تعديل» for an open project; «إلغاء المشروع» alone, in place of «حذف», while the work is under way; «حذف» alone once finished or cancelled", () => {
    expect(doors(drawn())).toEqual(["delete", "edit"]);
    expect(doors(drawn({ status: "inProgress", cancelled: false }))).toEqual(["cancel"]);
    expect(doors(drawn({ status: "completed", cancelled: false }))).toEqual(["delete"]);
    expect(doors(drawn({ status: "closed", cancelled: true }))).toEqual(["delete"]);
    expect(text(door(drawn(), "delete").props.children)).toBe(BOARD_OWN.delete);
    expect(text(door(drawn(), "edit").props.children)).toBe(BOARD_OWN.edit);
    expect(text(door(drawn(UNDER_WAY), "cancel").props.children)).toBe(BOARD_OWN.cancel);
  });

  it("each door answers a 44px finger on a phone (below 640px) and stays the 36px pill from 640px up; a press shrinks it", () => {
    for (const which of ["delete", "edit", "cancel"]) {
      const classes = String(door(drawn(which === "cancel" ? UNDER_WAY : undefined), which).props.className).split(/\s+/);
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

  // The question's dialog closes on its yes and keeps that button while it leaves, so a double tap reaches the same answer twice:
  // the second withdrawal is refused after the first went through, and its alert would follow the card's going. Once per
  // question (fix FX7, from the review of push #6, S1: «the older delete … sheets»).
  const askDelete = () => {
    (door(drawn(), "delete").props.onClick as () => void)();
    return answer(dialogs(drawn()).find((d) => d.props.open === true) as El, BOARD_DELETE_ASK.yes).props.onClick as () => void;
  };

  it("a double tap on «نعم» of the withdrawal's question withdraws it ONCE, and the card leaves once", async () => {
    // The second tap comes while the first withdrawal is out: held at the engine until the tap has been made.
    let answered: () => void = () => {};
    engine.gate = new Promise<void>((resolve) => { answered = resolve; });
    const yes = askDelete();
    yes();
    await settle();
    expect(engine.asked).toEqual([`withdraw ${ID}`]);
    yes();
    await settle();
    answered();
    await settle();
    expect(engine.asked).toEqual([`withdraw ${ID}`]);
    expect(said.toasts).toEqual([["left", ID]]);
    expect(said.refreshed).toBe(1);
  });

  it("a tap on that «نعم» after the withdrawal has landed, the dialog still leaving, sends nothing more", async () => {
    const yes = askDelete();
    yes();
    await settle();
    yes();
    await settle();
    expect(engine.asked).toEqual([`withdraw ${ID}`]);
    expect(said.toasts).toEqual([["left", ID]]);
    expect(said.refreshed).toBe(1);
  });

  it("the latch belongs to ONE question: after a refusal, «حذف» asked again withdraws again", async () => {
    engine.withdraw = { ok: false, message: BOARD_DELETE_FAILED };
    askDelete()();
    await settle();
    expect(said.toasts).toEqual([["alert", BOARD_DELETE_FAILED]]);
    engine.withdraw = { ok: true };
    askDelete()();
    await settle();
    expect(engine.asked).toEqual([`withdraw ${ID}`, `withdraw ${ID}`]);
    expect(said.toasts).toEqual([["alert", BOARD_DELETE_FAILED], ["left", ID]]);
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

  it("tells every card the moment the read lands, so a card drawn before it loses its bookmark then, not at the next rebuild of its list (the app's viewer_is.dart SELECTs the account: c680d72b9, point C)", async () => {
    d9.answer = { ok: true, status: 200, data: { items: [{ id: ID, status: "open", cancelledAt: null }] } };
    const told: Array<ReturnType<typeof ownProjects.snapshot>> = [];
    const stop = [1, 2].map(() => ownProjects.subscribe(() => told.push(ownProjects.snapshot())));
    expect(ownProjects.snapshot(), "drawn before the read: nothing is claimed").toBeNull();
    await settle();
    expect(told.length, "each card is told").toBe(2);
    expect(told.every((own) => own?.get(ID)?.status === "open"), "with the read's answer").toBe(true);
    stop.forEach((s) => s());
  });

  // The board waits for the one read as a page waits for its owner-only read (the app's own_hold.dart: the answer, or three seconds,
  // ends the wait), so a card of the visitor's own is not drawn with a bookmark for the moment before the doors rise (the Opus
  // review of hG, L2). The read is held by `d9.gate`, and the clock is the fake one.
  describe("the board WAITS for it, as a page waits for its owner-only read", () => {
    afterEach(() => {
      vi.useRealTimers();
    });
    const OWN = { ok: true, status: 200, data: { items: [{ id: ID, status: "open", cancelledAt: null }] } };
    const hold = () => {
      let release: () => void = () => {};
      d9.gate = new Promise<void>((r) => { release = r; });
      return release;
    };

    it("from the first card's question until the answer, and the answer ends it, and stops the clock", async () => {
      vi.useFakeTimers();
      const release = hold();
      d9.answer = OWN;
      expect(ownProjects.waiting(), "before any card asks").toBe(true);
      const told: boolean[] = [];
      const stop = ownProjects.subscribe(() => told.push(ownProjects.waiting()));
      expect(ownProjects.waiting(), "asked, not answered").toBe(true);
      expect(vi.getTimerCount(), "one clock for the board").toBe(1);
      release();
      await vi.advanceTimersByTimeAsync(1);
      expect(told).toEqual([false]);
      expect(ownProjects.waiting()).toBe(false);
      expect(ownProjects.snapshot()?.get(ID)?.status).toBe("open");
      expect(vi.getTimerCount(), "the answer took the clock with it").toBe(0);
      stop();
    });

    it("however many cards ask, there is one clock and one read", async () => {
      vi.useFakeTimers();
      const release = hold();
      const stop = [1, 2, 3, 4, 5].map(() => ownProjects.subscribe(() => {}));
      expect(vi.getTimerCount()).toBe(1);
      release();
      await vi.advanceTimersByTimeAsync(1);
      expect(said.reads).toBe(1);
      stop.forEach((s) => s());
    });

    it("a read that fails is an answer: the board stops waiting and draws the bookmark, as for a stranger's (the app's «a failed read is not his»)", async () => {
      vi.useFakeTimers();
      const release = hold();
      d9.answer = { ok: false, status: 401, error: { code: "unauthenticated" } };
      const told: boolean[] = [];
      const stop = ownProjects.subscribe(() => told.push(ownProjects.waiting()));
      expect(ownProjects.waiting()).toBe(true);
      release();
      await vi.advanceTimersByTimeAsync(1);
      expect(ownProjects.snapshot(), "nothing is claimed").toBeNull();
      expect(told).toEqual([false]);
      expect(ownProjects.waiting()).toBe(false);
      expect(vi.getTimerCount()).toBe(0);
      // A card drawn later asks again (nothing is known), and the board does not wait for that second read.
      d9.answer = OWN;
      const again = hold();
      const stopLate = ownProjects.subscribe(() => {});
      expect(said.reads, "the second read is out").toBe(2);
      expect(ownProjects.waiting()).toBe(false);
      expect(vi.getTimerCount()).toBe(0);
      again();
      await vi.advanceTimersByTimeAsync(1);
      stopLate();
      stop();
    });

    it("a read that never comes back is waited on for three seconds and no longer; a late answer is still the last word", async () => {
      vi.useFakeTimers();
      const release = hold();
      d9.answer = OWN;
      const told: Array<[boolean, boolean]> = [];
      const stop = ownProjects.subscribe(() => told.push([ownProjects.waiting(), ownProjects.snapshot()?.has(ID) ?? false]));
      await vi.advanceTimersByTimeAsync(2999);
      expect(ownProjects.waiting(), "2.999 s").toBe(true);
      expect(told).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);
      expect(ownProjects.waiting(), "3 s").toBe(false);
      expect(told, "every card is told when the wait is over").toEqual([[false, false]]);
      // The answer comes at last: the card is the visitor's after all, and says so.
      release();
      await vi.advanceTimersByTimeAsync(1);
      expect(told.at(-1)).toEqual([false, true]);
      expect(ownProjects.snapshot()?.get(ID)?.status).toBe("open");
      stop();
    });

    it("a board read again when the page is shown again does not wait again, and a forgotten copy starts over", async () => {
      vi.useFakeTimers();
      d9.answer = OWN;
      const stop = ownProjects.subscribe(() => {});
      await vi.advanceTimersByTimeAsync(1);
      expect(ownProjects.waiting()).toBe(false);
      const release = hold();
      void ownProjects.reload();
      expect(ownProjects.waiting(), "a second read, no wait").toBe(false);
      expect(vi.getTimerCount()).toBe(0);
      release();
      await vi.advanceTimersByTimeAsync(1);
      stop();
      ownProjects.reset();
      expect(ownProjects.waiting(), "nothing is known again").toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    });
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

describe("«إلغاء المشروع» under the card of a project under way (cancelProjectFromCard)", () => {
  /** The project page's own two steps, in the one dialog the board's card shows them in. */
  const cancelDialog = () => dialogs(drawn(UNDER_WAY)).find((d) => d.props.title === CANCEL_PROJECT_TITLE || d.props.title === CANCEL_PROJECT_FINAL_TITLE) as El;
  const open = () => cancelDialog()?.props.open === true;
  const tap = async (words: string) => {
    (answer(cancelDialog(), words).props.onClick as () => void)();
    await settle();
  };
  /** The tap on the pill, and the board's wait for the hire's name and the words to load. */
  const press = async () => {
    (door(drawn(UNDER_WAY), "cancel").props.onClick as () => void)();
    await settle();
  };

  it("nothing is read until the tap; the tap reads the project's offers ONCE for the hire's name, then asks step one — in red, naming them, with the rating note", async () => {
    drawn(UNDER_WAY);
    expect(engine.asked).toEqual([]);
    expect(cancelDialog()).toBeUndefined();
    await press();
    expect(engine.asked).toEqual([`hired ${ID}`]);
    expect(open()).toBe(true);
    const step = cancelDialog();
    expect(step.props.title).toBe(CANCEL_PROJECT_TITLE);
    expect(text(step.props.description)).toBe(`${cancelProjectWarning("شركة البناء الحديث")}${CANCEL_PROJECT_RATE_NOTE}`);
    expect(all(step.props.description, (e) => e.props["data-cancel-body"] === 1)).toHaveLength(1);
    expect(String(all(step.props.description, (e) => e.props["data-cancel-body"] === 1)[0].props.className)).toContain("text-danger");
    expect(step.props.tone).toBe("danger");
    expect(answer(step, CANCEL_PROJECT_CONTINUE)).toBeDefined();
    expect(answer(step, CANCEL_PROJECT_BACK)).toBeDefined();
    // Asking sent nothing and the pill waits for nothing now.
    expect(said.toasts).toEqual([]);
    expect(door(drawn(UNDER_WAY), "cancel").props.disabled).toBe(false);
  });

  it("a hire's name that could not be read names «المقاول»: the cancel is still the owner's to make", async () => {
    engine.hired = "";
    await press();
    expect(text(cancelDialog().props.description)).toContain(cancelProjectWarning(""));
    expect(cancelProjectWarning("")).toContain("قبلت عرض المقاول.");
  });

  it("step one's yes goes on to step two and sends nothing; only step two's yes sends the cancel, then «تم إلغاء المشروع», the visitor's projects and the board read again", async () => {
    await press();
    await tap(CANCEL_PROJECT_CONTINUE);
    expect(engine.asked).toEqual([`hired ${ID}`]);
    expect(open()).toBe(true);
    const last = cancelDialog();
    expect(last.props.title).toBe(CANCEL_PROJECT_FINAL_TITLE);
    expect(text(last.props.description)).toBe(CANCEL_PROJECT_FINAL_BODY);
    expect(answer(last, CANCEL_PROJECT_CONFIRM)).toBeDefined();
    expect(said.toasts).toEqual([]);
    await tap(CANCEL_PROJECT_CONFIRM);
    expect(engine.asked).toEqual([`hired ${ID}`, `cancel ${ID}`]);
    expect(open()).toBe(false);
    expect(said.toasts).toEqual([["done", CANCEL_PROJECT_DONE]]);
    // «ملغي» with «حذف» back: the visitor's own projects are read once more, and the board with them.
    expect(said.reads).toBe(1);
    expect(said.refreshed).toBe(1);
    expect(door(drawn(UNDER_WAY), "cancel").props.disabled).toBe(false);
  });

  it("«تراجع» at either step sends nothing and closes it", async () => {
    await press();
    await tap(CANCEL_PROJECT_BACK);
    expect(open()).toBe(false);
    await press();
    await tap(CANCEL_PROJECT_CONTINUE);
    expect(open()).toBe(true);
    await tap(CANCEL_PROJECT_BACK);
    expect(open()).toBe(false);
    // Escape and the ground are «تراجع» too.
    await press();
    (cancelDialog().props.onClose as () => void)();
    await settle();
    expect(open()).toBe(false);
    expect(engine.asked.filter((a) => a.startsWith("cancel"))).toEqual([]);
    expect(said.toasts).toEqual([]);
    expect(said.refreshed).toBe(0);
  });

  it("a refusal is the app's alert toast in its own words, and the card stays as it was", async () => {
    engine.cancel = { ok: false, status: 409, error: { code: "conflict", reason: "not_cancellable" } };
    await press();
    await tap(CANCEL_PROJECT_CONTINUE);
    await tap(CANCEL_PROJECT_CONFIRM);
    expect(said.toasts).toEqual([["alert", SIGN_IN_CONFLICTS.not_cancellable]]);
    expect(said.refreshed).toBe(0);
    expect(said.reads).toBe(0);
    // One no table names says the card's own line.
    said.toasts = [];
    engine.cancel = { ok: false, status: 500, error: { code: "server_error" } };
    await press();
    await tap(CANCEL_PROJECT_CONTINUE);
    await tap(CANCEL_PROJECT_CONFIRM);
    expect(said.toasts).toEqual([["alert", CANCEL_FAILED]]);
  });

  it("the pill waits (a spinner, disabled) while the hire's name is read and while the cancel is out; a second press in that time asks nothing more", async () => {
    // The hire's name is slow to come: a second press meanwhile reads nothing more.
    let release: (name: string) => void = () => {};
    const slow = new Promise<string>((resolve) => { release = resolve; });
    const offers = await import("@/lib/api/offers");
    const real = offers.hiredContractor;
    (offers as { hiredContractor: unknown }).hiredContractor = async (project: string) => { engine.asked.push(`hired ${project}`); return slow; };
    try {
      (door(drawn(UNDER_WAY), "cancel").props.onClick as () => void)();
      await settle();
      expect(door(drawn(UNDER_WAY), "cancel").props.disabled).toBe(true);
      expect(door(drawn(UNDER_WAY), "cancel").props["aria-busy"]).toBe(true);
      (door(drawn(UNDER_WAY), "cancel").props.onClick as () => void)();
      await settle();
      expect(engine.asked).toEqual([`hired ${ID}`]);
      release("شركة البناء الحديث");
      await settle();
      expect(door(drawn(UNDER_WAY), "cancel").props.disabled).toBe(false);
      expect(open()).toBe(true);
    } finally {
      (offers as { hiredContractor: unknown }).hiredContractor = real;
    }
  });

  // The dialog that closes on the last «نعم» keeps its button while it leaves, and that button's closure holds the step it was drawn
  // at: a double tap reaches the same answer twice. The cancel is irreversible, so it goes once, and one toast says so (fix FX7,
  // from the review of push #6, S1).
  it("a double tap on the last step's yes sends the cancel ONCE, with ONE toast and one read again", async () => {
    await press();
    await tap(CANCEL_PROJECT_CONTINUE);
    const yes = answer(cancelDialog(), CANCEL_PROJECT_CONFIRM).props.onClick as () => void;
    yes();
    yes();
    await settle();
    expect(engine.asked.filter((a) => a.startsWith("cancel"))).toEqual([`cancel ${ID}`]);
    expect(said.toasts).toEqual([["done", CANCEL_PROJECT_DONE]]);
    expect(said.refreshed).toBe(1);
  });

  it("a tap on that button after the cancel has landed, while the dialog is still leaving, sends nothing more", async () => {
    await press();
    await tap(CANCEL_PROJECT_CONTINUE);
    const yes = answer(cancelDialog(), CANCEL_PROJECT_CONFIRM).props.onClick as () => void;
    yes();
    await settle();
    expect(said.toasts).toEqual([["done", CANCEL_PROJECT_DONE]]);
    yes();
    await settle();
    expect(engine.asked.filter((a) => a.startsWith("cancel"))).toEqual([`cancel ${ID}`]);
    expect(said.toasts).toEqual([["done", CANCEL_PROJECT_DONE]]);
    expect(said.refreshed).toBe(1);
  });

  it("the latch belongs to ONE question: after a refusal the cancel asked again is sent again", async () => {
    engine.cancel = { ok: false, status: 409, error: { code: "conflict", reason: "not_cancellable" } };
    await press();
    await tap(CANCEL_PROJECT_CONTINUE);
    await tap(CANCEL_PROJECT_CONFIRM);
    expect(said.toasts).toEqual([["alert", SIGN_IN_CONFLICTS.not_cancellable]]);
    engine.cancel = { ok: true, status: 200, data: { status: "closed" } };
    await press();
    await tap(CANCEL_PROJECT_CONTINUE);
    await tap(CANCEL_PROJECT_CONFIRM);
    expect(engine.asked.filter((a) => a.startsWith("cancel"))).toEqual([`cancel ${ID}`, `cancel ${ID}`]);
    expect(said.toasts).toEqual([["alert", SIGN_IN_CONFLICTS.not_cancellable], ["done", CANCEL_PROJECT_DONE]]);
  });

  // askCancel loads the project page's words and reads the hire's name on the first tap; if that load fails (a flaky network)
  // nothing used to be said: the promise rejected unhandled and the pill just stopped spinning (the review of push #6, L8).
  it("a load that fails on the tap says the cancel could not start, in the app's own words, and the pill is free to be pressed again", async () => {
    const offers = await import("@/lib/api/offers");
    const real = offers.hiredContractor;
    (offers as { hiredContractor: unknown }).hiredContractor = async () => { throw new TypeError("Failed to fetch dynamically imported module"); };
    try {
      await press();
      expect(said.toasts).toEqual([["alert", BOARD_CANCEL_FAILED]]);
      expect(open()).toBe(false);
      expect(door(drawn(UNDER_WAY), "cancel").props.disabled).toBe(false);
      expect(door(drawn(UNDER_WAY), "cancel").props["aria-busy"]).toBeUndefined();
    } finally {
      (offers as { hiredContractor: unknown }).hiredContractor = real;
    }
    // CONTROL: the next press, the load working, asks step one and says nothing more.
    await press();
    expect(open()).toBe(true);
    expect(said.toasts).toEqual([["alert", BOARD_CANCEL_FAILED]]);
  });

  it("the line a failed load says is the app's kCancelProjectFailed, kept in the board's own model so it needs no chunk", () => {
    expect(SECTION).toContain(`const String kCancelProjectFailed = '${BOARD_CANCEL_FAILED}';`);
    expect(repo("webapp/src/lib/models/boardOwn.ts")).toContain(`export const BOARD_CANCEL_FAILED = "${BOARD_CANCEL_FAILED}";`);
  });

  it("the project's own page words, loaded on the first tap only: the board never imports them up front", () => {
    const board = repo("webapp/src/components/requests/BoardOwnDoors.tsx");
    expect(board).toContain('import("@/components/me/CancelProject")');
    expect(board).toContain('import("@/lib/api/offers")');
    expect(board).not.toMatch(/^import \{[^}]*\} from "@\/components\/me\/CancelProject";$/m);
    expect(board).toContain('import type { CancelStep } from "@/components/me/CancelProject";');
    // One flow, not a second one: the board uses the project page's functions, not its own.
    for (const name of ["cancelSteps(name)", "cancel.flow.cancelAnswer(at, yes)", "cancel.flow.sendCancel(projectId)", "hiredContractor(projectId)"]) {
      expect(board, name).toContain(name);
    }
  });
});
