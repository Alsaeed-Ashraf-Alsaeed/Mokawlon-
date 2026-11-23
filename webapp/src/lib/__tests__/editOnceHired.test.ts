// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// E-a (the owner, 19 Nov 2026, first-hand: «E-a»), then 0511 (the owner, 23 Nov 2026, first-hand: «a user can't edit a project unless a
// moderator took it down … you will creae a fresh new project and delete the only one»): a project is edited only when a moderator
// refused it or took it down, and never once an offer is accepted — the site's half of the app's ownerMayEdit
// (asked_service_status.dart) and edit_once_hired_test.dart. In progress, completed and cancelled are past it: D4 refuses the edit
// `edit_hired`; open, closed by hand and waiting for review are not edited at all: D4 answers `edit_locked`. Every door to the edit
// form asks ownerMayEdit: «عدّل وأعد الإرسال» at the top of the project's page, on «مشاريعي»'s card and under a taken-down one; the
// board's own card has none (the app's asked_services_page.dart `_row`; the site's BoardOwnDoors, its states drawn in
// boardOwn.test.ts). A form opened before the hire and sent after it is told why, in the app's sentence. Each rule with the fixture
// where the wrong answer exists: a project closed by hand (no hire) beside a cancelled one, and «حذف» or «إجراءات» still drawn
// where the edit is not.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { RequestFields, RequestKept } from "@/components/me/requestEngine";

vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
const stood = vi.hoisted(() => ({ found: null as unknown }));
vi.mock("@/lib/data/myProjectOffers", () => ({ readMyProject: async () => stood.found }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));
vi.mock("@/components/nav/AppLink", async () => {
  const react = await import("react");
  return {
    AppLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) =>
      react.createElement("a", { href, className }, children),
  };
});
vi.mock("@/components/me/requestChoice", () => ({ loadRequestEngine: async () => ({}) }));
// The new backend's photo pipeline, stood in (W-2d's, tested there): the engine imports it; this edit sends no photo.
vi.mock("@/lib/photoLadder", () => ({ ladderPhoto: async () => ({ ok: false, code: "unsupported_type" }) }));
vi.mock("@/lib/api/uploads", () => ({ uploadPhoto: async () => ({ ok: false, status: 0, error: { code: "network" } }) }));

import MyRequestPage from "@/app/me/requests/[date]/page";
import { ProjectOwnerActions } from "@/components/project/ProjectOwnerActions";
import { MyRequestActions } from "@/components/me/MyRequestActions";
import { apiRequestEngine } from "@/components/me/apiRequestEngine";
import { apiMessage, writeFailureText } from "@/lib/api/messages";
import { askedServiceFromJson, type AskedServiceStatus } from "@/lib/models/askedService";
import { EDIT_AND_RESEND, ownerMayEdit } from "@/lib/models/myProject";
import { PROJECT_PAGE } from "@/lib/models/projectPage";
import { problemsFromApi } from "@/lib/models/requestDraftRules";

const REPO = join(__dirname, "..", "..", "..", "..");
const repo = (p: string) => readFileSync(join(REPO, p), "utf8");

const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5e";
const EDIT = `/me/requests/${P}/edit`;

/** The app's sentence for the refusal, read from its table rather than typed here. */
const SENTENCE = /^ {2}'edit_hired': '([^']*)',$/m.exec(repo("mobile-app/lib/data/api/api_messages.dart"))?.[1] ?? "";

type State = { status: string; cancelled: boolean };
/** Past an accepted offer: in progress, completed, and cancelled (0390: `closed` with its cancel). */
const HIRED: State[] = [
  { status: "inProgress", cancelled: false },
  { status: "completed", cancelled: false },
  { status: "closed", cancelled: true },
];
/** The ONE state a moderator's refusal leaves (0511; a first-review refusal and the takedown of an open project are both `rejected`). */
const REJECTED: State = { status: "rejected", cancelled: false };
/** Not edited at all: open, closed by hand — the cancelled one's twin — and waiting for its first review. */
const OPEN: State = { status: "open", cancelled: false };
const PENDING: State = { status: "pending", cancelled: false };
const CLOSED: State = { status: "closed", cancelled: false };
const LOCKED = [OPEN, PENDING, CLOSED];
const named = (s: State) => (s.cancelled ? "cancelled" : s.status);

describe("ownerMayEdit, the app's rule", () => {
  it("a refused project may be edited; open, closed by hand and waiting may not; a hired one may not, taken down or not", () => {
    expect(ownerMayEdit(REJECTED.status, REJECTED.cancelled)).toBe(true);
    for (const s of LOCKED) expect(ownerMayEdit(s.status, s.cancelled), named(s)).toBe(false);
    for (const s of HIRED) expect(ownerMayEdit(s.status, s.cancelled), named(s)).toBe(false);
    // A report's takedown that still stands (`takenDown`) is the other way in, whatever the status it keeps...
    for (const s of [...LOCKED, REJECTED]) expect(ownerMayEdit(s.status, s.cancelled, true), `${named(s)} taken down`).toBe(true);
    // ... but a hire is past it either way (E-a): D4 asks `edit_hired` first.
    for (const s of HIRED) expect(ownerMayEdit(s.status, s.cancelled, true), `${named(s)} taken down`).toBe(false);
    // The app's rule, and its one name.
    const status = repo("mobile-app/lib/ui/widgets/asked_service_status.dart");
    expect(status).toContain("bool ownerMayEdit(AskedService s) =>\n    (s.status == AskedServiceStatus.rejected || s.takenDown) && !(s.isInProgress || s.isCompleted || s.isCancelled);");
    expect(status).toContain(`const String kEditAndResendLabel = '${EDIT_AND_RESEND}';`);
    expect(EDIT_AND_RESEND).toBe("عدّل وأعد الإرسال");
    // The app's three hired states; its cancelled is a `closed` project with its cancel's time, the site's `cancelled`.
    expect(repo("mobile-app/lib/data/models/asked_service_model.dart"))
      .toContain("bool get isCancelled => status == AskedServiceStatus.closed && cancelledAt.isNotEmpty;");
  });
});

/** One of mine as readMyProject reads it, in `s`, with no site photo of its own. */
function project(s: State) {
  return {
    phone: "", next: null, approved: null, offers: [], total: 0, budget: { budgetMin: 10000, budgetMax: 20000 }, hasTrades: true,
    picture: "", district: "",
    request: {
      id: P, serviceDetails: "ترميم واجهة المحل التجاري", location: "الرياض", date: "2026-11-19T08:00:00.000Z",
      isOpen: s.status === "open", status: s.status, applicationsCount: 2, views: 3, services: ["سباك"],
      isUrgent: false, reviewNote: "", publicPath: null, cancelled: s.cancelled, readiness: null,
    },
    mine: {
      sitePhotos: [], inspirationPhotos: [], budgetMin: 10000, budgetMax: 20000, contractScope: "supplyAndInstall",
      projectTypeKey: null, specs: { startWindow: "خلال أسبوع" },
    },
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
/** The address the project page hands its top bar's «تعديل», for one of mine in `s`. */
async function topBarEdit(s: State): Promise<unknown[]> {
  stood.found = project(s);
  const els = walk(await MyRequestPage({ params: Promise.resolve({ date: P }) }));
  return els.filter((e) => e.type === ProjectOwnerActions).map((e) => e.props.editHref);
}

describe("«عدّل وأعد الإرسال» at the top of the project's page", () => {
  it("only on a project a moderator refused: none open, waiting, closed by hand, in progress, completed or cancelled, as the app's top bar asks", async () => {
    for (const s of [...HIRED, ...LOCKED]) expect(await topBarEdit(s), named(s)).toEqual([null]);
    expect(await topBarEdit(REJECTED)).toEqual([EDIT]);
    expect(repo("mobile-app/lib/ui/pages/full_asked_service_page.dart")).toMatch(
      /if \(_isOwner && ownerMayEdit\(widget\.askedService\)\)\n\s+IconButton\(\n\s+tooltip: 'عدّل وأعد الإرسال',/,
    );
    expect(PROJECT_PAGE.edit).toBe(EDIT_AND_RESEND);
  });

  it("drawn with no address, no edit at all while «حذف» stays; with one, «عدّل وأعد الإرسال» opens it", () => {
    const none = renderToStaticMarkup(createElement(ProjectOwnerActions, { phone: "", projectId: P, editHref: null }));
    expect(none).not.toContain("عدّل");
    expect(none).not.toContain("/edit");
    expect(none).toContain("حذف");
    const some = renderToStaticMarkup(createElement(ProjectOwnerActions, { phone: "", projectId: P, editHref: EDIT }));
    expect(some).toMatch(new RegExp(`<a href="${EDIT}"[^>]*>${EDIT_AND_RESEND}</a>`));
  });
});

describe("«عدّل وأعد الإرسال» on «مشاريعي»'s card", () => {
  const card = (s: State) => renderToStaticMarkup(createElement(MyRequestActions, {
    phone: "", date: P, status: s.status as AskedServiceStatus, cancelled: s.cancelled, applicationsCount: 2,
  }));

  it("only a refused project's card, as one label; none open, closed by hand, waiting, in progress, completed or cancelled, while «إجراءات» stays", () => {
    for (const s of [...HIRED, ...LOCKED]) {
      const html = card(s);
      expect(html, named(s)).not.toContain("عدّل");
      expect(html, named(s)).not.toContain("تعديل");
      expect(html, named(s)).not.toContain("/edit");
      expect(html, named(s)).toContain('aria-label="إجراءات"');
    }
    expect(card(REJECTED)).toMatch(new RegExp(`<a href="${EDIT}"[^>]*>${EDIT_AND_RESEND}</a>`));
    const dart = repo("mobile-app/lib/ui/pages/my_requests_page.dart");
    expect(dart).toContain("if (ownerMayEdit(askedService)) Flexible(child: _editButton()),");
    expect(dart).toMatch(/Widget _editButton\(\) => TextButton\.icon\(\n\s+key: const ValueKey<String>\('myProjectEdit'\),/);
    expect(dart).toMatch(/label: Text\(\n\s+kEditAndResendLabel,/);
  });

  it("a taken-down project's card draws ONE action under it, the same edit, unless it was hired (the app's _RequestCard)", async () => {
    const { TakenDownCard } = await import("@/components/me/TakenDownCard");
    const html = (edit?: string) => renderToStaticMarkup(createElement(TakenDownCard, { title: "مشروع مخفي", line: "الرياض", edit }));
    expect(html(EDIT)).toMatch(new RegExp(`<a href="${EDIT}"[^>]*>(?:<svg.*?</svg>)?${EDIT_AND_RESEND}</a>`));
    expect(html()).not.toContain("<a ");
    expect(html()).not.toContain(EDIT_AND_RESEND);
    const dart = repo("mobile-app/lib/ui/pages/my_requests_page.dart");
    expect(dart).toContain("if (!widget.isMine || !ownerMayEdit(askedService)) return card;");
    expect(dart).toMatch(/card,\n\s+Align\(\n\s+alignment: AlignmentDirectional\.centerStart,\n\s+child: _editButton\(\),/);
    // The site's list asks the rule, as taken down.
    expect(repo("webapp/src/app/me/requests/page.tsx")).toContain("edit={ownerMayEdit(r.status, r.cancelled === true, true) ? `/me/requests/${requestSlugFor(r.id)}/edit` : undefined}");
  });
});

describe("no edit under the board's card", () => {
  it("the app's card has none, and the site's doors draw none (BoardOwnDoors.tsx, boardOwn.ts)", () => {
    const board = repo("mobile-app/lib/ui/pages/asked_services_page.dart");
    expect(board).not.toContain("ownerMayEdit");
    expect(board).not.toContain("mayEdit");
    expect(board).not.toContain("label: 'تعديل'");
    // The card draws no door of its own: the board's doors are BoardOwnDoors' alone, and boardDoors names two.
    const card = repo("webapp/src/components/RequestCard.tsx");
    expect(card).not.toContain("/edit");
    const rule = repo("webapp/src/lib/models/boardOwn.ts");
    expect(rule).toContain("return { canDelete: !underWay, canCancel: underWay };");
    expect(rule).not.toContain("ownerMayEdit");
    const doors = repo("webapp/src/components/requests/BoardOwnDoors.tsx");
    expect(doors).toContain("const { canDelete, canCancel } = boardDoors(own);");
    expect(doors).not.toContain("mayEdit");
    expect(doors).not.toContain("EDIT_DETAILS");
    expect(doors).not.toContain('data-own-door="edit"');
  });
});

type Answer = [number, unknown];
/** The global fetch, answering by method and path. */
function api(routes: Record<string, Answer>) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const [status, body] = routes[`${init?.method ?? "GET"} ${url}`] ?? [500, null];
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }));
}
const CATALOGUES: Record<string, Answer> = {
  "GET /api/v1/places": [200, { regions: [{ id: 1, name: "منطقة الرياض" }], cities: [{ id: 10, name: "الرياض", regionId: 1, isRegion: false }], districts: [] }],
  "GET /api/v1/trades": [200, { items: [{ id: 3, label: "سباك" }] }],
};
const FIELDS: RequestFields = {
  typeKey: "", scope: "", specs: {}, city: "الرياض", locationUrl: "", lat: null, lng: null, budgetMin: "", budgetMax: "",
  services: ["سباك"], isUrgent: false, details: "ترميم واجهة المحل التجاري مع الإنارة الخارجية", photos: [],
};
const KEPT: RequestKept = { districtId: null, lat: null, lng: null, inspiration: [] };

describe("a form opened before the hire and sent after it (the edit page, /me/requests/[date]/edit)", () => {
  beforeEach(async () => {
    (await import("@/lib/api/placeIds")).forgetPlaceIds();
    (await import("@/lib/api/catalogues")).forgetCatalogues();
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("D4's 409 `edit_hired` is said in the app's sentence, on the form's own line: it names no field", async () => {
    expect(SENTENCE.length, "the Dart's table was read").toBeGreaterThan(10);
    expect(apiMessage("edit_hired")).toBe(SENTENCE);
    expect(writeFailureText("edit_hired", "تعذر تعديل الطلب، حاول مرة أخرى")).toBe(SENTENCE);
    const error = { code: "conflict", reason: "edit_hired" };
    api({ ...CATALOGUES, [`PATCH /api/v1/requests/${P}`]: [409, { error }] });
    const done = await apiRequestEngine.save(askedServiceFromJson({}, { id: P }), FIELDS, null, KEPT);
    // A 409 says the page must read the project again (0511, APP-FAIL-TIMEOUT): the engine's `reread`, which the form acts on.
    expect(done).toEqual({ ok: false, message: SENTENCE, refusal: { status: 409, error }, reread: true });
    expect(problemsFromApi({ status: 409, error })).toEqual([]);
    // The form says the engine's line when the refusal names no field (RequestForm's submit), and the server answers it so.
    expect(repo("webapp/src/components/me/RequestForm.tsx")).toContain('setError(named.length > 0 ? "" : done.message);');
    expect(repo("backend/api/src/request-routes.ts")).toContain("case 'edit_hired': return fail(reply, 409, 'conflict', { reason: 'edit_hired' });");
  });
});
