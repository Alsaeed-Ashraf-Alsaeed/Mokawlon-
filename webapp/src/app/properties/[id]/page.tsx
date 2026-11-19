// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { cache } from "react";
import Image from "next/image";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { loadPropertyPage } from "@/lib/data/propertyPage";
import { agoLabel } from "@/lib/models/time";
import {
  ADVERTISER_ROLE_LABEL,
  cardOfferLabel,
  formatMetaLine,
  priceLabel,
  priceUnitLabel,
  roomCountsOf,
  typeLabel,
} from "@/lib/models/property";
import {
  adLicenceLive, licenceBadgesOf, pageWidgets, PROPERTY_HIDDEN_NOTICE, type PropertyDetailView,
} from "@/lib/models/propertyDetail";
import { signInFrom } from "@/lib/auth/signInMode";
import { fieldsFor, typeSpec, type SpecField } from "@/lib/generated/propertySchema";
import { decodeSegment, jsonLdScript, safeImageUrl, safeMapsUrl } from "@/lib/safe";
import { staticMapUrl } from "@/lib/maps";
import { ogImages } from "@/lib/og";
import { PropertyCard } from "@/components/PropertyCard";
import { OfficialBadge } from "@/components/badges/OfficialBadge";
import { BumpPropertyViews } from "@/components/BumpPropertyViews";
import { ModerationMenu } from "@/components/ModerationMenu";
import { ReportOrBlock } from "@/components/ReportOrBlock";
import { ModeratorTakedown } from "@/components/ModeratorTakedown";
import { ShareButton } from "@/components/ShareButton";
import { PublisherLine } from "@/components/ratings/PublisherLine";
import { adPublisherHref } from "@/lib/models/publicProfile";
import { SaveToggle } from "@/components/SaveToggle";
import { StartChatApi } from "@/components/chat/StartChatApi";
import { HiddenFromOwner } from "@/components/HiddenFromOwner";
import { AppLink as Link } from "@/components/nav/AppLink";
import { Container } from "@/components/layout/Container";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { Section } from "@/components/layout/Section";

export const revalidate = 900;

type Params = { params: Promise<{ id: string }> };

/** Memoised for the request — metadata and page ask once. The page reads the
 *  VIEW (`lib/models/propertyDetail.ts`) from whichever database public pages read,
 *  and nothing else (5e). */
const load = cache((id: string) => loadPropertyPage(decodeSegment(id)));

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const result = await load((await params).id);
  // Not live, or not this address: never indexed. A redirect's target has its own. The owner's own ad off the board
  // (`hidden`) is the owner's page alone: no title in a <title> or an og: tag, which a shared or cached tab carries.
  if (result.kind !== "page" || result.view.hidden !== null) {
    return { title: "إعلان غير متاح", robots: { index: false } };
  }
  const p = result.view;
  return {
    title: p.title,
    description: p.description.slice(0, 155) || p.title,
    alternates: { canonical: p.canonicalPath },
    openGraph: {
      title: p.title,
      images: ogImages(p.images[0] ? safeImageUrl(p.images[0]) : null),
    },
  };
}

/** The maps link: what the advertiser published, else the pin when there is one. */
function mapsHrefOf(p: PropertyDetailView): string {
  const published = safeMapsUrl(p.locationUrl);
  if (published) return published;
  if (p.lat !== null && p.lng !== null) {
    return `https://www.google.com/maps/search/?api=1&query=${p.lat}%2C${p.lng}`;
  }
  return "";
}

/** The answered questions, in the catalogue's own order. Booleans render
 *  only when true — "لا" rows are noise the absence already carries. */
function answeredSpecs(p: PropertyDetailView): { field: SpecField; value: string }[] {
  const spec = p.propertyType ? typeSpec(p.propertyType) : undefined;
  if (!spec) return [];
  const rows: { field: SpecField; value: string }[] = [];
  for (const field of fieldsFor(spec, p.offerType ?? "")) {
    const raw = p.specs[field.key];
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
      rows.push({
        field,
        value: `${raw}${field.unit ? ` ${field.unit}` : ""}`,
      });
      continue;
    }
    const text = String(raw).trim();
    if (text) rows.push({ field, value: text });
  }
  return rows;
}

export default async function PropertyPage({ params }: Params) {
  const result = await load((await params).id);
  if (result.kind === "missing") notFound();
  // For good from an old address, for now from the ad's own id — its owner's page once it leaves the board.
  if (result.kind === "redirect") {
    if (result.permanent) permanentRedirect(result.to);
    redirect(result.to);
  }
  const { view: p, similar } = result;
  const signIn = signInFrom(process.env);
  const widgets = pageWidgets(p, signIn);
  // What the save toggle saves and the view counter counts: the listing's id on the new backend (W-2v, W-2x),
  // Firebase's document id otherwise.
  const itemId = signIn === "api" ? p.saveKey : p.writeId;

  const posted = agoLabel(p.postedAt);
  const specs = answeredSpecs(p);
  const maps = mapsHrefOf(p);
  const mapImage = staticMapUrl({ lat: p.lat, lng: p.lng });
  // Every licence as a badge, never its number — but the ad licence's own, which every viewer reads while it is live
  // (REGA; the owner, 18 Nov 2026). The numbers and the expiry are the moderators', in their queue.
  const adLicenceShown = p.adLicenseNumber.trim() !== "" && adLicenceLive(p);
  const licenceBadges = licenceBadgesOf(p);
  // advert_age.dart's advertResponsibilityNote: an ad still waiting or refused has not been reviewed into publication.
  const reviewed = p.hidden === null || (p.hidden.status !== "pending" && p.hidden.status !== "rejected");
  const offer = cardOfferLabel(p);
  const meta = formatMetaLine(roomCountsOf({ propertyType: p.propertyType ?? "", specs: p.specs, area: p.area ?? 0 }));
  // The board filtered to this listing's offer and city, for the breadcrumb and the rail.
  const boardHref = `/properties?${new URLSearchParams({
    ...(p.offerGroup ? { offer: p.offerGroup } : {}),
    ...(p.city ? { city: p.city } : {}),
  }).toString()}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "RealEstateListing",
    name: p.title,
    description: p.description || undefined,
    image: p.images[0] ? safeImageUrl(p.images[0]) : undefined,
    ...(p.price !== null
      ? {
          offers: {
            "@type": "Offer",
            price: Math.trunc(p.price),
            priceCurrency: "SAR",
          },
        }
      : {}),
  };

  // NO FALLBACK TO THE OWNER'S LOGIN NUMBER — see the same note on the
  // marketplace detail page. `backend/core/src/property-detail.ts` serves
  // `contactPhone` and carries no owner-login field at all; this page reached
  // for one whenever the advertised contact was blank.
  const contact = p.contactPhone.trim();

  return (
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }}
      />
      {widgets.countView && itemId && <BumpPropertyViews propertyId={itemId} />}

      {/* Why the owner sees an ad the public cannot: only its owner reaches this, on the new backend. */}
      {p.hidden !== null && (
        <Container width="wide" className="pt-7">
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">{PROPERTY_HIDDEN_NOTICE[p.hidden.status]}</p>
            {p.hidden.reviewNote && <p className="mt-1">{p.hidden.reviewNote}</p>}
            <p className="mt-1 text-amber-800">تراه لأنك صاحب الإعلان.</p>
          </div>
        </Container>
      )}

      <Container width="wide" className="pt-7">
        <Breadcrumbs
          items={[
            { label: "الرئيسية", href: "/" },
            { label: "العقارات", href: "/properties" },
            {
              label: [offer, p.city ? `في ${p.city}` : null].filter(Boolean).join(" ") || "العقارات",
              href: boardHref,
            },
            { label: typeLabel(p) },
          ]}
        />

        {/* ---------------------------------------------------------------
            GALLERY

            A property is decided on its pictures, and the page used to show
            them *below* the licence block in a plain two-up grid at 600px
            wide. A mosaic — the first image large, the rest banked beside it —
            is the shape every property portal converged on because it puts the
            best photo at the size it deserves without hiding the others behind
            an interaction.
        --------------------------------------------------------------- */}
        {p.images.length > 0 && (
          <div
            className={`mt-6 grid gap-2.5 overflow-hidden rounded-panel ${
              p.images.length === 1
                ? "grid-cols-1"
                : "sm:grid-cols-[2fr_1fr] lg:grid-cols-[2.2fr_1fr]"
            }`}
          >
            <Image
              src={safeImageUrl(p.images[0])}
              alt={p.title}
              width={1200}
              height={800}
              priority
              className={`w-full bg-tint object-cover ${
                p.images.length === 1
                  ? "aspect-[16/9] rounded-panel"
                  : "aspect-[4/3] rounded-3xl sm:aspect-auto sm:h-full sm:max-h-[32rem]"
              }`}
            />

            {p.images.length > 1 && (
              <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-1 sm:content-start">
                {p.images.slice(1, 4).map((src, i) => (
                  <li key={src} className="rise-in" style={{ "--i": i } as React.CSSProperties}>
                    <Image
                      src={safeImageUrl(src)}
                      alt=""
                      width={600}
                      height={450}
                      className="aspect-[4/3] w-full rounded-3xl bg-tint object-cover"
                    />
                  </li>
                ))}
                {p.images.length > 4 && (
                  <li className="grid aspect-[4/3] place-items-center rounded-3xl bg-accent-soft text-sm font-bold text-accent">
                    +{p.images.length - 4} صورة
                  </li>
                )}
              </ul>
            )}
          </div>
        )}

        {/* The images beyond the mosaic. Still rendered — a listing's fifth
            photo is often the floor plan — just below the fold rather than
            competing with the first four. */}
        {p.images.length > 4 && (
          <ul className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {p.images.slice(4).map((src, i) => (
              <li key={src} className="rise-in" style={{ "--i": i } as React.CSSProperties}>
                <Image
                  src={safeImageUrl(src)}
                  alt=""
                  width={600}
                  height={450}
                  className="aspect-[4/3] w-full rounded-2xl bg-tint object-cover"
                />
              </li>
            ))}
          </ul>
        )}

        {/* ---------------------------------------------------------------
            BODY — the listing beside a sticky price-and-contact rail.
        --------------------------------------------------------------- */}
        <div className="grid gap-10 pb-[var(--section-y-tight)] pt-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0 space-y-9">
            <header>
              <div className="flex flex-wrap items-center gap-2">
                {offer && (
                  <span className="rounded-full bg-accent px-3 py-1 text-xs font-bold text-white">
                    {offer}
                  </span>
                )}
                <span className="rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">
                  {typeLabel(p)}
                </span>
                {p.priceNegotiable && (
                  <span className="rounded-full border border-line px-3 py-1 text-xs text-ink-muted">
                    قابل للتفاوض
                  </span>
                )}
                {p.dealStatus === "reserved" && (
                  <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
                    محجوز
                  </span>
                )}
                {posted && <span className="text-xs text-ink-faint">{posted}</span>}
              </div>

              <h1 className="mt-4 text-balance text-h1 font-extrabold">{p.title}</h1>

              <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="text-accent">
                    <path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11z" />
                    <circle cx="12" cy="10" r="2.4" />
                  </svg>
                  {p.city}
                  {p.city && p.district && <> — </>}
                  {p.district}
                </span>
                {maps && (
                  <a
                    href={maps}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="link-rule font-semibold text-accent"
                  >
                    افتح في الخرائط
                  </a>
                )}
              </p>

              {meta && (
                <p className="mt-2 text-ink-muted">{meta}</p>
              )}
            </header>

            {specs.length > 0 && (
              <DetailSection title="المواصفات">
                <dl className="grid grid-cols-1 gap-x-8 gap-y-0 sm:grid-cols-2">
                  {specs.map(({ field, value }) => (
                    <div
                      key={field.key}
                      className="flex items-baseline justify-between gap-3 border-b border-line/60 py-3"
                    >
                      <dt className="text-sm text-ink-muted">{field.label}</dt>
                      <dd className="font-bold">{value}</dd>
                    </div>
                  ))}
                </dl>
              </DetailSection>
            )}

            {p.description && (
              <DetailSection title="الوصف">
                <p className="whitespace-pre-line text-lede leading-relaxed text-ink-muted">
                  {p.description}
                </p>
              </DetailSection>
            )}

            {mapImage && (
              <DetailSection title="الموقع">
                {/* The pin, drawn — see `lib/maps.ts` for why this is a
                    rendered image and not an embedded map. Wrapped in the same
                    "open in maps" link the header carries, because a picture of
                    a map invites a click. */}
                <a
                  href={maps || undefined}
                  target={maps ? "_blank" : undefined}
                  rel={maps ? "noopener noreferrer" : undefined}
                  className="lift block overflow-hidden rounded-panel border border-card-edge shadow-soft"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={mapImage}
                    alt={`موقع ${p.title} على الخريطة`}
                    width={1200}
                    height={600}
                    loading="lazy"
                    className="h-auto w-full"
                  />
                </a>
              </DetailSection>
            )}

            {/* The REGA disclosure: the advertiser named and the ad licence's
                number shown prominently, so it is a bordered block in the body —
                not a footnote, and not tucked into the rail where it would scroll
                away. Every other licence is a badge (the owner, 13 Nov 2026). */}
            <DetailSection title="بيانات المعلن والترخيص">
              <dl className="grid gap-3 sm:grid-cols-2">
                <Fact label="المعلن">
                  {/* The publisher, with their photo at the start of the row and their stars under the name (the owner, 14 Nov
                      2026), the row a way to their public profile through this ad while it is live (property_page.dart's
                      propertyPublisherProfile: the door answers live ads only). Beside the name, the official marks (the owner,
                      19 Nov 2026; a6d676a3): «نفاذ» from the publisher's profile, «فال» for a broker's advert whose account FAL
                      is current. Never a number. */}
                  <PublisherLine
                    href={adPublisherHref("property", p.saveKey, p.hidden === null)}
                    imageUrl={p.advertiserImageUrl}
                    size={36}
                    mark="person"
                    stars={p.advertiserRatings}
                    after={
                      <>
                        {p.publisherNafath && <OfficialBadge mark="nafath" size={16} />}
                        {p.falVerified && <OfficialBadge mark="fal" size={16} />}
                      </>
                    }
                  >
                    {p.advertiserName || "أحد المستخدمين"}
                    {p.advertiserRole && <> — {ADVERTISER_ROLE_LABEL[p.advertiserRole]}</>}
                  </PublisherLine>
                </Fact>
                {adLicenceShown && (
                  <Fact label="رقم ترخيص الإعلان">
                    {/* REGA's mark beside the number (the owner, 19 Nov 2026), the seal alone. */}
                    <span className="flex items-center gap-2">
                      <OfficialBadge mark="rega" size={18} labelled={false} />
                      <span dir="ltr">{p.adLicenseNumber.trim()}</span>
                    </span>
                  </Fact>
                )}
              </dl>
              {licenceBadges.length > 0 && (
                <ul className="mt-4 flex flex-wrap gap-2" data-licence-badges>
                  {licenceBadges.map((b, i) => (
                    <li
                      key={b.key}
                      data-badge={b.key}
                      className="rise-in inline-flex items-center gap-1.5 rounded-full border border-accent/15 bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent shadow-soft transition-transform duration-200 hover:-translate-y-0.5"
                      style={{ "--i": i } as React.CSSProperties}
                    >
                      <svg aria-hidden viewBox="0 0 20 20" className="size-4 shrink-0" fill="currentColor">
                        <path d="M10 1.5l2.2 1.6 2.7-.1.9 2.6 2.2 1.6-.8 2.6.8 2.6-2.2 1.6-.9 2.6-2.7-.1L10 18.5l-2.2-1.6-2.7.1-.9-2.6-2.2-1.6.8-2.6-.8-2.6 2.2-1.6.9-2.6 2.7.1L10 1.5zm3.3 6.2a.9.9 0 00-1.3-1.2L8.9 9.6 7.9 8.6a.9.9 0 10-1.3 1.3l1.6 1.6c.4.4.9.4 1.3 0l3.8-3.8z" />
                      </svg>
                      {b.label}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-4 text-xs text-ink-faint">
                {reviewed
                  ? "المحتوى من نشر المعلن وعلى مسؤوليته، وتمت مراجعته قبل النشر."
                  : "المحتوى من نشر المعلن وعلى مسؤوليته."}
              </p>
            </DetailSection>

            {p.hasDisputes && (
              <div className="rounded-panel border border-red-200 bg-red-50 p-5 text-sm leading-relaxed text-red-900">
                {p.rightsNotes
                  ? `نزاع أو حقوق على العقار: ${p.rightsNotes}`
                  : "أفصح المعلن عن وجود نزاع أو حقوق مرتبطة بهذا العقار."}
              </div>
            )}
          </div>

          <aside className="lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:self-start">
            <div className="panel p-6 shadow-lift">
              {offer && <p className="text-sm text-ink-faint">{offer}</p>}
              <p className="mt-1 flex flex-wrap items-baseline gap-2">
                <span className="text-3xl font-extrabold text-accent">
                  {priceLabel(p)}
                </span>
                {p.price !== null && (
                  <span className="text-sm text-ink-faint">{priceUnitLabel(p)}</span>
                )}
              </p>

              <div className="mt-6 space-y-2.5">
                {/* None of the three to the ad's own publisher (PRE-2): on the new backend the visitor's browser asks
                    whether it is theirs, by its id. */}
                <HiddenFromOwner owned={signIn === "api" && p.saveKey ? { propertyId: p.saveKey } : null}>
                  {/* «مراسلة» by the advert on the new backend (W-14c): the server finds the publisher by this
                      property's id, and the conversation is about its title, as the app's API build opens it. With no
                      number it is the advert's one door, and the main one. */}
                  {widgets.chat && p.saveKey && (
                    <StartChatApi
                      to={{ propertyId: p.saveKey }}
                      projectSummary={p.title}
                      back={p.canonicalPath}
                      className={contact ? "btn btn-quiet w-full" : "btn btn-primary w-full"}
                    >
                      مراسلة
                    </StartChatApi>
                  )}
                  {/* No number, no buttons — rather than a `tel:` to nothing. */}
                  {contact && (
                    <>
                      <a
                        href={`https://wa.me/${contact.replace(/\D/g, "")}?text=${encodeURIComponent(`مرحبا، أتواصل معك بخصوص «${p.title}» عبر منصة مقاولون`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-primary w-full"
                      >
                        واتساب المعلن
                      </a>
                      <a href={`tel:${contact}`} className="btn btn-outline w-full">
                        اتصال
                      </a>
                    </>
                  )}
                </HiddenFromOwner>
                <div className="flex gap-2.5">
                  {widgets.save && itemId && <SaveToggle kind="savedProperties" itemId={itemId} />}
                  <ShareButton title={p.title} className="btn btn-quiet flex-1" />
                </div>
              </div>

              {p.views !== null && (
                <p className="mt-5 border-t border-line/60 pt-4 text-center text-xs text-ink-faint">
                  {p.views} مشاهدة
                </p>
              )}
            </div>

            <div className="panel mt-5 bg-accent-soft/60 p-6">
              <h2 className="text-sm font-bold">عندك عقار مثل هذا؟</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                انشر إعلانك مجاناً — يُراجع خلال 24 ساعة ويظهر في التطبيق والموقع.
              </p>
              <Link href="/me/properties/new" className="btn btn-primary mt-5 w-full">
                أضف عقارك
              </Link>
            </div>
            {widgets.report && p.writeId && (
              <ModerationMenu
                reportedPhone={p.reportedPhone}
                kind="property"
                contentId={p.writeId}
                contentSummary={p.title.slice(0, 200)}
              />
            )}
            {/* The new backend's «إبلاغ» and «حظر» by the content's id (O1b, M2b): the page names nobody, the server finds whom. */}
            {signIn === "api" && p.saveKey && (
              <HiddenFromOwner owned={{ propertyId: p.saveKey }}>
                <ReportOrBlock subject={{ content: { kind: "property", id: p.saveKey } }} />
              </HiddenFromOwner>
            )}
            {/* G3: a listed moderator's «إخفاء المحتوى» — the review's rejection, the record kept (owner, 6 Nov). */}
            {signIn === "api" && p.saveKey && <ModeratorTakedown kind="property" id={p.saveKey} />}

          </aside>
        </div>
      </Container>

      {similar.length > 0 && (
        <Section
          tone="ground"
          eyebrow="قد يعجبك أيضاً"
          title="عقارات مشابهة"
          href={boardHref}
        >
          <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {similar.map((card, i) => (
              <PropertyCard key={card.href} property={card} index={i} />
            ))}
          </ul>
        </Section>
      )}
    </main>
  );
}

/** One block of the listing body: a heading, a rule, and the content. */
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

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-ground px-4 py-3">
      <dt className="text-xs font-semibold text-ink-faint">{label}</dt>
      <dd className="mt-1 text-sm font-medium">{children}</dd>
    </div>
  );
}
