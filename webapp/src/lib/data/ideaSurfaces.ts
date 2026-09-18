// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The ideas gallery and a photograph's page, from whichever database public pages read
 * (10). The pages hold `IdeaTileView`s and an `IdeaDetailView`, and nothing else. The
 * Postgres half is `ideaSurfacesPostgres.ts`. The signed-in ideabooks stay on Firestore
 * until the write flip, like every `/me` page.
 */
import { publicReadsFrom } from "@/lib/postgres/mode";
import { publicReader } from "@/lib/postgres/reader";
import { photoUrlFromId, type IdeaPhoto } from "@/lib/models/idea";
import { detailFromIdea, tileFromIdea, type IdeaTileView } from "@/lib/models/ideaView";
import { places } from "./placeCatalogue";
import { trades } from "./tradeCatalogue";
import { cachedListing } from "./cached";
import { contractorPhotos, galleryPhotos } from "./ideas";
import {
  galleryFromPostgres, ideaPageFromPostgres, MORE_WORKS, type IdeaPageResult,
} from "./ideaSurfacesPostgres";

export type { IdeaPageResult };

/** The gallery, as tiles. */
export async function galleryTiles(): Promise<IdeaTileView[]> {
  if (publicReadsFrom(process.env) === "postgres") return galleryFromPostgres(await publicReader());
  return (await galleryPhotos()).map(tileFromIdea);
}

/**
 * The Firestore sweep a photo's page is found in, shared across every photo page for an
 * hour: a photo has no document, so it is found by sweeping the gallery for the URL its id
 * encodes (the header this replaces on the page argued both cache layers).
 */
const sharedGallery = cachedListing<{ limit: number; scan: number }, IdeaPhoto[]>(
  "galleryPhotos",
  (o) => galleryPhotos(o.limit, o.scan),
  3600,
);

/**
 * A photograph's page. `segment` arrives decoded once by the router. The old site linked
 * `/ideas/<encodeURIComponent(imageUrl)>`, so after that decode the segment IS the image URL,
 * and it is found as the URL (Firestore) or re-encoded to the stored `legacy_photo_id`
 * (Postgres, C8). A link encoded a second time does not resolve: no page ever published one
 * (`mokawlon-47` probed it: 404).
 */
export async function loadIdeaPage(segment: string): Promise<IdeaPageResult> {
  if (publicReadsFrom(process.env) === "postgres") {
    return ideaPageFromPostgres(await publicReader(), places(), trades(), segment);
  }
  const candidates = new Set([segment, photoUrlFromId(segment)]);
  const photos = await sharedGallery({ limit: 400, scan: 900 });
  const photo = photos.find((p) => candidates.has(p.imageUrl));
  if (!photo) return { kind: "missing" };
  const more = (await contractorPhotos(photo.contractorPhone))
    .filter((p) => p.id !== photo.id)
    .slice(0, MORE_WORKS)
    .map(tileFromIdea);
  return { kind: "page", view: detailFromIdea(photo), more };
}
