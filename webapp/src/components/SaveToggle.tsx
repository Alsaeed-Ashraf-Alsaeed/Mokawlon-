// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The gate in front of `SaveToggleLive`. Signed-out visitors see nothing either
 * way, so for them there is no reason to fetch the Firebase SDK the Live half
 * needs — which matters most here, because these render on cards, many to a
 * page. See `BumpPropertyViews`.
 */
import dynamic from "next/dynamic";
import { useUidCookie } from "@/lib/auth/uidCookie";
import type { SavedKind } from "@/lib/models/saved";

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
  if (!uid) return null;
  return <Live {...props} />;
}
