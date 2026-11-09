// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * A signed-out visitor's «اتصال» and «واتساب» on a contractor's profile ask them to sign in, as the app's do
 * (each_worker_page.dart, `_externalContactButton`: a guest's tap shows «الرجاء تسجيل الدخول للتواصل مع المقاول»
 * and opens nothing). The owner, 9 November 2026: "yes it should ask for sign in".
 *
 * The links stay links, drawn by the page on the server: the profile is one hourly render for every visitor, so who
 * is signed in is read in the browser, at the tap, from the build's sign-in cookie (`readSignedIn`). A guest's tap is
 * stopped before the dialler or WhatsApp opens, and the app's line comes up below the buttons with the way to sign in
 * and come back. A signed-in tap goes through untouched, and the lead counter around it (`ContactLead`) hears it as
 * before. The number itself stays public, as the API publishes it to the app's guests (owner decision AQ): what the
 * sign-in guards is the action, as in the app.
 */
import { useState } from "react";

import { readSignedIn } from "@/components/auth/AccountMenu";
import { AppLink as Link } from "@/components/nav/AppLink";

/** The app's toast, word for word (each_worker_page.dart). */
export const SIGN_IN_TO_CONTACT = "الرجاء تسجيل الدخول للتواصل مع المقاول";

export function SignInToContact({
  back,
  className,
  children,
}: {
  /** Where sign-in returns to: the profile's own address. */
  back: string;
  className?: string;
  children: React.ReactNode;
}) {
  const [asked, setAsked] = useState(false);

  // Capture, before the link acts: a `tel:` can take the tab away before a bubbled handler runs (as `ContactLeadApi`
  // listens). A middle click opens a link too, as `auxclick`.
  function stop(e: React.MouseEvent) {
    const on = e.target as { closest?: (selector: string) => unknown } | null;
    if (!on?.closest?.("a[href]")) return;
    if (readSignedIn()) return;
    e.preventDefault();
    setAsked(true);
  }

  return (
    <div className={className}>
      <div className={className} onClickCapture={stop} onAuxClickCapture={stop}>
        {children}
      </div>
      {asked && (
        <p role="status" className="text-center text-sm text-ink-muted">
          {SIGN_IN_TO_CONTACT}{" "}
          <Link href={`/login?next=${encodeURIComponent(back)}`} className="font-bold text-accent underline">
            تسجيل الدخول
          </Link>
        </p>
      )}
    </div>
  );
}
