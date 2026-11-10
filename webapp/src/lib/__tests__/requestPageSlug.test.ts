// منصة مقاولون — a project's public page at its own Arabic slug (the W-2q review's H1): Next hands the page its param
// still percent-encoded and generateMetadata its param decoded, and the page looked the project up with the raw one —
// «الصفحة غير موجودة» for every Arabic slug on the new backend, under the project's own title. Both callers now decode it
// once, and ask one lookup between them.
import { beforeEach, describe, it, expect, vi } from "vitest";

const page = vi.hoisted(() => ({ asked: [] as string[], slug: "", view: null as unknown }));
vi.mock("@/lib/data/requestPage", () => ({
  loadRequestPage: async (segment: string) => {
    page.asked.push(segment);
    return segment === page.slug ? { kind: "page", view: page.view } : { kind: "missing" };
  },
}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  permanentRedirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
}));

// As core's slugFor mints it: the trade's and the city's words, then six characters.
const SLUG = "سباك-الرياض-7h3k9q";
const ID = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b";

beforeEach(async () => {
  page.asked.length = 0;
  page.slug = SLUG;
  page.view = (await import("@/lib/models/requestDetail")).requestDetailFromCore({
    id: ID, slug: SLUG, details: "تسريب مياه في حمام الضيوف", cityId: 1, regionId: 1, districtId: null, projectTypeKey: null,
    contractScope: null, budgetMin: null, budgetMax: null, isUrgent: false, status: "open", applicationsCount: 0, views: 0,
    publishedAt: "2026-10-20T09:00:00.000Z", specs: {}, trades: [7], sitePhotos: [], inspirationPhotos: [], posterFirstName: "",
    posterRating: { average: null, count: 0 },
    posterReviews: { items: [], nextCursor: null },
  } as never, { trades: ["سباك"], city: "الرياض" });
});

describe("the project's own page at its Arabic slug", () => {
  it("the page, handed the slug percent-encoded as Next hands it, finds the project — one lookup, decoded", async () => {
    const { default: RequestPage } = await import("@/app/requests/[slug]/page");
    const tree = await RequestPage({ params: Promise.resolve({ slug: encodeURIComponent(SLUG) }) });
    expect(page.asked).toEqual([SLUG]);
    // The project's brief, handed to the page's description: the page drew the project, not the not-found page.
    expect(JSON.stringify(tree)).toContain("تسريب مياه في حمام الضيوف");
  });

  it("the metadata, handed it decoded, asks the same spelling, so the page and its title are one project", async () => {
    const { generateMetadata } = await import("@/app/requests/[slug]/page");
    expect((await generateMetadata({ params: Promise.resolve({ slug: SLUG }) })).title).toBe("سباك — الرياض");
    expect(page.asked).toEqual([SLUG]);
  });

  it("an address that is no project's is still not found, encoded or not", async () => {
    const { default: RequestPage } = await import("@/app/requests/[slug]/page");
    await expect(RequestPage({ params: Promise.resolve({ slug: encodeURIComponent("سباك-جدة-2b3c4d") }) })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(page.asked).toEqual(["سباك-جدة-2b3c4d"]);
  });
});
