// منصة مقاولون — the code's channel picker, one for every form that sends a code (/login, /join, /request-quote), so
// their words cannot drift apart. Drawn only where the build's engine can text (the new backend's).
import type { Channel } from "./signInEngine";
import { RECAPTCHA_ELEMENT } from "./otpChannel";

/**
 * The app's OtpChannelPicker, word for word: WhatsApp is the tile and is preselected; SMS is the one line under it,
 * real text and never behind a disclosure (Apple's 4.2.3(i), 4 September 2026). Choosing either flips both, so which
 * one is armed is never in doubt.
 */
export function OtpChannelPicker({ channel, onChange, disabled }: {
  channel: Channel;
  onChange: (c: Channel) => void;
  disabled: boolean;
}) {
  return (
    <div className="mt-4" role="radiogroup" aria-label="طريقة استلام كود التحقق">
      <p className="text-sm font-semibold text-ink-muted">طريقة استلام كود التحقق</p>
      <button
        type="button"
        role="radio"
        aria-checked={channel === "whatsapp"}
        disabled={disabled}
        onClick={() => onChange("whatsapp")}
        className={`mt-2 flex w-full items-center justify-between rounded-xl border px-3.5 py-3 transition-colors duration-fast ${
          channel === "whatsapp" ? "border-accent bg-accent/10 font-bold text-accent" : "border-line text-ink-muted"
        }`}
      >
        <span>واتساب</span>
        <span aria-hidden>{channel === "whatsapp" ? "✓" : "○"}</span>
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={channel === "sms"}
        disabled={disabled}
        onClick={() => onChange("sms")}
        className={`mt-1.5 w-full py-2 text-center text-sm ${channel === "sms" ? "font-bold text-accent" : "text-ink-muted underline"}`}
      >
        أو عبر رسالة نصية
      </button>
    </div>
  );
}

/**
 * Where Firebase's invisible reCAPTCHA renders when a text message is asked for (smsEngine). A form keeps it mounted
 * across its phone and code screens: «إعادة إرسال الرمز» on the code screen renders a fresh check into it.
 */
export function SmsAnchor() {
  return <div id={RECAPTCHA_ELEMENT} />;
}
