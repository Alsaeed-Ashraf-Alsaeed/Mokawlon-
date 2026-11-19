// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { personThrough, publicRatingsRead, seekRating, type ProfileDoor, type RatingsRead } from "@/lib/data/ratingsPages";
import { PROFILE_WORDS, profileHref, profileRatingsHref } from "@/lib/models/publicProfile";
import { kindFrom, publicRatingsTitle, publicReplyLabel, RATINGS_WORDS } from "@/lib/models/ratings";
import { ratingRows, RatingsBoard, moreHref, tabHref, type TileOptions } from "@/components/ratings/RatingsBoard";
import type { MorePage } from "@/components/layout/AppendList";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { Container } from "@/components/layout/Container";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";

/**
 * Every rating a person received, of the three kinds, read only, with the person's own answers under them (public_profile_page.dart's
 * publicRatingsPage): where their profile's card goes, `/people/by-<door>/<key>/ratings`. Titled «تقييمات {name}», the answers under
 * «رد {name}» beside the person's photo. `?kind=` is a tab, `?after=` the next page (AppendList), `?rating=` a rating looked for in
 * «الكل» (five pages at most), drawn marked and in view, or said gone. The notice of a reply to a rating the reader GAVE opens
 * `/people/by-rated/<ratingId>/ratings?rating=<ratingId>` (0460): the door `rated` answers the rating's own rater alone, so a guest is
 * sent to sign in and back. Not sent to a contractor page: the app opens this page as it is, for anybody.
 *
 * Reads: the person (one query, shared by the metadata and the page), then the card and a page of twenty (core's publicRatings, as the
 * visitor when signed in); one page per «عرض المزيد», at most four more for a notice's rating.
 */

export const dynamic = "force-dynamic";

type Search = { after?: string | string[]; kind?: string | string[]; rating?: string | string[] };
type Params = { params: Promise<{ door: string; key: string }>; searchParams: Promise<Search> };

const one = (v: string | string[] | undefined): string | null => {
  const s = Array.isArray(v) ? v[0] : v;
  return s ? s : null;
};

const personOf = cache((door: string, key: string) => personThrough(door, key));

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { door, key } = await params;
  const who = await personOf(door, key);
  return {
    title: who.kind === "page" ? publicRatingsTitle(who.profile.name) : PROFILE_WORDS.title,
    robots: { index: false, follow: true },
  };
}

export default async function PersonRatingsPage({ params, searchParams }: Params) {
  const { door: segment, key } = await params;
  const q = await searchParams;
  const focusId = one(q.rating);
  // A notice's rating is looked for in «الكل», from the top (the app's seek).
  const kind = focusId ? null : kindFrom(q.kind);
  const after = focusId ? null : one(q.after);

  const who = await personOf(segment, key);
  const back = (door: ProfileDoor) => {
    const base = profileRatingsHref(door, key);
    return focusId ? `${base}?rating=${encodeURIComponent(focusId)}` : tabHref(base, kind);
  };
  if (who.kind === "signin") redirect(`/login?next=${encodeURIComponent(back(who.door))}`);
  if (who.kind === "missing") notFound();
  const { door, profile } = who;
  const base = profileRatingsHref(door, key);

  const first = await publicRatingsRead(door, key, { ...(kind ? { kind } : {}), ...(after ? { cursor: after } : {}) });
  if (first.kind === "restart") redirect(tabHref(base, kind));
  if (first.kind === "signin") redirect(`/login?next=${encodeURIComponent(back(door))}`);
  if (first.kind !== "page") notFound();

  let read: RatingsRead = first.read;
  let gone = false;
  if (focusId) {
    const sought = await seekRating(read, async (cursor) => {
      const page = await publicRatingsRead(door, key, { cursor });
      return page.kind === "page" ? page.read : null;
    }, focusId);
    read = sought.read;
    gone = sought.gone;
  }

  const tiles: TileOptions = {
    replyLabel: publicReplyLabel(profile.name), replierImageUrl: (profile.imageUrl ?? "").trim(), focusId,
  };

  /** The next twenty of this tab, drawn here and added under the rest. */
  async function loadMore(cursor: string): Promise<MorePage> {
    "use server";
    const page = await publicRatingsRead(door, key, { ...(kind ? { kind } : {}), cursor });
    if (page.kind !== "page") return { rows: null, next: null, href: null, failed: RATINGS_WORDS.loadFailed };
    return {
      rows: ratingRows(page.read.items, tiles),
      next: page.read.next,
      href: page.read.next ? moreHref(base, kind, page.read.next) : null,
    };
  }

  return (
    <main>
      {/* Read again, quietly, when the page is shown again (the app's ratings_page.dart is ReadsAgainWhenShown). */}
      <ReadsAgainWhenShown />
      <Container className="pb-[var(--section-y)] pt-8">
        <Breadcrumbs
          items={[
            { label: "الرئيسية", href: "/" },
            { label: profile.name, href: profileHref(door, key) },
            { label: "التقييمات" },
          ]}
        />
        <div className="mx-auto mt-7 max-w-3xl">
          <h1 className="text-h2 font-extrabold">{publicRatingsTitle(profile.name)}</h1>
          <div className="mt-6">
            <RatingsBoard
              summary={read.summary}
              items={read.items}
              next={read.next}
              kind={kind}
              base={base}
              load={loadMore}
              tiles={tiles}
              gone={gone}
            />
          </div>
        </div>
      </Container>
    </main>
  );
}
