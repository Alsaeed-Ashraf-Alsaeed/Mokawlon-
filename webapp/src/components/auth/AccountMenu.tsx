// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { AppLink as Link } from "@/components/nav/AppLink";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { dotFromCookie, nafathCookieValue } from "@/lib/nafath";

/**
 * The header's account area.
 *
 * Reads a **cookie**, not Firebase Auth, and that is the whole point: this
 * component sits in the header on every page, so importing `firebase/auth` here
 * pulled the 668 KB Firebase SDK into every static, server-rendered page that
 * never touches Firestore. The cookie carries no authority — `/me` still
 * verifies the HTTP-only session server-side — it only decides whether to draw
 * "دخول" or "حسابي".
 *
 * Firebase is imported lazily, on click, when signing out. That is the one
 * moment the header genuinely needs it, and by then the user has asked for it.
 */

const UID_COOKIE = "mokawlon_uid";

function readUid(): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie.match(/(?:^|;\s*)mokawlon_uid=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : "";
}

// The cookie changes only through our own sign-in/out, which reload or navigate,
// so a snapshot read per render is enough — no subscription is needed beyond
// distinguishing server from client.
let clientReady = 0;
const subscribe = (cb: () => void) => {
  clientReady = 1;
  cb();
  return () => {};
};

export function AccountMenu() {
  const router = useRouter();
  const pathname = usePathname();
  // The filters are part of where you were. `usePathname` alone dropped them,
  // so signing in from `/contractors?city=…&service=…` returned you to the
  // unfiltered directory and made you rebuild the search that made you want an
  // account in the first place. `SiteHeader` puts this component in a Suspense
  // boundary, which is what keeps `useSearchParams` from opting whole static
  // pages out of prerendering.
  const search = useSearchParams().toString();
  const [busy, setBusy] = useState(false);

  // 0 on the server and during hydration, 1 afterwards — so the markup matches
  // what the server sent, then swaps once the cookie can actually be read.
  const ready = useSyncExternalStore(
    subscribe,
    () => clientReady,
    () => 0,
  );

  const phone = ready ? readUid() : "";
  // النفاذ: unverified accounts carry a dot here, the site's answer to the
  // app's bottom-tab dot. Read from the same cookie jar as the phone — see
  // `NAFATH_COOKIE`. Absent means unknown, and unknown draws nothing.
  const nafathDot =
    ready && phone
      ? dotFromCookie(
          nafathCookieValue(
            typeof document === "undefined" ? "" : document.cookie,
          ),
        )
      : false;

  // Nothing is drawn until the cookie has been read. Showing "دخول" and
  // swapping it a moment later reads as having been logged out.
  if (!ready) return <span className="w-16" aria-hidden="true" />;

  if (!phone) {
    return (
      <Link
        href={`/login?next=${encodeURIComponent(search ? `${pathname}?${search}` : pathname)}`}
        className="shrink-0 rounded-xl px-3.5 py-2 text-[15px] font-medium text-ink-muted transition-colors duration-fast hover:bg-accent-soft hover:text-accent"
      >
        دخول
      </Link>
    );
  }

  async function signOut() {
    setBusy(true);
    try {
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
