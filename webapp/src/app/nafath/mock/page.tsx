// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { notFound } from "next/navigation";
import { signInFrom } from "@/lib/auth/signInMode";
import { mockConsentAllowed } from "@/lib/nafath";
import { MockConsent } from "./MockConsent";

/**
 * The stand-in for the National Single Sign-On consent screen.
 *
 * It exists so the whole flow — start, redirect, consent, callback, badge — is
 * real code running end to end while the credentials are still months away.
 * Nothing here is a shortcut around the server: this page cannot grant
 * anything. It only sends the browser back to the callback of the server that
 * started the verification, with the state it was given — Firebase's
 * `nafathCallback`, or on the new backend T2, `/api/v1/nafath/callback` on this
 * site's own origin (MockConsent) — and the callback refuses a state it did not
 * issue, has already spent, or issued for a different provider.
 *
 * It is styled plainly and says what it is, in Arabic and in English, because a
 * convincing imitation of a government identity screen is the wrong thing to
 * have on the open internet.
 *
 * ## Why it 404s unless `NAFATH_ALLOW_MOCK` permits it, by the server's rule
 *
 * Saying what it is was not enough. This page cannot grant anything — the
 * callback refuses a state it did not issue — so the risk was never technical.
 * It is that a page headed «محاكاة النفاذ الوطني» sits on mokawlon.com while
 * the Authority is reviewing this platform for, among other things, whether it
 * integrates with النفاذ at all. Nobody reading it in that context is obliged
 * to read the disclaimer first.
 *
 * The gate is deliberately **the same environment variable the server uses,
 * read by that server's rule** (`mockConsentAllowed` in `lib/nafath.ts`): on
 * Firebase any value, as `providerFor` in `backend/functions/nafath.js` reads it;
 * on the new backend only 1, true or yes, as the API's `providerFromEnv` reads
 * it. One name, and on each build the meaning of the server it starts on: the
 * mock exists only where somebody has explicitly permitted it, and production
 * permits it nowhere. It is read on the server, so it is a plain environment
 * variable rather than a `NEXT_PUBLIC_` one — nothing about the mock should be
 * legible from a shipped bundle.
 */
export const dynamic = "force-dynamic";

export const metadata = {
  title: "محاكاة النفاذ الوطني — بيئة اختبار",
  robots: { index: false, follow: false },
};

export default async function NafathMockPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; nonce?: string }>;
}) {
  // The server's own reading of "yes", on each build (`mockConsentAllowed`).
  // Two guards that agree on when the mock exists but disagree on what counts
  // as "yes" is worse than one: on the new backend `NAFATH_ALLOW_MOCK=false`
  // showed this screen while T1 refused to start (the W-3d review's F1).
  if (!mockConsentAllowed(process.env, signInFrom(process.env))) notFound();

  const { state = "", nonce = "" } = await searchParams;
  return <MockConsent state={state} nonce={nonce} />;
}
