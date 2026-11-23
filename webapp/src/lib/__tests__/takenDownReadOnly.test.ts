// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A project a report's takedown hid and that still stands is READ-ONLY (0384), and since 0511 its owner has ONE action on it, «عدّل وأعد
// الإرسال» (the lead, 23 Nov 2026, after the offers lane's Opus review: D10 answers it to its owner with `takenDown: true`, so every site
// reader of the owner's project draws it with no offers, no delete, no close, no reopen and no cancel — none of those doors drawn, and the
// engine sends none of them). Each door that reads the owner's one project and acts on it is held to that rule here: the project's page,
// «إجراءات» on «مشاريعي»'s card, the page's top bar, the board's own doors, the engine's close, reopen and delete, and the cancel. The rule's
// Dart is `ownerMayEdit` and `_RequestCard` (my_requests_page.dart), pinned in editOnceHired.test.ts, and, since the offers lane's 8f135a300 (the
// review's L3), the page's own: full_asked_service_page.dart draws the takedown line and no hire card, offers door or «حذف»; the notice's tap
// (notifications_page.dart) and the chat's offer row (chat_room_page.dart) are pinned in notificationRouting.test.ts and chatTopCardTaps.test.ts.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
const stood = vi.hoisted(() => ({ found: null as unknown, replaced: null as string | null }));
vi.mock("@/lib/data/myProjectOffers", () => ({ readMyProject: async () => stood.found, replacedProjectOf: async () => stood.replaced }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
}));
vi.mock("@/components/nav/AppLink", async () => {
  const react = await import("react");
  return {
    AppLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) =>
      react.createElement("a", { href, className }, children),
  };
});
vi.mock("@/lib/photoLadder", () => ({ ladderPhoto: async () => ({ ok: false, code: "unsupported_type" }) }));
vi.mock("@/lib/api/uploads", () => ({ uploadPhoto: async () => ({ ok: false, status: 0, error: { code: "network" } }) }));

import MyRequestPage from "@/app/me/requests/[date]/page";
import { ProjectOwnerActions } from "@/components/project/ProjectOwnerActions";
import { HeroWords, PublisherBlock, DescriptionCard } from "@/components/project/ProjectSections";
import { TakenDownPill } from "@/components/project/TakenDownPill";
import { MyRequestActions } from "@/components/me/MyRequestActions";
import { CompleteProject } from "@/components/me/CompleteProject";
import { CancelProject, sendCancel } from "@/components/me/CancelProject";
import { apiRequestEngine } from "@/components/me/apiRequestEngine";
import { AppLink } from "@/components/nav/AppLink";
import { EDIT_AND_RESEND } from "@/lib/models/myProject";
import { TAKEN_DOWN_LABEL } from "@/lib/models/takenDown";
import { ownProjectsFrom, boardDoors } from "@/lib/models/boardOwn";
import type { AskedServiceStatus } from "@/lib/models/askedService";

const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5f";
const EDIT = `/me/requests/${P}/edit`;

function project(over: { status?: string; takenDown?: boolean; cancelled?: boolean; count?: number } = {}) {
  const status = over.status ?? "open";
  return {
    phone: "", next: null, approved: null, offers: [], total: 0, budget: { budgetMin: 10000, budgetMax: 20000 }, hasTrades: true,
    picture: "", district: "الملقا",
    request: {
      id: P, serviceDetails: "ترميم حمامين في شقة مسكونة", location: "الرياض", date: new Date(Date.now() - 3 * 86_400_000).toISOString(),
      isOpen: status === "open", status, applicationsCount: over.count ?? 2, views: 7, services: ["سباك"],
      isUrgent: false, reviewNote: "", publicPath: over.takenDown ? null : "/requests/sabaka-riyadh", cancelled: over.cancelled ?? false,
      takenDown: over.takenDown ?? false, readiness: null,
    },
    mine: { sitePhotos: [], inspirationPhotos: [], budgetMin: 10000, budgetMax: 20000, contractScope: "supplyAndInstall", projectTypeKey: null, specs: {} },
  };
}

type El = { type: unknown; props: Record<string, unknown> };
function walk(node: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) walk(n, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  out.push(node as El);
  walk((node as El).props.children, out);
  return out;
}
const textOf = (node: unknown): string => {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(textOf).join("");
  return node && typeof node === "object" && "props" in node ? textOf((node as El).props.children) : "";
};
const draw = async () => walk(await MyRequestPage({ params: Promise.resolve({ date: P }) }));
const of = (els: El[], type: unknown) => els.filter((e) => e.type === type);

afterEach(() => { vi.unstubAllGlobals(); stood.replaced = null; });

describe("the project's page, for a project a takedown hid", () => {
  it("draws it with ONE action, «عدّل وأعد الإرسال» at the top, its takedown line, and no «حذف», no offers door, no hire card, no public page — and the publisher block and the status as the app keeps them", async () => {
    for (const status of ["open", "closed", "rejected", "pending"]) {
      stood.found = project({ status, takenDown: true });
      const els = await draw();
      expect(of(els, ProjectOwnerActions).map((e) => e.props), status).toEqual([{ phone: "", projectId: P, editHref: EDIT, deletable: false, takenDown: true }]);
      expect(els.filter((e) => e.type === AppLink && e.props["data-offers-door"] !== undefined), `${status}: offers door`).toEqual([]);
      expect(els.filter((e) => e.type === AppLink && String(e.props.href).startsWith("/requests/")), `${status}: public page`).toEqual([]);
      // The takedown line, once, in the app's words (`kTakenDownLabel`); the app draws it where the hire's card would stand and leaves the poster
      // block and the hero as they are (full_asked_service_page.dart: `s.takenDown` guards only the section, the offers door and «حذف»).
      expect(of(els, TakenDownPill), `${status}: the line`).toHaveLength(1);
      expect(of(els, PublisherBlock), `${status}: publisher`).toHaveLength(1);
      // ... drawn with NO link: a taken-down project has no public side to open the publisher's profile through (the review's L1).
      expect(of(els, PublisherBlock)[0].props.href, `${status}: the publisher's link`).toBeNull();
      const [words] = of(els, HeroWords).map((e) => e.props);
      expect(textOf(words.status), status).not.toBe(TAKEN_DOWN_LABEL);
      // The project's own words stay, read-only.
      expect(of(els, DescriptionCard)).toHaveLength(1);
    }
    // The pill itself: the app's label, once, with the struck eye.
    const pill = renderToStaticMarkup(createElement(TakenDownPill));
    expect(pill).toContain(`>${TAKEN_DOWN_LABEL}</p>`);
    expect(pill).toContain("data-taken-down");
    expect(TAKEN_DOWN_LABEL).toBe("أُخفي بعد مراجعة بلاغ");
  });

  it("is the app's page: the line where the hire's card stood, the card, the offers door and «حذف» guarded by `takenDown`, the poster block not", () => {
    const app = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/full_asked_service_page.dart"), "utf8");
    const label = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/widgets/taken_down.dart"), "utf8");
    expect(label).toContain(`const String kTakenDownLabel = '${TAKEN_DOWN_LABEL}';`);
    expect(app).toContain("if (_isOwner && s.takenDown) const Padding(padding: EdgeInsets.fromLTRB(16, 12, 16, 0), child: Align(alignment: AlignmentDirectional.centerStart, child: TakenDownPill())),");
    expect(app).toContain("if (_isOwner && !s.takenDown) section,");
    expect(app).toContain("if (_isOwner && !s.status.awaitingReview && !s.takenDown)");
    expect(app).toContain("if (_isOwner && !widget.askedService.isInProgress && !widget.askedService.takenDown)");
    expect(app).toContain("FadeSlideIn(child: _posterBlock()),");
    expect(app).not.toMatch(/takenDown\)?\s*FadeSlideIn\(child: _posterBlock/);
    // The site's page, line for line the same guards.
    const page = readFileSync(join(__dirname, "..", "..", "app/me/requests/[date]/page.tsx"), "utf8");
    expect(page).toContain("{takenDown && <TakenDownPill />}");
    expect(page.indexOf("{takenDown && <TakenDownPill />}")).toBeLessThan(page.indexOf("<PublisherBlock"));
    expect(page).toContain("{!awaitingReview && !takenDown && (");
    expect(page).toContain("deletable={!underWay && !takenDown} takenDown={takenDown}");
    expect(page).toContain("{onNewBackend && !takenDown && (request.status");
    expect(page).not.toContain("{!takenDown && (\n        <PublisherBlock");
  });

  it("a read again marks a project taken down while its page is open: the site's page reads again when shown (`ReadsAgainWhenShown`), and the app's cubit says what moved", () => {
    const cubit = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/logic/users_cubit/user_cubit.dart"), "utf8");
    expect(cubit).toContain("final bool takenDownMoved = now.takenDown != askedService.takenDown;");
    expect(cubit).toContain("if (now.status == askedService.status && now.cancelledAt == askedService.cancelledAt) return takenDownMoved;");
    const page = readFileSync(join(__dirname, "..", "..", "app/me/requests/[date]/page.tsx"), "utf8");
    expect(page).toContain("<ReadsAgainWhenShown />");
  });

  it("the offers page keeps its floor in the app (the takedown line, no section) and has none to need on the site: its read is `myRequestById`, which answers not found for a takedown", () => {
    const offers = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/project_offers_page.dart"), "utf8");
    expect(offers).toContain("if (widget.askedService.takenDown)");
    expect(offers).toContain("key: ValueKey<String>('projectOffersTakenDown'),");
    for (const f of ["app/me/requests/[date]/offers/page.tsx", "app/me/requests/[date]/accepted/page.tsx"]) {
      const src = readFileSync(join(__dirname, "..", "..", f), "utf8");
      expect(src, f).toContain("readMyProject(");
      expect(src, f).not.toContain("myRequestOrTakedownById");
    }
    const plan = readFileSync(join(__dirname, "..", "..", "app/me/requests/[date]/plan/page.tsx"), "utf8");
    expect(plan).not.toContain("myRequestOrTakedownById");
  });

  it("a taken-down project that was HIRED has no action at all (E-a: D4 asks `edit_hired` first) and no hire card, no cancel, no completion", async () => {
    for (const over of [{ status: "inProgress" }, { status: "completed" }, { status: "closed", cancelled: true }]) {
      stood.found = { ...project({ ...over, takenDown: true }), approved: { contractorName: "مؤسسة السباكة", contractorId: "c-1", customerName: "", contractorPhone: "" } };
      const els = await draw();
      expect(of(els, ProjectOwnerActions).map((e) => e.props.editHref), JSON.stringify(over)).toEqual([null]);
      expect(of(els, ProjectOwnerActions).map((e) => e.props.deletable), JSON.stringify(over)).toEqual([false]);
      expect(of(els, CompleteProject), JSON.stringify(over)).toEqual([]);
      expect(of(els, CancelProject), JSON.stringify(over)).toEqual([]);
      expect(els.filter((e) => e.type === AppLink && e.props["data-offers-door"] !== undefined), JSON.stringify(over)).toEqual([]);
    }
  });

  it("the same project not taken down keeps every one of those doors (the control: the page was not drawn read-only for everybody)", async () => {
    stood.found = { ...project({ status: "inProgress" }), approved: { contractorName: "مؤسسة السباكة", contractorId: "c-1", customerName: "", contractorPhone: "" } };
    const els = await draw();
    expect(of(els, PublisherBlock)).toHaveLength(1);
    // The control for the missing link: a live project's block opens its owner's profile through the project.
    expect(of(els, PublisherBlock)[0].props.href).toBe(`/people/by-request/${P}`);
    expect(of(els, TakenDownPill)).toEqual([]);
    expect(of(els, CompleteProject)).toHaveLength(1);
    expect(els.filter((e) => e.type === AppLink && e.props["data-offers-door"] !== undefined)).toHaveLength(1);
    expect(of(els, ProjectOwnerActions).map((e) => e.props.takenDown)).toEqual([false]);
    stood.found = project({ status: "open" });
    expect(textOf(of(await draw(), HeroWords)[0].props.status)).toBe("مفتوح");
  });

  it("an old address of a replaced taken-down project opens its replacement, and none is not found", async () => {
    stood.found = "none";
    stood.replaced = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a77";
    await expect(draw()).rejects.toThrow(/^NEXT_REDIRECT \/me\/requests\/01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a77$/);
    stood.replaced = null;
    await expect(draw()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("the top bar and the card's «إجراءات», for a project a takedown hid", () => {
  const bar = (over: { takenDown?: boolean; deletable?: boolean; editHref?: string | null }) =>
    renderToStaticMarkup(createElement(ProjectOwnerActions, { phone: "", projectId: P, editHref: "editHref" in over ? (over.editHref ?? null) : EDIT, deletable: over.deletable ?? true, takenDown: over.takenDown }));

  it("the top bar draws «عدّل وأعد الإرسال» and never «حذف», whatever `deletable` says; with no edit either it draws nothing", () => {
    const html = bar({ takenDown: true, deletable: true });
    expect(html).toContain(EDIT_AND_RESEND);
    expect(html).not.toContain("حذف");
    expect(bar({ takenDown: true, editHref: null, deletable: true })).toBe("");
    // The control: the same bar for a project nobody took down draws «حذف».
    expect(bar({ takenDown: false })).toContain("حذف");
  });

  const card = (status: AskedServiceStatus, takenDown: boolean, cancelled = false) =>
    renderToStaticMarkup(createElement(MyRequestActions, { phone: "", date: P, status, cancelled, applicationsCount: 2, takenDown }));

  it("«مشاريعي»'s actions draw the edit alone — no «إجراءات» button, so no close, reopen, delete or cancel — and nothing once it was hired", () => {
    for (const status of ["open", "closed", "rejected", "pending"] as const) {
      const html = card(status, true);
      expect(html, status).toMatch(new RegExp(`<a href="${EDIT}"[^>]*>${EDIT_AND_RESEND}</a>`));
      for (const gone of ['aria-label="إجراءات"', "aria-haspopup", "<button", "إغلاق المشروع", "إعادة فتح المشروع", "حذف", "إلغاء المشروع"]) expect(html, `${status}: ${gone}`).not.toContain(gone);
    }
    for (const [status, cancelled] of [["inProgress", false], ["completed", false], ["closed", true]] as const) {
      const html = card(status, true, cancelled);
      expect(html, status).not.toContain("<a ");
      expect(html, status).not.toContain("<button");
    }
    // The control: an open project nobody took down keeps its menu.
    expect(card("open", false)).toContain('aria-label="إجراءات"');
  });

  it("«مشاريعي»'s list draws a taken-down row as the read-only card, with the one edit; the menu component is never mounted for it", () => {
    const page = readFileSync(join(__dirname, "..", "..", "app/me/requests/page.tsx"), "utf8");
    expect(page).toContain("r.takenDown ? (");
    expect(page).toContain("edit={ownerMayEdit(r.status, r.cancelled === true, true)");
  });
});

describe("the board's own doors, for a project a takedown hid", () => {
  it("D9's answer names it, and the visitor's own projects skip it: no «حذف», no «إلغاء المشروع» under a card that carries its id", () => {
    const own = ownProjectsFrom({ ok: true, status: 200, data: { items: [
      { id: "a", status: "open", cancelledAt: null },
      { id: "b", status: "open", cancelledAt: null, takenDown: true },
      { id: "c", status: "inProgress", cancelledAt: null, takenDown: true },
      { id: "d", status: "open", cancelledAt: null, takenDown: false },
    ] } } as never);
    expect([...(own ?? new Map()).keys()]).toEqual(["a", "d"]);
    expect(boardDoors(own?.get("b"))).toEqual({ canDelete: false, canCancel: false });
    expect(boardDoors(own?.get("c"))).toEqual({ canDelete: false, canCancel: false });
  });
});

describe("the engine sends none of the project's actions for a project a takedown hid", () => {
  /** The global fetch, recording every call: nothing may go out. */
  function recordFetch() {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      return new Response(JSON.stringify({ status: "closed" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    return calls;
  }

  it("close, reopen and delete answer the action's own failure line and send NOTHING; the same calls for a project nobody took down are sent", async () => {
    const calls = recordFetch();
    const down = { phone: "", id: P, takenDown: true };
    expect(await apiRequestEngine.setOpen(down, false)).toEqual({ ok: false, message: "تعذر تحديث حالة الطلب، حاول مرة أخرى" });
    expect(await apiRequestEngine.setOpen(down, true)).toEqual({ ok: false, message: "تعذر تحديث حالة الطلب، حاول مرة أخرى" });
    expect(await apiRequestEngine.withdraw(down)).toEqual({ ok: false, message: "تعذر حذف المشروع، حاول مرة أخرى" });
    expect(calls).toEqual([]);
    // The controls: with the flag off (or absent) each goes out.
    expect((await apiRequestEngine.setOpen({ phone: "", id: P }, false)).ok).toBe(true);
    expect((await apiRequestEngine.setOpen({ phone: "", id: P, takenDown: false }, true)).ok).toBe(true);
    expect(calls).toEqual([`POST /api/v1/requests/${P}/status`, `POST /api/v1/requests/${P}/status`]);
  });

  it("the cancel sends nothing for it either, and the card's cancel asks nothing of the offers", async () => {
    const calls = recordFetch();
    expect(await sendCancel(P, { takenDown: true })).toEqual({ ok: false, message: "تعذر إلغاء المشروع، حاول مرة أخرى" });
    expect(calls).toEqual([]);
    const actions = readFileSync(join(__dirname, "..", "..", "components/me/MyRequestActions.tsx"), "utf8");
    expect(actions).toContain("const done = await sendCancel(date, { takenDown });");
    expect(actions).toMatch(/async function askCancel\(\) \{\n(?:\s*\/\/[^\n]*\n)*\s+if \(takenDown\) return;/);
    expect(actions).toContain("const project = { phone, id: date, takenDown };");
  });
});
