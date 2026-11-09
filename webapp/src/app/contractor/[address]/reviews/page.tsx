// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { cache } from "react";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { loadContractorReviews, moreContractorReviews } from "@/lib/data/contractorPage";
import { signInFrom } from "@/lib/auth/signInMode";
import { ReviewItem, Reviews, REVIEWS_LIST } from "@/components/Reviews";
import type { ReplySubject } from "@/components/reviewReply/replyEngine";
import { AppendList, type MorePage } from "@/components/layout/AppendList";
import { Container } from "@/components/layout/Container";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { BAD_CURSOR, LOAD_MORE, LOAD_MORE_FAILED, reviewsTitle } from "@/lib/models/allReviews";

/**
 * Every review of one contractor, newest first: where the profile's «عرض كل التقييمات (N)» goes (B2), as the app's
 * ContractorReviewsPage lists them (mobile-app/lib/ui/pages/contractor_reviews_page.dart). Titled «التقييمات (N)»,
 * fifteen at a time (one C3 page), and «عرض المزيد» adds the next fifteen under them, as the boards' does
 * (`AppendList`): a real `?after=` link a crawler and a reader without JavaScript follow, which the click turns into
 * an append. A page that does not come says so in the app's words. The contractor, on their own list, gets the reply
 * under each review not yet answered, as on the profile (`ReviewReply`, gated in the browser).
 *
 * Postgres only, as the link is: a page that reads Firestore draws its twelve and links nowhere. Reads two queries,
 * C2's body (the name, the count) and one C3 page, and one C3 page per «عرض المزيد». The route reads `searchParams`,
 * so it renders per request, as the boards do: there is nothing to revalidate.
 */

type Params = {
  params: Promise<{ address: string }>;
  searchParams: Promise<{ after?: string | string[] }>;
};

/** Memoised for the request: the metadata and the page read the same list. */
const load = cache((address: string, after: string | null) => loadContractorReviews(address, after));

/** `?after=` as one string, or none. */
function afterFrom(v: string | string[] | undefined): string | null {
  const one = Array.isArray(v) ? v[0] : v;
  return one ? one : null;
}

/** The list's address at a cursor: the crawlable link «عرض المزيد» is. */
function at(base: string, cursor: string): string {
  return `${base}?after=${encodeURIComponent(cursor)}`;
}

export async function generateMetadata({ params, searchParams }: Params): Promise<Metadata> {
  const { address } = await params;
  const after = afterFrom((await searchParams).after);
  const list = await load(address, after);
  if (list.kind !== "page") return { title: "مقاول غير موجود", robots: { index: false } };
  return {
    title: `${reviewsTitle(list.served, list.reviews.length)} — ${list.name}`,
    description: `تقييمات العملاء لـ${list.name} على مقاولون.`,
    alternates: { canonical: `${list.profilePath}/reviews` },
    // A later page is the same list from further down: followed, not indexed on its own.
    robots: after ? { index: false, follow: true } : undefined,
  };
}

export default async function ContractorReviewsPage({ params, searchParams }: Params) {
  const { address } = await params;
  const after = afterFrom((await searchParams).after);
  const list = await load(address, after);
  if (list.kind === "redirect") permanentRedirect(list.to);
  if (list.kind === "restart") redirect(list.to);
  if (list.kind === "missing") notFound();

  // Whose reply widget it is: the contractor's account, on a build for the new backend, as the profile hands it.
  const replyAs: ReplySubject | null = signInFrom(process.env) === "api" ? { from: "api", account: list.accountId } : null;
  const base = `${list.profilePath}/reviews`;
  const accountId = list.accountId;

  /** The next fifteen, drawn here and appended under the rest (`AppendList`). */
  async function loadMore(cursor: string): Promise<MorePage> {
    "use server";
    const page = await moreContractorReviews(accountId, cursor);
    if (page === null) return { rows: null, next: null, href: null, failed: BAD_CURSOR };
    return {
      rows: page.reviews.map((r) => <ReviewItem key={r.id} review={r} replyAs={replyAs} />),
      next: page.nextCursor,
      href: page.nextCursor ? at(base, page.nextCursor) : null,
    };
  }

  return (
    <main>
      <Container className="pb-[var(--section-y)] pt-8">
        <Breadcrumbs
          items={[
            { label: "الرئيسية", href: "/" },
            { label: "المقاولون", href: "/contractors" },
            { label: list.name, href: list.profilePath },
            { label: "التقييمات" },
          ]}
        />
        <div className="mt-7 max-w-3xl">
          <h1 className="text-h2 font-extrabold">{reviewsTitle(list.served, list.reviews.length)}</h1>
          <div className="mt-6">
            {list.reviews.length === 0 ? (
              <Reviews reviews={[]} replyAs={null} />
            ) : (
              <AppendList
                listClassName={REVIEWS_LIST}
                initialNext={list.nextCursor}
                initialHref={list.nextCursor ? at(base, list.nextCursor) : null}
                load={loadMore}
                label={LOAD_MORE}
                failedLabel={LOAD_MORE_FAILED}
              >
                {list.reviews.map((r) => (
                  <ReviewItem key={r.id} review={r} replyAs={replyAs} />
                ))}
              </AppendList>
            )}
          </div>
        </div>
      </Container>
    </main>
  );
}
