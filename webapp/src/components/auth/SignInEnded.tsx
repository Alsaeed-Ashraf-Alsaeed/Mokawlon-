// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The page's one sentence for a sign-in the API ended in place (the W-2z review's F3), under the header on every page.
 *
 * A gate drawn for a signed-in visitor — the offer form, the save toggle — draws a signed-out visitor's once a refresh
 * is refused (`@/lib/api/auth`, refresh), and without this nothing said why: the offer form's typed terms simply gave
 * way to «سجّل الدخول وقدّم عرضك», and a toggle vanished. The app says it once, for the whole app, whatever ended the
 * session: ApiClient ends it on any refusal of its refresh and its teardown tells that code's own sentence
 * (session_teardown.dart, «تم تسجيل الخروج من هذا الجهاز، سجّل دخولك مرة أخرى» or «انتهت الجلسة، سجّل دخولك مرة أخرى»),
 * and only on a device that held a sign-in. So here: told by `onSignInEnded` with the refusal's code, it says that
 * code's sentence, in the app's words, when this page was drawn holding the API's mark — a guest whose press costs a
 * refused refresh is told nothing, and a second tab whose cookies another tab's refusal cleared is told too (its own
 * refusal is token_invalid). A sign-out the person chose tells no end in the tab that chose it; another tab drawn
 * holding the mark meets no cookie at its next refresh and is told token_invalid's sentence, which is true there (the
 * app has no second tab). The sentence goes with the next page.
 *
 * A reader of the mark that is not a gate: it reads it when a page is drawn, to know whether there was a sign-in to end.
 */
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, onSignInEnded } from "@/lib/auth/signedInMark";

export function SignInEnded() {
  const pathname = usePathname();
  const [said, setSaid] = useState<string | null>(null);
  const held = useRef(false);
  useEffect(() => {
    if (builtSignIn !== "api") return;
    held.current = holdsSignIn(document.cookie);
    setSaid(null);
  }, [pathname]);
  useEffect(() => {
    if (builtSignIn !== "api") return;
    return onSignInEnded((code) => {
      if (!held.current) return;
      held.current = false;
      // The sentences load only when there is one to say: they come with the whole of the sign-in table, and every page
      // carries this component.
      void import("@/lib/api/messages").then((m) => setSaid(m.SIGN_IN_MESSAGES[code] ?? m.SIGN_IN_MESSAGES.session_revoked));
    });
  }, []);
  if (!said) return null;
  return (
    <div role="status" className="border-b border-line bg-tint">
      <p className="mx-auto max-w-wide px-5 py-2 text-sm font-semibold text-ink sm:px-8 lg:px-10">{said}</p>
    </div>
  );
}
