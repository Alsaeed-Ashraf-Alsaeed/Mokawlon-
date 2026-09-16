// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * JSON-LD builders for the landing pages.
 *
 * Landing pages exist to be found. Three schema types do the work: a
 * `BreadcrumbList` for position (each page already builds its own), an
 * `ItemList` naming the contractors listed — the thing a "best X in Y" result
 * wants to show — and a `FAQPage` whose answers come from the same live counts
 * the page renders, so the markup can never claim what the page does not say.
 *
 * Every string here ends up inside a <script> tag. `jsonLdScript` (safe.ts)
 * escapes on serialisation; builders stay data-only.
 */
import type { UserModel } from "@/lib/models/user";
import { earnedRating } from "@/lib/models/user";
import type { PropertyCardView } from "@/lib/models/propertyCard";
import { abs } from "@/lib/site";
import { safeImageUrl } from "@/lib/safe";
import { STORE_URLS } from "@/lib/appStore";

/** The contractors a landing page lists, as a schema.org ItemList. */
export function contractorsItemList(workers: UserModel[], listName: string) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: listName,
    numberOfItems: workers.length,
    itemListElement: workers.map((w, i) => {
      const rating = earnedRating(w);
      return {
        "@type": "ListItem",
        position: i + 1,
        item: {
          "@type": "LocalBusiness",
          name: w.name || w.phone,
          url: abs(`/contractor/${encodeURIComponent(w.phone)}`),
          areaServed: w.location || undefined,
          knowsAbout: w.services.length ? w.services : undefined,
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
        },
      };
    }),
  };
}

/**
 * The listings a property board is showing, as a schema.org ItemList.
 *
 * The board is the site's most valuable page and had no markup at all: the
 * detail pages each declared a `RealEstateListing`, but nothing told a crawler
 * that `/properties` was a list *of* them. Without it the board is prose with
 * links, and the listings are only discoverable one crawl-hop deeper.
 *
 * `price` is omitted rather than sent as 0. «على السوم» — price on request —
 * is a card with no price, and an `Offer` claiming a riyal-zero price is a
 * wrong answer where no answer was the honest one.
 *
 * Built from the CARDS the page shows, not from full listings: the markup can
 * then say nothing the cards do not, whichever database the cards came from.
 */
export function propertiesItemList(cards: PropertyCardView[], listName: string) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: listName,
    numberOfItems: cards.length,
    itemListElement: cards.map((p, i) => ({
      "@type": "ListItem",
      position: i + 1,
      item: {
        "@type": "RealEstateListing",
        name: p.title,
        url: abs(p.href),
        ...(p.coverImage ? { image: safeImageUrl(p.coverImage) } : {}),
        ...(p.city
          ? {
              areaServed: {
                "@type": "Place",
                name: [p.district, p.city].filter(Boolean).join("، "),
              },
            }
          : {}),
        ...(p.area !== null && p.area > 0
          ? {
              floorSize: {
                "@type": "QuantitativeValue",
                value: p.area,
                unitCode: "MTK",
              },
            }
          : {}),
        ...(p.price !== null && p.price > 0
          ? {
              offers: {
                "@type": "Offer",
                price: Math.trunc(p.price),
                priceCurrency: "SAR",
              },
            }
          : {}),
      },
    })),
  };
}

export interface Faq {
  q: string;
  a: string;
}

export function faqJsonLd(faqs: Faq[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

/** The site itself, for the root layout: name, logo, and canonical URL. */
export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "مقاولون",
    url: abs("/"),
    logo: abs("/brand/icon_logo.png"),
    // The store listings, so a search engine can tie the site and the app
    // together as one product rather than treating them as unrelated results.
    ...(STORE_URLS.length ? { sameAs: STORE_URLS } : {}),
    areaServed: { "@type": "Country", name: "SA" },
    knowsLanguage: "ar",
  };
}

/**
 * The site itself, so Google prints "مقاولون" under a result rather than
 * guessing a name from the domain.
 *
 * Deliberately WITHOUT a `SearchAction`. The sitelinks search box needs a URL
 * template pointing at a search this site actually performs, and it does not
 * have one: `/contractors` and `/marketplace` filter by service and city, not
 * by free text. Markup describing a search that returns nothing is worse than
 * no markup — it is a promise the site cannot keep. Add it the day a text
 * search route exists, and point `urlTemplate` at that route's real parameter.
 */
export function webSiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "مقاولون",
    alternateName: "Mokawlon",
    url: abs("/"),
    inLanguage: "ar",
  };
}
