// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { MockConsent } from "./MockConsent";

/**
 * The stand-in for the National Single Sign-On consent screen.
 *
 * It exists so the whole flow — start, redirect, consent, callback, badge — is
 * real code running end to end while the credentials are still months away.
 * Nothing here is a shortcut around the server: this page cannot grant
 * anything. It only sends the browser back to `nafathCallback` with the state
 * it was given, and the callback refuses a state it did not issue, has already
 * spent, or issued for a different provider.
 *
 * It is styled plainly and says what it is, in Arabic and in English, because a
 * convincing imitation of a government identity screen is the wrong thing to
 * have on the open internet — and this route is reachable whether or not the
 * mock provider is enabled.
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
  const { state = "", nonce = "" } = await searchParams;
  return <MockConsent state={state} nonce={nonce} />;
}
