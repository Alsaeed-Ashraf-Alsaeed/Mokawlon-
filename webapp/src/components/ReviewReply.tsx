// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The gate in front of `ReviewReplyLive` — see `ReviewForm` for why the split
 * exists. Nobody but the reviewed contractor ever loads the SDK for this, and
 * the check is a cookie read, not an auth round-trip.
 */
import dynamic from "next/dynamic";
import { useUidCookie } from "@/lib/auth/uidCookie";

const Live = dynamic(
  () => import("./ReviewReplyLive").then((m) => m.ReviewReplyLive),
  { ssr: false },
);

export function ReviewReply(props: {
  subjectPhone: string;
  subjectName: string;
  reviewId: string;
  raterPhone: string;
}) {
  const uid = useUidCookie();
  if (!uid || uid !== props.subjectPhone) return null;
  return <Live {...props} />;
}
