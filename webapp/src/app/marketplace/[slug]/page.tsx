// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { cache } from "react";

import { currentPhone } from "@/lib/auth/server";
import { loadListingPage } from "@/lib/data/listingPage";
import { CONDITION_LABEL, DEAL_STATUS_LABEL, deliveryLabel } from "@/lib/models/listing";
import { cardMetaLine, cardOfferLabel, cardPriceLabel, cardTypeLabel } from "@/lib/models/listingCard";
import { HIDDEN_NOTICE, ownerPillOf, type ListingDetailView, type OwnerPillTone } from "@/lib/models/listingDetail";
import { PublisherLine } from "@/components/ratings/PublisherLine";
import { adPublisherHref } from "@/lib/models/publicProfile";
import {
  type SpecField,
  fieldsFor,
  groupInfo,
  typeSpec,
} from "@/lib/generated/listingSchema";
import { decodeSegment, jsonLdScript, safeImageUrl } from "@/lib/safe";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { Container } from "@/components/layout/Container";
import { ModerationMenu } from "@/components/ModerationMenu";
import { ReportOrBlock } from "@/components/ReportOrBlock";
import { ModeratorRead, ModeratorTakedown } from "@/components/ModeratorTakedown";
import { StartChatApi } from "@/components/chat/StartChatApi";
import { HiddenFromOwner } from "@/components/HiddenFromOwner";
import { signInFrom } from "@/lib/auth/signInMode";
import { BumpAdvertViews } from "@/components/BumpAdvertViews";
import { SaveToggle } from "@/components/SaveToggle";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { ListingGallery } from "@/components/marketplace/ListingGallery";
import { ListingShare } from "@/components/marketplace/ListingShare";
import { OwnAdvertBanner } from "@/components/marketplace/OwnAdvertBanner";
import { DealOrOwnerChip } from "@/components/marketplace/DealOrOwnerChip";
import { advertAgeLine } from "@/lib/models/advertAge";
import { arabicRelativeTime } from "@/lib/models/time";

/**
 * One listing, in full.
 *
 * The page the rebuild exists for. Its predecessor showed a name, a price, a
 * city and a description that was the literal string «comment» on 623 of 624
 * listings — because the app's publish sheet hardcoded it. Everything a buyer
 * needs to decide had nowhere to be stored, let alone shown.
 *
 * It reads a `ListingDetailView` and nothing else (6b): both databases map into that
 * shape, and `listingPage.ts` decides which one answers and who may see a hidden listing.
 */
export const revalidate = 900;

type Params = { params: Promise<{ slug: string }> };

/** The seller's own pill in the app's inks (ListingStatusPill: the ink at .1 behind the ink), in the site's tokens. */
const OWNER_PILL_CLASS: Record<OwnerPillTone, string> = {
  accent: "bg-accent/10 text-accent",
  amber: "bg-amber-500/12 text-amber-700",
  red: "bg-red-50 text-red-700",
  muted: "bg-tint text-ink-muted",
};

const load = cache(async (slug: string) => loadListingPage(slug, currentPhone));

/**
 * Catalogue answers the facts block above has already shown.
 *
 * These three are asked once, in `specs`, and then LIFTED onto the document so
 * the board can filter on them — `condition` and `deliveryScope` drive two of
 * its filters, and `vatIncluded` is a fact read off the price. Replaying them
 * below as well printed «الحالة: جديد» twice on the same page. The Dart half
 * is `_liftedToFacts` in `mobile-app/lib/ui/pages/listing_page.dart`.
 */
const LIFTED_TO_FACTS = new Set(["condition", "deliveryScope", "vatIncluded"]);

/**
 * Every answer this listing actually gave, in the order the form asked.
 *
 * Iterates `fieldsFor()`, NOT `Object.keys(specs)`. Four consequences, each
 * deliberate and each copied from the property detail page:
 *
 *  * display order is the catalogue's, so two listings of the same type read
 *    the same way down the page;
 *  * a key left behind by an older build is dropped silently rather than
 *    rendered as a bare Latin identifier nobody can read;
 *  * a `false` boolean renders NOTHING — «لا» rows are noise the absence
 *    already carries, and a form with thirty booleans would otherwise produce
 *    a wall of them;
 *  * a number is shown with its unit, which is the difference between «180»
 *    and «180 م²».
 */
function answeredSpecs(l: ListingDetailView): { field: SpecField; value: string }[] {
  const spec = typeSpec(l.category);
  if (!spec) return [];
  const rows: { field: SpecField; value: string }[] = [];
  for (const field of fieldsFor(spec, l.offerType ?? "")) {
    if (LIFTED_TO_FACTS.has(field.key)) continue;
    const raw = l.specs[field.key];
    if (raw === null || raw === undefined) continue;
    if (typeof raw === "boolean") {
      if (raw) rows.push({ field, value: "نعم" });
      continue;
    }
    if (Array.isArray(raw)) {
      const joined = raw.filter((v) => typeof v === "string").join("، ");
      if (joined) rows.push({ field, value: joined });
      continue;
    }
    if (typeof raw === "number" && Number.isFinite(raw)) {
      rows.push({ field, value: `${raw}${field.unit ? ` ${field.unit}` : ""}` });
      continue;
    }
    const text = String(raw).trim();
    if (text) rows.push({ field, value: text });
  }
  return rows;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const slug = decodeSegment((await params).slug);
  const found = await load(slug);
  // Metadata runs BEFORE the page component, so it cannot rely on the
  // `notFound()` below it. A listing awaiting review, refused, paused or
  // expired must not put its title in a <title> or an og: tag — even for the
  // seller or moderator the page body is shown to, since a tab title is what a
  // shared or cached page carries — and neither may a redirect.
  if (found.kind !== "page" || found.view.hidden !== null) {
    return { title: "غير موجود", robots: { index: false, follow: false } };
  }
  const l = found.view;
  return {
    title: `${l.title} — ${cardTypeLabel(l)}${l.city ? ` في ${l.city}` : ""}`,
    description:
      l.description.slice(0, 160) ||
      `${cardTypeLabel(l)} ${cardOfferLabel(l)}${l.city ? ` في ${l.city}` : ""} — ${cardPriceLabel(l)}.`,
    alternates: { canonical: l.canonicalPath },
    openGraph: l.images[0]
      ? { images: [{ url: safeImageUrl(l.images[0]) }] }
      : undefined,
  };
}

export default async function ListingPage({ params }: Params) {
  const slug = decodeSegment((await params).slug);

  // An address that is not the listing's own — the old `{phone}__{date}` links,
  // an old id — is a permanent redirect, so the link equity consolidates onto
  // one URL; the listing's own id only for now, since it is the seller's page
  // once the listing leaves the board (PILL-SIBLINGS). The proxy answers most of
  // them first, a real 308 or 307; this is the page's fallback.
  const found = await load(slug);
  if (found.kind === "redirect") {
    if (found.permanent) permanentRedirect(found.to);
    redirect(found.to);
  }
  if (found.kind === "missing") notFound();
  const l = found.view;

  // A listing that is not live is hidden from the public but shown to its seller
  // (every card in «إعلاناتي» links here) and to a moderator (every row of the
  // review queue does), so the rejection note is readable and the decision can be
  // made from this page. `loadListingPage` decides who that is, from the session
  // and never from the URL; a hidden listing reaches here only for them, with
  // `hidden` saying why.

  const specs = answeredSpecs(l);
  const spec = typeSpec(l.category);
  const family = groupInfo(spec?.group ?? "")?.family;
  // NO CALL AND NO WHATSAPP, on either build: the owner, 10 Nov 2026, «so that the contact should be through the app
  // only». The app's listing page has «مراسلة» alone, and so has this page, as ads/[id] does: the view carries no number
  // at all (listingDetail.ts), the advertised one or the login (`mokawlon-e6`).

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: l.title,
    description: l.description || undefined,
    image: l.images[0] ? safeImageUrl(l.images[0]) : undefined,
    brand: l.brand ? { "@type": "Brand", name: l.brand } : undefined,
    ...(l.price !== null
      ? {
          offers: {
            "@type": "Offer",
            price: Math.trunc(l.price),
            priceCurrency: "SAR",
            availability:
              l.dealStatus === "sold"
                ? "https://schema.org/SoldOut"
                : "https://schema.org/InStock",
          },
        }
      : {}),
  };

  const offer = cardOfferLabel(l);
  const price = cardPriceLabel(l);
  // «السعر عند الطلب» is not a price: dimmed, as the app's `_priceRow` and the card draw it.
  const onRequest = l.price === null && !(l.priceText ?? "").trim();
  const meta = cardMetaLine(l);
  // The headline's second chip (the app's `_headline`): to the seller their own pill, to everyone else the deal's word.
  // On the new backend a page of a listing the board does not show reaches its seller alone (`ownListingPage`), so its
  // pill is drawn here; on one the board shows, the browser asks whose it is (DealOrOwnerChip, the read «إعلانك» asks).
  const api = signInFrom(process.env) === "api";
  const ownersView = api && l.hidden !== null;
  const dealChip = l.dealStatus === "reserved" || l.dealStatus === "sold" ? (
    <span data-deal-chip className="rounded-full bg-amber-500/12 px-3 py-1 text-xs font-bold text-amber-700">
      {DEAL_STATUS_LABEL[l.dealStatus]}
    </span>
  ) : null;
  const pill = ownerPillOf(l.hidden?.status ?? null);
  const ownerPill = (
    <span data-owner-pill className={`rise-in rounded-full px-3 py-1 text-xs font-bold ${OWNER_PILL_CLASS[pill.tone]}`}>
      {pill.label}
    </span>
  );
  const asked = api && l.hidden === null && l.advertKey
    ? <DealOrOwnerChip owned={{ listingId: l.advertKey }} deal={dealChip} owner={ownerPill} />
    : null;
  const pending = l.hidden?.status === "pending";
  const age = advertAgeLine({
    approved: !pending && l.hidden?.status !== "rejected",
    pending,
    ago: l.postedAt ? arabicRelativeTime(l.postedAt) : null,
    fallback: "عرض في السوق",
  });

  // The app's facts, in its order (`_factsGrid`): each only when the seller answered it.
  const facts = [
    l.quantity !== null && <Fact key="quantity" label="الكمية" value={`${l.quantity} ${l.unit ?? ""}`.trim()} />,
    l.minOrder !== null && <Fact key="minOrder" label="أقل كمية للطلب" value={`${l.minOrder} ${l.unit ?? ""}`.trim()} />,
    l.condition !== null && <Fact key="condition" label="الحالة" value={CONDITION_LABEL[l.condition]} />,
    l.brand && <Fact key="brand" label="الماركة" value={l.brand} />,
    l.model && <Fact key="model" label="الموديل" value={l.model} />,
    (l.district || l.city) && <Fact key="place" label="الموقع" value={[l.district, l.city].filter(Boolean).join("، ")} />,
    l.deliveryScope !== null && <Fact key="delivery" label="التوصيل" value={deliveryLabel(l.deliveryScope)} />,
  ].filter(Boolean);

  return (
    <main>
      {/* Reads again when the visitor comes back to the tab, as the app's page does (ReadsAgainWhenShown). */}
      <ReadsAgainWhenShown />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }}
      />

      {/* Why this page is reachable at all when the listing is not public.
          Without it the seller sees their own advert rendered normally and has
          no way to tell it is invisible to everybody else — and the rejection
          note, which is the only thing that says what to fix, was unreadable
          from anywhere on the site. */}
      {l.hidden !== null && (
        <Container width="wide" className="pt-7">
          <div className="rise-in rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">{HIDDEN_NOTICE[l.hidden.status]}</p>
            {l.hidden.reviewNote && <p className="mt-1">{l.hidden.reviewNote}</p>}
            {/* Who reaches it: on the new backend's sign-in its seller alone (`ownListingPage`; a moderator's view waits
                for the review screens' API move), on Firebase's its seller or a moderator. */}
            <p className="mt-1 text-amber-800">
              {signInFrom(process.env) === "api" ? "تراه لأنك صاحب الإعلان." : "تراه لأنك صاحب الإعلان أو أحد المشرفين."}
            </p>
          </div>
        </Container>
      )}

      <Container width="wide" className="pb-[var(--section-y)] pt-7">
        <Breadcrumbs
          items={[
            { label: "الرئيسية", href: "/" },
            { label: "سوق المواد والمعدات", href: "/marketplace" },
            ...(l.city
              ? [{ label: l.city, href: `/marketplace?city=${encodeURIComponent(l.city)}` }]
              : []),
            { label: cardTypeLabel(l) },
          ]}
        />

        {/* «إعلانك», to its publisher only (the app's OwnContentBanner.advert), by the same read «مراسلة» is hidden by. */}
        {signInFrom(process.env) === "api" && l.advertKey && (
          <OwnAdvertBanner owned={{ listingId: l.advertKey }} className="mt-6" />
        )}

        <div className="mt-7 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          {/* The side card first: below lg the title, the price and «مراسلة» come before every photo, as the app keeps its
              «مراسلة» in view below every scroll; at lg it takes the second column of the first row and stays in view. */}
          <div className="rise-in min-w-0 rounded-[var(--radius-hero)] border border-card-edge bg-card p-6 shadow-[var(--shadow-inset-light),var(--shadow-raised)] [--i:1] sm:p-7 lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:col-start-2 lg:row-start-1 lg:self-start">
            {/* The app's headline: the offer, then the seller's own pill to the seller, and to everyone else where the deal
                stands when it is not open. */}
            {(offer || dealChip || ownersView || asked) && (
              <div className="flex flex-wrap items-center gap-2">
                {offer && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-deep px-3 py-1 text-xs font-bold text-white shadow-soft">
                    <span aria-hidden="true" className="size-1.5 rounded-full bg-tint" />
                    {offer}
                  </span>
                )}
                {ownersView ? ownerPill : (asked ?? dealChip)}
              </div>
            )}

            <h1 className="mt-4 text-balance text-h2 font-extrabold">{l.title}</h1>

            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line/60 pb-5">
              <span className={onRequest ? "text-xl font-bold text-ink-muted" : "text-gradient text-3xl font-extrabold"}>
                {price}
              </span>
              {l.priceNegotiable && (
                <span className="rounded-full border border-accent/15 bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">
                  قابل للتفاوض
                </span>
              )}
            </div>

            {meta && <p className="mt-4 text-ink-muted">{meta}</p>}

            {/* Neither to the listing's own seller (PRE-2): on the new backend the visitor's browser asks whether it is
                theirs, by its id. «مراسلة» is a buyer's main action, so it does NOT wait for the answer as the heart does (the app lane,
                23 Nov 2026): drawn at once, hidden when the server says it is theirs. */}
            {signInFrom(process.env) === "api" && l.advertKey && <BumpAdvertViews kind="listing" id={l.advertKey} />}
            {/* «مراسلة» by the advert on the new backend (W-14c): the server finds the seller by this listing's id, and the
                conversation is about its title, as the app's API build opens it — with no number, the advert's one door. */}
            {signInFrom(process.env) === "api" && l.advertKey && (
              <HiddenFromOwner owned={{ listingId: l.advertKey }}>
                <StartChatApi
                  to={{ listingId: l.advertKey }}
                  projectSummary={l.title}
                  back={l.canonicalPath}
                  className="btn btn-primary mt-6 w-full"
                >
                  مراسلة
                </StartChatApi>
              </HiddenFromOwner>
            )}

            {/* The app's bar: the heart and «مشاركة». The heart (SITE-SAVE-LISTING) to everyone but the seller, by the API's id
                (L2/L3, kind listing): a guest sees it too, drawn as not saved, and a tap says «سجل الدخول لاستخدام حسابك» and saves
                nothing (the owner, 24 Nov 2026; the app's `signedInOrToast`). None on one's own listing (the app's `!ownHeld &&
                !_own`; the owner, 23 Nov 2026, pathwalk item 19: «nothing an owner cannot use on his own item»), drawn once the
                owner-only read has said it is not the visitor's, or has been silent for 3 s. Its room is in the server's HTML
                (`SaveDoorRoom`), so «مشاركة» keeps its width when the heart arrives. */}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {signInFrom(process.env) === "api" && l.advertKey && (
                <HiddenFromOwner owned={{ listingId: l.advertKey }} waits readsEarly>
                  <SaveToggle kind="savedGoods" itemId={l.advertKey} />
                </HiddenFromOwner>
              )}
              <ListingShare
                facts={{ title: l.title, city: l.city, district: l.district, priceLabel: price }}
                path={l.canonicalPath}
                className="flex-1"
              />
            </div>

            {/* The seller, with their photo (the shop's mark for none) and their stars under the name (the owner, 14 Nov 2026),
                the row a way to their public profile through this listing while it is live (listing_page.dart's _sellerLine). */}
            {l.advertiserName !== null && (
              <div className="mt-6 rounded-2xl border border-card-edge bg-ground p-4 text-sm text-ink-faint">
                <PublisherLine
                  href={adPublisherHref("listing", l.advertKey, l.hidden === null)}
                  imageUrl={l.advertiserImageUrl}
                  size={28}
                  mark="shop"
                  stars={l.advertiserRatings}
                >
                  المعلن: {l.advertiserName}
                </PublisherLine>
              </div>
            )}

            {/* The app's footer line (`_footerLine`): how old the advert is at the start, how many opened it at the end. */}
            <p className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-ink-faint">
              <span data-advert-age className="inline-flex items-center gap-1.5">
                <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
                {age}
              </span>
              {l.views > 0 && (
                <span data-advert-views className="inline-flex items-center gap-1.5 tabular-nums">
                  <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                  {l.views} مشاهدة
                </span>
              )}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              {/* Firestore pages only, until the write flip: see `listingDetail.ts`. */}
              {l.report !== null && (
                <ModerationMenu
                  kind="good"
                  reportedPhone={l.report.reportedPhone}
                  contentId={l.report.contentId}
                  contentSummary={l.title}
                />
              )}
              {/* The new backend's «إبلاغ» and «حظر» by the content's id (O1b, M2b): the page names nobody, the server finds whom.
                  It waits with the heart (the app's `!ownHeld && !_own` on the report menu). */}
              {signInFrom(process.env) === "api" && l.advertKey && (
                <HiddenFromOwner owned={{ listingId: l.advertKey }} waits>
                  <ReportOrBlock subject={{ content: { kind: "listing", id: l.advertKey } }} />
                </HiddenFromOwner>
              )}
              {/* G3: a listed moderator's «إخفاء المحتوى» — the review's rejection, the record kept (owner, 6 Nov). Never on his own
                  listing, where it would hide his own item from himself (the owner, 23 Nov 2026, item 19): drawn once the
                  owner-only read has said it is not his, or has been silent for 3 s. */}
              {signInFrom(process.env) === "api" && l.advertKey && (
                <ModeratorRead>
                  <HiddenFromOwner owned={{ listingId: l.advertKey }} waits>
                    <ModeratorTakedown kind="listing" id={l.advertKey} />
                  </HiddenFromOwner>
                </ModeratorRead>
              )}
            </div>
          </div>

          {/* The listing, in the app's order: its photos, the facts a buyer checks first, every other answer, the words. */}
          <div className="min-w-0 space-y-9 lg:col-start-1 lg:row-start-1">
            {l.images.length > 0 ? (
              <ListingGallery photos={l.images.map((src) => safeImageUrl(src))} alt={l.title} />
            ) : (
              <div
                aria-hidden="true"
                className="mesh grain relative grid aspect-[16/9] w-full place-items-center overflow-hidden rounded-[var(--radius-hero)] border border-card-edge text-accent/45 shadow-soft"
              >
                <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" className="animate-float-y">
                  <path d="M21 8l-9-5-9 5v8l9 5 9-5V8z" />
                  <path d="M3 8l9 5 9-5M12 13v8" />
                </svg>
              </div>
            )}

            {/* The four a buyer checks before anything else, and none of which
                the old shape could store. */}
            {facts.length > 0 && (
              <dl className="stagger-in grid grid-cols-2 gap-3 sm:grid-cols-3">{facts}</dl>
            )}

            {specs.length > 0 && (
              <DetailSection
                title={family === "equipment" ? "بيانات المعدة" : "المواصفات"}
              >
                <dl className="grid grid-cols-1 gap-x-8 gap-y-0 sm:grid-cols-2">
                  {specs.map(({ field, value }) => (
                    <div
                      key={field.key}
                      className="flex justify-between gap-4 border-b border-line/40 py-2.5"
                    >
                      <dt className="text-ink-faint">{field.label}</dt>
                      <dd className="text-end font-medium text-ink">{value}</dd>
                    </div>
                  ))}
                </dl>
              </DetailSection>
            )}

            {l.description && (
              <DetailSection title="الوصف">
                <p className="whitespace-pre-line text-lede leading-relaxed text-ink-muted">
                  {l.description}
                </p>
              </DetailSection>
            )}

            <p className="in-view flex items-start gap-2 rounded-2xl bg-tint/50 p-4 text-sm leading-relaxed text-ink-muted">
              <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-1 shrink-0 text-accent">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 11v5M12 8h.01" />
              </svg>
              <span>
                المنصة وسيط عرض فقط ولا تكون طرفاً في التعاقد بين البائع والمشتري.
                تحقق من المواصفات والكمية قبل الشراء، واطلب فاتورة عند الاستلام.
              </span>
            </p>
          </div>
        </div>
      </Container>
    </main>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-card-edge bg-card px-4 py-3 shadow-[var(--shadow-inset-light),var(--shadow-soft)]">
      <dt className="text-xs text-ink-faint">{label}</dt>
      <dd className="mt-1 font-bold text-ink">{value}</dd>
    </div>
  );
}

function DetailSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="in-view rounded-[var(--radius-panel)] border border-card-edge bg-card p-6 shadow-[var(--shadow-inset-light),var(--shadow-soft)] sm:p-7">
      <h2 className="text-h3 font-bold">{title}</h2>
      <div className="mt-4 border-t border-line/60 pt-5">{children}</div>
    </section>
  );
}
