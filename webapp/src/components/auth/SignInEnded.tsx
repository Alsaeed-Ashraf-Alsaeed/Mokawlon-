// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
 * app has no second tab). The sentence goes with the next page, and so does one whose table arrives after the page
 * changed: it was this page's end, and the next page holds no sign-in to have ended. "Changed" is counted by visit, not
 * by path: a person who leaves and comes back to the same listing before the table lands is on a page drawn after the
 * end, with no sign-in on it, and a path compared would match again (the N4/N5 review's R2).
 *
 * The status is in an API build's page from its first paint, empty, and the sentence fills it: a live region is
 * announced when what it holds changes, and one inserted already holding its text often is not (screen readers differ).
 * Empty, it draws nothing.
 *
 * A reader of the mark that is not a gate: it reads it when a page is drawn, to know whether there was a sign-in to end.
 */
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { forgetOnSignOut } from "@/lib/auth/forgetOnSignOut";
import { holdsSignIn, onSignInEnded } from "@/lib/auth/signedInMark";

export function SignInEnded() {
  const pathname = usePathname();
  const [said, setSaid] = useState<string | null>(null);
  const held = useRef(false);
  /** Every page drawn is a new visit; the end's table is said only on the visit that was told it. */
  const visit = useRef(0);
  useEffect(() => {
    if (builtSignIn !== "api") return;
    visit.current += 1;
    held.current = holdsSignIn(document.cookie);
    setSaid(null);
  }, [pathname]);
  useEffect(() => {
    if (builtSignIn !== "api") return;
    return onSignInEnded((code) => {
      if (!held.current) return;
      held.current = false;
      // The API ended it: the local half of the sign-out is the same as a press on «خروج» (the app's resetToGuest), except the unsent hearts,
      // which stay for this account's next sign-in (the person did not leave).
      void forgetOnSignOut({ presses: false });
      const endedOn = visit.current;
      // The sentences load only when there is one to say: they come with the whole of the sign-in table, and every page
      // carries this component.
      void import("@/lib/api/messages").then((m) => {
        if (visit.current !== endedOn) return;
        setSaid(m.SIGN_IN_MESSAGES[code] ?? m.SIGN_IN_MESSAGES.session_revoked);
      });
    });
  }, []);
  if (builtSignIn !== "api") return null;
  return (
    <div role="status">
      {said ? (
        <div className="border-b border-line bg-tint">
          <p className="mx-auto max-w-wide px-5 py-2 text-sm font-semibold text-ink sm:px-8 lg:px-10">{said}</p>
        </div>
      ) : null}
    </div>
  );
}
