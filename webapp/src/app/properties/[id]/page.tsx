// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { cache } from "react";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { loadPropertyPage } from "@/lib/data/propertyPage";
import { arabicRelativeTime } from "@/lib/models/time";
import { advertAgeLine } from "@/lib/models/advertAge";
import {
  ADVERTISER_ROLE_LABEL,
  cardOfferLabel,
  formatMetaLine,
  priceUnitLabel,
  roomCountsOf,
  typeLabel,
} from "@/lib/models/property";
import {
  licenceBadgesOf, otherLicenceBadges, pageWidgets, PROPERTY_HIDDEN_NOTICE, type PropertyDetailView,
} from "@/lib/models/propertyDetail";
import { liveOf } from "@/lib/models/propertyLive";
import { signInFrom } from "@/lib/auth/signInMode";
import { perMeterBy, propertyFacts, viewsWords } from "@/lib/models/propertyFacts";
import { decodeSegment, jsonLdScript, safeImageUrl, safeMapsUrl } from "@/lib/safe";
import { insideKingdom, mapsConfigured } from "@/lib/maps";
import { savedLocationOf } from "@/lib/models/savedLocation";
import { SavedLocationMap } from "@/components/map/SavedLocationMap";
import { ogImages } from "@/lib/og";
import { PropertyCard } from "@/components/PropertyCard";
import { OfficialBadge } from "@/components/badges/OfficialBadge";
import { BumpPropertyViews } from "@/components/BumpPropertyViews";
import { ModerationMenu } from "@/components/ModerationMenu";
import { ReportOrBlock } from "@/components/ReportOrBlock";
import { ModeratorRead, ModeratorTakedown } from "@/components/ModeratorTakedown";
import { ShareButton } from "@/components/ShareButton";
import { PublisherLine } from "@/components/ratings/PublisherLine";
import { adPublisherHref } from "@/lib/models/publicProfile";
import { SaveToggle } from "@/components/SaveToggle";
import { StartChatApi } from "@/components/chat/StartChatApi";
import { HiddenFromOwner } from "@/components/HiddenFromOwner";
import { OwnAdvertBanner } from "@/components/marketplace/OwnAdvertBanner";
import {
  LiveAdLicence, LiveDealChips, LiveGallery, LiveLicenceBadges, LiveOfferRega, LivePrice, PropertyLiveIsland, type LiveTarget,
} from "@/components/properties/PropertyLive";
import {
  drawAdLicence, drawDealChips, drawGallery, drawLicenceBadges, drawOfferRega, drawPrice, Fact, type PriceFrame,
} from "@/components/properties/PropertyLiveParts";
import { AppLink as Link } from "@/components/nav/AppLink";
import { Container } from "@/components/layout/Container";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { Section } from "@/components/layout/Section";

export const revalidate = 900;

/** The disclosure of disputes: its label (property_page.dart's `_disclosureRow`), and what an advert that declared none says. */
const DISPUTES_LABEL = "نزاع أو حقوق على العقار";
const NO_DISPUTES = "لا يوجد — بإفصاح المعلن";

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

export default async function PropertyPage({ params }: Params) {
  const segment = (await params).id;
  const result = await load(segment);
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

  // «المواصفات»: the area in the type's own words, then every answered question in words (property_page.dart's `_facts`, from
  // property_facts.dart's `propertyFacts`). A licence's number is no viewer's: the view holds none (`licenceSpecsOf`), the badge
  // stands in the licence strip.
  const facts = propertyFacts(p);
  const maps = mapsHrefOf(p);
  // The pin, shown: drawn when there is a token and the pin is inside the Kingdom, as the app's `SavedLocationMap` does. A
  // «مطلوب» advert draws its pin too, as the district it looks in and titled «الموقع المطلوب» (property_page.dart's `_mapPreview`).
  const pinShown = mapsConfigured() && insideKingdom(p.lat, p.lng);
  const savedLocation = savedLocationOf(p.offerGroup);
  // Every licence as a badge, never its number — but the ad licence's own, which every viewer reads while it is live
  // (REGA; the owner, 18 Nov 2026). The numbers and the expiry are the moderators', in their queue.
  // What follows the advert while it is open (PropertyLive): drawn here first, read again in the browser.
  const live = liveOf(p);
  // Read again by the listing's id on the new backend; the owner's own page off the board by its address, the id, by its
  // owner alone.
  const target: LiveTarget | null = signIn !== "api"
    ? null
    : p.saveKey
      ? { id: p.saveKey, ownOnly: false }
      : p.hidden !== null
        ? { id: decodeSegment(segment), ownOnly: true }
        : null;
  // advert_age.dart's advertResponsibilityNote: an ad still waiting or refused has not been reviewed into publication.
  const reviewed = p.hidden === null || (p.hidden.status !== "pending" && p.hidden.status !== "rejected");
  // The app's footer line (property_page.dart's `_footerLine`, advert_age.dart): «نُشر منذ …» only of an approved advert,
  // «بانتظار المراجعة — أُرسل منذ …» while it waits, «أُرسل منذ …» once refused; its fallback, the Dart call's.
  const age = advertAgeLine({
    approved: reviewed,
    pending: p.hidden?.status === "pending",
    ago: p.postedAt ? arabicRelativeTime(p.postedAt) : null,
    fallback: "إعلان عقاري",
  });
  const offer = cardOfferLabel(p);
  // The counts and the area as the card reads them: no area of a type the form asks none (a bed, a parking bay).
  const counts = roomCountsOf({ propertyType: p.propertyType ?? "", specs: p.specs, area: p.area ?? 0 });
  const meta = formatMetaLine(counts);
  // What the price row is made of beside the price: its unit, the area it is by the metre over, what that figure is by (a sale,
  // an off-plan sale and an auction: nothing; a yearly rent and an investment: «سنويًا»; no other offer has one), and whether the
  // amount is a seeker's budget. The island follows the price with them.
  const frame: PriceFrame = {
    unit: priceUnitLabel(p),
    area: counts.area,
    by: perMeterBy(p.offerType, p.offerGroup),
    wanted: p.offerGroup === "wanted",
  };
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

        {/* «إعلانك», to its publisher only (the app's OwnContentBanner.advert(), first on the page), by the same owner read
            «مراسلة» is hidden by: the board's advert by its id, the owner's own page off the board by its address. */}
        <OwnAdvertBanner owned={target ? { propertyId: target.id } : null} className="mt-6" />

        <PropertyLiveIsland key={p.canonicalPath} initial={live} target={target} mine={p.hidden !== null}>
        {/* The gallery first: a property is decided on its pictures (PropertyLiveParts' drawGallery). Its first photo is
            where a property card lands from a board, the home, «المحفوظات» or a profile (`Morph`, by the address both
            draw: the card's href is this page's canonical path). */}
        <LiveGallery title={p.title} address={p.canonicalPath}>{drawGallery(live.images, p.title, p.canonicalPath)}</LiveGallery>

        {/* ---------------------------------------------------------------
            BODY — the listing beside a sticky price-and-contact rail.
        --------------------------------------------------------------- */}
        <div className="grid gap-x-10 gap-y-9 pb-[var(--section-y-tight)] pt-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
          {/* The price and «مراسلة» first (V6/V8's line, as /ads/[id]'s side card, 0bdfcf28): below lg they come right after the
              photos, «مراسلة» on the first screen as the app keeps its contact bar in view, then the title and the details; at
              lg the second column beside the title and the details, sticky. */}
          <aside className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:self-start">
            <div className="panel p-6 shadow-lift">
              {offer && <p className="text-sm text-ink-faint">{offer}</p>}
              <LivePrice frame={frame}>{drawPrice(live, frame)}</LivePrice>

              <div className="mt-6 space-y-2.5">
                {/* Not to the ad's own publisher (PRE-2): on the new backend the visitor's browser asks whether it is
                    theirs, by its id. «مراسلة» is a buyer's main action, so it does NOT wait for the answer as the heart does
                    (the app lane, 23 Nov 2026): drawn at once, hidden when the server says it is theirs. */}
                <HiddenFromOwner owned={signIn === "api" && p.saveKey ? { propertyId: p.saveKey } : null}>
                  {/* «مراسلة» by the advert on the new backend (W-14c): the server finds the publisher by this
                      property's id, and the conversation is about its title, as the app's API build opens it. It is the
                      advert's one door: contact is through the app only (the owner, 10 Nov 2026), so no call and no
                      WhatsApp, whatever number the advert holds (property_page.dart's `_contactBar`, «مراسلة» alone). */}
                  {widgets.chat && p.saveKey && (
                    <StartChatApi
                      to={{ propertyId: p.saveKey }}
                      projectSummary={p.title}
                      back={p.canonicalPath}
                      className="btn btn-primary w-full"
                    >
                      مراسلة
                    </StartChatApi>
                  )}
                </HiddenFromOwner>
                <div className="flex gap-2.5">
                  {/* No heart on one's own advert (the app's `!ownHeld && !_own`; the owner, 23 Nov 2026, pathwalk item 19:
                      «nothing an owner cannot use on his own item»): drawn once the owner-only read has said it is not the
                      visitor's, or once it has been silent for 3 s; never for the moment before. */}
                  {widgets.save && itemId && (
                    <HiddenFromOwner owned={signIn === "api" && p.saveKey ? { propertyId: p.saveKey } : null} waits>
                      <SaveToggle kind="savedProperties" itemId={itemId} />
                    </HiddenFromOwner>
                  )}
                  <ShareButton title={p.title} className="btn btn-quiet flex-1" />
                </div>
              </div>

              {/* The app's footer line: how old the advert is, and how many opened it. */}
              <p className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-line/60 pt-4 text-xs text-ink-faint">
                <span data-advert-age className="inline-flex items-center gap-1.5">
                  <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" />
                  </svg>
                  {age}
                </span>
                {p.views !== null && <span className="tabular-nums">{viewsWords(p.views)}</span>}
              </p>
            </div>
          </aside>

          <header className="min-w-0 lg:col-start-1 lg:row-start-1">
            <div className="flex flex-wrap items-center gap-2">
              {offer && (
                <span className="rounded-full bg-accent px-3 py-1 text-xs font-bold text-white">
                  {offer}
                </span>
              )}
              {/* REGA's mark to the offer's left, then «موثّق من الهيئة العامة للعقار» (a717ef3c): while the ad licence is live. */}
              <LiveOfferRega>{drawOfferRega(live)}</LiveOfferRega>
              <span className="rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">
                {typeLabel(p)}
              </span>
              <LiveDealChips>{drawDealChips(live, p.hidden !== null)}</LiveDealChips>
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

          <div className="min-w-0 space-y-9 lg:col-start-1 lg:row-start-2">
            {facts.length > 0 && (
              <DetailSection title="المواصفات">
                <dl className="grid grid-cols-1 gap-x-8 gap-y-0 sm:grid-cols-2">
                  {facts.map(({ key, label, value }) => (
                    <div
                      key={key}
                      data-spec={key}
                      className="flex items-baseline justify-between gap-3 border-b border-line/60 py-3"
                    >
                      <dt className="text-sm text-ink-muted">{label}</dt>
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

            {pinShown && (
              <DetailSection title="الموقع">
                {/* The pin: a picture of it, one lazy image (`lib/maps.ts` says why not a map on first paint), that is the
                    «open in maps» link the header carries and, where the browser can draw a map, opens one, read-only, in
                    Arabic (`SavedLocationMap`: Mapbox GL is fetched then, not before). */}
                <SavedLocationMap
                  lat={p.lat}
                  lng={p.lng}
                  mapsUrl={maps}
                  title={savedLocation.title}
                  zoom={savedLocation.zoom}
                  alt={`موقع ${p.title} على الخريطة`}
                />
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
                {/* REGA's mark beside the number (the owner, 19 Nov 2026), the seal alone. */}
                <LiveAdLicence>{drawAdLicence(live)}</LiveAdLicence>
                {/* The advertiser's disclosure of disputes and rights, said whichever way it went (Art. 5; pathwalk F28, item 20:
                    the page drew it only when there was one, so an advert that declared none said nothing). Not for a «مطلوب»
                    ad, which has no property; the declared case is the red note below. */}
                {p.offerGroup !== "wanted" && !p.hasDisputes && <Fact label={DISPUTES_LABEL}>{NO_DISPUTES}</Fact>}
              </dl>
              <LiveLicenceBadges others={otherLicenceBadges(p)}>{drawLicenceBadges(licenceBadgesOf(p))}</LiveLicenceBadges>
              <p className="mt-4 text-xs text-ink-faint">
                {reviewed
                  ? "المحتوى من نشر المعلن وعلى مسؤوليته، وتمت مراجعته قبل النشر."
                  : "المحتوى من نشر المعلن وعلى مسؤوليته."}
              </p>
            </DetailSection>

            {p.hasDisputes && (
              <div className="rounded-panel border border-red-200 bg-red-50 p-5 text-sm leading-relaxed text-red-900">
                {p.rightsNotes.trim() !== ""
                  ? `${DISPUTES_LABEL}: ${p.rightsNotes}`
                  : "أفصح المعلن عن وجود نزاع أو حقوق مرتبطة بهذا العقار."}
              </div>
            )}
          </div>

          {/* What is not the advert's own — the invitation to publish, and the reports — last: after the details on a phone,
              and under the rail at lg. */}
          <div className="min-w-0 space-y-5 lg:col-start-2 lg:row-start-3">
            <div className="panel bg-accent-soft/60 p-6">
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
            {/* The new backend's «إبلاغ» and «حظر» by the content's id (O1b, M2b): the page names nobody, the server finds whom.
                It waits with the heart (the app's `!ownHeld && !_own` on the report menu). */}
            {signIn === "api" && p.saveKey && (
              <HiddenFromOwner owned={{ propertyId: p.saveKey }} waits>
                <ReportOrBlock subject={{ content: { kind: "property", id: p.saveKey } }} />
              </HiddenFromOwner>
            )}
            {/* G3: a listed moderator's «إخفاء المحتوى» — the review's rejection, the record kept (owner, 6 Nov). Never on his OWN
                advert, where it would hide his own ad from himself (the app's `!ownHeld && !_own`; the owner, 23 Nov 2026, item
                19): drawn once the owner-only read has said it is not his, or has been silent for 3 s. */}
            {signIn === "api" && p.saveKey && (
              <ModeratorRead>
                <HiddenFromOwner owned={{ propertyId: p.saveKey }} waits>
                  <ModeratorTakedown kind="property" id={p.saveKey} />
                </HiddenFromOwner>
              </ModeratorRead>
            )}
          </div>
        </div>
        </PropertyLiveIsland>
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
