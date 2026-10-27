// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The gate in front of `ReportOrBlockApi` — «إبلاغ» and «حظر» on a build for
 * the new backend (W-10a), where `ModerationMenu` is the Firebase build's. A
 * Firebase build renders nothing here.
 *
 * A guest is offered the report, as the app's API build offers one (O1 takes a
 * report from nobody, 0120); a block only with the API's sign-in mark, listened
 * to as every gate that draws by it is, because the list is an account's. The
 * half is loaded after hydration and makes no request until a button is
 * pressed: the page stays one render for everybody.
 */
import { useSyncExternalStore } from "react";
import dynamic from "next/dynamic";

import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import type { ModerationSubject } from "@/lib/models/moderationApi";
import type { ReportedContentKind } from "@/lib/models/report";

const Api = dynamic(
  () => import("./ReportOrBlockApi").then((m) => m.ReportOrBlockApi),
  { ssr: false },
);

export function ReportOrBlock(props: {
  subject: ModerationSubject;
  kind: ReportedContentKind;
  contentId: string;
  contentSummary: string;
}) {
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  if (builtSignIn !== "api") return null;
  return <Api {...props} signed={marked} />;
}
