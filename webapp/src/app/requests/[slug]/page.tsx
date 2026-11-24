// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { cache } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { notFound, permanentRedirect } from "next/navigation";
import { loadRequestPage } from "@/lib/data/requestPage";
import { signInFrom } from "@/lib/auth/signInMode";
import { STATUS_LABEL } from "@/lib/models/askedService";
import { arabicRelativeTime } from "@/lib/models/time";
import { metaDescription, pageActions } from "@/lib/models/requestDetail";
import { decodeSegment, safeImageUrl } from "@/lib/safe";
import { BumpRequestViews } from "@/components/BumpRequestViews";
import { Container } from "@/components/layout/Container";
import { CtaBand } from "@/components/layout/CtaBand";
import { OfferForm } from "@/components/OfferForm";
import { ContractorsOnly } from "@/components/ContractorsOnly";
import { SaveToggle } from "@/components/SaveToggle";
import { ownedItemId } from "@/lib/models/saved";
import { ModerationMenu } from "@/components/ModerationMenu";
import { ReportOrBlock } from "@/components/ReportOrBlock";
import { ModeratorRead, ModeratorTakedown } from "@/components/ModeratorTakedown";
import { HiddenFromOwner } from "@/components/HiddenFromOwner";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { ProjectGallery } from "@/components/project/ProjectGallery";
import {
  DescriptionCard, HeroWords, PublisherBlock, ReadinessCard, ReferenceStrip, SpecsCard,
} from "@/components/project/ProjectSections";
import { ContractorBar } from "@/components/project/ContractorBar";
import { heroPhotos, offersMeta, placeLine, publisherHeading } from "@/lib/models/projectPage";
import { projectOwnerHref } from "@/lib/models/publicProfile";

// A page rendered while its project was open keeps that render — the access notes included — for up to
// these fifteen minutes after the project closes, when only its parties read them (the owner, 4 October
// 2026). Accepted, and recorded in YOUR-STEPS: they were public until the close, and the page drops
// them at its next render (rev, OC-3).
export const revalidate = 900;

type Params = { params: Promise<{ slug: string }> };

/**
 * Memoised for the request.
 *
 * `generateMetadata` and the page component both need this, and Next dedupes `fetch` but
 * neither Firestore Admin SDK calls nor Postgres queries — so without `cache()` every
 * render of this route pays for the read twice. React's cache is per-request, so two
 * visitors still get their own read.
 *
 * It reads a `RequestDetailView` and nothing else (7b): both databases map into that shape,
 * and `requestPage.ts` decides which one answers.
 *
 * Both callers pass the segment DECODED, once (`slugOf`). Next hands the page its param still
 * percent-encoded and `generateMetadata` its param decoded, so with the raw param the page
 * looked up '%D8%B3…' and drew «الصفحة غير موجودة» for every Arabic slug on the new backend,
 * under the project's own title from the metadata's lookup, and the two lookups were two reads
 * (the W-2q review's H1). Firebase's addresses are ASCII, and its parser decodes again, which
 * changes nothing: no slug or date carries a `%`.
 */
const load = cache(async (slug: string) => loadRequestPage(slug));
const slugOf = async (params: Params["params"]) => decodeSegment((await params).slug);

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const found = await load(await slugOf(params));
  // A redirect is not a page either: it must not put the destination's title in a tab.
  if (found.kind !== "page") return { title: "طلب غير موجود", robots: { index: false } };
  const request = found.view;

  // A city-less request gets a title and description that simply omit the city, rather than
  // the placeholder the page renders: "طلب — مدينة غير محددة" is a worse search result than
  // the title on its own.
  const city = request.city;
  return {
    title: city ? `${request.title} — ${city}` : request.title,
    // The brief itself, public since 0316 — the owner wants it in search results — and the
    // generic sentence for a project that has none.
    description: metaDescription(request),
    // The view's own path, exactly as `sitemap.ts` builds it. Taken from the raw route
    // param instead, the two spellings of the same URL drift — the sitemap escaped the
    // colons and this did not — and a canonical that does not match the sitemap's URL is a
    // canonical nobody asked for.
    alternates: { canonical: request.canonicalPath },
    // A closed project is a page nobody can act on. It stays reachable, because a link to it
    // should not rot, but it does not belong in an index of live work.
    robots: request.status === "open" ? undefined : { index: false },
  };
}

export default async function RequestPage({ params }: Params) {
  const found = await load(await slugOf(params));
  // An address that is not the request's own — an old `/requests/{date}` URL, a uuid — is a
  // permanent redirect in postgres mode; a request awaiting review or turned down has no
  // public page on either database (`requestPage.ts`).
  if (found.kind === "redirect") permanentRedirect(found.to);
  if (found.kind === "missing") notFound();
  const request = found.view;

  const brief = request.brief;
  const readiness = request.readiness;
  const posted = request.postedAt ? arabicRelativeTime(request.postedAt) : null;
  const open = request.status === "open";
  // Which of the page's Firestore-writing widgets this view can support (7b).
  const signIn = signInFrom(process.env);
  const actions = pageActions(request, signIn);
  // What the offer form files against: the project's id on the new backend (W-2s), Firebase's number and date otherwise.
  const offerAt =
    signIn === "api"
      ? { customerPhone: "", serviceDate: request.quoteKey ?? "" }
      : { customerPhone: request.writeKey?.customerPhone ?? "", serviceDate: request.writeKey?.date ?? "" };
  // Whether the bar holds the form at all: on the new backend whenever the project has an id — a quote filed is said
  // whatever the project's state, as the app's bar says it (`mine` before `apply`); on Firebase only while it takes them.
  const quoteRead = signIn === "api" ? request.quoteKey !== null : actions.offer;
  // What the save toggle saves and the view counter counts: the project's id on the new backend (W-2u, W-2x),
  // Firebase's `customerPhone|date` otherwise.
  const itemId =
    signIn === "api"
      ? request.quoteKey
      : request.writeKey && ownedItemId(request.writeKey.customerPhone, request.writeKey.date);

  // No structured data here on purpose. The nearest schema.org type is
  // `JobPosting`, which means employment — a salary, an employer, a hiring
  // organisation. Marking a request for building work as one would put this
  // site into Google's job listings with fabricated employment terms, which is
  // both a rich-results violation and a lie about what the page is.

  // Design F (the owner, 16 Nov 2026, first-hand: «F», of six rendered designs; the app's FullAskedServicePage to anyone
  // but its customer): the photos at the top with the words written on them, the contractor's bar, the publisher, «وصف
  // المشروع», «مواصفات المشروع», the reference photos. No plan card and no «قيّم العميل» here: the app moved them off the
  // project page (55877fb5; «عرضي على هذا المشروع» holds the contractor's own), and its visit card with them (243870b0).
  const top = heroPhotos(request.sitePhotos, request.inspirationPhotos);

  return (
    <main>
      {/* In a Firebase build every widget below writes Firestore by {customerPhone}/{date},
          which a Postgres page has no key for and must not gain (7b, `requestDetail.ts`); in
          a build for the new backend the view counter, the save and the offer are the API's,
          by the project's id. `pageActions` is where that decision lives. */}
      {actions.countView && itemId && <BumpRequestViews requestKey={itemId} />}
      {/* Shown again — the tab back in view, a back or forward — the page reads again, as the app's page reads its D2 row
          again (`readAgain` → `_loadWhole`): a project closed or hired since shows its state. The page is one cached
          render for everybody, so a return costs that render, not a database read, until it is stale. */}
      <ReadsAgainWhenShown />

      <Container className="pt-5 sm:pt-8">
        <nav aria-label="مسار الصفحة" className="mb-4 flex flex-wrap items-center gap-1.5 text-sm text-ink-muted">
          {/* Each crumb answers a finger as tall as the site's controls (44px), its row as tall as its words. */}
          <Link href="/" className="-my-3 py-3 transition-colors duration-fast hover:text-accent">الرئيسية</Link>
          <span aria-hidden>/</span>
          <Link href="/requests" className="-my-3 py-3 transition-colors duration-fast hover:text-accent">طلبات المشاريع</Link>
          <span aria-hidden>/</span>
          <span className="text-ink">{request.place}</span>
        </nav>
        <ProjectGallery photos={top.photos.map((u) => safeImageUrl(u))} alt={request.face.title}>
          <HeroWords
            // Urgency only while open, as on the card and in the app.
            urgent={request.isUrgent && open}
            status={
              <span className={`rounded-full px-2.5 py-1 ${open ? "bg-white/90 text-accent-strong" : "bg-black/45 text-white"}`}>
                {STATUS_LABEL[request.status]}
              </span>
            }
            reference={top.reference}
            title={request.face.title}
            place={placeLine(request.face.scope, request.place, request.face.district)}
            price={request.face.price}
            onPhoto={top.photos.length > 0}
          />
        </ProjectGallery>
      </Container>

      {/* One block for the bar and everything it stays over: the bar is sticky inside it, under the header, until the
          page's closing band. */}
      <Container className="pb-[var(--section-y)] pt-2">
        {/* The contractor's bar (design F's `_quoteBarView`), in every state: a quote filed says how it stands, with
            «تفاصيل عرضك»; else an open project's budget and «تقديم عرض سعر»; else the lock line. Away from a signed-in
            customer and from the project's own customer once their browser has asked (`ContractorsOnly`), as the app
            draws it for a contractor alone. The form inside reads the quote once and tells the bar what it found. */}
        <ContractorsOnly active requestId={request.quoteKey ?? null}>
          <ContractorBar at={offerAt} open={open} completed={request.status === "completed"} price={request.face.price}>
            {quoteRead && (
              <OfferForm
                customerPhone={offerAt.customerPhone}
                serviceDate={offerAt.serviceDate}
                customerName={request.customerName ?? ""}
                projectSummary={request.details.slice(0, 140)}
                projectLocation={request.city ?? ""}
                slug={request.canonicalPath.split("/").pop() ?? ""}
                takesOffers={actions.offer}
                // What the quote sheet draws of the project (4c4af9409): the customer's budget over «السعر الإجمالي» and the
                // start they asked for over the period. Both are on this page already. Whose draft the sheet keeps is the
                // form's to learn: this page is one cached render for everybody and holds no account.
                budgetMin={request.budgetMin}
                budgetMax={request.budgetMax}
                startWindow={request.face.start}
              />
            )}
          </ContractorBar>
        </ContractorsOnly>

        <div className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 space-y-4">
            {/* The poster's first name on a Postgres page (0318) and their picture (S-C3), the one thing of the customer
                it shows besides; the job itself where there is no name. It opens their public profile through the
                project (A's /people/by-request), as the app's block does on a row the API answered. */}
            <PublisherBlock
              heading={publisherHeading(request.poster, request.trades)}
              picture={request.face.picture}
              offers={offersMeta(request.applicationsCount, open)}
              views={request.views}
              start={request.face.start}
              posted={posted}
              href={signIn === "api" && request.quoteKey ? projectOwnerHref(request.quoteKey) : null}
            />
            {/* The description, to every visitor (0316): the same text on the shared page that
                `revalidate` serves to all of them. Each trade links to the directory. */}
            <DescriptionCard
              details={request.details}
              trades={request.trades}
              tradeHref={(s) => `/contractors?service=${encodeURIComponent(s)}`}
            />
            <SpecsCard brief={brief} />
            <ReferenceStrip photos={request.inspirationPhotos} />

            {/* No rating of the customer here: the app's page draws neither the stars nor the list (a115085a, the owner, 10
                Nov 2026: «remove the ratings from that page it should be in the user details page only») — they are on the
                person's profile, which the block above opens. */}

            {/*
              THE MAPS PIN IS NOT PUBLISHED, and its absence is the decision.

              A REQUEST'S LOCATION IS A PERSON'S, NOT A PRODUCT'S. The page is
              INDEXABLE while the request is open (`robots` in `generateMetadata`
              above, with `revalidate = 900`), and a maps link on it would be a
              crawlable pointer to the home of the person who posted it.
              `backend/core/src/request-detail.ts:7-17` argues it at length and
              gives the opposite answer to the property board on purpose: core's
              `RequestDetail` has no `locationUrl`, `request_board` excludes it,
              and the app's «موقع المشروع» card goes to the hired contractor alone
              (bf93571e), which this page — one cached page for everybody, read as
              nobody — never is. The city and the district stay: enough for a
              contractor to judge whether the job is near them. (`mokawlon-e6`,
              sweeping the webapp's columns against core's.)
            */}
          </div>

          <aside className="space-y-4 lg:sticky lg:top-[calc(var(--header-h)+7rem)] lg:self-start">
            {/* Gone with nothing in it: the readiness and the save both hidden from the publisher leave no empty card behind. The
                save's room is in the server's HTML (`SaveDoorRoom`), so this card is here from the first paint for everybody else,
                a guest too (drawn as not saved: a tap says «سجل الدخول لاستخدام حسابك»), and does not appear on hydration. */}
            {(readiness !== null || (actions.save && itemId)) && (
              <div className="panel rise-in p-5 shadow-lift [&:not(:has(>:not(:empty)))]:hidden">
                {/* The app's readiness card, to everyone but the project's own publisher (the owner, 16 Nov 2026: «remove
                    the ready for deciding»; full_asked_service_page.dart `if (!(_isOwner || _mineOnServer))`): gone on the
                    server's word that it is theirs — the one read the report menu below already asks. */}
                {readiness !== null && (
                  <HiddenFromOwner owned={signIn === "api" && request.quoteKey ? { requestId: request.quoteKey } : null}>
                    <ReadinessCard readiness={readiness} />
                  </HiddenFromOwner>
                )}
                {/* No bookmark on one's own project (you have «مشاريعي»; the app's `!ownHeld && !(_isOwner || _mineOnServer)`;
                    the owner, 23 Nov 2026, pathwalk item 19): drawn once the customer's own read has said it is not the
                    visitor's, or has been silent for 3 s. The box is gone with nothing in it. */}
                {actions.save && itemId && (
                  <div className="mt-3 flex gap-2.5 first:mt-0 empty:hidden">
                    <HiddenFromOwner owned={signIn === "api" && request.quoteKey ? { requestId: request.quoteKey } : null} waits readsEarly>
                      <SaveToggle kind="savedRequests" itemId={itemId} />
                    </HiddenFromOwner>
                  </div>
                )}
              </div>
            )}
            {/*
              The customer's phone number is deliberately not on this page.

              It is on the document, and the app shows it to contractors who have
              signed in — but this page is public and indexed, and publishing a
              private individual's mobile number on it hands every scraper in the
              world a list of people who just announced they are about to spend
              money. Offers go through the app, where the contractor is an
              identified account and the customer can turn the request off.
            */}
            {actions.report && request.writeKey && (
              <ModerationMenu
                reportedPhone={request.writeKey.customerPhone}
                kind="askedService"
                contentId={request.writeKey.date}
                contentSummary={request.details.slice(0, 200)}
              />
            )}
            {/* The new backend's «إبلاغ» and «حظر» by the content's id (O1b, M2b): the page names nobody, the server finds whom.
                It does NOT wait: the app's project page holds back its bookmark and its takedown only, and draws the report menu
                until the server says the project is the visitor's (`!_isOwner && !_mineOnServer`). */}
            {signIn === "api" && request.quoteKey && (
              <HiddenFromOwner owned={{ requestId: request.quoteKey }}>
                <ReportOrBlock subject={{ content: { kind: "request", id: request.quoteKey } }} />
              </HiddenFromOwner>
            )}
            {/* G3: a listed moderator's «إخفاء المحتوى» — the review's rejection, the record kept while the project is open; a hired one is refused by request_review (owner, 6 Nov). Never on his OWN project (the app's `!ownHeld && !(_isOwner || _mineOnServer)`; the owner, 23 Nov 2026, item 19): drawn once the customer's own read has said it is not his, or has been silent for 3 s. */}
            {signIn === "api" && request.quoteKey && request.status === "open" && (
              <ModeratorRead>
                <HiddenFromOwner owned={{ requestId: request.quoteKey }} waits>
                  <ModeratorTakedown kind="request" id={request.quoteKey} />
                </HiddenFromOwner>
              </ModeratorRead>
            )}
          </aside>
        </div>
      </Container>

      <CtaBand
        eyebrow="عندك مشروع مثل هذا؟"
        title="انشر طلبك، وخلّ العروض تجيك"
        body="اشرح مشروعك مرة واحدة، ويصلك عروض أسعار من مقاولين في مدينتك — مجاناً ودون وسيط."
        primary={{ href: "/request-quote", label: "اطلب عروض أسعار" }}
        secondary={{ href: "/requests", label: "تصفح الطلبات" }}
      />
    </main>
  );
}
