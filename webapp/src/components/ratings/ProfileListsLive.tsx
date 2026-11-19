// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { Fragment, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Spinner } from "@/components/Busy";
import { useReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { PROFILE_LIST_ORDER, PROFILE_LISTS, type ProfileList } from "@/lib/models/publicProfile";
import { listLineFace, ListSkeleton } from "./ListFaces";
import { ListsEngine, type LiveFace, type LiveRead } from "./listsEngine";
import { RatingsTabs } from "./RatingsTabs";

/**
 * A PERSON'S THREE LISTS, READ IN THE BROWSER — the island a page drawn once for every visitor puts them in (the contractor's page,
 * each_worker_page.dart's PublicListsSection under «إعلانات المقاول»). `read` is the page's server function: one page of a list as
 * the visitor who asks, its cards drawn on the server by the very components the boards draw (ProfileLists' profileCardRows), so
 * nothing about a card is decided here. The rules are ListsEngine's; this draws its face:
 *
 *  - the tabs as buttons, the pill sliding to the one pressed at once (RatingsTabs);
 *  - a skeleton of cards while a tab's first page is read, its rows rising in when they land;
 *  - the tab's own line when there is nothing in it, «تعذر التحميل» and «إعادة المحاولة» when the page did not come;
 *  - «عرض المزيد» under the rows, a spinner while the next page is read, «إعادة المحاولة» after one did not come;
 *  - once a tab was chosen, at least a screen's height, so a shorter tab cannot pull the page up from under the tabs.
 *
 * Reads: the first tab's first page when the page is open, each other tab the first time it is chosen, one page per «عرض
 * المزيد», and the shown tab again (as many pages as were walked) each time the page is shown again. Nothing while hidden.
 */
export function ProfileListsLive({
  first, read, grid, ariaLabel = "ما ينشره",
}: { first: ProfileList; read: LiveRead<ReactNode>; grid: string; ariaLabel?: string }) {
  const [engine] = useState(() => new ListsEngine<ReactNode>(read, first));
  useSyncExternalStore(engine.subscribe, engine.snapshot, engine.snapshot);
  useEffect(() => {
    engine.start();
    return () => engine.stop();
  }, [engine]);
  useReadsAgainWhenShown(() => {
    engine.readAgain().catch(() => {});
  });

  const tabs = PROFILE_LIST_ORDER.map((l) => ({ key: l, label: PROFILE_LISTS.tabs[l] }));
  const face = engine.face();
  return (
    <div data-profile-lists={engine.shown} className={engine.chosen ? "min-h-screen" : undefined}>
      <RatingsTabs
        tabs={tabs}
        selected={engine.shown}
        onSelect={(key) => engine.show(key as ProfileList)}
        ariaLabel={ariaLabel}
        group="profile-lists-live"
      />
      {/* Keyed by the tab, so a tab chosen comes in as a page does: its skeleton, its line or its cards rising in. */}
      <div key={engine.shown}>
        <LiveBody face={face} list={engine.shown} grid={grid} again={() => void engine.load(engine.shown)} />
      </div>
    </div>
  );
}

/** The shown tab's face. `again` reads its next page: the first when none came, the one after the last otherwise. */
export function LiveBody({ face, list, grid, again }: { face: LiveFace<ReactNode>; list: ProfileList; grid: string; again: () => void }) {
  switch (face.kind) {
    case "reading":
      return <ListSkeleton grid={grid} />;
    case "failed":
      return listLineFace(
        PROFILE_LISTS.failed,
        <button type="button" data-read-again onClick={again} className="btn btn-outline min-w-32 transition-transform duration-fast active:scale-95">
          {PROFILE_LISTS.retry}
        </button>,
      );
    case "empty":
      return listLineFace(PROFILE_LISTS.empty[list]);
    case "rows":
      return (
        <>
          <ul className={`mt-6 ${grid}`}>
            {face.pages.map((rows, i) => (
              <Fragment key={i}>{rows}</Fragment>
            ))}
          </ul>
          {face.more && (
            <div className="mt-10 flex items-center gap-5">
              <span aria-hidden="true" className="h-px flex-1 bg-line/70" />
              <button
                type="button"
                data-more={face.more}
                onClick={again}
                disabled={face.more === "reading"}
                aria-busy={face.more === "reading"}
                className="btn btn-outline shrink-0 transition-transform duration-fast active:scale-95"
              >
                {face.more === "reading" ? <Spinner className="size-4" /> : face.more === "retry" ? PROFILE_LISTS.retry : PROFILE_LISTS.more}
              </button>
              <span aria-hidden="true" className="h-px flex-1 bg-line/70" />
            </div>
          )}
        </>
      );
  }
}
