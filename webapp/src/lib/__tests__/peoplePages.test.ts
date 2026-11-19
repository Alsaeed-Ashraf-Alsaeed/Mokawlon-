// منصة مقاولون — a person's public profile and the ratings they received, reached THROUGH a thing (S-C1; public_profile_page.dart):
// `/people/by-<door>/<key>` and `/people/by-<door>/<key>/ratings`. The photo, the name, under it the official marks «نفاذ» and «فال»
// (OfficialBadge, a6d676a3: badges, never a number), the chips («مقاول» or «صاحب مشروع أو عقار», «حساب موثق»), the city, «عضو منذ …»,
// the ratings card and the way to every rating; a contractor sent to their page; a miss «هذا الملف غير متاح»; a signed door asked by a guest sent to sign in. The
// rater's photo on every rating opens `/people/by-review/<ratingId>`; the notice of a reply to a rating the reader gave opens
// `/people/by-rated/<ratingId>/ratings?rating=<ratingId>`. Expectations are written out; the Dart is read only to hold words and doors.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/components/nav/AppLink", () => ({ AppLink: function AppLink() { return null; } }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<object>()),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT 307 ${to}`); },
}));

// Who is asking, and core's answer: the real personThrough runs over these (asCaller, the route's asWho).
const env = vi.hoisted(() => ({
  signed: true, mode: "api" as "api" | "firebase", profile: null as unknown, asked: [] as unknown[], readers: [] as string[],
  items: (() => null) as (q: { cursor?: string }) => unknown,
}));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => env.mode }));
vi.mock("@/lib/auth/account", async (orig) => ({
  ...(await orig<object>()),
  asVisitor: async (work: (q: unknown) => Promise<unknown>) => {
    if (!env.signed) return null;
    env.readers.push("visitor");
    return { value: await work({}) };
  },
}));
vi.mock("@/lib/postgres/mode", async (orig) => ({ ...(await orig<object>()), publicReadsFrom: () => "postgres" }));
vi.mock("@/lib/postgres/reader", () => ({ publicReader: async () => { env.readers.push("public"); return {}; } }));
vi.mock("../../../../backend/core/src/profiles.ts", async (orig) => ({
  ...(await orig<object>()),
  publicProfile: async (_q: unknown, door: string, key: string) => { env.asked.push([door, key]); return env.profile; },
  publicItems: async (_q: unknown, door: string, key: string, list: string, q: { cursor?: string }) => {
    env.asked.push(["items", door, key, list, q]);
    return env.items(q);
  },
}));

// The pages' reads, stood in: the person and their ratings.
const pages = vi.hoisted(() => ({
  who: null as unknown, ratings: (() => null) as (q: { kind?: string; cursor?: string }) => unknown, asked: [] as unknown[],
  items: (() => null) as (list: string, cursor?: string) => unknown,
}));
vi.mock("@/lib/data/ratingsPages", async (orig) => ({
  ...(await orig<object>()),
  personThrough: async (door: string, key: string) => { pages.asked.push(["who", door, key]); return pages.who; },
  publicRatingsRead: async (door: string, key: string, q: { kind?: string; cursor?: string }) => {
    pages.asked.push(["ratings", door, key, q]);
    return pages.ratings(q);
  },
  publicItemsRead: async (door: string, key: string, list: string, cursor?: string) => {
    pages.asked.push(["items", door, key, list, ...(cursor ? [cursor] : [])]);
    return pages.items(list, cursor);
  },
}));

import {
  contractorPageOf, firstProfileList, memberSince, PROFILE_KEY_MAX, PROFILE_LIST_ORDER, PROFILE_LISTS, PROFILE_WORDS, profileChips,
  profileHref, profileListFrom, profileListHref, profileMarks, profileRatingsHref, projectOwnerHref, ratingGivenHref, raterProfileHref,
  type PublicProfile,
} from "@/lib/models/publicProfile";
import { Suspense } from "react";
import { BadCursorError } from "../../../../backend/core/src/cursor.ts";
import { AppendList, type MorePage } from "@/components/layout/AppendList";
import { ListingCard } from "@/components/ListingCard";
import { PropertyCard } from "@/components/PropertyCard";
import { RequestCard } from "@/components/RequestCard";
import { ListLine, ProfileListPage, ProfileLists } from "@/components/ratings/ProfileLists";
import { RatingsTabs } from "@/components/ratings/RatingsTabs";
import { ReadAgainButton } from "@/components/ratings/ReadAgainButton";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { OfficialBadge } from "@/components/badges/OfficialBadge";
import { RATINGS_OPEN, type RatingSummary, type RatingView } from "@/lib/models/ratings";
import type { RatingsRead } from "@/lib/data/ratingsPages";
import { RatingsBoard } from "@/components/ratings/RatingsBoard";
import { RatingsOverallCard } from "@/components/ratings/RatingsOverallCard";
import { RatingTile } from "@/components/ratings/RatingTile";

const ROOT = join(__dirname, "../../../..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  all(el.props.footer, pick, out);
  return out;
}
const words = (el: El) => [el.props.children].flat(4).filter((c) => typeof c === "string").join("").trim();
const thrown = async (p: Promise<unknown>) => p.then(() => "rendered", (e: Error) => e.message);

const RATING = "01890a5d-ac96-774b-bcce-b302099d00aa";
const PHOTO = "https://img.example/her.webp";
const SUMMARY: RatingSummary = {
  overall: { count: 7, avg: 4.4 }, project: { count: 3, avg: 4.7 }, property: { count: 4, avg: 4.2 }, good: { count: 0, avg: null },
};
const person = (over: Partial<PublicProfile> = {}): PublicProfile => ({
  name: "نورة", imageUrl: PHOTO, kind: "customer", city: "الرياض", joinedAt: "2025-01-02", verified: false, nafathVerified: false,
  falVerified: false, contractorSlug: null, ratings: SUMMARY, ...over,
});
const rating = (id: string, over: Partial<RatingView> = {}): RatingView => ({
  kind: "property", id, kindLabel: "عقار", title: `شقة ${id}`, rate: 4, body: "", writtenAt: "2026-11-14T10:00:00.000Z",
  day: "2026-11-14", reply: "", replyDay: "", raterName: `عميل ${id}`, raterImageUrl: "", criteria: [], ...over,
});
const read = (items: RatingView[], next: string | null): RatingsRead => ({ summary: SUMMARY, items, next });

beforeEach(() => {
  env.signed = true; env.mode = "api"; env.profile = person(); env.asked = []; env.readers = [];
  pages.who = { kind: "page", door: "review", key: RATING, profile: person() };
  pages.ratings = () => ({ kind: "page", read: read([rating("a")], null) });
  pages.asked = [];
  pages.items = (list) => ({ kind: "page", read: { list, cards: [], next: null } });
  env.items = () => ({ items: [], nextCursor: null });
});

describe("the words and the doors are the app's", () => {
  it("held to the Dart", () => {
    const page = dart("ui/pages/public_profile_page.dart");
    expect(page).toContain(`const String kPublicProfileTitle = '${PROFILE_WORDS.title}';`);
    expect(page).toContain(`const String kPublicProfileGone = '${PROFILE_WORDS.gone}';`);
    expect(page).toContain(`const String kPublicContractor = '${PROFILE_WORDS.contractor}';`);
    expect(page).toContain(`const String kPublicCustomer = '${PROFILE_WORDS.customer}';`);
    expect(page).toContain(`const String kPublicVerified = '${PROFILE_WORDS.verified}';`);
    expect(page).toContain("_Fact(icon: Icons.event_outlined, text: 'عضو منذ ${p.joinedAt}')");
    expect(memberSince("2025-01-02")).toBe("عضو منذ 2025-01-02");
    // Under the name, ABOVE the chips, the official marks (a6d676a3): «نفاذ» then «فال», the row only when one is held; the chips
    // row is the kind, then «حساب موثق», and holds neither verification any more.
    const order = ["p.name,", "if (p.nafathVerified || p.falVerified) ...<Widget>[", "key: const ValueKey<String>('publicProfileMarks'),",
      "if (p.nafathVerified) const OfficialBadge(OfficialMark.nafath),", "if (p.falVerified) const OfficialBadge(OfficialMark.fal),",
      "AppChip(label: p.isContractor ? kPublicContractor : kPublicCustomer),", "if (p.verified) const AppChip(label: kPublicVerified,"]
      .map((s) => page.indexOf(s));
    expect(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1]))).toBe(true);
    expect(page).not.toContain("AppChip(label: kPublicNafath");
    expect(page).not.toContain("label: kFalLicensed");
    // The doors: the segment is `by-<door>`; the rater through the rating; the project's owner through the project; the notice of a
    // reply to a rating the reader gave, the rated person's ratings on that rating; a contractor sent to their page.
    expect(dart("data/api/public_profile_api.dart")).toContain("String get segment => 'by-$name';");
    expect(dart("ui/pages/ratings_page.dart")).toContain("builder: (_) => PublicProfilePage(door: ProfileDoor.review, thing: item.id),");
    expect(dart("ui/pages/full_asked_service_page.dart")).toContain("PublicProfilePage(door: ProfileDoor.request, thing: widget.askedService.apiId)");
    const notice = dart("ui/pages/notifications_page.dart");
    expect(notice).toContain("return publicRatingsPage(profiles, ProfileDoor.rated, id,");
    expect(notice).toContain("imageUrl: rated.imageUrl ?? '', focusId: id);");
    expect(page).toContain("if (p != null && p.isContractor && slug.isNotEmpty && mounted && await widget.openContractor(context, slug)) {");
  });

  it("the addresses", () => {
    expect(profileHref("review", RATING)).toBe(`/people/by-review/${RATING}`);
    expect(raterProfileHref(RATING)).toBe(`/people/by-review/${RATING}`);
    expect(projectOwnerHref(RATING)).toBe(`/people/by-request/${RATING}`);
    expect(profileRatingsHref("property", "p 1")).toBe("/people/by-property/p%201/ratings");
    expect(ratingGivenHref(RATING)).toBe(`/people/by-rated/${RATING}/ratings?rating=${RATING}`);
    expect(contractorPageOf(person({ kind: "contractor", contractorSlug: " albinaa-7h3k " }))).toBe("/contractor/albinaa-7h3k");
    expect(contractorPageOf(person({ kind: "contractor", contractorSlug: "" }))).toBeNull();
    expect(contractorPageOf(person())).toBeNull();
  });

  it("the chips: the kind always, then «حساب موثق»; the marks: «نفاذ», then «فال», each only when held; never a number", () => {
    expect(profileChips(person()).map((c) => c.label)).toEqual([PROFILE_WORDS.customer]);
    const every = person({ kind: "contractor", verified: true, nafathVerified: true, falVerified: true });
    expect(profileChips(every).map((c) => c.label)).toEqual([PROFILE_WORDS.contractor, PROFILE_WORDS.verified]);
    expect(profileChips(person({ nafathVerified: true, falVerified: true })).map((c) => c.key)).toEqual(["kind"]);
    expect(profileMarks(every)).toEqual(["nafath", "fal"]);
    expect(profileMarks(person({ falVerified: true }))).toEqual(["fal"]);
    expect(profileMarks(person({ nafathVerified: true }))).toEqual(["nafath"]);
    expect(profileMarks(person({ verified: true }))).toEqual([]);
    expect(profileChips(every).some((c) => /[0-9٠-٩]/.test(c.label))).toBe(false);
  });
});

describe("a person through a door (personThrough, the route's asWho)", () => {
  const real = async () => (await vi.importActual<typeof import("@/lib/data/ratingsPages")>("@/lib/data/ratingsPages")).personThrough;

  it("a segment the server has no door for, or a key the route refuses, names nobody and reads nothing", async () => {
    const through = await real();
    expect(await through("by-nobody", RATING)).toEqual({ kind: "missing" });
    expect(await through("review", RATING)).toEqual({ kind: "missing" });
    expect(await through("by-review", "k".repeat(PROFILE_KEY_MAX + 1))).toEqual({ kind: "missing" });
    expect(env.asked).toEqual([]);
    expect((await through("by-review", "k".repeat(PROFILE_KEY_MAX))).kind).toBe("page");
    expect(env.asked).toEqual([["review", "k".repeat(PROFILE_KEY_MAX)]]);
  });

  it("signed in: as the visitor; a guest by the public reader, and never at a signed door", async () => {
    const through = await real();
    expect(await through("by-rated", RATING)).toEqual({ kind: "page", door: "rated", key: RATING, profile: person() });
    expect(env.readers).toEqual(["visitor"]);
    env.signed = false; env.readers = []; env.asked = [];
    for (const door of ["rated", "thread", "account"]) expect(await through(`by-${door}`, RATING)).toEqual({ kind: "signin", door });
    expect(env.asked).toEqual([]);
    expect((await through("by-review", RATING)).kind).toBe("page");
    expect(env.readers).toEqual(["public"]);
    env.profile = null;
    expect(await through("by-review", RATING)).toEqual({ kind: "missing" });
  });
});

describe("the profile page", () => {
  const render = async (door = "by-review", key = RATING, search: Record<string, string> = {}) => {
    const { default: Page } = await import("@/app/people/[door]/[key]/page");
    return Page({ params: Promise.resolve({ door, key }), searchParams: Promise.resolve(search) } as never);
  };

  it("the photo, the name, the marks under it, the chips in order, the city and «عضو منذ», the card and the way to every rating", async () => {
    pages.who = { kind: "page", door: "review", key: RATING, profile: person({ verified: true, nafathVerified: true, falVerified: true }) };
    const tree = await render();
    expect(pages.asked).toEqual([["who", "by-review", RATING]]);
    expect(all(tree, (e) => e.type === "h1").map(words)).toEqual(["نورة"]);
    // The name, then its marks, then the chips: in the page's own order.
    expect(all(tree, (e) => e.type === "h1" || "data-profile-marks" in e.props || "data-profile-chips" in e.props)
      .map((e) => (e.type === "h1" ? "name" : "data-profile-marks" in e.props ? "marks" : "chips"))).toEqual(["name", "marks", "chips"]);
    expect(all(tree, (e) => e.type === OfficialBadge).map((e) => [e.props.mark, e.props.size, e.props.labelled]))
      .toEqual([["nafath", undefined, undefined], ["fal", undefined, undefined]]);
    expect(all(tree, (e) => e.type === "li" && "data-chip" in e.props).map(words)).toEqual([PROFILE_WORDS.customer, PROFILE_WORDS.verified]);
    const [facts] = all(tree, (e) => "data-profile-facts" in e.props);
    expect(all(facts, (e) => e.type === "li").map(words)).toEqual(["الرياض", "عضو منذ 2025-01-02"]);
    const [card] = all(tree, (e) => e.type === RatingsOverallCard);
    expect(card.props.rating).toEqual(SUMMARY.overall);
    const [open] = all(card.props.footer, (e) => "data-ratings-open" in e.props);
    expect(open.props.href).toBe(`/people/by-review/${RATING}/ratings`);
    expect(words(open)).toBe(RATINGS_OPEN);
  });

  it("no city, no city line; the chips and the marks of what is held only, and no row of marks for none", async () => {
    pages.who = { kind: "page", door: "request", key: RATING, profile: person({ city: null }) };
    const tree = await render("by-request");
    const [facts] = all(tree, (e) => "data-profile-facts" in e.props);
    expect(all(facts, (e) => e.type === "li").map(words)).toEqual(["عضو منذ 2025-01-02"]);
    expect(all(tree, (e) => e.type === "li" && "data-chip" in e.props).map(words)).toEqual([PROFILE_WORDS.customer]);
    expect(all(tree, (e) => "data-profile-marks" in e.props)).toEqual([]);
    pages.who = { kind: "page", door: "request", key: RATING, profile: person({ falVerified: true }) };
    expect(all(await render("by-request"), (e) => e.type === OfficialBadge).map((e) => e.props.mark)).toEqual(["fal"]);
    pages.who = { kind: "page", door: "request", key: RATING, profile: person({ nafathVerified: true }) };
    expect(all(await render("by-request"), (e) => e.type === OfficialBadge).map((e) => e.props.mark)).toEqual(["nafath"]);
  });

  it("a contractor goes to their contractor page; a miss is not found; a guest at a signed door signs in and comes back", async () => {
    pages.who = { kind: "page", door: "review", key: RATING, profile: person({ kind: "contractor", contractorSlug: "albinaa-7h3k" }) };
    expect(await thrown(render())).toBe("NEXT_REDIRECT 307 /contractor/albinaa-7h3k");
    pages.who = { kind: "page", door: "review", key: RATING, profile: person({ kind: "contractor", contractorSlug: null }) };
    expect(await thrown(render())).toBe("rendered");
    pages.who = { kind: "missing" };
    expect(await thrown(render())).toBe("NEXT_NOT_FOUND");
    pages.who = { kind: "signin", door: "thread" };
    expect(await thrown(render("by-thread"))).toBe(`NEXT_REDIRECT 307 /login?next=${encodeURIComponent(`/people/by-thread/${RATING}`)}`);
  });

  it("under the card, what the person publishes, through the same door and key; `?list=` chooses the tab, an unknown one none", async () => {
    pages.who = { kind: "page", door: "listing", key: "l-7", profile: person() };
    const tree = await render("by-listing", "l-7");
    expect(all(tree, (e) => e.type === RatingsOverallCard || e.type === ProfileLists).map((e) => (e.type === ProfileLists ? "lists" : "card")))
      .toEqual(["card", "lists"]);
    expect(all(tree, (e) => e.type === ProfileLists).map((e) => e.props)).toEqual([{ door: "listing", personKey: "l-7", chosen: null }]);
    const chosen = await render("by-listing", "l-7", { list: "projects" });
    expect(all(chosen, (e) => e.type === ProfileLists)[0].props.chosen).toBe("projects");
    const unknown = await render("by-listing", "l-7", { list: "goods" });
    expect(all(unknown, (e) => e.type === ProfileLists)[0].props.chosen).toBeNull();
    // The page reads the person; the list is read under it, by the lists' own part.
    expect(pages.asked.filter((a) => (a as string[])[0] === "items")).toEqual([]);
  });

  it("reads again, quietly, when it is shown again: the person, the card and the tab shown, as the app's page and lists do", async () => {
    const page = dart("ui/pages/public_profile_page.dart");
    expect(page).toContain("class _PublicProfilePageState extends State<PublicProfilePage> with ReadsAgainWhenShown<PublicProfilePage> {");
    expect(page).toContain("class _PublicListsSectionState extends State<PublicListsSection> with ReadsAgainWhenShown<PublicListsSection> {");
    expect(all(await render(), (e) => e.type === ReadsAgainWhenShown)).toHaveLength(1);
  });

  it("its metadata: the name and «الملف الشخصي», never indexed", async () => {
    const { generateMetadata } = await import("@/app/people/[door]/[key]/page");
    const meta = await generateMetadata({ params: Promise.resolve({ door: "by-review", key: RATING }) } as never);
    expect(meta).toEqual({ title: `نورة · ${PROFILE_WORDS.title}`, robots: { index: false, follow: true } });
  });
});

describe("the person's ratings page", () => {
  const render = async (door: string, search: Record<string, string> = {}) => {
    const { default: Page } = await import("@/app/people/[door]/[key]/ratings/page");
    return Page({ params: Promise.resolve({ door, key: RATING }), searchParams: Promise.resolve(search) } as never);
  };
  const board = (tree: unknown) => all(tree, (e) => e.type === RatingsBoard)[0];

  it("«تقييمات {name}», the board read only with the answers under «رد {name}» beside the person's photo; a tab is `?kind=`", async () => {
    const tree = await render("by-review", { kind: "good" });
    expect(all(tree, (e) => e.type === "h1").map(words)).toEqual(["تقييمات نورة"]);
    const b = board(tree);
    expect(b.props).toMatchObject({ kind: "good", base: `/people/by-review/${RATING}/ratings`, gone: false });
    expect(b.props.tiles).toEqual({ replyLabel: "رد نورة", replierImageUrl: PHOTO, focusId: null });
    expect(pages.asked[1]).toEqual(["ratings", "review", RATING, { kind: "good" }]);
  });

  it("the notice's address: the rated person through the rating, looked for in «الكل», marked; a contractor is not sent away", async () => {
    pages.who = { kind: "page", door: "rated", key: RATING, profile: person({ kind: "contractor", contractorSlug: "albinaa-7h3k" }) };
    let n = 0;
    pages.ratings = () => (n++ === 0
      ? { kind: "page", read: read([rating("x")], "c1") }
      : { kind: "page", read: read([rating(RATING, { reply: "شكرًا" })], null) });
    const b = board(await render("by-rated", { rating: RATING }));
    expect(pages.asked.slice(1)).toEqual([["ratings", "rated", RATING, {}], ["ratings", "rated", RATING, { cursor: "c1" }]]);
    expect((b.props.items as RatingView[]).map((r) => r.id)).toEqual(["x", RATING]);
    expect(b.props).toMatchObject({ kind: null, gone: false, tiles: { focusId: RATING } });
  });

  it("a notice's rating the list ends without is said gone; a guest signs in and comes back to the same address", async () => {
    expect(board(await render("by-rated", { rating: "gone-id" })).props.gone).toBe(true);
    pages.who = { kind: "signin", door: "rated" };
    expect(await thrown(render("by-rated", { rating: RATING })))
      .toBe(`NEXT_REDIRECT 307 /login?next=${encodeURIComponent(ratingGivenHref(RATING))}`);
  });

  it("reads again, quietly, when it is shown again, as the app's ratings page does", async () => {
    expect(all(await render("by-review"), (e) => e.type === ReadsAgainWhenShown)).toHaveLength(1);
  });

  it("a cursor not minted starts the tab again; a miss is not found", async () => {
    pages.ratings = () => ({ kind: "restart" });
    expect(await thrown(render("by-review", { kind: "project", after: "bad" })))
      .toBe(`NEXT_REDIRECT 307 /people/by-review/${RATING}/ratings?kind=project`);
    pages.who = { kind: "missing" };
    expect(await thrown(render("by-review"))).toBe("NEXT_NOT_FOUND");
  });
});

describe("a rating's tile", () => {
  it("the rater's photo opens the rater's profile, through the rating", () => {
    const tile = RatingTile({ r: rating(RATING), replyLabel: "رد نورة", replierImageUrl: "" });
    const [link] = all(tile, (e) => "data-rater-link" in e.props);
    expect(link.props.href).toBe(`/people/by-review/${RATING}`);
  });
});


/** Core's rows as each board's view answers them (mySavedList.test.ts's, one of each). */
const PID = "01a23001-2c3d-7e4f-8a9b-0c1d2e3f4a5b", LID = "01a24001-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const RID = "01a22001-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const ROWS: Record<string, Record<string, unknown>> = {
  [PID]: {
    id: PID, slug: "فيلا-للبيع-الرياض-1p2m8x", title: "فيلا للبيع", description: "وصف", property_type: "villa",
    offer_type: "sale", offer_group: "sale", advertiser_role: "owner", city_id: 3, region_id: 1, district_id: 42,
    district_raw: null, area: "400.00", price: "2500000.00", price_negotiable: false, deal_status: "available",
    ad_license_number: "7200012345", ad_license_expiry: "2027-01-01", posted_at: new Date("2026-10-01T09:00:00Z"),
    rooms: 5, bedrooms: 4, bathrooms: 3, floors: 2, cover_image: "https://files.example/a.webp",
  },
  [LID]: {
    id: LID, slug: "مضخة-مياه-1x7q2w", title: "مضخة مياه", description: "جديدة", category_key: "pumps",
    offer_type: "sale", offer_group: "sale", condition: "new", brand: null, model: null, quantity: 1, min_order: 0,
    unit_key: null, unit_raw: null, price: "900", price_text: "", price_unit: null, price_negotiable: false,
    vat_included: true, city_id: 3, region_id: 1, district_id: null, district_raw: null, delivery_scope: null,
    delivery_available: false, deal_status: "available", posted_at: new Date("2026-10-02T09:00:00Z"),
    cover_image: "https://files.example/b.webp",
  },
  [RID]: {
    id: RID, slug: "سباك-الرياض-1k2m9q", details: "ترميم حمامين\nمع تغيير المواسير", city_id: 3, region_id: 1,
    district_id: 42, project_type_key: null, contract_scope: null, budget_min: "10000", budget_max: "20000",
    is_urgent: false, applications_count: 2, published_at: new Date("2026-10-20T08:00:00Z"), views: 9,
    poster_first_name: "محمد", status: "open", trades: [1], photo_count: "1",
  },
};
const PLACES = {
  boardPlaceFilter: async () => ({}),
  cardPlaceNames: async (row: { cityId: number | null; districtId: number | null }) =>
    ({ city: row.cityId === 3 ? "الرياض" : null, district: row.districtId === 42 ? "الملقا" : null }),
};
const TRADES = { tradeFilter: async () => ({}), tradeNames: async (ids: readonly number[]) => ids.map((i) => (i === 1 ? "سباكة" : `trade ${i}`)) };
const CATALOGUES = { pl: PLACES as never, tr: TRADES as never };

describe("a person's three lists (S-C2; public_profile_page.dart's PublicListsSection)", () => {
  it("the words, the tabs' order, the first tab and the page are the app's", () => {
    const page = dart("ui/pages/public_profile_page.dart");
    expect(dart("data/api/public_profile_api.dart")).toContain(`enum ProfileList { ${PROFILE_LIST_ORDER.join(", ")} }`);
    for (const l of PROFILE_LIST_ORDER) {
      expect(page).toContain(`  ProfileList.${l}: '${PROFILE_LISTS.tabs[l]}',`);
      expect(page).toContain(`  ProfileList.${l}: '${PROFILE_LISTS.empty[l]}',`);
    }
    expect(page).toContain(`const String kPublicListFailed = '${PROFILE_LISTS.failed}';`);
    expect(page).toContain(`const String kPublicListMore = '${PROFILE_LISTS.more}';`);
    expect(page).toContain(`const String kPublicProfileRetry = '${PROFILE_LISTS.retry}';`);
    expect(page).toContain("ProfileDoor.listing => ProfileList.listings,\n      ProfileDoor.request => ProfileList.projects,\n      _ => ProfileList.properties,");
    expect(page).toContain("const int kPublicListPageSize = 15;");
    expect(page).toContain("_Line(text: kPublicListFailed, action: kPublicProfileRetry, onAction: () => _load(_shown))");
    // Written out: the words the visitor reads.
    expect(PROFILE_LISTS.tabs).toEqual({ properties: "العقارات", listings: "إعلانات السوق", projects: "المشاريع" });
    expect(PROFILE_LISTS.empty).toEqual({
      properties: "لا توجد عقارات معروضة", listings: "لا توجد إعلانات في السوق", projects: "لا توجد مشاريع منشورة",
    });
  });

  it("the first tab: a listing's seller on the listings, a project's customer on the projects, every other door on the properties", () => {
    expect(firstProfileList("listing")).toBe("listings");
    expect(firstProfileList("request")).toBe("projects");
    for (const d of ["property", "review", "thread", "contractor", "account", "rated"] as const) expect(firstProfileList(d)).toBe("properties");
    expect(profileListFrom("listings")).toBe("listings");
    expect(profileListFrom(["projects", "listings"])).toBe("projects");
    for (const v of ["goods", "", "toString", undefined]) expect(profileListFrom(v)).toBeNull();
    expect(profileListHref("property", "p 1", "listings")).toBe("/people/by-property/p%201?list=listings");
  });

  it("the tabs in the app's order, the door's first; the chosen tab alone is read; room kept only once a tab was chosen", () => {
    const first = ProfileLists({ door: "listing", personKey: "l1", chosen: null }) as unknown as El;
    const [tabs] = all(first, (e) => e.type === RatingsTabs);
    expect(tabs.props.tabs).toEqual([
      { key: "properties", label: "العقارات", href: "/people/by-listing/l1?list=properties" },
      { key: "listings", label: "إعلانات السوق", href: "/people/by-listing/l1?list=listings" },
      { key: "projects", label: "المشاريع", href: "/people/by-listing/l1?list=projects" },
    ]);
    expect(tabs.props).toMatchObject({ selected: "listings", group: "profile-lists" });
    const [boundary] = all(first, (e) => e.type === Suspense) as unknown as { key: string }[];
    expect(boundary.key).toBe("listings");
    expect(all(first, (e) => e.type === ProfileListPage).map((e) => e.props)).toEqual([{ door: "listing", personKey: "l1", list: "listings" }]);
    expect(String(first.props.className)).not.toContain("min-h-screen");
    const chosen = ProfileLists({ door: "listing", personKey: "l1", chosen: "projects" }) as unknown as El;
    expect(all(chosen, (e) => e.type === RatingsTabs)[0].props.selected).toBe("projects");
    expect(all(chosen, (e) => e.type === ProfileListPage).map((e) => e.props.list)).toEqual(["projects"]);
    expect(String(chosen.props.className)).toContain("min-h-screen");
  });

  it("a page of cards, each list by its board's card, in AppendList; «عرض المزيد» reads the next through the same door", async () => {
    pages.items = (list, cursor) => ({
      kind: "page", read: { list, cards: cursor ? [{ href: "/x3" }] : [{ href: "/x1" }, { href: "/x2" }], next: cursor ? null : "c1" },
    });
    const hrefs = (rows: unknown, Card: unknown) =>
      all(rows, (e) => e.type === Card).map((e) => (e.props.property ?? e.props.listing ?? e.props.request) as { href: string }).map((c) => c.href);
    for (const [list, Card] of [["properties", PropertyCard], ["listings", ListingCard], ["projects", RequestCard]] as const) {
      pages.asked = [];
      const [append] = all(await ProfileListPage({ door: "review", personKey: RATING, list }), (e) => e.type === AppendList);
      expect(append.props).toMatchObject({ initialNext: "c1", initialHref: null, label: "عرض المزيد", failedLabel: "تعذر التحميل" });
      expect(hrefs(append.props.children, Card)).toEqual(["/x1", "/x2"]);
      const more = await (append.props.load as (c: string) => Promise<MorePage>)("c1");
      expect(hrefs(more.rows, Card)).toEqual(["/x3"]);
      expect(more).toMatchObject({ next: null, href: null });
      expect(pages.asked).toEqual([["items", "review", RATING, list], ["items", "review", RATING, list, "c1"]]);
    }
  });

  it("nothing in it, or the person gone: the tab's own line; a page that did not come: «تعذر التحميل» and «إعادة المحاولة»", async () => {
    const line = (tree: unknown) => all(tree, (e) => e.type === ListLine).map((e) => [e.props.text, e.props.retry ?? false]);
    const said = { properties: "لا توجد عقارات معروضة", listings: "لا توجد إعلانات في السوق", projects: "لا توجد مشاريع منشورة" };
    for (const list of PROFILE_LIST_ORDER) {
      const tree = await ProfileListPage({ door: "review", personKey: RATING, list });
      expect(line(tree)).toEqual([[said[list], false]]);
      expect(all(tree, (e) => e.type === AppendList)).toEqual([]);
    }
    pages.items = () => ({ kind: "missing" });
    expect(line(await ProfileListPage({ door: "review", personKey: RATING, list: "projects" }))).toEqual([[said.projects, false]]);
    pages.items = () => { throw new Error("down"); };
    expect(line(await ProfileListPage({ door: "review", personKey: RATING, list: "listings" }))).toEqual([["تعذر التحميل", true]]);
    // The line draws its words, and «إعادة المحاولة» only where the page did not come.
    const drawn = (retry: boolean) => ListLine({ text: "تعذر التحميل", retry }) as unknown as El;
    expect(all(drawn(true), (e) => e.type === "p").map(words)).toEqual(["تعذر التحميل"]);
    expect(all(drawn(true), (e) => e.type === ReadAgainButton).map((e) => e.props.label)).toEqual(["إعادة المحاولة"]);
    expect(all(drawn(false), (e) => e.type === ReadAgainButton)).toEqual([]);
    // «عرض المزيد» refused (a cursor not minted, the person gone since): nothing is added, said in the app's words.
    pages.items = (list, cursor) => (cursor ? { kind: "restart" } : { kind: "page", read: { list, cards: [{ href: "/a" }], next: "c1" } });
    const [append] = all(await ProfileListPage({ door: "review", personKey: RATING, list: "properties" }), (e) => e.type === AppendList);
    expect(await (append.props.load as (c: string) => Promise<MorePage>)("c1"))
      .toEqual({ rows: null, next: null, href: null, failed: "تعذر التحميل" });
  });
});

describe("a person's list through a door (publicItemsRead, the route's asWho)", () => {
  const real = async () => vi.importActual<typeof import("@/lib/data/ratingsPages")>("@/lib/data/ratingsPages");

  it("as the visitor, the list and the cursor asked; a guest by the public reader and never at a signed door; a miss is empty", async () => {
    const { publicItemsRead } = await real();
    env.items = (q) => ({ items: [], nextCursor: q.cursor ? null : "n1" });
    expect(await publicItemsRead("review", RATING, "listings", undefined, CATALOGUES))
      .toEqual({ kind: "page", read: { list: "listings", cards: [], next: "n1" } });
    expect(await publicItemsRead("review", RATING, "listings", "n1", CATALOGUES))
      .toEqual({ kind: "page", read: { list: "listings", cards: [], next: null } });
    expect(env.asked).toEqual([["items", "review", RATING, "listings", {}], ["items", "review", RATING, "listings", { cursor: "n1" }]]);
    expect(env.readers).toEqual(["visitor", "visitor"]);
    env.signed = false; env.readers = []; env.asked = [];
    for (const door of ["rated", "thread", "account"] as const) {
      expect(await publicItemsRead(door, RATING, "properties", undefined, CATALOGUES)).toEqual({ kind: "missing" });
    }
    expect(env.asked).toEqual([]);
    expect((await publicItemsRead("property", RATING, "properties", undefined, CATALOGUES)).kind).toBe("page");
    expect(env.readers).toEqual(["public"]);
    env.items = () => null;
    expect(await publicItemsRead("property", RATING, "properties", undefined, CATALOGUES)).toEqual({ kind: "missing" });
    env.items = () => { throw new BadCursorError(); };
    expect(await publicItemsRead("property", RATING, "properties", "forged", CATALOGUES)).toEqual({ kind: "restart" });
    await expect(publicItemsRead("property", RATING, "properties", undefined, CATALOGUES)).rejects.toThrow(BadCursorError);
  });

  it("each card is its board's: the card «المحفوظات» draws for the same row, named and placed (mySavedList holds that to the boards)", async () => {
    const { profileCardsOf } = await real();
    const { savedCardsFromPostgres } = await import("@/lib/data/mySavedPostgres");
    const core = await import("../../../../backend/core/src/saved-cards.ts");
    const byId = { query: async (_t: string, v?: unknown[]) => ({ rows: ((v?.[0] ?? []) as string[]).map((k) => ROWS[k]) }) };
    const saved = await savedCardsFromPostgres(byId as never, PLACES as never, TRADES as never,
      { contractor: [], property: [PID], listing: [LID], request: [RID], blocked: [] });
    expect(await profileCardsOf("properties", { items: await core.propertyCardsByIds(byId as never, [PID]), nextCursor: "n" },
      PLACES as never, TRADES as never)).toEqual({ list: "properties", next: "n", cards: saved.properties });
    expect(await profileCardsOf("listings", { items: await core.listingCardsByIds(byId as never, [LID]), nextCursor: null },
      PLACES as never, TRADES as never)).toEqual({ list: "listings", next: null, cards: saved.listings });
    expect(await profileCardsOf("projects", { items: await core.requestCardsByIds(byId as never, [RID]), nextCursor: null },
      PLACES as never, TRADES as never)).toEqual({ list: "projects", next: null, cards: saved.requests });
    // The control: three cards built, named and placed, not two empty lists agreeing.
    expect([saved.properties.length, saved.listings.length, saved.requests.length]).toEqual([1, 1, 1]);
    expect(JSON.stringify(saved.properties)).toContain("الملقا");
    expect(JSON.stringify(saved.listings)).toContain("الرياض");
    expect(saved.requests[0].trades).toEqual(["سباكة"]);
    expect(saved.requests[0].placeLine).toContain("الملقا");
  });
});
