// منصة مقاولون — «عروضي» opens again on the chip and the order the contractor last asked for in this browser's session,
// as the app's UsersCubit keeps `myOffersFilter` and `myOffersSort` while it runs (my_offers_page.dart's initState): the
// address's own when it names either, else the session's cookie, else «الكل» and «الأحدث».
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isValidElement, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => (name === "mk_my_offers_view" && jar.value !== undefined ? { value: jar.value } : undefined) }) }));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
// The page's server-only reads are never reached here: the walk stops at the list it hands the chip and the order.
vi.mock("@/lib/auth/account", () => ({ asVisitor: async () => null }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/data/me", () => ({ myOffers: async () => [] }));

import MyOffersPage from "@/app/me/offers/page";
import { keepView } from "@/components/me/myOffers/OffersBoard";
import { MY_OFFERS_VIEW_COOKIE, myOffersAsked, myOffersViewFrom, myOffersViewValue } from "@/lib/models/myOffers";

const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");
type El = ReactElement<Record<string, unknown>>;
/** The props the page hands its list: the chip and the order it reads. */
async function asked(params: Record<string, string>): Promise<Record<string, unknown>> {
  const tree = await MyOffersPage({ searchParams: Promise.resolve(params) });
  const found: El[] = [];
  const walk = (n: unknown) => {
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (!isValidElement(n)) return;
    const el = n as El;
    if (typeof el.type === "function" && el.type.name === "ApiOffers") found.push(el);
    walk(el.props.children);
  };
  walk(tree);
  expect(found).toHaveLength(1);
  const { filter, sort } = found[0].props;
  return { filter, sort };
}

afterEach(() => { jar.value = undefined; vi.unstubAllGlobals(); });

describe("the app's rule", () => {
  it("the cubit keeps the chip and the order while the app runs, and the page opens on them", () => {
    const cubit = repo("mobile-app/lib/logic/users_cubit/user_cubit.dart");
    expect(cubit).toContain("OfferFilter myOffersFilter = OfferFilter.all;");
    expect(cubit).toContain("OfferSort myOffersSort = OfferSort.latest;");
    expect(repo("mobile-app/lib/ui/pages/my_offers_page.dart")).toContain("_filter = _usersCubit.myOffersFilter;\n    _sort = _usersCubit.myOffersSort;");
  });

  it("the session's value: a chip and an order this build knows, else nothing", () => {
    expect(myOffersViewValue("accepted", "oldest")).toBe("accepted.oldest");
    expect(myOffersViewFrom("accepted.oldest")).toEqual({ filter: "accepted", sort: "oldest" });
    for (const junk of [undefined, null, "", "accepted", "accepted.oldest.x", "bogus.latest", "accepted.bogus"]) {
      expect(myOffersViewFrom(junk), String(junk)).toBeNull();
    }
  });

  it("the address's own when it names either; else the session's; else «الكل» and «الأحدث»", () => {
    expect(myOffersAsked({ chip: "open" }, "accepted.oldest")).toEqual({ filter: "open", sort: "latest" });
    expect(myOffersAsked({ sort: "priceLow" }, "accepted.oldest")).toEqual({ filter: "all", sort: "priceLow" });
    expect(myOffersAsked({ cursor: "c1" }, "accepted.oldest")).toEqual({ filter: "all", sort: "latest" });
    expect(myOffersAsked({}, "accepted.oldest")).toEqual({ filter: "accepted", sort: "oldest" });
    expect(myOffersAsked({}, "nonsense")).toEqual({ filter: "all", sort: "latest" });
    expect(myOffersAsked({}, undefined)).toEqual({ filter: "all", sort: "latest" });
  });
});

describe("«عروضي» opened again", () => {
  it("from the menu (no chip, no order in the address): on the session's; with its own: on those", async () => {
    jar.value = "accepted.oldest";
    expect(await asked({})).toEqual({ filter: "accepted", sort: "oldest" });
    expect(await asked({ chip: "open" })).toEqual({ filter: "open", sort: "latest" });
    jar.value = undefined;
    expect(await asked({})).toEqual({ filter: "all", sort: "latest" });
  });

  it("the board keeps what is asked for the session — a cookie with no expiry — before the server is asked", () => {
    const doc = { cookie: "" };
    vi.stubGlobal("document", doc);
    keepView("notPicked", "priceHigh");
    expect(doc.cookie).toBe(`${MY_OFFERS_VIEW_COOKIE}=notPicked.priceHigh; path=/me/offers; samesite=lax`);
    expect(doc.cookie).not.toMatch(/max-age|expires/i);
    const board = readFileSync(join(__dirname, "..", "..", "components/me/myOffers/OffersBoard.tsx"), "utf8");
    const go = board.slice(board.indexOf("const go: GoTo = (event, href, next) => {"));
    expect(go.indexOf("    keepView(next.filter ?? asked.filter, next.sort ?? asked.sort);")).toBeGreaterThan(0);
    expect(go.indexOf("    keepView(next.filter ?? asked.filter, next.sort ?? asked.sort);")).toBeLessThan(go.indexOf("router.push(href, { scroll: false });"));
    // Shown on a chip and an order with none in its address, the address is made to say them.
    expect(board).toContain('if (window.location.search === "" && (filter !== "all" || sort !== "latest")) {\n      window.history.replaceState(null, "", myOffersHref(filter, sort));');
  });
});
