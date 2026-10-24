// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useSyncExternalStore } from "react";

/**
 * The signed-in phone as the `mokawlon_uid` cookie reports it, or "" —
 * WITHOUT loading Firebase.
 *
 * The cookie carries no authority (see `api/session/route.ts`); it exists for
 * weight. `AccountMenu` reads it so the header does not pull the 668 KB
 * Firebase SDK into every static page, and the components that only do
 * something for a signed-in visitor — view counters, the save heart, the
 * message button — use it to decide whether to load the SDK at all (in a build
 * for the new backend the view counters and the save heart read the API's
 * sign-in mark instead: W-2u, W-2x). A signed-out visitor, which is every
 * crawler and most first visits, never fetches it.
 *
 * "" on the server and during hydration, so the markup matches; the real
 * value arrives on the first client render, which is the same moment the
 * Firebase-backed components used to start their own auth restore anyway.
 */
function readUid(): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie.match(/(?:^|;\s*)mokawlon_uid=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : "";
}

// The cookie only changes through our own sign-in/out, which navigate or
// reload, so there is nothing to subscribe to beyond distinguishing server
// from client.
const subscribe = () => () => {};
const serverSnapshot = () => "";

export function useUidCookie(): string {
  return useSyncExternalStore(subscribe, readUid, serverSnapshot);
}
