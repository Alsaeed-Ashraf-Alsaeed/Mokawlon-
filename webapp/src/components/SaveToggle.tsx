// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
 *
 * A CONTRACTOR'S heart there is not this toggle's (`ContractorHeart`): it is the app's one heart (`SaveContractorButton`), which
 * works for a guest too, keeps a guest's in this browser, shares one copy of the list with the cards on the same page, and
 * says the app's words. So for that kind the mark does not gate it: the heart itself draws for a guest and for an account.
 */
import { useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { useUidCookie } from "@/lib/auth/uidCookie";
import type { SavedKind } from "@/lib/models/saved";

const Live = dynamic(
  () => import("./SaveToggleLive").then((m) => m.SaveToggleLive),
  { ssr: false },
);

// Drawn on the client alone (it reads the page's saved list), so nothing of it is in the page's HTML either way.
const Heart = dynamic(
  () => import("./contractors/ContractorHeart").then((m) => m.ContractorHeart),
  { ssr: false },
);

export function SaveToggle(props: {
  kind: SavedKind;
  itemId: string;
  className?: string;
  compact?: boolean;
}) {
  const uid = useUidCookie();
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  if (builtSignIn === "api" && props.kind === "saved") return props.itemId ? <Heart id={props.itemId} look="page" /> : null;
  if (builtSignIn === "api" ? !marked : !uid) return null;
  return <Live {...props} />;
}
