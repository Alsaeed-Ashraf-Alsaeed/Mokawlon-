// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { projectPhotosLabel } from "@/lib/projectPhotos";
import type { Metadata } from "next";
import { cache } from "react";
import Image from "next/image";
import { notFound, permanentRedirect } from "next/navigation";
import { loadContractorPage, relatedContractors } from "@/lib/data/contractorPage";
import { pageActions, type ContractorDetailView } from "@/lib/models/contractorDetail";
import { signInFrom } from "@/lib/auth/signInMode";
import { agoLabel } from "@/lib/models/time";
import { Reviews } from "@/components/Reviews";
import { ReviewForm } from "@/components/ReviewForm";
import type { ReviewSubject } from "@/components/reviewForm/reviewFormEngine";
import type { ReplySubject } from "@/components/reviewReply/replyEngine";
import { InviteToBid } from "@/components/InviteToBid";
import { ReportOrBlock } from "@/components/ReportOrBlock";
import { SaveToggle } from "@/components/SaveToggle";
import { ModerationMenu } from "@/components/ModerationMenu";
import { Stars } from "@/components/Stars";
import { VerifiedBadge } from "@/components/ContractorCard";
import { jsonLdScript, safeImageUrl } from "@/lib/safe";
import { StartChatButton } from "@/components/chat/StartChatButton";
import { StartChatApi } from "@/components/chat/StartChatApi";
import { ShareButton } from "@/components/ShareButton";
import { ContactLead } from "@/components/ContactLead";
import { SignInToContact } from "@/components/SignInToContact";
import { HiddenFromOwner } from "@/components/HiddenFromOwner";
import { ContractorCard } from "@/components/ContractorCard";
import { ogImages } from "@/lib/og";
import { AppLink as Link } from "@/components/nav/AppLink";
import { Container } from "@/components/layout/Container";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { Section as SiteSection } from "@/components/layout/Section";

/**
 * A contractor's public profile — the page this whole rebuild exists for.
 *
 * Server-rendered so that Google sees the contractor's name, city, trades and
 * rating as text. The Flutter app paints the same information to a canvas,
 * where a crawler sees nothing at all.
 *
 * Revalidated rather than rendered per request: a directory that ranks gets
 * crawled continuously, and every uncached render is a billed Firestore read.
 * An hour is well inside how often a profile actually changes.
 *
 * It reads a `ContractorDetailView` and cards, from whichever database public pages read
 * (8c), and nothing else. The address is the phone on Firestore and the name slug on
 * Postgres, where no address carries a number (owner, 18 September 2026) and every other
 * address is a permanent redirect to the slug. The six widgets that write Firestore keyed
 * by the phone render only where `pageActions` says the view can support them.
 */
export const revalidate = 3600;

type Params = { params: Promise<{ address: string }> };

/**
 * Memoised for the request.
 *
 * `generateMetadata` and the page component both need this, and Next dedupes
 * `fetch` but not database calls — so without `cache()` every render of this
 * route pays for the read twice. React's cache is per-request, so two visitors
 * still get their own read.
 */
const load = cache((address: string) => loadContractorPage(address));

/**
 * The page's view, or the redirect or 404 its address calls for.
 *
 * TWO LAYERS REDIRECT A NON-SLUG ADDRESS, AND TODAY THIS ONE DOES THE WORK. This route has
 * no `loading.tsx`, so `permanentRedirect` here is a real 308, and the body check cannot
 * see the proxy's branch (`contractorAddress.ts`) at all: `mokawlon-47` neutralised it and
 * the check stayed green, 514/514. Only `contractorAddress.test.ts` guards it. ADD A
 * `loading.tsx` TO /contractor AND THIS DEGRADES to a 200 in the stream, as it did for
 * properties (5g) and requests (7d), and the proxy silently becomes the only redirect.
 */
async function viewFor(address: string): Promise<ContractorDetailView> {
  const page = await load(address);
  if (page.kind === "redirect") permanentRedirect(page.to);
  if (page.kind === "missing") notFound();
  return page.view;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { address } = await params;
  const page = await load(address);
  if (page.kind !== "page") return { title: "مقاول غير موجود", robots: { index: false } };
  const worker = page.view;

  const trades = worker.trades.slice(0, 3).join("، ");
  const where = worker.city ? ` في ${worker.city}` : "";
  // The metadata keeps «مقاول» where the heading may fall back further on the live path.
  const named = worker.writeKey && worker.name === worker.writeKey.phone ? "" : worker.name;
  const title = `${named || "مقاول"}${where}`;
  const description =
    worker.aboutMe.slice(0, 155) ||
    `${named || "مقاول"} — ${trades || "مقاول"}${where}. اطلب عرض سعر عبر مقاولون.`;

  return {
    title,
    description,
    alternates: { canonical: worker.canonicalPath },
    openGraph: {
      title,
      description,
      type: "profile",
      // Through `safeImageUrl` like every <img> already is. The CSP is no
      // backstop here: `img-src` governs the visitor's browser, while an
      // og:image is fetched by whatever renders the link preview — so an
      // unvetted value here picks the host that WhatsApp, X and Slack call
      // every time somebody shares this profile.
      images: ogImages(worker.imageUrl ? safeImageUrl(worker.imageUrl) : null),
    },
  };
}

export default async function ContractorPage({ params }: Params) {
  const { address } = await params;
  const worker = await viewFor(address);
  const signIn = signInFrom(process.env);
  const actions = pageActions(worker, signIn);
  // What the save toggle saves: the contractor's id on the new backend (W-2u), their phone on Firebase.
  const saveId = signIn === "api" ? worker.saveKey : worker.writeKey?.phone ?? null;
  // Who the review form reviews (W-6a): by the same id on the new backend, by phone on Firebase.
  const reviewSubject: ReviewSubject | null = signIn === "api"
    ? (worker.saveKey ? { from: "api", account: worker.saveKey } : null)
    : (worker.writeKey ? { from: "firestore", phone: worker.writeKey.phone } : null);
  // Whom the reply under each review answers for (W-6b): the same id on the new backend, the phone and name on Firebase.
  const replySubject: ReplySubject | null = signIn === "api"
    ? (worker.saveKey ? { from: "api", account: worker.saveKey } : null)
    : (worker.writeKey ? { from: "firestore", phone: worker.writeKey.phone, name: worker.name } : null);

  const rating = worker.rating;
  const response = worker.response;

  /**
   * Structured data, so a search result can carry the rating and the trade
   * rather than just a blue link. `aggregateRating` is omitted entirely when
   * there are no reviews — Google treats a review count of zero as invalid
   * markup and can penalise the page for it.
   */
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: worker.name || undefined,
    // The business contact, public by owner decision AQ; absent when there is none.
    telephone: worker.phone || undefined,
    image: safeImageUrl(worker.imageUrl),
    description: worker.aboutMe || undefined,
    areaServed: worker.city ?? undefined,
    address: worker.city
      ? { "@type": "PostalAddress", addressLocality: worker.city, addressCountry: "SA" }
      : undefined,
    knowsAbout: worker.trades.length ? worker.trades : undefined,
    ...(rating
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: rating.value.toFixed(1),
            reviewCount: rating.count,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };

  const portfolio = worker.portfolio;
  const reviews = worker.reviews;
  const joined = agoLabel(worker.joinedAt);

  // Who else does this work here, as cards from the database public pages read.
  const trade = worker.trades[0];
  const similar = await relatedContractors(worker);

  return (
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }}
      />

      {/* ---------------------------------------------------------------
          PROFILE HEADER

          The page used to open with a white `card` holding a 96px photo and
          the name — the Flutter screen's header widget, ported. On the web
          that is a business's *page*, and a business page opens with a
          masthead: the portrait large, the name at heading scale, and the
          facts that decide whether to call (city, rating, response time,
          verification) all readable before a single scroll.
      --------------------------------------------------------------- */}
      <section className="relative isolate overflow-hidden border-b border-line/60 bg-ground">
        <div aria-hidden="true" className="aurora opacity-70" />
        <div aria-hidden="true" className="grid-lines absolute inset-0 -z-10 opacity-60" />

        <Container className="relative pb-10 pt-8">
          <Breadcrumbs
            items={[
              { label: "الرئيسية", href: "/" },
              { label: "المقاولون", href: "/contractors" },
              ...(worker.city
                ? [
                    {
                      label: worker.city,
                      href: `/contractors/${encodeURIComponent(worker.city)}`,
                    },
                  ]
                : []),
              { label: worker.name || "مقاول" },
            ]}
          />

          <div className="mt-7 flex flex-col gap-7 sm:flex-row sm:items-start">
            <Image
              src={safeImageUrl(worker.imageUrl)}
              alt={worker.name ? `صورة ${worker.name}` : "صورة المقاول"}
              width={160}
              height={160}
              className="size-28 shrink-0 rounded-3xl bg-tint object-cover shadow-lift sm:size-36"
              priority
            />

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-h1 font-extrabold">
                  {worker.name}
                </h1>
                {worker.verified && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 text-xs font-bold text-white">
                    <VerifiedBadge />
                    موثّق
                  </span>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-muted">
                {worker.city && (
                  <span className="inline-flex items-center gap-1.5">
                    <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="text-accent">
                      <path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11z" />
                      <circle cx="12" cy="10" r="2.4" />
                    </svg>
                    {worker.city}
                  </span>
                )}
                {rating ? (
                  <span className="inline-flex items-center gap-2">
                    <Stars value={rating.value} count={rating.count} size={17} />
                    <span className="font-bold text-ink">{rating.value.toFixed(1)}</span>
                  </span>
                ) : (
                  <span className="text-ink-faint">لا توجد تقييمات بعد</span>
                )}
                {response && (
                  <span className={worker.respondsFast ? "font-semibold text-accent" : undefined}>
                    يرد {response}
                  </span>
                )}
                {joined && <span className="text-ink-faint">انضم {joined}</span>}
              </div>

              {worker.trades.length > 0 && (
                <ul className="mt-5 flex flex-wrap gap-2">
                  {worker.trades.slice(0, 6).map((s) => (
                    <li key={s}>
                      <Link
                        href={`/trades/${encodeURIComponent(s)}`}
                        spinner={false}
                        className="inline-block rounded-full border border-card-edge bg-card px-3.5 py-1.5 text-sm font-medium text-accent shadow-soft transition-colors duration-fast hover:border-accent/40 hover:bg-accent-soft"
                      >
                        {s}
                      </Link>
                    </li>
                  ))}
                  {worker.trades.length > 6 && (
                    <li className="inline-flex items-center px-2 text-sm text-ink-faint">
                      +{worker.trades.length - 6}
                    </li>
                  )}
                </ul>
              )}
            </div>
          </div>
        </Container>
      </section>

      {/* ---------------------------------------------------------------
          BODY — content beside a sticky contact rail.

          The stack of `card` sections this replaces put the phone number
          three screens above the reviews that decide whether to use it. On a
          desktop the rail keeps both on screen at once, which is the whole
          reason a profile page is two columns.
      --------------------------------------------------------------- */}
      <Container className="grid gap-10 pb-[var(--section-y)] pt-11 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-8">
          {worker.aboutMe && (
            <Section title="نبذة">
              <p className="whitespace-pre-line text-lede leading-relaxed text-ink-muted">
                {worker.aboutMe}
              </p>
            </Section>
          )}

          {worker.trades.length > 0 && (
            <Section title="الخدمات">
              <ul className="flex flex-wrap gap-2">
                {worker.trades.map((s) => (
                  <li
                    key={s}
                    className="rounded-full bg-accent-soft px-3.5 py-1.5 text-sm font-medium text-accent"
                  >
                    {s}
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {portfolio.length > 0 && (
            <Section title={`الأعمال السابقة (${worker.portfolioTotal})`}>
              {/* A grid, not the phone's horizontal shelf. A shelf exists
                  because a phone has one column and no hover; on a desktop it
                  hides most of the portfolio behind a scroll gesture nobody
                  performs with a mouse. Three up, with the images at a fixed
                  ratio so mixed portrait and landscape photos still align. */}
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                {portfolio.map((w, i) => (
                  <li
                    key={`${w.imageUrl}-${i}`}
                    className="panel lift relative overflow-hidden"
                  >
                    {/* The project's page draws its album (C8). A stretched link, so the tile stays one target. */}
                    {w.href && (
                      <Link href={w.href} spinner={false} className="absolute inset-0 z-10" aria-label={w.title || "عمل سابق"} />
                    )}
                    {w.imageUrl && (
                      <div className="relative">
                        {/* Storage URLs live outside next/image's remotePatterns —
                            same trade-off as the chat photos. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={safeImageUrl(w.imageUrl)}
                          alt={w.title || "عمل سابق"}
                          loading="lazy"
                          className="aspect-[4/3] w-full bg-tint object-cover"
                        />
                        {/* One project, many pictures (PORTFOLIO-GALLERY, 0365): the cover, and how many it holds. */}
                        {w.photoCount > 1 && (
                          <span className="absolute bottom-2 start-2 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white tabular-nums">
                            {projectPhotosLabel(w.photoCount)}
                          </span>
                        )}
                      </div>
                    )}
                    <div className="p-4">
                      {w.title && (
                        <p className="truncate text-sm font-bold">{w.title}</p>
                      )}
                      {w.note && (
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                          {w.note}
                        </p>
                      )}
                      {agoLabel(w.when) && (
                        <p className="mt-2 text-xs text-ink-faint">
                          {agoLabel(w.when)}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section title={`التقييمات${rating ? ` (${rating.count})` : ""}`}>
            {/* Both of these are client-gated on the uid cookie and draw
                nothing for a signed-out visitor, so this page stays a shared
                hourly ISR render and never loads the Firebase SDK for a
                crawler. See `ReviewForm`. */}
            {actions.review && reviewSubject && (
              <ReviewForm subject={reviewSubject} subjectName={worker.name} />
            )}
            <Reviews
              reviews={reviews}
              replyAs={actions.reply ? replySubject : null}
            />
            {/* The six drawn here, then every review (B2): the app's «عرض كل التقييمات (N)», under the list. */}
            {worker.allReviews && (
              <Link
                href={worker.allReviews.href}
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-accent hover:underline"
              >
                {worker.allReviews.label}
                <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M15 18l-6-6 6-6" />
                </svg>
              </Link>
            )}
          </Section>
        </div>

        {/* The contact rail. */}
        <aside className="lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:self-start">
          <div className="panel p-6 shadow-lift">
            <dl className="grid grid-cols-3 divide-x divide-x-reverse divide-line/60 text-center">
              <div className="px-1">
                <dd className="text-xl font-extrabold text-accent">
                  {rating ? rating.value.toFixed(1) : "جديد"}
                </dd>
                <dt className="mt-1 text-xs text-ink-faint">التقييم</dt>
              </div>
              <div className="px-1">
                <dd className="text-xl font-extrabold text-accent">
                  {worker.jobsDone}
                </dd>
                <dt className="mt-1 text-xs text-ink-faint">أعمال منجزة</dt>
              </div>
              <div className="px-1">
                <dd className="truncate text-xl font-extrabold text-accent">
                  {worker.hourlyRate || "—"}
                </dd>
                <dt className="mt-1 text-xs text-ink-faint">التسعيرة</dt>
              </div>
            </dl>

            {/* The primary action. A `tel:` link is the one thing a browser
                does better than the app — it works for a visitor who has
                never installed it. */}
            <div className="mt-6 space-y-2.5">
              {/* Both channels inside one `ContactLead`, and nothing else:
                  opening the dialler or WhatsApp tells the contractor a lead
                  came in — once per visit, whichever they tapped — while the
                  chat button below has its own notification
                  (`onChatMessageCreated`) and the save heart is not a contact
                  at all. The links are untouched and are not delayed by it. */}
              {/* None of the ways to reach the contractor on their own profile (PRE-2, the owner's answer of 2 Nov 2026):
                  on the new backend the visitor's browser compares its own account with this one. */}
              <HiddenFromOwner owned={signIn === "api" && worker.saveKey ? { accountId: worker.saveKey } : null}>
                {worker.phone && (actions.leadCounter && (signIn === "api" ? worker.saveKey : worker.writeKey) ? (
                  <ContactLead
                    target={signIn === "api"
                      ? { kind: "contractor", accountId: worker.saveKey! }
                      : { kind: "worker", ownerPhone: worker.writeKey!.phone }}
                    className="space-y-2.5"
                  >
                    <CallLinks phone={worker.phone} whatsapp={worker.whatsapp} back={worker.canonicalPath} />
                  </ContactLead>
                ) : (
                  // The number itself, with no lead counter: the page grants none here, or there is no key to
                  // announce by — the account id on a build for the new backend, the write key on Firebase.
                  <div className="space-y-2.5">
                    <CallLinks phone={worker.phone} whatsapp={worker.whatsapp} back={worker.canonicalPath} />
                  </div>
                ))}
                {actions.chat && (signIn === "api"
                  ? worker.saveKey && (
                    // J2 by the contractor's account (W-14c), as the app's API build opens it from the profile.
                    <StartChatApi to={{ otherUserId: worker.saveKey }} back={worker.canonicalPath} className="btn btn-quiet w-full">
                      مراسلة داخل المنصة
                    </StartChatApi>
                  )
                  : worker.writeKey && (
                    <StartChatButton
                      otherPhone={worker.writeKey.phone}
                      otherName={worker.name}
                      className="btn btn-quiet w-full"
                    >
                      مراسلة داخل المنصة
                    </StartChatButton>
                  ))}
              </HiddenFromOwner>
              {/* «ادعُ للتقديم على مشروع» (W-8l): the app's invite-to-bid action, on the new backend only, by the
                  contractor's account id — the same key the save, the review form and the lead counter use. */}
              {/* Nor, on their own profile, what makes no sense aimed at yourself — the invitation to bid, the save,
                  and report or block below — each refused with 409 `self` behind it, and each hidden by the app
                  already (PRE-2c): one /me read answers all four places. */}
              <HiddenFromOwner owned={signIn === "api" && worker.saveKey ? { accountId: worker.saveKey } : null}>
                {actions.invite && worker.saveKey && (
                  <InviteToBid contractorId={worker.saveKey} contractorName={worker.name || "مقاول"} />
                )}
              </HiddenFromOwner>
              <div className="flex gap-2.5">
                <HiddenFromOwner owned={signIn === "api" && worker.saveKey ? { accountId: worker.saveKey } : null}>
                  {actions.save && saveId && <SaveToggle kind="saved" itemId={saveId} />}
                </HiddenFromOwner>
                <ShareButton
                  title={worker.name || "مقاول"}
                  className="btn btn-quiet flex-1"
                />
              </div>
            </div>

            <p className="mt-5 border-t border-line/60 pt-4 text-center text-xs text-ink-faint">
              {worker.verificationLine}
            </p>
          </div>

          <div className="panel mt-5 bg-accent-soft/60 p-6">
            <h2 className="text-sm font-bold">تبي تقارن قبل ما تقرر؟</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              انشر مشروعك ويصلك عروض أسعار من عدة مقاولين في مدينتك.
            </p>
            <Link
              href={`/request-quote?service=${encodeURIComponent(trade ?? "")}&city=${encodeURIComponent(worker.city ?? "")}`}
              className="btn btn-primary mt-5 w-full"
            >
              اطلب عروض أسعار
            </Link>
          </div>
          {actions.report && (signIn === "api"
            ? worker.saveKey && (
              // The profile by its account, as the app's API build files it: the account is the content too, and
              // the about text what the moderator reads (W-10a).
              <HiddenFromOwner owned={{ accountId: worker.saveKey }}>
                <ReportOrBlock
                  subject={{ account: worker.saveKey }}
                  kind="profile"
                  contentId={worker.saveKey}
                  contentSummary={worker.aboutMe}
                />
              </HiddenFromOwner>
            )
            : worker.writeKey && (
              <ModerationMenu
                reportedPhone={worker.writeKey.phone}
                kind="profile"
                contentId={worker.writeKey.phone}
                contentSummary={worker.name || ""}
              />
            ))}

        </aside>
      </Container>

      {similar.length > 0 && (
        <SiteSection
          tone="ground"
          eyebrow="بدائل قريبة"
          title="مقاولون مشابهون"
          subtitle={
            trade
              ? `مقاولون آخرون في ${trade}${worker.city ? ` — ${worker.city}` : ""}.`
              : undefined
          }
          href="/contractors"
        >
          <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {similar.map((w, i) => (
              <ContractorCard key={w.href} worker={w} index={i} />
            ))}
          </ul>
        </SiteSection>
      )}
    </main>
  );
}

/** One block of the profile body. A heading and a rule rather than a card:
 *  four stacked white cards on a white page is the phone's arrangement, and it
 *  gave every section the same weight as every other. */
function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="in-view">
      <h2 className="text-h3 font-bold">{title}</h2>
      <div className="mt-4 border-t border-line/60 pt-5">{children}</div>
    </section>
  );
}

/** The call and WhatsApp links: the numbers themselves (WhatsApp may be a separate, proved number). The primary action on a profile — a
 *  `tel:` link works for a visitor who has never installed the app. A signed-out visitor's tap asks them to sign in, as the app's
 *  does (`SignInToContact`; owner, 9 Nov 2026). WhatsApp opens with the app's words already typed (each_worker_page.dart,
 *  `profileWhatsAppUri`). */
function CallLinks({ phone, whatsapp, back }: { phone: string; whatsapp: string; back: string }) {
  return (
    <SignInToContact back={back} className="space-y-2.5">
      <a href={`tel:${phone}`} className="btn btn-primary w-full">
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6.3 3.5h3l1.5 4-2 1.4a12.5 12.5 0 0 0 6.3 6.3l1.4-2 4 1.5v3a2 2 0 0 1-2.2 2A17.5 17.5 0 0 1 4.3 5.7a2 2 0 0 1 2-2.2z" />
        </svg>
        اتصال
      </a>
      <a
        href={`https://wa.me/${(whatsapp || phone).replace(/\D/g, "")}?text=${encodeURIComponent(WHATSAPP_HELLO)}`}
        target="_blank"
        rel="noopener noreferrer"
        className="btn btn-outline w-full"
      >
        واتساب
      </a>
    </SignInToContact>
  );
}

/** The words WhatsApp opens with, the app's (each_worker_page.dart, `profileWhatsAppUri`). */
const WHATSAPP_HELLO = "مرحبا، أتواصل معك عبر منصة مقاولون";
