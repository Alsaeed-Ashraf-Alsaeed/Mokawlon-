// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE RATINGS PAGES' READS, in-process, as the API's routes read them (BRIEF: core's own functions, no HTTP hop):
//   /me/ratings                       → core's myRatings, as the signed-in visitor (GET /me/ratings)
//   a person's profile and ratings    → core's publicProfile / publicRatings through a door (GET /profiles/:door/:key[/ratings]),
//                                        as the visitor when signed in and by the public reader otherwise, as the route's asWho
//                                        does; the signed doors (a thread, an account, a rating's subject) answer a guest nothing.
// One query for the card and one for a page of twenty ratings; a notice's `?rating=` reads at most five pages (the app's seek).
import { BadCursorError } from "../../../../backend/core/src/cursor.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";
import {
  PROFILE_DOORS, publicProfile, publicRatings, SIGNED_DOORS, type ProfileDoor, type PublicProfile,
} from "../../../../backend/core/src/profiles.ts";
import { myRatings, type RatingKind, type RatingsPage } from "../../../../backend/core/src/ratings.ts";
import { readMe } from "../../../../backend/core/src/me.ts";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { publicReadsFrom } from "@/lib/postgres/mode";
import { publicReader } from "@/lib/postgres/reader";
import { ratingView, summaryOf, type RatingSummary, type RatingView } from "@/lib/models/ratings";
import { profileKeyOk } from "@/lib/models/publicProfile";

export type { ProfileDoor, PublicProfile };

/** One page of ratings as the pages draw it: the card's numbers, the ratings worth drawing, and the next page's cursor. */
export interface RatingsRead {
  summary: RatingSummary;
  items: RatingView[];
  next: string | null;
}

export type RatingsAnswer =
  | { kind: "page"; read: RatingsRead }
  /** The `?after=` was not minted for this list: the list starts again at its first page. */
  | { kind: "restart" }
  /** No such person through that door: one answer for every miss. */
  | { kind: "missing" }
  /** Nobody signed in, where only a signed-in visitor may read it. */
  | { kind: "signin" };

/** Core's page as the pages draw it: every item read by the app's rules (ratingView), a row not to draw left out. */
export function readOf(p: RatingsPage): RatingsRead {
  return {
    summary: summaryOf(p.summary),
    items: p.items.flatMap((i) => {
      const v = ratingView(i);
      return v ? [v] : [];
    }),
    next: p.nextCursor,
  };
}

/** A door as the address names it (`by-contractor`, the API's own segment), or null for one the server does not have. */
export function doorFrom(segment: string): ProfileDoor | null {
  const name = segment.startsWith("by-") ? segment.slice(3) : "";
  return (PROFILE_DOORS as readonly string[]).includes(name) ? (name as ProfileDoor) : null;
}

/** The read as whoever is looking: the signed-in visitor as themselves, a guest by the public reader, never a guest at a
 *  signed door (the route's asWho). */
async function asCaller<T>(door: ProfileDoor, work: (q: Queryer) => Promise<T>): Promise<{ value: T } | "signin" | "missing"> {
  if (signInFrom(process.env) === "api") {
    const signed = await asVisitor(work);
    if (signed) return signed;
  }
  if (SIGNED_DOORS.has(door)) return "signin";
  if (publicReadsFrom(process.env) !== "postgres") return "missing";
  return { value: await work(await publicReader()) };
}

/** The signed-in visitor's own ratings, newest first; `kind` narrows the list, never the card. */
export async function myRatingsRead(q: { kind?: RatingKind; cursor?: string } = {}): Promise<RatingsAnswer> {
  if (signInFrom(process.env) !== "api") return { kind: "signin" };
  try {
    const r = await asVisitor((tx) => myRatings(tx, q));
    return r ? { kind: "page", read: readOf(r.value) } : { kind: "signin" };
  } catch (e) {
    if (e instanceof BadCursorError && q.cursor) return { kind: "restart" };
    throw e;
  }
}

/** «تقييماتي»'s first page and the visitor's own photo, drawn beside each of their answers (the app: `replierImageUrl: me.imageUrl`),
 *  in one transaction: core's myRatings (card and page) and readMe. */
export async function myRatingsWithPhoto(
  q: { kind?: RatingKind; cursor?: string } = {},
): Promise<{ kind: "page"; read: RatingsRead; imageUrl: string } | { kind: "restart" } | { kind: "signin" }> {
  if (signInFrom(process.env) !== "api") return { kind: "signin" };
  try {
    const r = await asVisitor(async (tx) => ({ page: await myRatings(tx, q), me: await readMe(tx) }));
    return r ? { kind: "page", read: readOf(r.value.page), imageUrl: (r.value.me?.imageUrl ?? "").trim() } : { kind: "signin" };
  } catch (e) {
    if (e instanceof BadCursorError && q.cursor) return { kind: "restart" };
    throw e;
  }
}

/** The person behind `key` through `door`, or why not. */
export async function publicProfileRead(door: ProfileDoor, key: string): Promise<PublicProfile | "signin" | "missing"> {
  const r = await asCaller(door, (q) => publicProfile(q, door, key));
  if (typeof r === "string") return r;
  return r.value ?? "missing";
}

/** A person as a `/people/<segment>/<key>` address names them: the door the segment is (the API's own), and the person behind the
 *  key, or why not. A segment the server has no door for, or a key the route would refuse (1 to 200), names nobody, read nothing. */
export type PersonAnswer =
  | { kind: "page"; door: ProfileDoor; key: string; profile: PublicProfile }
  | { kind: "signin"; door: ProfileDoor }
  | { kind: "missing" };

export async function personThrough(segment: string, key: string): Promise<PersonAnswer> {
  const door = doorFrom(segment);
  if (door === null || !profileKeyOk(key)) return { kind: "missing" };
  const p = await publicProfileRead(door, key);
  if (p === "signin") return { kind: "signin", door };
  if (p === "missing") return { kind: "missing" };
  return { kind: "page", door, key, profile: p };
}

/** The ratings the person behind `key` received, through `door`, newest first. */
export async function publicRatingsRead(
  door: ProfileDoor, key: string, q: { kind?: RatingKind; cursor?: string } = {},
): Promise<RatingsAnswer> {
  try {
    const r = await asCaller(door, (tx) => publicRatings(tx, door, key, q));
    if (r === "signin") return { kind: "signin" };
    if (r === "missing" || r.value === null) return { kind: "missing" };
    return { kind: "page", read: readOf(r.value) };
  } catch (e) {
    if (e instanceof BadCursorError && q.cursor) return { kind: "restart" };
    throw e;
  }
}

/** The pages a notice's rating is looked for in, at most (the app's RatingsCubit.seek: five pages of «الكل»). */
export const SEEK_PAGES = 5;

/**
 * A notice's rating looked for in «الكل», as the app's seek does: the pages read so far are kept (drawn together), the next is
 * read while the rating is not among them, until it is found, the list ends, five pages are read, or a further page does not come.
 * `gone` only when the list ended without it: a rating not found in five pages, or behind a page that failed, is said nothing.
 */
export async function seekRating(
  first: RatingsRead, more: (cursor: string) => Promise<RatingsRead | null>, id: string, pages: number = SEEK_PAGES,
): Promise<{ read: RatingsRead; found: boolean; gone: boolean }> {
  let read = first;
  for (let n = 1; ; n++) {
    if (read.items.some((i) => i.id === id)) return { read, found: true, gone: false };
    if (read.next === null) return { read, found: false, gone: true };
    if (n >= pages) return { read, found: false, gone: false };
    const page = await more(read.next);
    if (page === null) return { read, found: false, gone: false };
    read = { summary: read.summary, items: [...read.items, ...page.items], next: page.next };
  }
}
