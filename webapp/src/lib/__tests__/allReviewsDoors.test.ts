// منصة مقاولون — the doors to the list of every review, and of every work (B2): Postgres only. A page that reads Firestore draws the
// twelve it reads and links nowhere, so the list is missing there and «عرض المزيد» reads nothing.
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ mode: "postgres" as "postgres" | "firestore", asked: [] as unknown[] }));
vi.mock("@/lib/postgres/mode", () => ({ publicReadsFrom: () => state.mode }));
vi.mock("@/lib/postgres/reader", () => ({ publicReader: async () => "THE READER" }));
vi.mock("@/lib/data/contractors", () => ({ allContractorPhones: async () => [], getContractor: async () => null, listReviews: async () => [] }));
vi.mock("@/lib/data/contractorPagePostgres", () => ({
  contractorPageFromPostgres: async () => ({ kind: "missing" }),
  contractorSitemapFromPostgres: async () => ({ paths: [], truncated: false }),
  contractorReviewsFromPostgres: async (...a: unknown[]) => { state.asked.push(["list", ...a]); return { kind: "page" }; },
  reviewsPage: async (...a: unknown[]) => { state.asked.push(["more", ...a]); return { reviews: [], nextCursor: null }; },
  contractorWorksFromPostgres: async (...a: unknown[]) => { state.asked.push(["works", ...a]); return { kind: "page" }; },
  worksPage: async (...a: unknown[]) => { state.asked.push(["more works", ...a]); return { works: [], nextCursor: null }; },
}));

import {
  loadContractorReviews, loadContractorWorks, moreContractorReviews, moreContractorWorks,
} from "@/lib/data/contractorPage";

beforeEach(() => { state.mode = "postgres"; state.asked = []; });

describe("the list's doors", () => {
  it("on Postgres: the reader, the decoded address, the cursor", async () => {
    expect(await loadContractorReviews("%D9%85%D8%A4%D8%B3%D8%B3%D8%A9", "c1")).toEqual({ kind: "page" });
    expect(await moreContractorReviews("acc", "c2")).toEqual({ reviews: [], nextCursor: null });
    expect(state.asked).toEqual([["list", "THE READER", "مؤسسة", "c1"], ["more", "THE READER", "acc", "c2"]]);
  });

  it("the works' (B2) on Postgres: the reader, the decoded address, the cursor", async () => {
    expect(await loadContractorWorks("%D9%85%D8%A4%D8%B3%D8%B3%D8%A9", "c1")).toEqual({ kind: "page" });
    expect(await moreContractorWorks("acc", "c2")).toEqual({ works: [], nextCursor: null });
    expect(state.asked).toEqual([["works", "THE READER", "مؤسسة", "c1"], ["more works", "THE READER", "acc", "c2"]]);
  });

  it("on Firestore: missing, and nothing read", async () => {
    state.mode = "firestore";
    expect(await loadContractorReviews("x", null)).toEqual({ kind: "missing" });
    expect(await moreContractorReviews("acc", "c2")).toBeNull();
    expect(await loadContractorWorks("x", null)).toEqual({ kind: "missing" });
    expect(await moreContractorWorks("acc", "c2")).toBeNull();
    expect(state.asked).toEqual([]);
  });
});
