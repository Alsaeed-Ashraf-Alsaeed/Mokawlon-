// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
 *
 * A GUEST SAVES NOTHING (the owner, 24 Nov 2026: «the user can't save anything unless they are signed in»): in that build the button is
 * drawn for a guest too, after hydration only, and a tap says «سجل الدخول لاستخدام حسابك» (the app's `showSaveToIdeabookSheet` shows
 * a guest no sheet) and does nothing else: no sheet, no shelf read, no engine. A Firebase build still draws nothing for a signed-out visitor.
 */
import { useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { useUidCookie } from "@/lib/auth/uidCookie";
import { useHydrated } from "@/lib/useHydrated";
import { saySignInToUse } from "@/components/save/signInToUse";
import type { PhotoToSave } from "./ideabookSave/saveSheetEngine";
import { SaveToIdeabookButton } from "./SaveToIdeabookButton";

const Live = dynamic(
  () => import("./SaveToIdeabookLive").then((m) => m.SaveToIdeabookLive),
  { ssr: false },
);

export function SaveToIdeabook({ photo }: { photo: PhotoToSave }) {
  const uid = useUidCookie();
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  // Not in the server's HTML, nor before hydration says who is looking: a signed-in visitor's browser must not draw a guest's button first.
  const hydrated = useHydrated();
  if (builtSignIn === "api" && !marked) return hydrated ? <GuestIdeabookButton /> : null;
  if (builtSignIn === "api" ? !marked : !uid) return null;
  return <Live photo={photo} />;
}

/** A guest's button: the closed one, and a tap says why nothing is saved (`signedInOrToast`) and does nothing else. */
export function GuestIdeabookButton({ say = saySignInToUse }: { say?: () => void }) {
  return <SaveToIdeabookButton onPress={() => say()} />;
}
