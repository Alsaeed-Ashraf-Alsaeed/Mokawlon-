// منصة مقاولون — «طلباتي»'s rows as Firebase's read makes them (lib/data/me.ts, W-2n): the public page linked by the
// project's own address only where that page shows the project — not while it awaits review, not once turned down (the
// W-2n review's N1: the page answers both with not-found).
import { afterEach, describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));
const docs = vi.hoisted(() => ({ rows: [] as Array<{ id: string; data: Record<string, unknown> }> }));
vi.mock("@/lib/firebase/admin", () => ({
  adminDb: () => {
    const chain: Record<string, unknown> = {};
    for (const step of ["collection", "doc", "orderBy", "limit"]) chain[step] = () => chain;
    chain.get = async () => ({ docs: docs.rows.map((r) => ({ id: r.id, data: () => r.data })) });
    return chain;
  },
}));
afterEach(() => { vi.unstubAllEnvs(); });

describe("Firebase's rows", () => {
  it("link the public page by the document's own address, and only for a project the page shows", async () => {
    // A stand-in, so the read runs at all: the Admin SDK itself is the mock above.
    vi.stubEnv("FIREBASE_SERVICE_ACCOUNT", "stand-in");
    const me = await import("@/lib/data/me");
    docs.rows = [
      { id: "2026-10-23 09:00:00.000000", data: { serviceDetails: "تسريب", status: "open", isOpen: true } },
      { id: "2026-10-22 09:00:00.000000", data: { serviceDetails: "تجديد", status: "pending", isOpen: false } },
      { id: "2026-10-21 09:00:00.000000", data: { serviceDetails: "ترميم", status: "rejected", isOpen: false, reviewNote: "x" } },
      { id: "2026-10-20 09:00:00.000000", data: { serviceDetails: "دهان", status: "closed", isOpen: false } },
    ];
    const rows = await me.myRequests("+966590008020");
    expect(rows.map((r) => [r.status, r.publicPath])).toEqual([
      ["open", `/requests/${encodeURIComponent("2026-10-23 09:00:00.000000")}`],
      ["pending", null],
      ["rejected", null],
      ["closed", `/requests/${encodeURIComponent("2026-10-20 09:00:00.000000")}`],
    ]);
  });
});
