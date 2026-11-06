// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useSyncExternalStore } from "react";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { loadViewEngine } from "./views/viewChoice";

/**
 * Count this open of a marketplace listing or an announcement, on the new backend (H8, I7; rev11's FEATURE REVIEW 27,
 * F-1): the counts the owner's /me lists and the listing's own page show were fed by no client on the site. As the
 * property's counter does on this build (`BumpPropertyViews`): signed-in viewers only, by the API's id; the server
 * counts once per viewer per day and leaves the owner's own view out, so neither is asked here. Rendered by the two
 * pages only in a build for the new backend, so a Firebase build loads none of it.
 */
export function BumpAdvertViews({ kind, id }: { kind: "listing" | "ad"; id: string }) {
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  useEffect(() => {
    if (!marked || !id) return;
    void loadViewEngine().then((engine) => (kind === "listing" ? engine.listing(id) : engine.ad(id)));
  }, [marked, kind, id]);
  return null;
}
