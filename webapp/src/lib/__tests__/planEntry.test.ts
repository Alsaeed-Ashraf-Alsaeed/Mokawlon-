// منصة مقاولون — «مراحل المشروع والدفعات», the project's door into its payment schedule (SITE-PLAN-E), RETIRED with the app's
// 55877fb5 (the owner, 18 Nov 2026: the milestones agreed in the chat replace the payment plan): the app draws its PlanEntryCard
// nowhere, and the site's project page (design F, bc23216b) mounts the door no more, so it is drawn nowhere and asks
// nothing. What the project's other doors share stays and is held here: whose side the visitor is on (the customer by D10,
// the hired contractor by their approved quote, D12), each side's schedule address, and the card's words, kept like the
// app keeps plan_entry_card.dart.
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
    // The app's words (plan_entry_card.dart, kept and reached from nowhere since 55877fb5).
    const dart = repo("mobile-app/lib/ui/widgets/project_plan/plan_entry_card.dart");
    expect(dart).toContain(`'${PLAN_ENTRY_TITLE}',`);
    expect(dart).toContain(`quotedTotal > 0\n                            ? '${PLAN_ENTRY_FROM_PRICE}'\n                            : '${PLAN_ENTRY_LEDE}',`);
  });

  it("the app draws the payment plan's card nowhere (55877fb5): not under the hired offer, not under the approved quote", () => {
    const section = repo("mobile-app/lib/ui/widgets/applications_section.dart");
    expect(section).not.toContain("PlanEntryCard(");
    expect(section).not.toContain("_planDoorOpen");
    // No page or widget of the app builds it any more; only its own file names its constructor.
    const { execFileSync } = require("node:child_process") as typeof import("node:child_process");
    const lib = join(SRC, "..", "..", "mobile-app", "lib");
    const found = execFileSync("/usr/bin/grep", ["-rl", "PlanEntryCard(", lib], { encoding: "utf8" }).trim().split("\n");
    expect(found.map((f) => f.slice(lib.length + 1))).toEqual(["ui/widgets/project_plan/plan_entry_card.dart"]);
  });

  it("the cached page carries no door: a guest's render, and the server's, draw nothing", async () => {
    const { PlanEntry } = await import("@/components/PlanEntry");
    expect(renderToStaticMarkup(createElement(PlanEntry, { requestId: P }))).toBe("");
    const entry = read("components/PlanEntry.tsx");
    expect(entry.split("\n")[3]).toBe('"use client";');
    expect(entry).toContain("useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false)");
    expect(entry).toContain("return marked ? <Asked key={requestId} requestId={requestId} /> : null;");
  });

  it("not on the project's page any more: design F has no plan card, the app moved it off (55877fb5)", () => {
    const page = read("app/requests/[slug]/page.tsx");
    expect(page).not.toContain("PlanEntry");
    expect(repo("mobile-app/lib/ui/pages/full_asked_service_page.dart")).not.toMatch(/PlanEntry/);
    // Still one cached page for everybody: nothing on the server reads who is looking.
    expect(page).toContain("export const revalidate = 900;");
    expect(page).not.toMatch(/from "next\/headers"|currentPhone|asVisitor/);
  });

  it("no page of the site mounts the door, as no page of the app builds its card: only its own file names it", () => {
    const { execFileSync } = require("node:child_process") as typeof import("node:child_process");
    const found = execFileSync("/usr/bin/grep", ["-rlE", "<PlanEntry(Card)? ", join(SRC, "app"), join(SRC, "components")], { encoding: "utf8" })
      .trim().split("\n");
    expect(found.map((f) => f.slice(SRC.length + 1))).toEqual(["components/PlanEntry.tsx"]);
  });
});
