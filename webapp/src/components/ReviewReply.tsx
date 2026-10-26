// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The gate in front of `ReviewReplyLive` — see `ReviewForm` for why the split
 * exists. Nobody but the reviewed contractor ever loads the SDK for this, and
 * the check is a cookie read, not an auth round-trip.
 *
 * In a build for the new backend (W-6b) the cookie read is the API's sign-in
 * mark (`mk_in`), as the review form's gate reads it. The mark names no
 * account, so the Live half asks whether the visitor is the reviewed contractor
 * (B1, once per page) before it draws anything.
 */
import { useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { useUidCookie } from "@/lib/auth/uidCookie";
import type { ReplySubject, ReplyTarget } from "./reviewReply/replyEngine";

const Live = dynamic(
  () => import("./ReviewReplyLive").then((m) => m.ReviewReplyLive),
  { ssr: false },
);

export function ReviewReply(props: { subject: ReplySubject; review: ReplyTarget }) {
  const uid = useUidCookie();
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  if (builtSignIn === "api" ? !marked : !uid || props.subject.from !== "firestore" || uid !== props.subject.phone) return null;
  return <Live {...props} />;
}
