// منصة مقاولون — the doors to a contractor's ratings page (S-C1) and to the list of every work (B2): Postgres only. A page that reads
// Firestore draws every work it holds and links nowhere, and has no ratings card to open, so both are missing there and nothing is read.
// Since the app's 15 Nov header the contractor page reads no review list at all, on either database: its one rating is the card.
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ mode: "postgres" as "postgres" | "firestore", asked: [] as unknown[] }));
vi.mock("@/lib/postgres/mode", () => ({ publicReadsFrom: () => state.mode }));
vi.mock("@/lib/postgres/reader", () => ({ publicReader: async () => "THE READER" }));
vi.mock("@/lib/data/contractors", async () => {
  const { userFromJson } = await import("@/lib/models/user");
  return {
    allContractorPhones: async () => [],
    getContractor: async (phone: string) => { state.asked.push(["contractor", phone]); return userFromJson({ name: "مؤسسة البناء" }, phone); },
    listReviews: async (...a: unknown[]) => { state.asked.push(["reviews", ...a]); return []; },
  };
});
vi.mock("@/lib/data/contractorPagePostgres", () => ({
  contractorPageFromPostgres: async () => ({ kind: "missing" }),
  contractorSitemapFromPostgres: async () => ({ paths: [], truncated: false }),
  contractorRatingsFromPostgres: async (...a: unknown[]) => { state.asked.push(["ratings", ...a]); return { kind: "missing" }; },
  contractorWorksFromPostgres: async (...a: unknown[]) => { state.asked.push(["works", ...a]); return { kind: "page" }; },
  worksPage: async (...a: unknown[]) => { state.asked.push(["more works", ...a]); return { works: [], nextCursor: null }; },
}));

import {
  loadContractorPage, loadContractorRatings, loadContractorWorks, moreContractorWorks,
} from "@/lib/data/contractorPage";

beforeEach(() => { state.mode = "postgres"; state.asked = []; });

describe("the doors", () => {
  it("the ratings page's on Postgres: the reader and the decoded address", async () => {
    expect(await loadContractorRatings("%D9%85%D8%A4%D8%B3%D8%B3%D8%A9")).toEqual({ kind: "missing" });
    expect(state.asked).toEqual([["ratings", "THE READER", "مؤسسة"]]);
  });

  it("the works' (B2) on Postgres: the reader, the decoded address, the cursor", async () => {
    expect(await loadContractorWorks("%D9%85%D8%A4%D8%B3%D8%B3%D8%A9", "c1")).toEqual({ kind: "page" });
    expect(await moreContractorWorks("acc", "c2")).toEqual({ works: [], nextCursor: null });
    expect(state.asked).toEqual([["works", "THE READER", "مؤسسة", "c1"], ["more works", "THE READER", "acc", "c2"]]);
  });

  it("on Firestore: missing, and nothing read", async () => {
    state.mode = "firestore";
    expect(await loadContractorRatings("x")).toEqual({ kind: "missing" });
    expect(await loadContractorWorks("x", null)).toEqual({ kind: "missing" });
    expect(await moreContractorWorks("acc", "c2")).toBeNull();
    expect(state.asked).toEqual([]);
  });

  it("a Firestore contractor's page reads the contractor and no reviews, which it no longer draws", async () => {
    state.mode = "firestore";
    const page = await loadContractorPage("%2B966500000000");
    if (page.kind !== "page") throw new Error(page.kind);
    expect(Object.keys(page.view)).not.toContain("reviews");
    expect(state.asked).toEqual([["contractor", "+966500000000"]]);
  });
});
