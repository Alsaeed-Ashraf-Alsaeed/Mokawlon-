// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The moderator step-up: six digits from an authenticator app.
 *
 * ## Why /admin asks for a second thing at all
 *
 * A moderator is a phone number — `MODERATOR_PHONES`, the same list in five
 * places — and the only proof of a phone number in this product is a code sent
 * to it. So a SIM swap, or a WhatsApp takeover, was the whole admin surface:
 * the complaints register with every complainant's name, phone and national ID,
 * the verification queue with contractors' commercial registrations, and the
 * takedown controls over everyone's content.
 *
 * `elevateModerator` checks the code against a secret in `serverConfig` — which
 * `firestore.rules` denies to every client in both directions — and writes a
 * `modUntil` claim that lasts twelve hours.
 *
 * ## The two-step refresh, which is the part that is easy to get wrong
 *
 * The claim lands on the Firebase user record, not on the token already in this
 * browser. So:
 *
 *   1. `getIdToken(true)` — force a refresh, or the SDK keeps presenting the
 *      token it minted at sign-in, which does not carry the claim. Firestore
 *      reads from the phone app would still be refused.
 *   2. POST `/api/session` — re-mint the session cookie. `createSessionCookie`
 *      bakes claims in at mint time, so without this every Server Component
 *      goes on seeing the un-elevated session and `/admin` bounces straight
 *      back here.
 *
 * Then a refresh, so the page re-renders against the new cookie.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { getFunctions, httpsCallable, type FunctionsError } from "firebase/functions";
import { auth, firebaseApp } from "@/lib/firebase/client";
import { ELEVATE_COPY } from "@/lib/models/elevate";

/** Matches `TRIGGER_REGION` in `backend/functions/index.js`. */
const REGION = "us-central1";

// The words are lib/models/elevate.ts's, shared with the new backend's half (ElevateFormApi), keyed here by the
// callable's codes.
const MESSAGES: Record<string, string> = {
  wrong_code: ELEVATE_COPY.wrongCode,
  not_enrolled: ELEVATE_COPY.notEnrolledFirebase,
  "permission-denied": ELEVATE_COPY.wrongCode,
  "failed-precondition": ELEVATE_COPY.notEnrolledFirebase,
  unauthenticated: ELEVATE_COPY.sessionOver,
  too_many_attempts: ELEVATE_COPY.tooMany,
  "resource-exhausted": ELEVATE_COPY.tooMany,
};

export function ElevateForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || code.trim().length !== 6) return;
    setBusy(true);
    setError("");
    try {
      const call = httpsCallable(
        getFunctions(firebaseApp, REGION),
        "elevateModerator",
      );
      await call({ code: code.trim() });

      const user = auth.currentUser;
      if (!user) throw new Error("unauthenticated");
      // Step 1: a token that actually carries the new claim.
      const idToken = await user.getIdToken(true);
      // Step 2: a cookie minted from it, or the server never sees the claim.
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      });
      if (!res.ok) throw new Error("session");

      router.refresh();
    } catch (err) {
      const code = (err as FunctionsError)?.message ??
        (err as FunctionsError)?.code ?? "";
      setError(
        MESSAGES[code] ??
          MESSAGES[(err as FunctionsError)?.code ?? ""] ??
          ELEVATE_COPY.failed,
      );
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-7 flex flex-col gap-3">
      <label htmlFor="totp" className="sr-only">
        رمز التحقق
      </label>
      <input
        id="totp"
        name="totp"
        // `inputMode` and `autoComplete` so a phone shows the number pad and
        // iOS offers the code from the authenticator app directly.
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        required
        autoFocus
        dir="ltr"
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
        placeholder="000000"
        className="input text-center text-2xl tracking-[0.5em]"
      />
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={busy || code.length !== 6}
        className="btn btn-primary"
      >
        {busy ? "جارٍ التحقق…" : "تأكيد"}
      </button>
    </form>
  );
}
