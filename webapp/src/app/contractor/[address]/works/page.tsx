// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { cache } from "react";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { loadContractorWorks, moreContractorWorks } from "@/lib/data/contractorPage";
import { WorkTile, WORKS_GRID } from "@/components/WorkTile";
import { AppendList, type MorePage } from "@/components/layout/AppendList";
import { Container } from "@/components/layout/Container";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { BAD_CURSOR, LOAD_MORE, LOAD_MORE_FAILED } from "@/lib/models/allReviews";
import { NO_WORKS, RETRY, WORKS_TITLE, WORKS_UNREADABLE, worksTitle } from "@/lib/models/allWorks";

/**
 * Every past work of one contractor, newest first: where the profile's «عرض كل الأعمال (N)» goes (B2), as the app's
 * ContractorWorksPage lists them (mobile-app/lib/ui/pages/contractor_works_page.dart). Titled «الأعمال السابقة (N)»,
 * fifteen at a time (one C4 page), and «عرض المزيد» adds the next fifteen under them, as the reviews' list does
 * (`AppendList`): a real `?after=` link a crawler and a reader without JavaScript follow, which the click turns into an
 * append. A first page that does not come is «تعذر تحميل الأعمال» with «إعادة المحاولة», which reads the page again;
 * a contractor with none, «لم يضف المقاول أعمالاً بعد». Each work opens its project's page, as on the profile.
 *
 * Postgres only, as the link is. Reads two queries, C2's body (the name, the count) and one C4 page, and one C4 page
 * per «عرض المزيد». The route reads `searchParams`, so it renders per request: there is nothing to revalidate.
 */

type Params = {
  params: Promise<{ address: string }>;
  searchParams: Promise<{ after?: string | string[] }>;
};

/** Memoised for the request: the metadata and the page read the same list. */
const load = cache((address: string, after: string | null) => loadContractorWorks(address, after));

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
    title: `${worksTitle(list.served, list.works?.length ?? 0)} — ${list.name}`,
    description: `الأعمال السابقة لـ${list.name} على مقاولون.`,
    alternates: { canonical: `${list.profilePath}/works` },
    // A later page is the same list from further down, and a page that did not come is nothing to index.
    robots: after || list.works === null ? { index: false, follow: true } : undefined,
  };
}

export default async function ContractorWorksPage({ params, searchParams }: Params) {
  const { address } = await params;
  const after = afterFrom((await searchParams).after);
  const list = await load(address, after);
  if (list.kind === "redirect") permanentRedirect(list.to);
  if (list.kind === "restart") redirect(list.to);
  if (list.kind === "missing") notFound();

  const base = `${list.profilePath}/works`;
  const accountId = list.accountId;
  const here = after ? at(base, after) : base;

  /** The next fifteen, drawn here and appended under the rest (`AppendList`). */
  async function loadMore(cursor: string): Promise<MorePage> {
    "use server";
    const page = await moreContractorWorks(accountId, cursor);
    if (page === null) return { rows: null, next: null, href: null, failed: BAD_CURSOR };
    return {
      rows: page.works.map((w) => <WorkTile key={w.href ?? w.imageUrl} work={w} />),
      next: page.nextCursor,
      href: page.nextCursor ? at(base, page.nextCursor) : null,
    };
  }

  const works = list.works;
  return (
    <main>
      <Container className="pb-[var(--section-y)] pt-8">
        <Breadcrumbs
          items={[
            { label: "الرئيسية", href: "/" },
            { label: "المقاولون", href: "/contractors" },
            { label: list.name, href: list.profilePath },
            { label: WORKS_TITLE },
          ]}
        />
        <h1 className="mt-7 text-h2 font-extrabold">{worksTitle(list.served, works?.length ?? 0)}</h1>
        <div className="mt-6">
          {works === null ? (
            <div className="py-10 text-center">
              <p role="alert" className="text-ink-muted">{WORKS_UNREADABLE}</p>
              {/* A document load of the same address: the server reads the page again. */}
              <a href={here} className="mt-2 inline-block text-sm font-bold text-accent hover:underline">{RETRY}</a>
            </div>
          ) : works.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink-faint">{NO_WORKS}</p>
          ) : (
            <AppendList
              listClassName={WORKS_GRID}
              initialNext={list.nextCursor}
              initialHref={list.nextCursor ? at(base, list.nextCursor) : null}
              load={loadMore}
              label={LOAD_MORE}
              failedLabel={LOAD_MORE_FAILED}
            >
              {works.map((w) => (
                <WorkTile key={w.href ?? w.imageUrl} work={w} />
              ))}
            </AppendList>
          )}
        </div>
      </Container>
    </main>
  );
}
