// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import Image from "next/image";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { cache } from "react";

import { currentPhone } from "@/lib/auth/server";
import { loadListingPage } from "@/lib/data/listingPage";
import { CONDITION_LABEL, deliveryLabel } from "@/lib/models/listing";
import { cardMetaLine, cardOfferLabel, cardPriceLabel, cardTypeLabel } from "@/lib/models/listingCard";
import { HIDDEN_NOTICE, type ListingDetailView } from "@/lib/models/listingDetail";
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
import { ModeratorTakedown } from "@/components/ModeratorTakedown";
import { StartChatApi } from "@/components/chat/StartChatApi";
import { HiddenFromOwner } from "@/components/HiddenFromOwner";
import { signInFrom } from "@/lib/auth/signInMode";
import { BumpAdvertViews } from "@/components/BumpAdvertViews";
import { SaveToggle } from "@/components/SaveToggle";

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
  // NO FALLBACK TO THE OWNER'S LOGIN NUMBER. This was
  // `(l.contactPhone || l.ownerPhone)`, so whenever a seller left the advert's
  // contact blank the page published the number they LOG IN with — a credential
  // chosen for authentication, not for publication, and a different number from
  // the one they chose to advertise.
  //
  // `backend/core/src/listing-detail.ts:228` refuses exactly this in capitals:
  // "A null contact means no call button, not the login." The API had the same
  // trap and it was closed there; the fallback survived here, where
  // `diff_boards` cannot see it — that gate compares which rows a LIST serves
  // and in what order, and this is a detail-page column.
  //
  // It also only fired on the SUBSET of adverts with a blank contact, so a spot
  // check landing on populated rows saw nothing. (`mokawlon-e6`, who found it on
  // both sides.)
  const contact = l.contactDigits;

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

  return (
    <main>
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
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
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

      <Container width="wide" className="pt-7">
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

        <div className="mt-6 grid gap-8 lg:grid-cols-[1.15fr_1fr]">
          {/* The gallery. One image is the floor, ten the ceiling — the old
              shape stored a single URL in a string field. */}
          <div>
            {l.images.length > 0 ? (
              <div className="grid gap-3">
                <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border border-line/60">
                  <Image
                    src={safeImageUrl(l.images[0])}
                    alt={l.title}
                    fill
                    sizes="(min-width: 1024px) 55vw, 100vw"
                    className="object-cover"
                    priority
                  />
                </div>
                {l.images.length > 1 && (
                  <ul className="grid grid-cols-4 gap-3">
                    {l.images.slice(1, 9).map((src, i) => (
                      <li
                        key={i}
                        className="relative aspect-square overflow-hidden rounded-xl border border-line/60"
                      >
                        <Image
                          src={safeImageUrl(src)}
                          alt=""
                          fill
                          sizes="20vw"
                          className="object-cover"
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <div className="flex aspect-[4/3] items-center justify-center rounded-2xl border border-dashed border-line text-ink-faint">
                بدون صور
              </div>
            )}
          </div>

          {/* The decision column. */}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-accent/10 px-3 py-1 text-sm font-semibold text-accent">
                {cardOfferLabel(l)}
              </span>
              <span className="rounded-full border border-line px-3 py-1 text-sm text-ink-muted">
                {cardTypeLabel(l)}
              </span>
              {l.dealStatus === "sold" && (
                <span className="rounded-full bg-ink/10 px-3 py-1 text-sm text-ink-muted">
                  تم البيع
                </span>
              )}
            </div>

            <h1 className="mt-4 text-h2 font-bold text-ink">{l.title}</h1>

            <p className="mt-3 text-h3 font-bold text-accent">{cardPriceLabel(l)}</p>
            {l.priceNegotiable && (
              <p className="mt-1 text-sm text-ink-faint">قابل للتفاوض</p>
            )}

            {cardMetaLine(l) && (
              <p className="mt-4 text-ink-muted">{cardMetaLine(l)}</p>
            )}

            {/* The four a buyer checks before anything else, and none of which
                the old shape could store. */}
            <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line/60 pt-5 text-sm">
              {l.quantity !== null && (
                <Fact label="الكمية" value={`${l.quantity} ${l.unit ?? ""}`.trim()} />
              )}
              {l.minOrder !== null && (
                <Fact label="أقل كمية للطلب" value={`${l.minOrder} ${l.unit ?? ""}`.trim()} />
              )}
              {l.condition !== null && (
                <Fact label="الحالة" value={CONDITION_LABEL[l.condition]} />
              )}
              {l.brand && <Fact label="الماركة" value={l.brand} />}
              {l.model && <Fact label="الموديل" value={l.model} />}
              {l.city && (
                <Fact
                  label="الموقع"
                  value={[l.district, l.city].filter(Boolean).join("، ")}
                />
              )}
              {l.deliveryScope !== null && (
                <Fact label="التوصيل" value={deliveryLabel(l.deliveryScope)} />
              )}
            </dl>

            <div className="mt-6 flex flex-wrap gap-3">
              {/* None of the three to the listing's own seller (PRE-2): on the new backend the visitor's browser asks
                  whether it is theirs, by its id. */}
              {signInFrom(process.env) === "api" && l.advertKey && <BumpAdvertViews kind="listing" id={l.advertKey} />}
              <HiddenFromOwner owned={signInFrom(process.env) === "api" && l.advertKey ? { listingId: l.advertKey } : null}>
                {/* «مراسلة» by the advert on the new backend (W-14c): the server finds the seller by this listing's id,
                    and the conversation is about its title, as the app's API build opens it — with no number, the
                    advert's one door. */}
                {signInFrom(process.env) === "api" && l.advertKey && (
                  <StartChatApi
                    to={{ listingId: l.advertKey }}
                    projectSummary={l.title}
                    back={l.canonicalPath}
                    className={contact ? "btn btn-outline" : "btn btn-primary"}
                  >
                    مراسلة
                  </StartChatApi>
                )}
                {/* No number, no buttons — rather than a `tel:` to nothing. */}
                {contact && (
                  <>
                    <a
                      href={`https://wa.me/${contact}`}
                      className="btn btn-primary"
                      rel="nofollow"
                    >
                      تواصل عبر واتساب
                    </a>
                    <a href={`tel:${contact}`} className="btn btn-outline">
                      اتصال
                    </a>
                  </>
                )}
              </HiddenFromOwner>
              {/* Firestore pages only, until the write flip: see `listingDetail.ts`. */}
              {l.report !== null && (
                <ModerationMenu
                  kind="good"
                  reportedPhone={l.report.reportedPhone}
                  contentId={l.report.contentId}
                  contentSummary={l.title}
                />
              )}
              {/* The heart (SITE-SAVE-LISTING): the app's listing page has SaveListingButton, to everyone signed in, the
                  seller too, as the property page's; by the API's id (L2/L3, kind listing). The gate draws nothing to a visitor
                  signed out, as on every page. */}
              {signInFrom(process.env) === "api" && l.advertKey && <SaveToggle kind="savedGoods" itemId={l.advertKey} />}
              {/* The new backend's «إبلاغ» and «حظر» by the content's id (O1b, M2b): the page names nobody, the server finds whom. */}
              {signInFrom(process.env) === "api" && l.advertKey && (
                <HiddenFromOwner owned={{ listingId: l.advertKey }}>
                  <ReportOrBlock subject={{ content: { kind: "listing", id: l.advertKey } }} />
                </HiddenFromOwner>
              )}
              {/* G3: a listed moderator's «إخفاء المحتوى» — the review's rejection, the record kept (owner, 6 Nov). */}
              {signInFrom(process.env) === "api" && l.advertKey && <ModeratorTakedown kind="listing" id={l.advertKey} />}
            </div>

            {/* The seller, with their photo (the shop's mark for none) and their stars under the name (the owner, 14 Nov 2026),
                the row a way to their public profile through this listing while it is live (listing_page.dart's _sellerLine). */}
            {l.advertiserName !== null && (
              <div className="mt-4 text-sm text-ink-faint">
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
            {l.views > 0 && <p className="mt-2 text-xs text-ink-faint tabular-nums">{l.views} مشاهدة</p>}
          </div>
        </div>

        {/* Everything else the seller answered. */}
        <div className="mt-12 grid gap-10 lg:grid-cols-2">
          {l.description && (
            <DetailSection title="الوصف">
              <p className="whitespace-pre-line leading-8 text-ink-muted">
                {l.description}
              </p>
            </DetailSection>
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
        </div>

        <p className="mt-10 border-t border-line/60 pt-5 text-sm text-ink-faint">
          المنصة وسيط عرض فقط ولا تكون طرفاً في التعاقد بين البائع والمشتري.
          تحقق من المواصفات والكمية قبل الشراء، واطلب فاتورة عند الاستلام.
        </p>
        <div className="pb-16" />
      </Container>
    </main>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-ink-faint">{label}</dt>
      <dd className="mt-0.5 font-medium text-ink">{value}</dd>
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
    <section className="in-view">
      <h2 className="text-h3 font-bold">{title}</h2>
      <div className="mt-4 border-t border-line/60 pt-5">{children}</div>
    </section>
  );
}
