import type { MetadataRoute } from "next";
import { allContractorPhones } from "@/lib/data/contractors";
import { allGoodKeys } from "@/lib/data/goods";
import { goodSlugFor } from "@/lib/models/good";
import { allOpenRequestDates } from "@/lib/data/requests";
import { allApprovedPropertyKeys } from "@/lib/data/properties";
import { requestSlugFor } from "@/lib/models/askedService";
import { geoIndex } from "@/lib/data/geoIndex";
import { galleryPhotos } from "@/lib/data/ideas";
import { TRADES } from "@/lib/generated/services";

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://mokawlon.vercel.app";

/** Rebuilt on the same cadence as the directory it indexes. */
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${SITE}/`, changeFrequency: "daily", priority: 1 },
    { url: `${SITE}/contractors`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE}/marketplace`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE}/requests`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE}/properties`, changeFrequency: "daily", priority: 0.9 },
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
  ];

  // A bucket this size fits one sitemap comfortably; the 50k URL limit is far
  // away. Split into a sitemap index before it isn't.
  let contractors: MetadataRoute.Sitemap = [];
  try {
    const phones = await allContractorPhones();
    contractors = phones.map((phone) => ({
      url: `${SITE}/contractor/${encodeURIComponent(phone)}`,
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
    const keys = await allApprovedPropertyKeys();
    properties = keys.map((k) => ({
      url: `${SITE}/properties/${encodeURIComponent(k.id)}`,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }));
  } catch (err) {
    console.error("sitemap: property listing failed", err);
  }

  let goods: MetadataRoute.Sitemap = [];
  try {
    const keys = await allGoodKeys();
    goods = keys.map((k) => ({
      url: `${SITE}/marketplace/${goodSlugFor(k.sellerPhone, k.date)}`,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }));
  } catch (err) {
    console.error("sitemap: goods listing failed", err);
  }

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

  // Only open requests. A closed project is a page nobody can act on, and
  // filling the file with them spends crawl budget that should reach the jobs
  // still taking offers.
  let requests: MetadataRoute.Sitemap = [];
  try {
    const dates = await allOpenRequestDates();
    requests = dates.map((date) => ({
      url: `${SITE}/requests/${requestSlugFor(date)}`,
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

  // The idea photos. They were indexable and reachable from /ideas but absent
  // here, so the only route in was a crawl of the gallery — and the gallery
  // shows a bounded window, so anything past it was unreachable.
  let ideas: MetadataRoute.Sitemap = [];
  try {
    ideas = (await galleryPhotos(400, 900)).map((photo) => ({
      url: `${SITE}/ideas/${photo.id}`,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    }));
  } catch (err) {
    console.error("sitemap: idea photos failed", err);
  }

  return [
    ...staticRoutes,
    ...properties,
    ...geo,
    ...contractors,
    ...requests,
    ...goods,
    ...trades,
    ...ideas,
  ];
}
