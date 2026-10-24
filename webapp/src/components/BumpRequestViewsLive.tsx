// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect } from "react";
import { loadViewEngine } from "./views/viewChoice";

/**
 * Counts this open of a request, the way the app counts one.
 *
 * Signed-in viewers only: an anonymous visitor's view does not add, which is
 * also why this cannot run on the server — a write there would count every
 * crawler hit as an audience. Firebase's engine dedupes per tab (`views/firstInTab.ts`); the new backend's
 * leaves it to the server, which counts an account once a day.
 *
 * The build's engine counts it (W-2x, `views/viewChoice.ts`): Firebase's
 * increments the document at `customerPhone|date`; the new backend's asks the
 * API (D8) by the project's id, as the app's API build does.
 */
export function BumpRequestViewsLive({ requestKey }: { requestKey: string }) {
  useEffect(() => {
    void loadViewEngine().then((engine) => engine.request(requestKey));
  }, [requestKey]);

  return null;
}
