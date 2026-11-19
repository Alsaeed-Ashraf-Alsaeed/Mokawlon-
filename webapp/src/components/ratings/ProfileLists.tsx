// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { Suspense, type ReactNode } from "react";
import { publicItemsRead, type ProfileCards, type ProfileDoor, type ProfileList } from "@/lib/data/ratingsPages";
import { firstProfileList, PROFILE_LIST_ORDER, PROFILE_LISTS, profileListHref } from "@/lib/models/publicProfile";
import { AppendList, type MorePage } from "@/components/layout/AppendList";
import { CardSkeleton } from "@/components/boards/BoardSkeleton";
import { ListingCard } from "@/components/ListingCard";
import { PropertyCard } from "@/components/PropertyCard";
import { RequestCard } from "@/components/RequestCard";
import { RatingsTabs } from "./RatingsTabs";
import { ReadAgainButton } from "./ReadAgainButton";

/**
 * WHAT THE PERSON PUBLISHES, under their profile's rating card (S-C2; public_profile_page.dart's PublicListsSection): their live
 * property ads, their goods listings and their projects, in three tabs, each drawn with the very card its board draws and opened
 * the way the board opens it. The tab shown first is the kind of thing the profile was reached through (firstProfileList); a tab
 * is a `?list=` link, read on the server when chosen (the app reads a tab the first time it is shown), one page of fifteen, newest
 * first; «عرض المزيد» adds the next (AppendList). Nothing in it: the tab's own line («لا توجد عقارات معروضة», …). A first page that
 * did not come: «تعذر التحميل» and «إعادة المحاولة».
 *
 * A website's tabs: the pill slides to the tab pressed at once and a skeleton of cards stands where the rows will be until they
 * rise in. Once a tab was chosen the section keeps at least a screen's height, so a tab with fewer rows cannot pull the page up
 * from under the tabs (the app's room under a shorter tab, 13 Nov 2026).
 *
 * Reads: the chosen tab only, three core queries a page (core's publicItems: the person, their ids, the board's cards by ids),
 * as whoever is looking; one more page per «عرض المزيد».
 */

/** The lists' grid: the boards' cards, three across on a wide screen. */
export const PROFILE_GRID = "grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3";

/** A page's cards as their boards draw them: `<li>`s for the list, staggered from the first of the page. */
export function profileCardRows(read: ProfileCards): ReactNode {
  switch (read.list) {
    case "properties":
      return read.cards.map((c, i) => <PropertyCard key={c.href} property={c} index={i} />);
    case "listings":
      return read.cards.map((c, i) => <ListingCard key={c.href} listing={c} index={i} />);
    case "projects":
      return read.cards.map((c, i) => <RequestCard key={c.href} request={c} index={i} />);
  }
}

/** The tabs and the chosen tab's page. `chosen` is the address's `?list=`, null for none (the first tab, and no room kept). */
export function ProfileLists({ door, personKey, chosen }: { door: ProfileDoor; personKey: string; chosen: ProfileList | null }) {
  const list = chosen ?? firstProfileList(door);
  const tabs = PROFILE_LIST_ORDER.map((l) => ({ key: l, label: PROFILE_LISTS.tabs[l], href: profileListHref(door, personKey, l) }));
  return (
    <section data-profile-lists={list} className={`mt-12 ${chosen ? "min-h-screen" : ""}`}>
      <div className="flex justify-center">
        <RatingsTabs tabs={tabs} selected={list} ariaLabel="ما ينشره" group="profile-lists" />
      </div>
      <Suspense key={list} fallback={<ListSkeleton />}>
        <ProfileListPage door={door} personKey={personKey} list={list} />
      </Suspense>
    </section>
  );
}

/** One tab: its first page in AppendList, its line when there is nothing in it, or «تعذر التحميل» when it did not come. */
export async function ProfileListPage({ door, personKey, list }: { door: ProfileDoor; personKey: string; list: ProfileList }) {
  let first;
  try {
    first = await publicItemsRead(door, personKey, list);
  } catch {
    return <ListLine text={PROFILE_LISTS.failed} retry />;
  }
  if (first.kind !== "page" || first.read.cards.length === 0) return <ListLine text={PROFILE_LISTS.empty[list]} />;

  /** The next fifteen of this tab, drawn here and added under the rest. */
  async function loadMore(cursor: string): Promise<MorePage> {
    "use server";
    const more = await publicItemsRead(door, personKey, list, cursor);
    if (more.kind !== "page") return { rows: null, next: null, href: null, failed: PROFILE_LISTS.failed };
    return { rows: profileCardRows(more.read), next: more.read.next, href: null };
  }

  return (
    <AppendList
      listClassName={`mt-6 ${PROFILE_GRID}`}
      initialNext={first.read.next}
      initialHref={null}
      load={loadMore}
      label={PROFILE_LISTS.more}
      failedLabel={PROFILE_LISTS.failed}
    >
      {profileCardRows(first.read)}
    </AppendList>
  );
}

/** The app's _Line: a centred line, and a way to read again when the page did not come. */
export function ListLine({ text, retry = false }: { text: string; retry?: boolean }) {
  return (
    <div
      data-list-line
      className="rise-in mt-6 flex flex-col items-center gap-4 rounded-3xl border border-dashed border-line bg-card/60 px-6 py-12 text-center"
    >
      <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="text-ink-faint">
        <rect x="3" y="4" width="18" height="16" rx="3" /><path d="M3 9h18M8 14h8" />
      </svg>
      <p className="text-sm font-semibold text-ink-muted">{text}</p>
      {retry && <ReadAgainButton label={PROFILE_LISTS.retry} />}
    </div>
  );
}

/** Cards shaped like the boards' while the tab is read: the grid the cards land in, so nothing moves when they arrive. */
function ListSkeleton() {
  return (
    <ul aria-hidden="true" data-list-skeleton className={`mt-6 ${PROFILE_GRID}`}>
      {[0, 1, 2].map((i) => (
        <CardSkeleton key={i} index={i} />
      ))}
    </ul>
  );
}
