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
import { useCallback, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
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

/**
 * Whether this is the client, and whether hydration has finished.
 *
 * The dismissal lives in browser storage, which the server cannot see. Reading
 * it during the server render — or during hydration — would either flash the
 * prompt at somebody who turned it off, or make the two renders disagree.
 *
 * `useSyncExternalStore` is how this codebase already answers that question:
 * `AccountMenu` does the same for the sign-in cookie, and for the same reason.
 * The alternative, an effect that calls `setState`, is a second render pass to
 * discover something that was knowable at first client render — which is why
 * `react-hooks/set-state-in-effect` treats it as an error rather than a style
 * note.
 */
const subscribeToNothing = () => () => {};
const onClient = () => true;
const onServer = () => false;

export function NafathPrompt({
  phone,
  verified,
  gate,
}: {
  phone: string;
  verified: boolean;
  gate: NafathGate;
}) {
  const hydrated = useSyncExternalStore(
    subscribeToNothing,
    onClient,
    onServer,
  );
  const [never, setNever] = useState(false);
  /// Set by `close()` only. Storage is the durable record; this is what makes
  /// the dialog disappear in the same frame it was dismissed.
  const [closed, setClosed] = useState(false);
  /// Portalled, the dialog comes after the footer's links in <body>, so the
  /// page's order no longer brings Tab to it early: focus moves into it when it
  /// opens, as the header's drawer does. A stable callback, so it runs when the
  /// dialog mounts and not again when the checkbox re-renders it.
  const focusOnOpen = useCallback((dialog: HTMLDivElement | null) => {
    dialog?.focus();
  }, []);

  if (!hydrated || closed) return null;

  // Read during render rather than in an effect. It is a pure read of browser
  // storage, wrapped in its own try/catch, and it only happens while the prompt
  // could still be on screen.
  const { dismissedForever, dismissedThisSession } = readDismissal(phone);
  if (!shouldPrompt({ verified, dismissedForever, dismissedThisSession })) {
    return null;
  }

  const copy = nafathCopy(gate);

  function close() {
    if (never) dismissForever(phone);
    else dismissForSession(phone);
    setClosed(true);
  }

  // Portalled to <body>, like the header's drawer. Inside the page, the
  // wrapper's entrance animation transforms it for --duration-slow, and a
  // transformed element is the containing block of a fixed one: the prompt
  // opens while that runs (after signing in, the account page mounts it at
  // once), and inside the wrapper it would be sized to the page until the
  // animation ends, its card below the window on a long one.
  //
  // Fixed to the window, the overlay scrolls its own content, which the page
  // used to do for it. The inner box keeps the card at the bottom (centred
  // from `sm` up) while it fits; a card taller than the window, on a phone held
  // sideways or with the text enlarged, starts at the top and scrolls instead.
  return createPortal(
    <div
      ref={focusOnOpen}
      role="dialog"
      aria-modal="true"
      aria-labelledby="nafath-prompt-title"
      tabIndex={-1}
      className="fixed inset-0 z-50 overflow-y-auto bg-ink/40 outline-none"
    >
      <div className="flex min-h-full items-end justify-center p-4 sm:items-center">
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
    </div>,
    document.body,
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
