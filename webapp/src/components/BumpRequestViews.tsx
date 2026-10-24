// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { useUidCookie } from "@/lib/auth/uidCookie";

/**
 * The gate in front of `BumpRequestViewsLive` — see `BumpPropertyViews` for
 * why the counter's engine is loaded only once a session cookie says there is
 * somebody to count: Firebase's uid cookie, or in a build for the new backend
 * the API's sign-in mark (W-2x).
 */
const Live = dynamic(
  () => import("./BumpRequestViewsLive").then((m) => m.BumpRequestViewsLive),
  { ssr: false },
);

/** `requestKey`: what the project is counted by — Firebase's `customerPhone|date`, or the API's project id. */
export function BumpRequestViews(props: { requestKey: string }) {
  const uid = useUidCookie();
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  if (builtSignIn === "api" ? !marked : !uid) return null;
  return <Live {...props} />;
}
