// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { ReactNode } from "react";
import { firstProfileList, profileListFrom, type ProfileList } from "@/lib/models/publicProfile";
import { profileCardRows } from "./profileCardRows";
import { ProfileListsLive } from "./ProfileListsLive";
import type { LivePage } from "./listsEngine";

/**
 * «إعلانات المقاول» — what a contractor publishes, on their page, each with its state (each_worker_page.dart: the heading
 * kContractorListsTitle over PublicListsSection, through the door `contractor` by the contractor's slug; the owner, 12 Nov 2026:
 * «for contractor the current profile page is good but also add their listings with the status of all the listings»). The same
 * three tabs as any person's profile: their live property ads, their goods listings, their projects.
 *
 * The page around it is one cached render for every visitor (`revalidate`), and what a person publishes is answered per caller (a
 * visitor the contractor blocked gets nothing), so the lists are read in the browser: ProfileListsLive calls `read` below, a
 * server function that reads one page as whoever is asking (core's publicItems, the API route's asWho) and returns it drawn by
 * the boards' own cards. The cached render reads nothing more.
 *
 * Read cost: three core queries a page (the person, their ids, the board's cards by those ids), fifteen cards a page — the first
 * tab's first page when the page is open, another tab the first time it is chosen, one page per «عرض المزيد».
 */

/** The heading (kContractorListsTitle). */
export const CONTRACTOR_LISTS_TITLE = "إعلانات المقاول";

/** Two across at most: the lists stand in the page's content column, beside the contact rail. */
export const CONTRACTOR_LISTS_GRID = "grid grid-cols-1 gap-6 sm:grid-cols-2";

/**
 * One page of the contractor's `list` as the visitor asking (`slug` is the door `contractor`'s key): drawn by the boards' cards.
 * What the browser sends is not trusted: a list the page does not have is refused without a read. A contractor not to be shown
 * to this visitor is an empty list, as the app takes the route's 404 (public_profile_api.dart's _list); a cursor not minted for
 * this list, or a read that failed, is a page that did not come.
 */
export async function contractorListPage(slug: string, list: unknown, cursor: unknown): Promise<LivePage<ReactNode>> {
  const chosen = typeof list === "string" ? profileListFrom(list) : null;
  if (!chosen) return { kind: "failed" };
  try {
    // Imported when a page is asked for, not with the page: the contractor page's own module graph stays free of the session
    // reader (server-only), as it was, so the tests that draw the page with its loader stood in still draw it.
    const { publicItemsRead } = await import("@/lib/data/ratingsPages");
    const r = await publicItemsRead("contractor", slug, chosen, typeof cursor === "string" && cursor ? cursor : undefined);
    if (r.kind === "missing") return { kind: "page", rows: null, count: 0, next: null };
    if (r.kind !== "page") return { kind: "failed" };
    return { kind: "page", rows: profileCardRows(r.read), count: r.read.cards.length, next: r.read.next };
  } catch {
    return { kind: "failed" };
  }
}

/** The heading and the island, for a contractor with a slug (the page mounts it only then). */
export function ContractorLists({ slug }: { slug: string }) {
  async function read(list: ProfileList, cursor: string | null): Promise<LivePage<ReactNode>> {
    "use server";
    return contractorListPage(slug, list, cursor);
  }
  return (
    <section data-contractor-lists className="in-view">
      <h2 className="text-h3 font-bold">{CONTRACTOR_LISTS_TITLE}</h2>
      <div className="mt-4 border-t border-line/60 pt-5">
        <ProfileListsLive first={firstProfileList("contractor")} read={read} grid={CONTRACTOR_LISTS_GRID} ariaLabel={CONTRACTOR_LISTS_TITLE} />
      </div>
    </section>
  );
}
