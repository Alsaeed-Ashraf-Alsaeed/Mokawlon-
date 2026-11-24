// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useSyncExternalStore } from "react";
import { savedProjects } from "./CardSaveButton";

/**
 * A project of «الطلبات المحفوظة» that leaves the moment its bookmark is taken off (the app's `SavedRequestsPage._onSavedChanged`:
 * «Un-bookmarking from a card here drops the row without re-reading»). The page's own copy of the saved projects (`savedProjects`, the
 * one the page's bookmarks share, so this asks nothing of its own) says it, and the row comes back if the list refused the unsave (the
 * bookmark puts the project back). Until that copy is read, and where it is not known, the row stays as the server drew it.
 */
export function DropRequestWhenUnsaved({ id, children }: { id: string; children: React.ReactNode }) {
  const ids = useSyncExternalStore(savedProjects.subscribe, savedProjects.snapshot, () => null);
  if (ids !== null && !ids.has(id)) return null;
  return <>{children}</>;
}
