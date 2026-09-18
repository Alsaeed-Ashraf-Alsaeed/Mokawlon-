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
 */
import dynamic from "next/dynamic";
import { useUidCookie } from "@/lib/auth/uidCookie";

const Live = dynamic(
  () => import("./ReviewFormLive").then((m) => m.ReviewFormLive),
  { ssr: false },
);

export function ReviewForm(props: {
  subjectPhone: string;
  subjectName: string;
}) {
  const uid = useUidCookie();
  if (!uid || uid === props.subjectPhone) return null;
  return <Live {...props} />;
}
