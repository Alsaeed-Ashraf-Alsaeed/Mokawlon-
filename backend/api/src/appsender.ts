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
//   * THE PERSON NEVER WAITS ON A SLOW GATEWAY (12 Nov: the owner could not sign in; the gateway took longer than the old
//     10 s wait, the route answered 502 send_failed and the app stayed on the number page, while the WhatsApp message
//     ARRIVED). A caller waits for the gateway's VERDICT for `waitMs` (4 s unless set): a refusal, a non-2xx answer or an
//     unreachable gateway inside the wait still throws, so the route still answers 502 send_failed. A gateway that is merely
//     slow does not: `send` resolves, the same request goes on under the ceiling `timeoutMs` (30 s) — a race, not an abort —
//     and its outcome reaches the operator's log, by class, when it comes. The code row is committed before the send and
//     stays valid, and the cooldown stays charged, so a failing gateway still cannot be retried into a flood.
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
    // Legal issue 28-a, batch B (0578): a change of the sign-in number needs a code from each number. The current number's
    // says what entering it does, since after the change that number signs in to nothing; the new number's says who asked,
    // since its holder may have no account and did not ask.
    case 'phone_change_old':
      return `رمز تأكيد تغيير رقم جوالك في مقاولون هو: ${code}\n`
        + 'إدخال هذا الرمز ينقل حسابك إلى رقم جوال جديد، ولن تستطيع بعدها الدخول بهذا الرقم. '
        + 'إن لم يكن هذا طلبك فلا تشارك الرمز مع أحد، ولن يطلبه منك فريق مقاولون أبدًا.\n'
        + `ينتهي خلال ${minutes} دقائق.`;
    case 'phone_change_new':
      return `رمز تأكيد رقم جوالك الجديد في مقاولون هو: ${code}\n`
        + 'طلب صاحب حساب في مقاولون أن يكون هذا الرقم رقم دخوله. إن لم يكن هذا طلبك فتجاهل الرسالة ولا تشارك الرمز مع أحد.\n'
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
  /**
   * The CEILING on one request to the gateway, in ms (APPSENDER_DEFAULT_CEILING_MS unless set): the request is cut there and the
   * outcome reported. The person does not wait this long — see `waitMs`. A ceiling shorter than the wait ends the request
   * inside the wait, which is then a refusal.
   */
  timeoutMs?: number;
  /**
   * How long a caller waits for the gateway's VERDICT, in ms (APPSENDER_DEFAULT_WAIT_MS unless set; the app's own client gives up at
   * 20 s, so this stays far below it). A verdict inside the wait is honoured as it always was; a gateway still silent when it ends
   * does not fail the code — `send` resolves and the request goes on, unobserved by the caller, under `timeoutMs`.
   */
  waitMs?: number;
  fetch?: typeof fetch;
  /**
   * Where a refusal's REASON goes — the operator's console (main.ts), since Fastify's logger stays off. The route
   * answers 502 send_failed and says nothing more; without this a gateway refusing every code is silence. The
   * reason is this file's own words: a status or a verdict, never a key, the phone, the code or the gateway's body.
   */
  report?: (line: string) => void;
}

/** How long a caller waits for the gateway's verdict. The app's client gives up at 20 s (api_client.dart), so this is far below it. */
export const APPSENDER_DEFAULT_WAIT_MS = 4_000;
/** The ceiling on one request to the gateway, after the caller has stopped waiting. */
export const APPSENDER_DEFAULT_CEILING_MS = 30_000;

export function appsenderSender(o: AppsenderOptions): OtpSender {
  const doFetch = o.fetch ?? fetch;
  const minutes = Math.max(1, Math.round(o.codeTtlSeconds / 60));
  const waitMs = o.waitMs ?? APPSENDER_DEFAULT_WAIT_MS;
  const said = (err: unknown): string => (err instanceof AppsenderError ? err.message : 'an unexpected failure');
  return {
    name: 'appsenders',
    async send(phone: string, code: string, channel: Channel, purpose: CodePurpose): Promise<void> {
      const attempt = deliver(phone, code, channel, purpose);
      let slow = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const grace = new Promise<void>((resolve) => { timer = setTimeout(() => { slow = true; resolve(); }, waitMs); });
      try {
        await Promise.race([attempt, grace]);
      } catch (err) {
        // A verdict inside the wait, and it is a refusal: the route answers 502, the operator is told why.
        clearTimeout(timer);
        o.report?.(`appsenders: a ${purpose} code was not sent: ${said(err)}`);
        throw err;
      }
      clearTimeout(timer);
      if (!slow) return;                      // delivered inside the wait
      // The gateway has not answered yet. The code is issued and valid, and the message usually arrives (the owner's two failed
      // sign-ins both did): the caller is released, and the request is left to finish under its own ceiling. Its outcome is
      // reported when it comes — by class, never the code, the number or the gateway's body — and its rejection is handled
      // here so a late refusal can never be an unhandled one. Nothing below touches the request's transaction.
      void attempt.then(
        () => o.report?.(`appsenders: a ${purpose} code was accepted by the gateway late (it had not answered after ${waitMs} ms)`),
        (err: unknown) => o.report?.(`appsenders: a ${purpose} code, released after ${waitMs} ms without a verdict, ended without one: ${said(err)}`
          + (err instanceof AppsenderError && err.message === 'the gateway did not answer in time' ? ' (the message may still have arrived)' : '')),
      );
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
        signal: AbortSignal.timeout(o.timeoutMs ?? APPSENDER_DEFAULT_CEILING_MS),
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
