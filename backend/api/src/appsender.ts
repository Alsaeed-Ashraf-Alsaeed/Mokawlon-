// منصة مقاولون — the WhatsApp gateway the old backend sent every code through (owner, 7 Nov, first-hand:
// "appsender sould work in the new backend like the old one"; "app sender for the whatsapp and firebase for sms").
//
// The old sender is `sendViaAppsenders` in backend/functions/index.js, and this is it, call for call:
//   * POST, form-urlencoded, to APPSENDER_URL (https://appsenders.com/api/create-message unless set), with
//     {appkey, authkey, to, message} — `to` is the number's DIGITS, 9665…, no plus: the old handler passed
//     `normalizePhone`'s digits, and that is the form the gateway has been answering;
//   * a non-2xx answer is a failure;
//   * a 200 is a delivery only when the body's `message_status` (or `status`) is empty or one of success, sent,
//     queued, true, ok: Appsenders answers 200 with its real verdict in the body;
//   * the sign-in text is the old one, word for word, its minutes read from THIS API's code lifetime.
//
// What is new, and why:
//   * `purpose` chooses the text (otp-sender.ts's header): a contact proof and an account deletion each say what the
//     code does, and neither ever falls back to the sign-in text. Appsenders takes free text, so there is no Meta
//     template standing in the way (YOUR-STEPS BF).
//   * The channel is WhatsApp only. SMS is Firebase's (owner, 7 Nov), and A1 refuses it before a code is issued;
//     a caller that asks this sender for SMS anyway is refused here too, rather than sent by WhatsApp unasked.
//   * A gateway that does not answer within the timeout is a failure (502 send_failed), not a hung sign-in.
//   * A thrown error carries the HTTP status or the gateway's verdict word and nothing else: never a key, never the
//     phone, never the code, never the gateway's body — its readers are the API's log (redaction is an audience
//     question: the log's readers are not the code's).
//
// Tests run against a stand-in gateway only, never appsenders.com: a real send needs the owner's keys on the server.
import type { Channel } from '../../core/src/auth.ts';
import type { CodePurpose, OtpSender } from './otp-sender.ts';

export const APPSENDER_DEFAULT_URL = 'https://appsenders.com/api/create-message';

/** The words of each code's message. `{code}` and `{minutes}` are filled in; nothing else is. */
export function appsenderMessage(purpose: CodePurpose, code: string, minutes: number): string {
  switch (purpose) {
    case 'sign_in':
      return `رمز التحقق الخاص بك في مقاولون هو: ${code}\nينتهي خلال ${minutes} دقائق. لا تشاركه مع أحد.`;
    case 'contact_proof':
      return `رمز تأكيد رقم التواصل في مقاولون هو: ${code}\n`
        + 'طلب أحد المقاولين إظهار هذا الرقم للتواصل على صفحته. إن لم يكن هذا طلبك فتجاهل الرسالة ولا تشارك الرمز مع أحد.\n'
        + `ينتهي خلال ${minutes} دقائق.`;
    case 'account_delete':
      return `رمز تأكيد حذف حسابك في مقاولون هو: ${code}\n`
        + 'إدخال هذا الرمز يحذف حسابك. لا تشاركه مع أحد، ولن يطلبه منك فريق مقاولون أبدًا.\n'
        + `ينتهي خلال ${minutes} دقائق.`;
    default: {
      const never: never = purpose;
      throw new Error(`no message for purpose ${String(never)}`);
    }
  }
}

/** The verdict words a 200 may carry and still be a delivery (the old sender's list). */
const DELIVERED = new Set(['', 'success', 'sent', 'queued', 'true', 'ok']);

export class AppsenderError extends Error {
  override name = 'AppsenderError';
}

export interface AppsenderOptions {
  url: string;
  appKey: string;
  authKey: string;
  /** The API's code lifetime, in seconds; the message says it in minutes. */
  codeTtlSeconds: number;
  timeoutMs?: number;
  fetch?: typeof fetch;
  /**
   * Where a refusal's REASON goes — the operator's console (main.ts), since Fastify's logger stays off. The route
   * answers 502 send_failed and says nothing more; without this a gateway refusing every code is silence. The
   * reason is this file's own words: a status or a verdict, never a key, the phone, the code or the gateway's body.
   */
  report?: (line: string) => void;
}

export function appsenderSender(o: AppsenderOptions): OtpSender {
  const doFetch = o.fetch ?? fetch;
  const minutes = Math.max(1, Math.round(o.codeTtlSeconds / 60));
  return {
    name: 'appsenders',
    async send(phone: string, code: string, channel: Channel, purpose: CodePurpose): Promise<void> {
      try {
        await deliver(phone, code, channel, purpose);
      } catch (err) {
        o.report?.(`appsenders: a ${purpose} code was not sent: ${err instanceof AppsenderError ? err.message : 'an unexpected failure'}`);
        throw err;
      }
    },
  };
  async function deliver(phone: string, code: string, channel: Channel, purpose: CodePurpose): Promise<void> {
    if (channel !== 'whatsapp') throw new AppsenderError('appsenders sends WhatsApp only');
    const body = new URLSearchParams({ appkey: o.appKey, authkey: o.authKey, to: phone.replace(/\D/g, ''), message: appsenderMessage(purpose, code, minutes) });
    let res: Response;
    try {
      res = await doFetch(o.url, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body,
        signal: AbortSignal.timeout(o.timeoutMs ?? 10_000),
        redirect: 'error',
      });
    } catch (err) {
      throw new AppsenderError((err as { name?: string } | null)?.name === 'TimeoutError' ? 'the gateway did not answer in time' : 'the gateway could not be reached');
    }
    const text = await res.text().catch(() => '');
    if (!res.ok) throw new AppsenderError(`the gateway answered HTTP ${res.status}`);
    let payload: Record<string, unknown> = {};
    try { const p = JSON.parse(text); if (p && typeof p === 'object') payload = p as Record<string, unknown>; } catch { /* a 200 with no JSON carries no verdict */ }
    const verdict = String(payload.message_status || payload.status || '').toLowerCase();
    if (!DELIVERED.has(verdict)) throw new AppsenderError('the gateway refused the message');
  }
}
