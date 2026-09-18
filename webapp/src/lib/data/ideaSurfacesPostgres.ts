// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The ideas gallery and a photograph's page, from Postgres (10): core's C7, C8 and C4 as the
 * website's own shapes.
 *
 * `ideaByAddress` accepts the photograph's id and the old Firestore address (the image URL,
 * percent-encoded, from `legacy_photo_id`). The old one is a REDIRECT to the id; a photo
 * whose maker the directory does not show, or that its maker hid, is missing.
 */
import { ideaByAddress, listIdeas } from "../../../../backend/core/src/ideas.ts";
import { contractorPhotos } from "../../../../backend/core/src/contractor-reviews.ts";
import { resolveContractor } from "../../../../backend/core/src/contractor-detail.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";
import {
  ideaDetailFromCore, ideaTileFromCore, workTileFromCore, type IdeaDetailView, type IdeaTileView,
} from "@/lib/models/ideaView";
import type { Places } from "./placeCatalogue";
import type { Trades } from "./tradeCatalogue";

export type IdeaPageResult =
  | { kind: "missing" }
  | { kind: "redirect"; to: string }
  | { kind: "page"; view: IdeaDetailView; more: IdeaTileView[] };

/** How many of the same maker's other works the page shows, as the Firestore page did. */
export const MORE_WORKS = 8;

/** The gallery: core's newest page, at its ceiling of 50. */
export async function galleryFromPostgres(db: Queryer, limit = 50): Promise<IdeaTileView[]> {
  return (await listIdeas(db, { limit })).items.map(ideaTileFromCore);
}

export async function ideaPageFromPostgres(
  db: Queryer, pl: Places, tr: Trades, segment: string,
): Promise<IdeaPageResult> {
  const address = segment.trim();
  if (address === "") return { kind: "missing" };
  const hit = await ideaByAddress(db, address);
  if (!hit) return { kind: "missing" };
  // Any spelling but the canonical one redirects: the old address, and a uuid in upper case,
  // which the id match accepts and would otherwise serve as a duplicate page (mokawlon-47).
  if (hit.matchedBy !== "id" || address !== hit.item.id) {
    return { kind: "redirect", to: `/ideas/${encodeURIComponent(hit.item.id)}` };
  }
  const p = hit.item;
  const [trades, place] = await Promise.all([
    tr.tradeNames(p.tradeIds),
    pl.cardPlaceNames({ cityId: p.cityId, districtId: null }),
  ]);
  // The maker's other works: C4 is keyed by the account, which C8 names only by slug.
  let more: IdeaTileView[] = [];
  const maker = p.contractorSlug ? await resolveContractor(db, p.contractorSlug) : null;
  if (maker) {
    const works = await contractorPhotos(db, maker.id, { limit: MORE_WORKS + 1 });
    more = works.items
      .filter((w) => w.id !== p.id)
      .slice(0, MORE_WORKS)
      .map((w) => workTileFromCore(w, { name: p.contractorName, verified: p.contractorVerified }));
  }
  return { kind: "page", view: ideaDetailFromCore(p, { trades, place: place.city }), more };
}
