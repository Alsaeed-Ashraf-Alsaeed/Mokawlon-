// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { myRatingsRead, myRatingsWithPhoto, seekRating, type RatingsRead } from "@/lib/data/ratingsPages";
import { kindFrom, RATINGS_WORDS } from "@/lib/models/ratings";
import { ratingRows, RatingsBoard, moreHref, tabHref, type TileOptions } from "@/components/ratings/RatingsBoard";
import type { MorePage } from "@/components/layout/AppendList";
import { MeShell } from "@/components/me/MeShell";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";

/**
 * «تقييماتي»: every rating the account was given, of all three kinds (S-R; the owner, 12 Nov 2026), as the app's RatingsPage draws it
 * for the account itself: the card, «الكل (N)» and a tab per kind, then the ratings newest first, twenty a page, each answered once
 * under it (ratings_page.dart's answerRating): «رد على التقييم» opens the box, «ردّك» heads the answer beside the account's own photo.
 * The profile's ratings card and a contractor's own page send the account here; a notice of a rating sends it to
 * `/me/ratings?rating=<id>` (f423c1d9), which looks for that rating in «الكل» (five pages at most), draws it marked and in view, and
 * opens its box while it may still be answered, or says it is gone.
 *
 * Reads: one transaction as the signed-in visitor (core's myRatings, card and page, and readMe for the photo); one page per «عرض المزيد»
 * and at most four more for a notice's rating. Nobody signed in is sent to sign in and brought back here.
 */

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: RATINGS_WORDS.title, robots: { index: false } };

const BASE = "/me/ratings";

type Search = { after?: string | string[]; kind?: string | string[]; rating?: string | string[] };

const one = (v: string | string[] | undefined): string | null => {
  const s = Array.isArray(v) ? v[0] : v;
  return s ? s : null;
};

export default async function MyRatingsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const q = await searchParams;
  const focusId = one(q.rating);
  // A notice's rating is looked for in «الكل», from the top (the app's seek).
  const kind = focusId ? null : kindFrom(q.kind);
  const after = focusId ? null : one(q.after);

  const first = await myRatingsWithPhoto({ ...(kind ? { kind } : {}), ...(after ? { cursor: after } : {}) });
  if (first.kind === "signin") {
    const back = focusId ? `${BASE}?rating=${encodeURIComponent(focusId)}` : BASE;
    redirect(`/login?next=${encodeURIComponent(back)}`);
  }
  if (first.kind === "restart") redirect(tabHref(BASE, kind));

  let read: RatingsRead = first.read;
  let gone = false;
  if (focusId) {
    const sought = await seekRating(read, async (cursor) => {
      const page = await myRatingsRead({ cursor });
      return page.kind === "page" ? page.read : null;
    }, focusId);
    read = sought.read;
    gone = sought.gone;
  }

  const tiles: TileOptions = { replyLabel: RATINGS_WORDS.yourReply, replierImageUrl: first.imageUrl, focusId, answerable: true };

  /** The next twenty of this tab, drawn here (answerable) and added under the rest. */
  async function loadMore(cursor: string): Promise<MorePage> {
    "use server";
    const page = await myRatingsRead({ ...(kind ? { kind } : {}), cursor });
    if (page.kind !== "page") return { rows: null, next: null, href: null, failed: RATINGS_WORDS.loadFailed };
    return {
      rows: ratingRows(page.read.items, tiles),
      next: page.read.next,
      href: page.read.next ? moreHref(BASE, kind, page.read.next) : null,
    };
  }

  return (
    <MeShell title={RATINGS_WORDS.title}>
      {/* Read again, quietly, when the page is shown again (the app's ratings_page.dart is ReadsAgainWhenShown): a rating or an
          answer that came in while it was away is there when the visitor comes back. */}
      <ReadsAgainWhenShown />
      <div className="max-w-3xl">
        <RatingsBoard
          summary={read.summary}
          items={read.items}
          next={read.next}
          kind={kind}
          base={BASE}
          load={loadMore}
          tiles={tiles}
          gone={gone}
        />
      </div>
    </MeShell>
  );
}
