// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The gate in front of `SaveToIdeabookLive`. `/ideas/[id]` is an hourly ISR
 * page, so the Firebase SDK is fetched only when the session cookie says there
 * is somebody with books to save into. See `StartChatButton`.
 *
 * In a build for the new backend (W-4c) the cookie read is the API's sign-in
 * mark (`mk_in`, `@/lib/auth/signedInMark`), as the save toggle's gate reads it,
 * and the Live half asks the API — no Firebase at all.
 */
import { useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { useUidCookie } from "@/lib/auth/uidCookie";
import type { PhotoToSave } from "./ideabookSave/saveSheetEngine";

const Live = dynamic(
  () => import("./SaveToIdeabookLive").then((m) => m.SaveToIdeabookLive),
  { ssr: false },
);

export function SaveToIdeabook({ photo }: { photo: PhotoToSave }) {
  const uid = useUidCookie();
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  if (builtSignIn === "api" ? !marked : !uid) return null;
  return <Live photo={photo} />;
}
