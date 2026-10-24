// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect } from "react";
import { loadViewEngine } from "./views/viewChoice";

/**
 * Counts this open of a property, the way the app counts one — signed-in
 * viewers only, once each, and the owner's own opens do not count.
 *
 * The build's engine counts it (W-2x, `views/viewChoice.ts`). Firebase's writes
 * `properties/{propertyId}` and reads the owner from that document first — the
 * wrapper used to receive `ownerPhone`, which put the owner's LOGIN number into
 * the page's HTML for every visitor including crawlers (see `BumpPropertyViews`).
 * The new backend's asks the API (G11), which counts once per viewer per day and
 * knows the owner itself. Firebase's guards the tab first (`views/firstInTab.ts`); the server's
 * once a day is the new backend's only guard.
 */
export function BumpPropertyViewsLive({ propertyId }: { propertyId: string }) {
  useEffect(() => {
    void loadViewEngine().then((engine) => engine.property(propertyId));
  }, [propertyId]);

  return null;
}
