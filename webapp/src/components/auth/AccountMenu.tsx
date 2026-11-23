// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { AppLink as Link } from "@/components/nav/AppLink";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { dotFromCookie, nafathCookieValue } from "@/lib/nafath";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { forgetOnSignOut } from "@/lib/auth/forgetOnSignOut";
import { SIGNED_IN_MARK, holdsSignIn } from "@/lib/auth/signedInMark";

/**
 * The header's account area.
 *
 * Reads a **cookie**, not Firebase Auth, and that is the whole point: this
 * component sits in the header on every page, so importing `firebase/auth` here
 * pulled the 668 KB Firebase SDK into every static, server-rendered page that
 * never touches Firestore. The cookie carries no authority — `/me` still
 * verifies the HTTP-only session server-side — it only decides whether to draw
 * "حسابي". A guest's "دخول" is the header's call to action since the owner made
 * it the guest's main button (10 Nov 2026, `headerCta`), drawn by `SignInLink`
 * below; this area draws nothing for a guest, so the header does not say
 * "دخول" twice.
 *
 * Firebase is imported lazily, on click, when signing out. That is the one
 * moment the header genuinely needs it, and by then the user has asked for it.
 * (The header's "دخول" links to /login, which Next prefetches. /login's form loads its
 * engine only when it opens, so that prefetch carries no Firebase; before W-1g
 * it carried the SDK to every page a signed-out visitor opened. See `engine.ts`.)
 *
 * A build for the new backend (`builtSignIn`, fixed at build) reads `mk_in`
 * instead, the mark the API sets beside its HttpOnly tokens and clears with
 * them (`@/lib/auth/signedInMark`), and signs out through A5 (`logout`), which
 * ends the sign-in on the server and clears the cookies there. That build never
 * takes the Firebase branch: its click loads A5's chunk and no Firebase code.
 * The branch's imports still ship in this component's chunk, unrun, because
 * the bundler tests `builtSignIn` here when the code runs instead of folding
 * it (measured on production builds, W-1f).
 */

const UID_COOKIE = "mokawlon_uid";

function readUid(): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie.match(/(?:^|;\s*)mokawlon_uid=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : "";
}

/** Whether this browser holds a sign-in, as the build's cookie says: `mk_in` for the new backend, else the uid. Read
 *  at the moment of a tap by an idea's «اطلب عرض سعر لعمل مثل هذا» and a book's «اطلب عروض أسعار من هذا الدفتر» (`RequestLikeThis`). */
export function readSignedIn(): boolean {
  if (typeof document === "undefined") return false;
  return builtSignIn === "api" ? holdsSignIn(document.cookie) : readUid() !== "";
}

// The cookie changes through our own sign-in/out, which reload or navigate,
// so a snapshot read per render is enough — no subscription is needed beyond
// distinguishing server from client. The one change in place, a refresh the API
// refuses clearing the mark (`@/lib/api/auth`), is read at the next render; until
// then «حسابي» leads to /me, which sends the visitor through /login, where there
// is no sign-in left to resume.
let clientReady = 0;
const subscribe = (cb: () => void) => {
  clientReady = 1;
  cb();
  return () => {};
};

/** Whether this browser holds a sign-in, once it can be read: false on the server and during hydration, so the markup
 *  matches what the server sent and swaps after. The header's call to action reads it too (`headerCta`). */
export function useSignedIn(): boolean {
  const ready = useSyncExternalStore(subscribe, () => clientReady, () => 0);
  return ready === 1 && readSignedIn();
}

/** Where «دخول» leads: /login, told to come back here. The filters are part of where you were: `usePathname` alone
 *  dropped them, so signing in from `/contractors?city=…&service=…` returned you to the unfiltered directory and made you
 *  rebuild the search that made you want an account in the first place. */
export function signInHref(pathname: string, search: string): string {
  return `/login?next=${encodeURIComponent(search ? `${pathname}?${search}` : pathname)}`;
}

/** The guest's door, drawn by the header as its call to action (`headerCta`), inside a Suspense boundary as the account
 *  area is: `useSearchParams` would otherwise opt whole static pages out of prerendering. */
export function SignInLink({
  className,
  onClick,
  children,
}: {
  className: string;
  onClick?: () => void;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  return (
    <Link href={signInHref(pathname, search)} spinner={false} onClick={onClick} className={className}>
      {children}
    </Link>
  );
}

export function AccountMenu() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  // 0 on the server and during hydration, 1 afterwards — so the markup matches
  // what the server sent, then swaps once the cookie can actually be read.
  const ready = useSyncExternalStore(
    subscribe,
    () => clientReady,
    () => 0,
  );

  const signedIn = ready && readSignedIn();
  // النفاذ: unverified accounts carry a dot here, the site's answer to the
  // app's bottom-tab dot. Read from the same cookie jar as the phone — see
  // `NAFATH_COOKIE`. Absent means unknown, and unknown draws nothing — which is
  // every new-backend build for now: nothing there writes that cookie yet.
  const nafathDot =
    signedIn && builtSignIn !== "api"
      ? dotFromCookie(
          nafathCookieValue(
            typeof document === "undefined" ? "" : document.cookie,
          ),
        )
      : false;

  // Nothing is drawn until the cookie has been read. Showing "دخول" and
  // swapping it a moment later reads as having been logged out.
  if (!ready) return <span className="w-16" aria-hidden="true" />;

  if (!signedIn) {
    // A guest's «دخول» is the header's call to action beside this (`SignInLink`).
    return null;
  }

  async function signOut() {
    setBusy(true);
    try {
      if (builtSignIn === "api") {
        // A5 ends the sign-in and clears the cookies on the server, the mark
        // with them. Its cookies are HttpOnly, so if it could not do that the
        // person is still signed in, and the button comes back for another try.
        const { logout } = await import("@/lib/api/auth");
        if (!(await logout()).ok) return;
        // Belt and braces, as below: the API has cleared it already.
        document.cookie = `${SIGNED_IN_MARK}=; Max-Age=0; path=/`;
      } else {
        // Lazy: the SDK is only needed to clear the browser's own Firebase
        // session, and only at this moment.
        const [{ getAuth, signOut: fbSignOut }, { firebaseApp }] = await Promise.all([
          import("firebase/auth"),
          import("@/lib/firebase/client"),
        ]);
        await Promise.allSettled([
          fbSignOut(getAuth(firebaseApp)),
          fetch("/api/session", { method: "DELETE" }),
        ]);
        // Belt and braces: the server clears it, this covers a failed request.
        document.cookie = `${UID_COOKIE}=; Max-Age=0; path=/`;
      }
      // Signed out of this browser: the offer drafts kept in it go (the app's resetToGuest → QuoteDrafts.forgetAll).
      await forgetOnSignOut();
      router.replace("/");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex shrink-0 items-center gap-1">
      <Link
        href="/me"
        className="relative rounded-xl px-3.5 py-2 text-[15px] font-medium text-ink-muted transition-colors duration-fast hover:bg-accent-soft hover:text-accent"
      >
        حسابي
        {nafathDot && (
          <span
            className="absolute end-2 top-1.5 block h-2 w-2 rounded-full bg-danger"
            role="img"
            aria-label="هويتك غير موثقة عبر النفاذ الوطني"
          />
        )}
      </Link>
      <button
        type="button"
        onClick={signOut}
        disabled={busy}
        className="rounded-xl px-2.5 py-2 text-sm text-ink-faint transition-colors duration-fast hover:text-ink disabled:opacity-50"
      >
        خروج
      </button>
    </div>
  );
}
