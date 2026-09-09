"use client";
// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Two surfaces for one fact, and the difference between them is the point.
 *
 * `NafathPrompt` is the introduction: it appears once after signing in, and it
 * can be dismissed — «تخطٍّ الآن» for this visit, or «لا تظهر هذه الرسالة مرة
 * أخرى» for good on this device.
 *
 * `NafathBanner` is the standing reminder. It is NOT dismissible, because it is
 * the honest state of the account rather than a message about it — an
 * unverified publisher will eventually be refused at publish time, and hiding
 * that until the refusal would be the unkind way to tell them.
 *
 * Both are hidden the moment the badge exists, and both are read-only: the flag
 * is server-owned and nothing here can write it.
 */
import { useEffect, useState } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import {
  dismissForSession,
  dismissForever,
  nafathCopy,
  readDismissal,
  shouldPrompt,
  type NafathGate,
} from "@/lib/nafath";

export function NafathBanner({
  verified,
  gate,
}: {
  verified: boolean;
  gate: NafathGate;
}) {
  if (verified) return null;
  const copy = nafathCopy(gate);
  return (
    <div className="card mb-6 border-warning/40 bg-warning/5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-semibold text-ink">{copy.title}</p>
          <p className="mt-1 text-sm leading-7 text-ink-muted">{copy.body}</p>
        </div>
        <Link href="/me/nafath" className="btn btn-primary shrink-0">
          {copy.cta}
        </Link>
      </div>
    </div>
  );
}

export function NafathPrompt({
  phone,
  verified,
  gate,
}: {
  phone: string;
  verified: boolean;
  gate: NafathGate;
}) {
  // Rendered only after mount: the dismissal lives in browser storage, which
  // the server cannot see, so deciding on the server would flash the prompt at
  // somebody who has already turned it off.
  const [open, setOpen] = useState(false);
  const [never, setNever] = useState(false);

  useEffect(() => {
    const { dismissedForever, dismissedThisSession } = readDismissal(phone);
    setOpen(shouldPrompt({ verified, dismissedForever, dismissedThisSession }));
  }, [phone, verified]);

  if (!open) return null;
  const copy = nafathCopy(gate);

  function close() {
    if (never) dismissForever(phone);
    else dismissForSession(phone);
    setOpen(false);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="nafath-prompt-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-4 sm:items-center"
    >
      <div className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl">
        <p id="nafath-prompt-title" className="text-h3 font-bold text-ink">
          {copy.title}
        </p>
        <p className="mt-3 text-sm leading-8 text-ink-muted">{copy.body}</p>

        <Link href="/me/nafath" className="btn btn-primary mt-6 w-full">
          {copy.cta}
        </Link>

        <label className="mt-5 flex items-center gap-3 text-sm text-ink-muted">
          <input
            type="checkbox"
            checked={never}
            onChange={(e) => setNever(e.target.checked)}
          />
          لا تظهر هذه الرسالة مرة أخرى
        </label>

        <button type="button" onClick={close} className="btn btn-outline mt-3 w-full">
          تخطٍّ الآن
        </button>
      </div>
    </div>
  );
}

/**
 * The publish interception.
 *
 * Rendered **instead of** the composer, not over it: a form that collects
 * twenty fields and refuses at the last button is the arrangement that wastes
 * the most of somebody's evening.
 *
 * It appears only when `requiredForPublishers` is on, which is not today. While
 * the gate is off an unverified publisher sees `NafathBanner` above a working
 * form instead — an invitation, not a wall, because the rules would let the
 * write through and the product must not claim otherwise.
 */
export function NafathPublishBlock({ gate }: { gate: NafathGate }) {
  const copy = nafathCopy(gate);
  return (
    <div className="card border-danger/30 bg-danger/5 p-6">
      <p className="text-h3 font-bold text-ink">{copy.title}</p>
      <p className="mt-3 text-sm leading-8 text-ink-muted">{copy.blocked}</p>
      <p className="mt-2 text-sm leading-8 text-ink-muted">
        تشترط الهيئة العامة للعقار (المادة الثامنة/٢) توثيق هوية كل من ينشر
        إعلاناً عقارياً عبر النفاذ الوطني الموحد.
      </p>
      <Link href="/me/nafath" className="btn btn-primary mt-6">
        {copy.cta}
      </Link>
    </div>
  );
}
