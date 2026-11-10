// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { Stars } from "@/components/Stars";
import { ContractorReply } from "@/components/ContractorReply";
import { REVIEWS_LIST } from "@/components/Reviews";
import { AppendList, type MorePage } from "@/components/layout/AppendList";
import { DetailSection } from "@/components/RequestDescription";
import { agoLabel } from "@/lib/models/time";
import { LOAD_MORE, LOAD_MORE_FAILED } from "@/lib/models/allReviews";
import { morePosterReviews } from "@/lib/data/requestPage";
import {
  POSTER_REPLY_LABEL, POSTER_REVIEW_AUTHOR, POSTER_REVIEWS_TITLE, type PosterReviewView,
} from "@/lib/models/requestDetail";

/**
 * «تقييمات المقاولين لصاحب الطلب» (0391; the owner, 9 Nov, items 15 and 17: "a rate and comment"): the ratings the
 * project's customer received as a customer, newest first, each its stars and comment and the customer's own reply,
 * under the average the details panel shows. The reviewer is never named — «مقاول» — as the server never sends them.
 *
 * D2's three come with the page; «عرض المزيد» appends the next fifteen through a Server Function closing over the
 * project's id, read as the page is (`morePosterReviews`). There is no list page of its own, so the control is a
 * button (`AppendList` with no href). No section at all for a customer nobody has rated: the panel already says
 * «لا يوجد تقييم بعد». Postgres only: a Firestore page has no such list.
 */
export function PosterReviews({ projectId, list }: {
  projectId: string;
  list: { items: PosterReviewView[]; nextCursor: string | null };
}) {
  if (list.items.length === 0) return null;

  async function loadMore(cursor: string): Promise<MorePage> {
    "use server";
    const page = await morePosterReviews(projectId, cursor);
    if (page === null) return { rows: null, next: null, href: null, failed: LOAD_MORE_FAILED };
    return {
      rows: page.items.map((r, i) => <PosterReviewItem key={`${cursor}-${i}`} review={r} />),
      next: page.nextCursor,
      href: null,
    };
  }

  return (
    <DetailSection title={POSTER_REVIEWS_TITLE}>
      <AppendList
        listClassName={REVIEWS_LIST}
        initialNext={list.nextCursor}
        initialHref={null}
        load={loadMore}
        label={LOAD_MORE}
        failedLabel={LOAD_MORE_FAILED}
      >
        {list.items.map((r, i) => <PosterReviewItem key={i} review={r} />)}
      </AppendList>
    </DetailSection>
  );
}

/** One rating: «مقاول», the stars and when, the comment, and the customer's answer under it. */
export function PosterReviewItem({ review: r }: { review: PosterReviewView }) {
  const when = agoLabel(r.when ? new Date(r.when) : null);
  return (
    <li className="card p-5">
      <p className="font-bold">{POSTER_REVIEW_AUTHOR}</p>
      <div className="mt-0.5 flex items-center gap-2">
        <Stars value={r.rate} size={14} />
        {when && <span className="text-xs text-ink-faint">{when}</span>}
      </div>
      {r.body && <p className="mt-3 whitespace-pre-line leading-relaxed text-ink-muted">{r.body}</p>}
      {r.reply && <ContractorReply text={r.reply} label={POSTER_REPLY_LABEL} />}
    </li>
  );
}
