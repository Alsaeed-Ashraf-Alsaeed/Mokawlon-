// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { Suspense } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { listRequestCards } from "@/lib/data/requestCards";
import { requestBoardTabFor, requestBoardTabs, type RequestBoardTab } from "@/lib/postgres/mode";
import { RequestCard } from "@/components/RequestCard";
import { TOP_TRADES, TRADES } from "@/lib/generated/services";
import { PlaceFilter } from "@/components/PlaceFilter";
import { FilterSelect } from "@/components/FilterSelect";
import { SinceSelect } from "@/components/SinceSelect";
import { sinceDate } from "@/lib/since";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { Toolbar } from "@/components/layout/Toolbar";
import { EmptyState } from "@/components/layout/EmptyState";
import { AppendList, type MorePage } from "@/components/layout/AppendList";
import { withCursor } from "@/lib/cursorUrl";
import { CtaBand } from "@/components/layout/CtaBand";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { NoBoardForCustomers } from "@/components/requests/NoBoardForCustomers";
import { TAP_BAND } from "@/components/tapBand";

/**
 * The project-requests board.
 *
 * Two audiences on one page, which is why the layout is a split rather than a
 * grid: a contractor is here to scan jobs, and a homeowner has arrived by
 * accident and should be told, once, that they can post one. The old page put
 * that second message in a pale card at the very bottom, below the pagination,
 * where only the contractors ever reached it. It is now a sticky aside beside
 * the list on a wide viewport, and the first thing under the list on a phone.
 *
 * Requests turn over faster than anything else on the site — a job posted this
 * morning is the whole point of the page — so `listRequestsCached` holds the
 * shortest window of the three listings.
 *
 * No `export const revalidate`: this route reads `searchParams` and is therefore
 * dynamic, which is exactly what made the export that used to sit here dead.
 */

type Search = Promise<{
  service?: string;
  city?: string;
  status?: string;
  since?: string;
  after?: string;
}>;

export const metadata: Metadata = {
  title: "طلبات المشاريع",
  description:
    "مشاريع يبحث أصحابها عن مقاولين لتنفيذها. تصفح الطلبات المفتوحة حسب التخصص والمدينة، وقدّم عرض سعرك.",
  alternates: { canonical: "/requests" },
};

export default async function RequestsPage({
  searchParams,
}: {
  searchParams: Search;
}) {
  const { service, city, status, since, after } = await searchParams;
  const postedAfter = sinceDate(since);
  // The tabs this mode's board has (`requestBoardTabs`): «المفتوحة» and «الكل» on Firestore,
  // «المفتوحة» and «المغلقة» on Postgres (0317). A tab the mode does not have — a `status=all`
  // link on Postgres, a `status=closed` one on Firestore — answers the open board, as it always
  // would have (`requestBoardTabFor`).
  const tabs = requestBoardTabs(process.env);
  const { tab, status: boardStatus } = requestBoardTabFor(tabs, status);

  const { cards, nextCursor } = await listRequestCards({
    service: service ?? null,
    location: city ?? null,
    status: boardStatus,
    postedAfter,
    cursor: after ?? null,
  });

  const qs = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    if (service) p.set("service", service);
    if (city) p.set("city", city);
    if (status) p.set("status", status);
    if (postedAfter) p.set("since", since as string);
    for (const [k, v] of Object.entries(extra)) {
      if (v === undefined) p.delete(k);
      else p.set(k, v);
    }
    const s = p.toString();
    return s ? `/requests?${s}` : "/requests";
  };

  // The action's own base URL, as a STRING — see `withCursor`.
  const baseHref = qs({ after: undefined });

  /** One more page, appended — see `AppendList`. Closes over the filters this
   *  render already parsed. */
  async function loadMore(cursor: string): Promise<MorePage> {
    "use server";
    const page = await listRequestCards({
      service: service ?? null,
      location: city ?? null,
      status: boardStatus,
      postedAfter,
      cursor,
    });
    return {
      rows: page.cards.map((c, i) => (
        <RequestCard key={c.href} request={c} index={i} ownDoors />
      )),
      next: page.nextCursor,
      href: page.nextCursor ? withCursor(baseHref, page.nextCursor) : null,
    };
  }

  const filtered = Boolean(service || city || postedAfter);

  return (
    <main>
      <PageHero
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "طلبات المشاريع" }]}
        eyebrow="لوحة الطلبات"
        title="مشاريع تبحث عن مقاول"
        lede="طلبات نشرها عملاء ويبحثون عمّن ينفّذها. اختر تخصصك ومدينتك، وقدّم عرضك من داخل التطبيق."
        action={
          <Link href="/request-quote" className="btn btn-primary">
            انشر طلبك
          </Link>
        }
      />

      <Container width="wide">
        <Suspense>
          <Toolbar
            count={
              <div className="flex items-center gap-1.5">
                {tabs.map((t) => (
                  <Chip key={t} href={qs({ status: t === "open" ? undefined : t, after: undefined })} active={tab === t}>
                    {TAB_LABEL[t]}
                  </Chip>
                ))}
              </div>
            }
          >
            <span className="hidden text-sm font-semibold text-ink-faint sm:inline">تصفية:</span>
            <div className="flex min-w-0 flex-1 flex-col gap-2 sm:max-w-3xl sm:flex-row">
              <FilterSelect
                param="service"
                options={TRADES.map((t) => t.label)}
                allLabel="كل التخصصات"
                label="التخصص"
                basePath="/requests"
              />
              {/* المنطقة ← المدينة. No third rung: a project stores a city
                  and no حي, so offering one would narrow to a field the
                  documents do not carry. */}
              <PlaceFilter basePath="/requests" className="min-w-0 flex-1" />
              <SinceSelect basePath="/requests" />
            </div>
          </Toolbar>
        </Suspense>

        {/* The trade shortcuts. A quiet strip under the toolbar rather than a
            third stacked `<nav>` of chips: they are shortcuts into the select
            above, not a separate filter, and they read that way here. On a
            phone the rows stand 12px apart, so each chip's 44px band (34px
            drawn) meets the next row's and never covers it. */}
        <nav
          className="flex flex-wrap gap-1.5 max-sm:gap-y-3 border-b border-line/60 py-4"
          aria-label="تصفية سريعة حسب التخصص"
        >
          <Chip href={qs({ service: undefined, after: undefined })} active={!service} quiet>
            كل التخصصات
          </Chip>
          {TOP_TRADES.map((t) => (
            <Chip
              key={t}
              href={qs({ service: t, after: undefined })}
              active={service === t}
              quiet
            >
              {t}
            </Chip>
          ))}
        </nav>

        <div className="grid gap-10 pb-[var(--section-y)] pt-9 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div>
            {cards.length === 0 ? (
              <EmptyState
                icon={
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M8 4h8a2 2 0 0 1 2 2v14l-6-3-6 3V6a2 2 0 0 1 2-2z" />
                  </svg>
                }
                title="لا توجد طلبات مطابقة"
                hint={
                  tab === "closed"
                    ? filtered
                      ? "جرّب تخصصاً آخر أو مدينة أوسع."
                      : "لا توجد طلبات مغلقة بعد."
                    : filtered
                      ? "جرّب تخصصاً آخر أو مدينة أوسع، أو اعرض الطلبات المغلقة أيضاً."
                      : "لا توجد طلبات مفتوحة الآن. انشر طلبك ويصلك عروض من مقاولين في مدينتك."
                }
                action={
                  <div className="flex flex-wrap justify-center gap-3">
                    {filtered && (
                      <Link href="/requests" className="btn btn-outline">
                        مسح الفلاتر
                      </Link>
                    )}
                    <Link href="/request-quote" className="btn btn-primary">
                      انشر طلبك
                    </Link>
                  </div>
                }
              />
            ) : (
              <AppendList
                // No row gap: each card is two rows of this grid (BoardCardItem: the card's, then the doors' with the
                // 24px under it), so a card beside one of the visitor's keeps its height; the last row's 24px is given
                // back to what follows.
                listClassName="-mb-6 grid grid-cols-1 gap-x-6 xl:grid-cols-2"
                initialNext={nextCursor}
                initialHref={nextCursor ? qs({ after: nextCursor }) : null}
                load={loadMore}
                endLabel="وصلت إلى آخر المشاريع المطابقة"
              >
                {/* Keyed by date alone, not by owner. React keys are serialised
                    into the streaming payload embedded in the HTML, so
                    `phone:date` here would publish the very numbers
                    `requestSlugFor` keeps out of the URL — on the one page that
                    lists all of them at once. The date is already the unique
                    id. */}
                {cards.map((c, i) => (
                  <RequestCard key={c.href} request={c} index={i} ownDoors />
                ))}
              </AppendList>
            )}
          </div>

          <aside className="lg:sticky lg:top-[calc(var(--header-h)+5.5rem)] lg:self-start">
            <div className="panel overflow-hidden">
              <div className="band-deep p-6">
                <p className="eyebrow mb-3 text-tint">صاحب مشروع؟</p>
                <h2 className="text-h3 font-bold text-white">
                  اشرح مشروعك مرة واحدة
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-white/70">
                  يصلك عروض أسعار من مقاولين في مدينتك متخصصين في نوع العمل
                  المطلوب — مجاناً ودون وسيط.
                </p>
                <Link
                  href="/request-quote"
                  className="btn mt-6 w-full bg-white text-accent-strong hover:bg-tint"
                >
                  اطلب عروض أسعار
                </Link>
              </div>

              <div className="p-6">
                <h3 className="text-sm font-bold">كيف تعمل الطلبات؟</h3>
                <ol className="mt-4 space-y-4 text-sm leading-relaxed text-ink-muted">
                  {[
                    "صاحب المشروع ينشر الطلب بتخصصه ومدينته وميزانيته.",
                    "المقاولون المطابقون يشاهدونه ويقدّمون عروضهم.",
                    "صاحب المشروع يقارن العروض ويختار من يناسبه.",
                  ].map((t, i) => (
                    <li key={t} className="flex gap-3">
                      <span
                        aria-hidden="true"
                        className="grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-bold text-accent"
                      >
                        {i + 1}
                      </span>
                      {t}
                    </li>
                  ))}
                </ol>
                <Link
                  href="/contractors"
                  spinner={false}
                  className="link-rule mt-6 inline-flex text-sm font-semibold text-accent"
                >
                  تصفح المقاولين بدل ذلك
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </Container>

      <CtaBand
        eyebrow="للمقاولين"
        title="وسّع دائرة عملائك"
        body="سجّل حسابك كمقاول، وتظهر لك الطلبات في تخصصك ومدينتك أولاً بأول."
        primary={{ href: "/join", label: "سجّل كمقاول" }}
        secondary={{ href: "/trades", label: "تصفح التخصصات" }}
      />
      {/* Not a customer's board (the app's seesProjectsBoard): a signed-in customer is sent to «مشاريعي». */}
      <NoBoardForCustomers />
      {/* The board read again, quietly, when the page is shown again (the app's AskedServicesPage is ReadsAgainWhenShown). */}
      <ReadsAgainWhenShown />
    </main>
  );
}

/** Each tab's chip, in the board's words. */
const TAB_LABEL: Record<RequestBoardTab, string> = { open: "المفتوحة", closed: "المغلقة", all: "الكل" };

function Chip({
  href,
  active,
  quiet = false,
  children,
}: {
  href: string;
  active: boolean;
  quiet?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      spinner={false}
      aria-current={active ? "true" : undefined}
      className={`${TAP_BAND} rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors duration-fast ${
        active
          ? "bg-accent text-white"
          : quiet
            ? "border border-line bg-surface text-ink-muted hover:border-accent/50 hover:text-accent"
            : "text-ink-muted hover:bg-accent-soft hover:text-accent"
      }`}
    >
      {children}
    </Link>
  );
}
