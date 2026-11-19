// منصة مقاولون — G2 (0382; the owner, 6 Nov: shown to everyone): a project's page shows its customer's stars as a
// customer, in the app's ReputationBadge words — «4.2 · 3 تقييم», the number alone with no count, «لا يوجد تقييم بعد»
// when unrated — on the new backend's page, and nothing on a Firestore row.
import { describe, expect, it } from "vitest";
import { posterRatingLabel, requestDetailFromCore } from "@/lib/models/requestDetail";
import type { RequestDetail as CoreDetail } from "../../../../backend/core/src/request-detail.ts";

const core = (posterRating: CoreDetail["posterRating"]): CoreDetail => ({
  id: "01890a5d-ac96-774b-bcce-b302099c0001", slug: "s", details: "", cityId: null, regionId: null, districtId: null,
  projectTypeKey: null, contractScope: null, budgetMin: null, budgetMax: null, isUrgent: false, status: "open",
  applicationsCount: 0, views: 0, publishedAt: "2026-03-04T09:00:00.000Z", specs: {}, trades: [], sitePhotos: [],
  inspirationPhotos: [], posterFirstName: "", posterImageUrl: null, customerBlockedByCaller: false, posterRating,
  posterReviews: { items: [], nextCursor: null }, cancelledAt: null, siteLocation: null,
});

describe("the customer's stars on their project's page", () => {
  it("in the app's words: one decimal and the count; the number alone with no count; unrated said plainly", () => {
    expect(posterRatingLabel({ average: 4.25, count: 3 })).toBe("4.3 · 3 تقييم");
    expect(posterRatingLabel({ average: 4, count: 1 })).toBe("4.0 · 1 تقييم");
    expect(posterRatingLabel({ average: 3.5, count: 0 })).toBe("3.5");
    expect(posterRatingLabel({ average: null, count: 0 })).toBe("لا يوجد تقييم بعد");
    expect(posterRatingLabel({ average: 0, count: 0 })).toBe("لا يوجد تقييم بعد");
    expect(posterRatingLabel({ average: 7, count: 2 })).toBe("5.0 · 2 تقييم");
  });

  it("carried from D2 as it came — the two numbers, nothing else of the customer", () => {
    const view = requestDetailFromCore(core({ average: 4.5, count: 2 }), { trades: [], city: null });
    expect(view.posterRating).toEqual({ average: 4.5, count: 2 });
    expect(requestDetailFromCore(core({ average: null, count: 0 }), { trades: [], city: null }).posterRating)
      .toEqual({ average: null, count: 0 });
  });
});
