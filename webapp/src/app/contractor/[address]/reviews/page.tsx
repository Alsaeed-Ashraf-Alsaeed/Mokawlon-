// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { cache } from "react";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { loadContractorRatings } from "@/lib/data/contractorPage";
import { publicRatingsRead, seekRating, type RatingsRead } from "@/lib/data/ratingsPages";
import { kindFrom, publicRatingsTitle, publicReplyLabel, RATINGS_WORDS } from "@/lib/models/ratings";
import { ratingRows, RatingsBoard, moreHref, tabHref } from "@/components/ratings/RatingsBoard";
import type { MorePage } from "@/components/layout/AppendList";
import { Container } from "@/components/layout/Container";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";

/**
 * A contractor's ratings, every one of the three kinds, read only, with the contractor's own answers under them: where the ratings
 * card on their page goes (S-C1; the app's publicRatingsPage through the door `by-contractor`). Titled «تقييمات {name}», the
 * answers under «رد {name}». `?kind=` is a tab, `?after=` the next page (AppendList), and `?rating=` a rating looked for in «الكل»
 * (up to five pages), drawn marked and in view. The contractor answers on their own page, `/me/ratings`, where the card sends them.
 *
 * Reads: the contractor's address (two queries, core's C2 resolution), then the card and a page of twenty (core's publicRatings, as
 * the visitor when signed in); one page per «عرض المزيد». Per request, as it reads its address's query.
 */

type Search = { after?: string | string[]; kind?: string | string[]; rating?: string | string[] };
type Params = { params: Promise<{ address: string }>; searchParams: Promise<Search> };

const one = (v: string | string[] | undefined): string | null => {
  const s = Array.isArray(v) ? v[0] : v;
  return s ? s : null;
};

const contractor = cache((address: string) => loadContractorRatings(address));

export async function generateMetadata({ params, searchParams }: Params): Promise<Metadata> {
  const { address } = await params;
  const who = await contractor(address);
  if (who.kind !== "page") return { title: "مقاول غير موجود", robots: { index: false } };
  const q = await searchParams;
  return {
    title: publicRatingsTitle(who.name),
    description: `تقييمات العملاء لـ${who.name} على مقاولون.`,
    alternates: { canonical: `${who.profilePath}/reviews` },
    robots: one(q.after) || one(q.kind) || one(q.rating) ? { index: false, follow: true } : undefined,
  };
}

export default async function ContractorRatingsPage({ params, searchParams }: Params) {
  const { address } = await params;
  const q = await searchParams;
  const who = await contractor(address);
  if (who.kind === "redirect") permanentRedirect(who.to);
  if (who.kind === "missing") notFound();

  const focusId = one(q.rating);
  // A notice's rating is looked for in «الكل», from the top (the app's seek).
  const kind = focusId ? null : kindFrom(q.kind);
  const after = focusId ? null : one(q.after);
  const base = `${who.profilePath}/reviews`;
  const slug = who.slug;

  const first = await publicRatingsRead("contractor", slug, { ...(kind ? { kind } : {}), ...(after ? { cursor: after } : {}) });
  if (first.kind === "restart") redirect(tabHref(base, kind));
  if (first.kind !== "page") notFound();

  let read: RatingsRead = first.read;
  let gone = false;
  if (focusId) {
    const sought = await seekRating(read, async (cursor) => {
      const page = await publicRatingsRead("contractor", slug, { cursor });
      return page.kind === "page" ? page.read : null;
    }, focusId);
    read = sought.read;
    gone = sought.gone;
  }

  const tiles = { replyLabel: publicReplyLabel(who.name), replierImageUrl: who.imageUrl, focusId };

  /** The next twenty of this tab, drawn here and added under the rest. */
  async function loadMore(cursor: string): Promise<MorePage> {
    "use server";
    const page = await publicRatingsRead("contractor", slug, { ...(kind ? { kind } : {}), cursor });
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
            { label: "المقاولون", href: "/contractors" },
            { label: who.name, href: who.profilePath },
            { label: "التقييمات" },
          ]}
        />
        <div className="mx-auto mt-7 max-w-3xl">
          <h1 className="text-h2 font-extrabold">{publicRatingsTitle(who.name)}</h1>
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
