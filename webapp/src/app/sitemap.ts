// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { MetadataRoute } from "next";
import { contractorSitemapPaths } from "@/lib/data/contractorPage";
import { requestSitemapEntries } from "@/lib/data/requestSurfaces";
import { propertySitemapEntries } from "@/lib/data/propertyPage";
import { geoIndex } from "@/lib/data/geoIndex";
import { listingSitemapEntries } from "@/lib/data/listingSurfaces";
import { propertyPlaceIndex, MIN_FOR_PAGE } from "@/lib/data/propertyPlaces";
import { TRADES } from "@/lib/generated/services";

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://mokawlon.com";

/** Rebuilt on the same cadence as the directory it indexes. */
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${SITE}/`, changeFrequency: "daily", priority: 1 },
    { url: `${SITE}/contractors`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE}/marketplace`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE}/requests`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE}/properties`, changeFrequency: "daily", priority: 0.9 },
    // The other three offer boards. They are separate pages, not filters —
    // each has its own heading, its own listings and its own canonical — so a
    // sitemap that lists only the sale board leaves «عقارات للإيجار» to be
    // found by chance. The sale board is `/properties` itself, unparameterised,
    // and is listed above rather than twice.
    ...["rent", "wanted", "other"].map((g) => ({
      url: `${SITE}/properties?offer=${g}`,
      changeFrequency: "daily" as const,
      priority: 0.9,
    })),
    { url: `${SITE}/properties/map`, changeFrequency: "daily", priority: 0.6 },
    { url: `${SITE}/request-quote`, changeFrequency: "monthly", priority: 0.9 },
    { url: `${SITE}/cost-estimator`, changeFrequency: "monthly", priority: 0.8 },
    // The five regional cost pages — static constants, no reads.
    ...["riyadh", "jeddah", "dammam", "makkah", "madinah"].map((r) => ({
      url: `${SITE}/cost-estimator/${r}`,
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
    { url: `${SITE}/trades`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE}/ideas`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE}/terms`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE}/privacy`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE}/support`, changeFrequency: "yearly", priority: 0.3 },
    // Listed, and at the same weight as the other standing obligations. A
    // complaints channel a regulator cannot find from outside the site is one
    // they will report as absent — which is exactly what happened.
    { url: `${SITE}/complaints`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE}/complaints/track`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE}/complaints/policy`, changeFrequency: "yearly", priority: 0.3 },
  ];

  // A bucket this size fits one sitemap comfortably; the 50k URL limit is far
  // away. Split into a sitemap index before it isn't.
  let contractors: MetadataRoute.Sitemap = [];
  try {
    // Name addresses on Postgres, phone addresses on the live Firestore path (8d).
    const paths = await contractorSitemapPaths();
    contractors = paths.map((path) => ({
      url: `${SITE}${path}`,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    }));
  } catch (err) {
    // A sitemap that 500s is worse than a short one: Search Console drops the
    // whole file rather than keeping the last good version.
    console.error("sitemap: contractor listing failed", err);
  }

  let properties: MetadataRoute.Sitemap = [];
  try {
    const entries = await propertySitemapEntries();
    properties = entries.map((e) => ({
      url: `${SITE}${e.path}`,
      ...(e.lastModified ? { lastModified: e.lastModified } : {}),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }));
  } catch (err) {
    console.error("sitemap: property listing failed", err);
  }

  // The marketplace, from `/listings`. The legacy
  // `/marketplace/{phone}__{date}` URLs are still RESOLVABLE — the detail page
  // redirects them through `legacySlug` — but they are never advertised again,
  // so the redirect population shrinks to inbound links and bookmarks rather
  // than being refreshed here every hour. Emitting both would also have put a
  // seller's phone number back into the sitemap.
  let goods: MetadataRoute.Sitemap = [];
  try {
    const entries = await listingSitemapEntries();
    goods = entries.map((e) => ({
      url: `${SITE}${e.path}`,
      ...(e.lastModified ? { lastModified: e.lastModified } : {}),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }));
  } catch (err) {
    console.error("sitemap: listings failed", err);
  }

  // The three offer boards. `sale` is `/marketplace` itself and is already in
  // the static list above.
  const marketBoards: MetadataRoute.Sitemap = ["rent", "wanted"].map((g) => ({
    url: `${SITE}/marketplace?offer=${g}`,
    changeFrequency: "daily" as const,
    priority: 0.85,
  }));

  // City and city x trade landing pages. Only pairs above the floor appear —
  // see `geoIndex`; a sitemap full of single-result pages reads as doorway
  // pages in aggregate and dilutes the ones that deserve to rank.
  let geo: MetadataRoute.Sitemap = [];
  try {
    const { cities, pairs } = await geoIndex();
    geo = [
      ...cities
        .filter((c) => c.count >= 3)
        .slice(0, 120)
        .map((c) => ({
          url: `${SITE}/contractors/${encodeURIComponent(c.city)}`,
          changeFrequency: "weekly" as const,
          priority: 0.85,
        })),
      ...pairs.map((p) => ({
        url: `${SITE}/contractors/${encodeURIComponent(p.city)}/${encodeURIComponent(p.trade)}`,
        changeFrequency: "weekly" as const,
        priority: 0.75,
      })),
    ];
  } catch (err) {
    console.error("sitemap: geo index failed", err);
  }

  // The property city pages. One per city, plus one per offer group that
  // actually holds listings there — «للبيع في جدة» and «للإيجار في جدة» are
  // different searches, and listing a group with nothing in it puts a thin
  // page in front of a crawler and competes with the board that does have
  // them. Those pages are `noindex` too; this just keeps them out of the file.
  let propertyPlaces: MetadataRoute.Sitemap = [];
  try {
    const { cities } = await propertyPlaceIndex();
    propertyPlaces = cities
      .filter((c) => c.count >= MIN_FOR_PAGE)
      .slice(0, 120)
      .flatMap((c) => {
        const base = `${SITE}/properties/city/${encodeURIComponent(c.city)}`;
        return (["sale", "rent", "wanted", "other"] as const)
          .filter((g) => c.byOffer[g] > 0)
          .map((g) => ({
            url: g === "sale" ? base : `${base}?offer=${g}`,
            changeFrequency: "daily" as const,
            priority: g === "sale" ? 0.85 : 0.8,
          }));
      });
  } catch (err) {
    console.error("sitemap: property places failed", err);
  }

  // Only open requests. A closed project is a page nobody can act on, and
  // filling the file with them spends crawl budget that should reach the jobs
  // still taking offers.
  let requests: MetadataRoute.Sitemap = [];
  try {
    const entries = await requestSitemapEntries();
    requests = entries.map((e) => ({
      url: `${SITE}${e.path}`,
      ...(e.lastModified ? { lastModified: e.lastModified } : {}),
      changeFrequency: "daily" as const,
      priority: 0.7,
    }));
  } catch (err) {
    console.error("sitemap: requests listing failed", err);
  }

  const trades: MetadataRoute.Sitemap = TRADES.map((t) => ({
    url: `${SITE}/trades/${encodeURIComponent(t.label)}`,
    changeFrequency: "weekly" as const,
    priority: 0.7,
  }));

  // The idea photos are deliberately NOT listed. A photo has no document of
  // its own — `/ideas/{id}` finds it by sweeping 900 contractor documents —
  // and listing 400 of them here invited a crawler to trigger that sweep 400
  // times an hour. They stay reachable from `/ideas` and from each
  // contractor's profile; a sitemap entry returns when there is a photo index
  // to serve them from.

  return [
    ...staticRoutes,
    ...propertyPlaces,
    ...properties,
    ...geo,
    ...contractors,
    ...requests,
    ...marketBoards,
    ...goods,
    ...trades,
  ];
}
