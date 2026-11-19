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
}));

// The pages' reads, stood in: the person and their ratings.
const pages = vi.hoisted(() => ({
  who: null as unknown, ratings: (() => null) as (q: { kind?: string; cursor?: string }) => unknown, asked: [] as unknown[],
}));
vi.mock("@/lib/data/ratingsPages", async (orig) => ({
  ...(await orig<object>()),
  personThrough: async (door: string, key: string) => { pages.asked.push(["who", door, key]); return pages.who; },
  publicRatingsRead: async (door: string, key: string, q: { kind?: string; cursor?: string }) => {
    pages.asked.push(["ratings", door, key, q]);
    return pages.ratings(q);
  },
}));

import {
  contractorPageOf, memberSince, PROFILE_KEY_MAX, PROFILE_WORDS, profileChips, profileHref, profileMarks, profileRatingsHref,
  projectOwnerHref, ratingGivenHref, raterProfileHref, type PublicProfile,
} from "@/lib/models/publicProfile";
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
  const render = async (door = "by-review", key = RATING) => {
    const { default: Page } = await import("@/app/people/[door]/[key]/page");
    return Page({ params: Promise.resolve({ door, key }) } as never);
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
