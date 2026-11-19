// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { Suspense } from "react";
import { publicItemsRead, type ProfileDoor, type ProfileList } from "@/lib/data/ratingsPages";
import { firstProfileList, PROFILE_LIST_ORDER, PROFILE_LISTS, profileListHref } from "@/lib/models/publicProfile";
import { AppendList, type MorePage } from "@/components/layout/AppendList";
import { RatingsTabs } from "./RatingsTabs";
import { ReadAgainButton } from "./ReadAgainButton";
import { listLineFace, ListSkeleton, PROFILE_GRID } from "./ListFaces";
import { profileCardRows } from "./profileCardRows";

export { PROFILE_GRID, profileCardRows };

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
  return listLineFace(text, retry && <ReadAgainButton label={PROFILE_LISTS.retry} />);
}
