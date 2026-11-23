// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useSyncExternalStore } from "react";
import { dropped, savedContractors } from "./savedContractors";

/**
 * A row of the saved list that leaves the moment its heart is taken off (the app's `SavedContractorsPage._onSavedChanged`:
 * «unsaving from a card here drops the row without re-reading anything»). The page's own copy of the list
 * (`savedContractors`, the one the page's hearts share) says it, so the row goes with no request of its own, and comes back
 * if the list refused the unsave (the heart puts the contractor back). Until that copy is read, and where it is not known
 * (nobody signed in), the row stays as the server drew it.
 */
export function DropWhenUnsaved({ id, children }: { id: string; children: React.ReactNode }) {
  const ids = useSyncExternalStore(savedContractors.subscribe, savedContractors.snapshot, () => null);
  if (dropped(ids, id)) return null;
  return <>{children}</>;
}
