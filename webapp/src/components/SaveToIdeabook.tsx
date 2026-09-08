// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The gate in front of `SaveToIdeabookLive`. `/ideas/[id]` is an hourly ISR
 * page, so the Firebase SDK is fetched only when the session cookie says there
 * is somebody with books to save into. See `StartChatButton`.
 */
import dynamic from "next/dynamic";
import { useUidCookie } from "@/lib/auth/uidCookie";
import type { IdeaPhoto } from "@/lib/models/idea";

const Live = dynamic(
  () => import("./SaveToIdeabookLive").then((m) => m.SaveToIdeabookLive),
  { ssr: false },
);

export function SaveToIdeabook({ photo }: { photo: IdeaPhoto }) {
  const uid = useUidCookie();
  if (!uid) return null;
  return <Live photo={photo} />;
}
