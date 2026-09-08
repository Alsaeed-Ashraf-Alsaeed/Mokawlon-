// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import dynamic from "next/dynamic";
import { AppLink as Link } from "@/components/nav/AppLink";
import { useUidCookie } from "@/lib/auth/uidCookie";

/**
 * The gate in front of `StartChatButtonLive`.
 *
 * A signed-out visitor gets the same "مراسلة" control, as a plain link to
 * sign in that comes back here — which is all the Live half did for them,
 * after loading the Firebase SDK to find out it should. The SDK is fetched
 * only when the session cookie says there is a conversation to open. See
 * `BumpPropertyViews` for the weight this keeps off the profile page.
 */
const Live = dynamic(
  () => import("./StartChatButtonLive").then((m) => m.StartChatButtonLive),
  { ssr: false },
);

export function StartChatButton(props: {
  otherPhone: string;
  otherName: string;
  projectSummary?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const uid = useUidCookie();
  if (!uid) {
    const next = `/contractor/${encodeURIComponent(props.otherPhone)}`;
    return (
      <Link
        href={`/login?next=${encodeURIComponent(next)}`}
        className={props.className}
      >
        {props.children ?? "مراسلة"}
      </Link>
    );
  }
  return <Live {...props} />;
}
