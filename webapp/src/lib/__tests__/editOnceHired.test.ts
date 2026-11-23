// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// E-a (the owner, 19 Nov 2026, first-hand: «E-a»): a project is not edited once an offer is accepted — the site's half of
// the app's e1efee483 (edit_once_hired_test.dart). In progress, completed and cancelled are past it: D4 refuses the edit
// `edit_hired`, and every door to the edit form asks ownerMayEdit: «تعديل» at the top of the project's page (its «أضف صور
// الموقع» is projectPageOwner.test.ts's), «تعديل» on «مشاريعي»'s card, and «تعديل» under a board card of the visitor's own
// (the app's asked_services_page.dart `_row`; the site's BoardOwnDoors, its states drawn in boardOwn.test.ts). A form opened before the hire and
// sent after it is told why, in the app's sentence. Each rule with the fixture where the wrong answer exists: a project
// closed by hand (no hire) beside a cancelled one, and «حذف» or «إجراءات» still drawn where «تعديل» is not.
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
import { ownerMayEdit } from "@/lib/models/myProject";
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
/** Not: open, waiting for review, refused (an edit sends it back, 0486), and closed by hand — the cancelled one's twin. */
const OPEN: State = { status: "open", cancelled: false };
const PENDING: State = { status: "pending", cancelled: false };
const REJECTED: State = { status: "rejected", cancelled: false };
const CLOSED: State = { status: "closed", cancelled: false };
const NOT_HIRED = [OPEN, PENDING, REJECTED, CLOSED];
const named = (s: State) => (s.cancelled ? "cancelled" : s.status);

describe("ownerMayEdit, the app's rule", () => {
  it("open, closed by hand, waiting and refused may be edited; in progress, completed and cancelled may not", () => {
    for (const s of NOT_HIRED) expect(ownerMayEdit(s.status, s.cancelled), named(s)).toBe(true);
    for (const s of HIRED) expect(ownerMayEdit(s.status, s.cancelled), named(s)).toBe(false);
    // The app's three states; its cancelled is a `closed` project with its cancel's time, the site's `cancelled`.
    expect(repo("mobile-app/lib/ui/widgets/asked_service_status.dart"))
      .toContain("bool ownerMayEdit(AskedService s) => !(s.isInProgress || s.isCompleted || s.isCancelled);");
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

describe("«تعديل» at the top of the project's page", () => {
  it("none in progress, completed or cancelled; open, waiting, refused and closed by hand keep it, as the app's top bar asks", async () => {
    for (const s of HIRED) expect(await topBarEdit(s), named(s)).toEqual([null]);
    for (const s of NOT_HIRED) expect(await topBarEdit(s), named(s)).toEqual([EDIT]);
    expect(repo("mobile-app/lib/ui/pages/full_asked_service_page.dart")).toMatch(
      /if \(_isOwner && ownerMayEdit\(widget\.askedService\)\)\n\s+IconButton\(\n\s+tooltip: 'تعديل',/,
    );
  });

  it("drawn with no address, no «تعديل» at all while «حذف» stays; with one, «تعديل» opens it", () => {
    const none = renderToStaticMarkup(createElement(ProjectOwnerActions, { phone: "", projectId: P, editHref: null }));
    expect(none).not.toContain("تعديل");
    expect(none).not.toContain("/edit");
    expect(none).toContain("حذف");
    const some = renderToStaticMarkup(createElement(ProjectOwnerActions, { phone: "", projectId: P, editHref: EDIT }));
    expect(some).toMatch(new RegExp(`<a href="${EDIT}"[^>]*>تعديل</a>`));
  });
});

describe("«تعديل» on «مشاريعي»'s card", () => {
  const card = (s: State) => renderToStaticMarkup(createElement(MyRequestActions, {
    phone: "", date: P, status: s.status as AskedServiceStatus, cancelled: s.cancelled, applicationsCount: 2,
  }));

  it("none in progress, completed or cancelled, while «إجراءات» stays; open, closed by hand and waiting «تعديل», refused «تعديل وإعادة الإرسال»", () => {
    for (const s of HIRED) {
      const html = card(s);
      expect(html, named(s)).not.toContain("تعديل");
      expect(html, named(s)).not.toContain("/edit");
      expect(html, named(s)).toContain('aria-label="إجراءات"');
    }
    for (const [s, label] of [[OPEN, "تعديل"], [CLOSED, "تعديل"], [PENDING, "تعديل"], [REJECTED, "تعديل وإعادة الإرسال"]] as const) {
      expect(card(s), named(s)).toMatch(new RegExp(`<a href="${EDIT}"[^>]*>${label}</a>`));
    }
    expect(repo("mobile-app/lib/ui/pages/my_requests_page.dart")).toMatch(
      /if \(ownerMayEdit\(askedService\)\)\n\s+Flexible\(\n\s+child: TextButton\.icon\(\n\s+key: const ValueKey<String>\('myProjectEdit'\),/,
    );
  });
});

describe("«تعديل» under the board's card", () => {
  it("the app's asks ownerMayEdit, and so does the site's: the board's own doors (BoardOwnDoors.tsx, boardOwn.ts)", () => {
    const board = repo("mobile-app/lib/ui/pages/asked_services_page.dart");
    expect(board).toContain("final bool mayEdit = isMine && ownerMayEdit(askedService);");
    expect(board).toMatch(/if \(mayEdit\)\n\s+_cardAction\(\n\s+label: 'تعديل',/);
    // The card draws no door of its own: the board's doors are BoardOwnDoors' alone, and their «تعديل» asks the rule
    // through boardDoors (boardOwn.test.ts draws each state).
    const card = repo("webapp/src/components/RequestCard.tsx");
    expect(card).not.toContain("/edit");
    const rule = repo("webapp/src/lib/models/boardOwn.ts");
    expect(rule).toContain("return { canDelete: !underWay, canCancel: underWay, mayEdit: ownerMayEdit(own.status, own.cancelled) };");
    const doors = repo("webapp/src/components/requests/BoardOwnDoors.tsx");
    expect(doors).toContain("const { canDelete, canCancel, mayEdit } = boardDoors(own);");
    expect(doors).toMatch(/\{mayEdit && \(\n\s+<button/);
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
    expect(done).toEqual({ ok: false, message: SENTENCE, refusal: { status: 409, error } });
    expect(problemsFromApi({ status: 409, error })).toEqual([]);
    // The form says the engine's line when the refusal names no field (RequestForm's submit), and the server answers it so.
    expect(repo("webapp/src/components/me/RequestForm.tsx")).toContain('setError(named.length > 0 ? "" : done.message);');
    expect(repo("backend/api/src/request-routes.ts")).toContain("case 'edit_hired': return fail(reply, 409, 'conflict', { reason: 'edit_hired' });");
  });
});
