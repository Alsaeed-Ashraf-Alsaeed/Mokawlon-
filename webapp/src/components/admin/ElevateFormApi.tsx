// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The moderator step-up on a build for the new backend (W-12a): the six digits
 * from an authenticator app, sent to A7 (POST /auth/elevate), which elevates
 * THIS sign-in for twelve hours. Nothing goes in a token or a cookie:
 * `app_is_moderator()` reads the elevation live on every request, so the page
 * is simply read again — none of Firebase's two-step refresh (ElevateForm).
 * The words and what each answer means are `lib/models/elevate.ts`'s.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiPost } from "@/lib/api/client";
import { elevateAnswered, isStepCode } from "@/lib/models/elevate";
import { keepDigits } from "@/lib/digits";

export function ElevateFormApi() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !isStepCode(code)) return;
    setBusy(true);
    setError("");
    const out = elevateAnswered(await apiPost<{ modUntil: string }>("/auth/elevate", { code }));
    if (out.ok) {
      router.refresh();
      return;
    }
    setError(out.message);
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="mt-7 flex flex-col gap-3">
      <label htmlFor="totp" className="sr-only">
        رمز التحقق
      </label>
      <input
        id="totp"
        name="totp"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        required
        autoFocus
        dir="ltr"
        value={code}
        onChange={(e) => setCode(keepDigits(e.target.value).slice(0, 6))}
        placeholder="000000"
        className="input text-center text-2xl tracking-[0.5em]"
      />
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={busy || !isStepCode(code)} className="btn btn-primary">
        {busy ? "جارٍ التحقق…" : "تأكيد"}
      </button>
    </form>
  );
}
