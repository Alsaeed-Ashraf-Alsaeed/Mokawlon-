// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The gate in front of `SaveToggleLive`. Signed-out visitors see nothing either
 * way, so for them there is no reason to fetch the Firebase SDK the Live half
 * needs — which matters most here, because these render on cards, many to a
 * page. See `BumpPropertyViews`.
 *
 * In a build for the new backend (W-2u) the cookie read is the API's sign-in
 * mark (`mk_in`, `@/lib/auth/signedInMark`), as the offer form's gate reads it,
 * and the Live half asks the API — no Firebase at all.
 */
import { useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn } from "@/lib/auth/signedInMark";
import { useUidCookie } from "@/lib/auth/uidCookie";
import type { SavedKind } from "@/lib/models/saved";

// The mark changes only through a sign-in or out, which navigate or reload: nothing to subscribe to.
const subscribe = () => () => {};

const Live = dynamic(
  () => import("./SaveToggleLive").then((m) => m.SaveToggleLive),
  { ssr: false },
);

export function SaveToggle(props: {
  kind: SavedKind;
  itemId: string;
  className?: string;
  compact?: boolean;
}) {
  const uid = useUidCookie();
  const marked = useSyncExternalStore(subscribe, () => holdsSignIn(document.cookie), () => false);
  if (builtSignIn === "api" ? !marked : !uid) return null;
  return <Live {...props} />;
}
