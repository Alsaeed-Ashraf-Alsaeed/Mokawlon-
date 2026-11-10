// منصة مقاولون — «مراحل المشروع والدفعات» on a project's own page (SITE-PLAN-E): the app's PlanEntryCard for the project's
// two parties, decided in the browser on the one cached page — the customer by their own read of the project (D10), the
// hired contractor by their own approved quote (D12) — each led to their own schedule, a guest asked nothing, and the
// door drawn only on a project being worked on or finished, on a build for the new backend.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
type R = { ok: true; status: number; data: Record<string, unknown> } | { ok: false; status: number; error: { code: string } };
const ok = (data: Record<string, unknown> = {}): R => ({ ok: true, status: 200, data });
const no = (status: number, code: string): R => ({ ok: false, status, error: { code } });

afterEach(() => { vi.unstubAllGlobals(); });

describe("whose schedule the visitor reaches from the project's page", () => {
  it("the owner is the customer, and their quote is never asked", async () => {
    const { planSideOf } = await import("@/components/PlanEntry");
    const asked: string[] = [];
    const found = await planSideOf(P, async (o) => { asked.push(`owner ${o.requestId}`); return ok({ id: P }) as never; },
      async (p) => { asked.push(`quote ${p}`); return ok({ status: "approved", price: 15000 }) as never; });
    expect(found).toEqual({ side: "customer", quotedTotal: 0 });
    expect(asked).toEqual([`owner ${P}`]);
  });

  it("not the owner: the contractor whose own quote is the approved one, with its price; anybody else nobody's", async () => {
    const { planSideOf } = await import("@/components/PlanEntry");
    const side = (quote: R) => planSideOf(P, async () => no(404, "not_found") as never, async () => quote as never);
    expect(await side(ok({ status: "approved", price: 15000 }))).toEqual({ side: "contractor", quotedTotal: 15000 });
    // Quoted "after a site visit": no price, the app's sentence for an unknown one.
    expect(await side(ok({ status: "approved", price: 0 }))).toEqual({ side: "contractor", quotedTotal: 0 });
    for (const status of ["pending", "rejected", "withdrawn", "expired", ""]) expect(await side(ok({ status, price: 15000 })), status).toBeNull();
    expect(await side(no(404, "not_found"))).toBeNull();
    expect(await side(no(401, "unauthenticated"))).toBeNull();
    // An owner's read refused for any other reason is not the owner's: the quote decides.
    expect(await planSideOf(P, async () => no(401, "unauthenticated") as never, async () => ok({ status: "approved", price: 1 }) as never))
      .toEqual({ side: "contractor", quotedTotal: 1 });
  });

  it("the two reads it sends, signed: the customer's own project (D10), then the visitor's own quote (D12)", async () => {
    vi.stubGlobal("document", { cookie: "mk_in=1" });
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      return new Response(JSON.stringify({ error: { code: "not_found" } }), { status: 404, headers: { "Content-Type": "application/json" } });
    }));
    vi.resetModules();
    const { planSideOf } = await import("@/components/PlanEntry");
    expect(await planSideOf(P)).toBeNull();
    expect(calls).toEqual([`GET /api/v1/me/requests/${P}`, `GET /api/v1/requests/${P}/applications/me`]);
    // A guest's browser sends nothing for the owner's read (signed only).
    vi.stubGlobal("document", { cookie: "" });
    calls.length = 0;
    vi.resetModules();
    const again = await import("@/components/PlanEntry");
    expect(await again.planSideOf(P, undefined, async () => no(401, "unauthenticated") as never)).toBeNull();
    expect(calls).toEqual([]);
  });
});

describe("the door", () => {
  it("each side to its own schedule, in the app's words", async () => {
    const { PlanEntryCard, PLAN_ENTRY_TITLE, PLAN_ENTRY_FROM_PRICE, PLAN_ENTRY_LEDE, planHrefFor } = await import("@/components/PlanEntry");
    expect(planHrefFor("customer", P)).toBe(`/me/requests/${P}/plan`);
    expect(planHrefFor("contractor", P)).toBe(`/me/offers/${P}/plan`);
    expect(planHrefFor("contractor", "a/b")).toBe("/me/offers/a%2Fb/plan");
    const draw = (side: "customer" | "contractor", quotedTotal: number) =>
      renderToStaticMarkup(createElement(PlanEntryCard, { requestId: P, found: { side, quotedTotal } }));
    const customer = draw("customer", 0);
    expect(customer).toContain(`href="/me/requests/${P}/plan"`);
    expect(customer).toContain(PLAN_ENTRY_TITLE);
    expect(customer).toContain(PLAN_ENTRY_LEDE);
    const contractor = draw("contractor", 15000);
    expect(contractor).toContain(`href="/me/offers/${P}/plan"`);
    expect(contractor).toContain(PLAN_ENTRY_FROM_PRICE);
    expect(contractor).not.toContain(PLAN_ENTRY_LEDE);
    expect(draw("contractor", 0)).toContain(PLAN_ENTRY_LEDE);
    // The app's words (plan_entry_card.dart).
    const dart = repo("mobile-app/lib/ui/widgets/project_plan/plan_entry_card.dart");
    expect(dart).toContain(`'${PLAN_ENTRY_TITLE}',`);
    expect(dart).toContain(`quotedTotal > 0\n                            ? '${PLAN_ENTRY_FROM_PRICE}'\n                            : '${PLAN_ENTRY_LEDE}',`);
    // The app draws it for the contractor on an approved quote, on a project being worked on or finished — the page's
    // own rule (inProgress|completed): a cancelled project keeps its approved quote and has no schedule (walk C1, 9 Nov).
    expect(repo("mobile-app/lib/ui/widgets/applications_section.dart")).toContain("if (_mine != null && _mine!.isApproved && _planDoorOpen)\n            PlanEntryCard(");
    expect(repo("mobile-app/lib/ui/widgets/applications_section.dart")).toContain("bool get _planDoorOpen => widget.askedService.isInProgress || widget.askedService.isCompleted;");
  });

  it("the cached page carries no door: a guest's render, and the server's, draw nothing", async () => {
    const { PlanEntry } = await import("@/components/PlanEntry");
    expect(renderToStaticMarkup(createElement(PlanEntry, { requestId: P }))).toBe("");
    const entry = read("components/PlanEntry.tsx");
    expect(entry.split("\n")[3]).toBe('"use client";');
    expect(entry).toContain("useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false)");
    expect(entry).toContain("return marked ? <Asked key={requestId} requestId={requestId} /> : null;");
  });

  it("drawn on the project's page on the new backend, for a project being worked on or finished, by the project's id", () => {
    const page = read("app/requests/[slug]/page.tsx");
    expect(page).toContain(`{signIn === "api" && request.quoteKey && (request.status === "inProgress" || request.status === "completed") && (
            <PlanEntry requestId={request.quoteKey} />
          )}`);
    expect(page.match(/<PlanEntry /g)).toHaveLength(1);
    // Still one cached page for everybody: nothing on the server reads who is looking.
    expect(page).toContain("export const revalidate = 900;");
    expect(page).not.toMatch(/from "next\/headers"|currentPhone|asVisitor/);
  });
});
