// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The gate in front of `ReviewFormLive`.
 *
 * A signed-out visitor gets nothing at all — not a sign-in prompt, because
 * eligibility to review is not something signing in confers: it depends on
 * having actually hired this contractor. Prompting everyone to sign in and then
 * showing them nothing would be worse than staying quiet.
 *
 * The point of the split is weight. `/contractor/[address]` is a static, hourly
 * ISR page and the crawler's main target; the 668 KB Firebase SDK is fetched
 * only when the session cookie says there is somebody who might be eligible.
 * Same shape as `StartChatButton`.
 *
 * In a build for the new backend (W-6a) the cookie read is the API's sign-in
 * mark (`mk_in`, `@/lib/auth/signedInMark`), as the save toggle's gate reads it,
 * and the Live half asks the API — no Firebase at all. The mark names no
 * account, so one's own profile is told by B7, which names no job there.
 */
import { useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { useUidCookie } from "@/lib/auth/uidCookie";
import type { ReviewSubject } from "./reviewForm/reviewFormEngine";

const Live = dynamic(
  () => import("./ReviewFormLive").then((m) => m.ReviewFormLive),
  { ssr: false },
);

export function ReviewForm(props: {
  subject: ReviewSubject;
  subjectName: string;
}) {
  const uid = useUidCookie();
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  if (builtSignIn === "api" ? !marked : !uid || (props.subject.from === "firestore" && uid === props.subject.phone)) return null;
  return <Live {...props} />;
}
