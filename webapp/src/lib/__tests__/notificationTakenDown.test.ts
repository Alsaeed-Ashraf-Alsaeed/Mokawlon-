// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A notice about a project a report's takedown hid opens its READ-ONLY page and never its offers (0511, the review's L3; the app's
// notifications_page.dart: `mine != null && !mine.takenDown && opensProjectOffers(type, mine)`), by the door that reads on tap
// (`/me/notifications/project/[id]`) and by the inbox row's own address. The door is run here with its reads stood in as the database
// answers them; a live project's notice still opens its offers (the control).
import { beforeEach, describe, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({
  statements: [] as Array<{ text: string; values?: unknown[] }>,
  answer: (() => []) as (text: string, values?: unknown[]) => unknown[],
}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => {
    const tx = { query: async (text: string, values?: unknown[]) => (server.statements.push({ text, values }), { rows: server.answer(text, values) }) };
    return { value: await read(tx) };
  },
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
}));

const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const ROW = {
  id: P, slug: "ترميم", details: "ترميم حمامين في شقة مسكونة مع تغيير السباكة", status: "open", review_note: "",
  city_id: 10, district_id: null, project_type_key: null, contract_scope: null, budget_min: "0", budget_max: "0",
  is_urgent: false, applications_count: 3, posted_at: "2026-10-23T06:00:00Z", published_at: "2026-10-23T07:00:00Z",
  completed_at: null, location_url: "", specs: {}, lng: null, lat: null, trade_ids: [], site_photos: [], inspiration_photos: [],
};
function database(row: Record<string, unknown> | null, role = "customer") {
  server.answer = (text) => {
    if (text.includes("FROM accounts a")) return [{ id: "acc-a", phone: "+966590008020", name: "حساب تجربة", nafath: false, has_profile: role === "contractor", verification_status: "none" }];
    if (text.includes("FROM requests r")) return row ? [row] : [];
    return [];
  };
}
/** The redirect the door ends in, exactly (`toThrow(string)` is a substring match: «…/P» would pass for «…/P/offers»). */
const to = (href: string) => new RegExp(`^NEXT_REDIRECT ${href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
async function door(type: string) {
  const { default: Door } = await import("@/app/me/notifications/project/[id]/page");
  return Door({ params: Promise.resolve({ id: P }), searchParams: Promise.resolve({ type, n: "n-1" }) });
}

beforeEach(() => { server.statements.length = 0; server.answer = () => []; });

describe("the door that reads on tap", () => {
  it("a taken-down project: every kind of notice opens its page, never its offers; the read is D10's (the takedown door)", async () => {
    for (const type of ["applicationUpdate", "serviceRequested", "moderation", "system", "requestUpdate"]) {
      database({ ...ROW, taken_down: true });
      server.statements.length = 0;
      await expect(door(type), type).rejects.toThrow(to(`/me/requests/${P}`));
      const own = server.statements.find((s) => s.text.includes("FROM requests r"));
      expect(own?.text, type).toContain("my_content_taken_down('askedService', r.id, r.deleted_at)");
    }
  });

  it("the control: a project nobody took down opens its offers for an offer's news, and for a new offer while it is open", async () => {
    database({ ...ROW, taken_down: false });
    await expect(door("applicationUpdate")).rejects.toThrow(to(`/me/requests/${P}/offers`));
    await expect(door("serviceRequested")).rejects.toThrow(to(`/me/requests/${P}/offers`));
    await expect(door("requestUpdate")).rejects.toThrow(to(`/me/requests/${P}`));
  });

  it("a project that is not the reader's (and a customer is not shown the board) opens nothing: the inbox says it is gone", async () => {
    database(null);
    await expect(door("applicationUpdate")).rejects.toThrow(to("/me/notifications?gone=n-1"));
  });
});
