// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import Image from "next/image";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";

import { currentPhone } from "@/lib/auth/server";
import { isModerator } from "@/lib/auth/moderators";
import { getListing, getListingByLegacySlug } from "@/lib/data/listings";
import {
  type Listing,
  CONDITION_LABEL,
  deliveryLabel,
  isLive,
  metaLine,
  offerLabel,
  priceLabel,
  typeLabel,
} from "@/lib/models/listing";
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

/**
 * One listing, in full.
 *
 * The page the rebuild exists for. Its predecessor showed a name, a price, a
 * city and a description that was the literal string «comment» on 623 of 624
 * listings — because the app's publish sheet hardcoded it. Everything a buyer
 * needs to decide had nowhere to be stored, let alone shown.
 */
export const revalidate = 900;

type Params = { params: Promise<{ slug: string }> };

const load = cache(async (slug: string) => getListing(slug));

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
function answeredSpecs(l: Listing): { field: SpecField; value: string }[] {
  const spec = typeSpec(l.category);
  if (!spec) return [];
  const rows: { field: SpecField; value: string }[] = [];
  for (const field of fieldsFor(spec, l.offerType)) {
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
  const l = await load(slug);
  // Metadata runs BEFORE the page component, so it cannot rely on the
  // `notFound()` below it. A listing awaiting review, refused, paused or
  // expired must not put its title in a <title> or an og: tag — the page body
  // is already withheld, and leaking the heading through the tab name is the
  // same disclosure by a quieter route.
  if (!l || !isLive(l)) {
    return { title: "غير موجود", robots: { index: false, follow: false } };
  }
  return {
    title: `${l.title} — ${typeLabel(l)}${l.city ? ` في ${l.city}` : ""}`,
    description:
      l.description.slice(0, 160) ||
      `${typeLabel(l)} ${offerLabel(l)}${l.city ? ` في ${l.city}` : ""} — ${priceLabel(l)}.`,
    alternates: { canonical: `/marketplace/${encodeURIComponent(l.id)}` },
    openGraph: l.images[0]
      ? { images: [{ url: safeImageUrl(l.images[0]) }] }
      : undefined,
  };
}

export default async function ListingPage({ params }: Params) {
  const slug = decodeSegment((await params).slug);

  // The old marketplace put the seller's phone and the posting date in the
  // URL, so 624 live links look like `{phone}__{date}`. They resolve through
  // `legacySlug` and 301 to the new id — a permanent redirect, so the link
  // equity consolidates onto one URL instead of splitting between two.
  if (slug.includes("__")) {
    const moved = await getListingByLegacySlug(slug);
    if (moved) permanentRedirect(`/marketplace/${encodeURIComponent(moved.id)}`);
    notFound();
  }

  const l = await load(slug);
  if (!l) notFound();

  // A listing that is not live stays hidden from the public — that part was
  // right, and `generateMetadata` above keeps withholding the title either way.
  // What was wrong is that it was hidden from the two people who need it most.
  //
  // Every card in «إعلاناتي» links here, and so does every row of the
  // moderation queue. So a seller whose listing was refused, paused or is still
  // awaiting review followed their own link to a 404, with no way to read the
  // rejection note, and a moderator opening a pending listing to decide on it
  // got the same 404 — on the page the decision is supposed to be made from.
  //
  // The viewer is resolved from the session, never from the URL, so this widens
  // nothing for anybody else.
  const viewer = await currentPhone();
  const maySeeHidden =
    !!viewer && (viewer === l.ownerPhone || isModerator(viewer));
  if (!isLive(l) && !maySeeHidden) notFound();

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
  const contact = l.contactPhone.replace(/\D/g, "");

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: l.title,
    description: l.description || undefined,
    image: l.images[0] ? safeImageUrl(l.images[0]) : undefined,
    brand: l.brand ? { "@type": "Brand", name: l.brand } : undefined,
    ...(l.price > 0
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
      {!isLive(l) && (
        <Container width="wide" className="pt-7">
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">
              {l.status === "rejected"
                ? "هذا الإعلان مرفوض ولا يظهر للزوار"
                : l.status === "pending"
                  ? "هذا الإعلان قيد المراجعة ولا يظهر للزوار بعد"
                  : "هذا الإعلان موقوف ولا يظهر للزوار"}
            </p>
            {l.reviewNote && <p className="mt-1">{l.reviewNote}</p>}
            <p className="mt-1 text-amber-800">
              تراه لأنك صاحب الإعلان أو أحد المشرفين.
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
            { label: typeLabel(l) },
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
                {offerLabel(l)}
              </span>
              <span className="rounded-full border border-line px-3 py-1 text-sm text-ink-muted">
                {typeLabel(l)}
              </span>
              {l.dealStatus === "sold" && (
                <span className="rounded-full bg-ink/10 px-3 py-1 text-sm text-ink-muted">
                  تم البيع
                </span>
              )}
            </div>

            <h1 className="mt-4 text-h2 font-bold text-ink">{l.title}</h1>

            <p className="mt-3 text-h3 font-bold text-accent">{priceLabel(l)}</p>
            {l.priceNegotiable && (
              <p className="mt-1 text-sm text-ink-faint">قابل للتفاوض</p>
            )}

            {metaLine(l) && (
              <p className="mt-4 text-ink-muted">{metaLine(l)}</p>
            )}

            {/* The four a buyer checks before anything else, and none of which
                the old shape could store. */}
            <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line/60 pt-5 text-sm">
              {l.quantity > 0 && (
                <Fact label="الكمية" value={`${l.quantity} ${l.unit}`.trim()} />
              )}
              {l.minOrder > 0 && (
                <Fact label="أقل كمية للطلب" value={`${l.minOrder} ${l.unit}`.trim()} />
              )}
              {l.condition && (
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
              {l.deliveryAvailable && l.deliveryScope && (
                <Fact label="التوصيل" value={deliveryLabel(l.deliveryScope)} />
              )}
              {l.vatIncluded && <Fact label="الضريبة" value="السعر شامل الضريبة" />}
            </dl>

            <div className="mt-6 flex flex-wrap gap-3">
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
              <ModerationMenu
                kind="good"
                reportedPhone={l.ownerPhone}
                contentId={l.id}
                contentSummary={l.title}
              />
            </div>

            {l.ownerName && (
              <p className="mt-4 text-sm text-ink-faint">
                المعلن: {l.ownerName}
              </p>
            )}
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
