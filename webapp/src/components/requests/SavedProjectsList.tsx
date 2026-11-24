// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useSyncExternalStore } from "react";
import { savedProjects } from "./CardSaveButton";

/**
 * «الطلبات المحفوظة»'s list, and its empty state when the LAST row leaves (the round 17 review's S4). The page chooses its empty state on
 * the server (`requests.length === 0`); each row then leaves on its own as its bookmark is taken off (`DropRequestWhenUnsaved`), so the
 * last one gone left a bare title over an empty list, where the app draws its empty block («لا توجد طلبات محفوظة», the message) the
 * moment `_requests` is empty (`SavedRequestsPage._onSavedChanged`, `_body()`). This asks the same page copy (`savedProjects`, no read
 * of its own), and once every row of the page is known to have left it draws `empty`, the very element the page draws on load.
 *
 * Until the copy is read, or when some row cannot leave (a card with no project id of its own), the list stays as the server drew it. A
 * bookmark the list refused to take off (the copy puts the project back) brings the list back.
 */
export function SavedProjectsList({
  ids, total, empty, children,
}: {
  /** The project ids of the rows that can leave, and `total` how many rows the page drew: all of them must be able to. */
  ids: readonly string[];
  total: number;
  empty: React.ReactNode;
  children: React.ReactNode;
}) {
  const saved = useSyncExternalStore(savedProjects.subscribe, savedProjects.snapshot, () => null);
  const allGone = saved !== null && total > 0 && ids.length === total && ids.every((id) => !saved.has(id));
  return <>{allGone ? empty : children}</>;
}
