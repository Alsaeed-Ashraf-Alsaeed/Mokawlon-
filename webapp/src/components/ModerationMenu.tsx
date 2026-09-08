// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The gate in front of `ModerationMenuLive` — see `StartChatButton` for the
 * pattern and `lib/data/cached.ts` for why it matters on these pages.
 *
 * A signed-out visitor sees nothing: both actions need a session (the create
 * rule pins `reporterPhone` to the uid, and a block list is a subtree of an
 * account), and offering a control that immediately bounces to sign-in on
 * pages a crawler hits is noise. The Firebase SDK is fetched only when the
 * session cookie says there is somebody who could actually use it.
 */
import dynamic from "next/dynamic";
import { useUidCookie } from "@/lib/auth/uidCookie";
import type { ReportedContentKind } from "@/lib/models/report";

const Live = dynamic(
  () => import("./ModerationMenuLive").then((m) => m.ModerationMenuLive),
  { ssr: false },
);

export function ModerationMenu(props: {
  reportedPhone: string;
  kind: ReportedContentKind;
  contentId?: string;
  contentSummary?: string;
  canBlock?: boolean;
}) {
  const uid = useUidCookie();
  if (!uid || uid === props.reportedPhone) return null;
  return <Live {...props} />;
}
