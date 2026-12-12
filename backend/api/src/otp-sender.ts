// منصة مقاولون — how a sign-in code reaches a phone.
//
// A seam. The real sender is the paid WhatsApp gateway the old backend used (functions/index.js,
// Appsenders), ported as `appsender.ts` (owner, 7 Nov: OTP_SENDER=appsenders, its two keys on the
// server). SMS is not a sender here: it is Firebase's (owner, 7 Nov), and A1 refuses it. Beside it:
//
//  - `appsenders` posts each code to the gateway with its purpose's own words (`appsender.ts`).
//  - `log` hands the code to a sink the entrypoint names — the development console — so a
//    developer can sign in on their own machine. REFUSED in production by `authFromEnv`:
//    a code in a production log is a code anyone reading the log can sign in with.
//  - no sender at all makes the sign-in routes answer 503 `unavailable`, never a fake
//    success: a client told "sent" for a code nobody sent waits for a message that does
//    not come.
//
// A sender that throws fails A1 with 502 `send_failed`. The code stays issued and the
// cooldown stays charged, so a failing gateway cannot be retried into a flood. A sender that is
// merely SLOW must not throw: a code whose message arrives after the person was told it failed is
// worse than a short wait (12 Nov: the owner could not sign in), so `appsender.ts` resolves once
// the caller's wait is over and lets the request finish, and be reported, in the background.
//
// ## Which message: `purpose` is REQUIRED
//
// Two codes go out through here, and they are not the same message to the person who
// receives them:
//   * `sign_in` — a code for signing in to the recipient's OWN account, which they asked for;
//   * `contact_proof` — a code proving that a CONTRACTOR may publish this number as their
//     contact (owner decision BE, 0222). The recipient may never have heard of them;
//   * `account_delete` — a code to confirm DELETING the recipient's own account (BG, 0224).
//     Its message must say so plainly: a person tricked into reading it back loses the account.
// Sent with the login wording, a contact proof reads as an unrequested Mokawlon login code,
// and "I sent you a code by mistake, read it back to me" publishes a stranger's number as
// the attacker's business line (mokawlon-a0, batch 15). So the purpose is an argument no
// caller can leave out, and the gateway ported here must choose its template by it — never
// default to the login one. Its wording for `contact_proof` is a porting-time decision
// (YOUR-STEPS BF): a WhatsApp authentication template's text is fixed by Meta and cannot
// say whose page is claiming the number.

import type { Channel } from '../../core/src/auth.ts';

export type CodePurpose = 'sign_in' | 'contact_proof' | 'account_delete' | 'phone_change_old' | 'phone_change_new';

export interface OtpSender {
  readonly name: string;
  send(phone: string, code: string, channel: Channel, purpose: CodePurpose): Promise<void>;
}

/** The development sender: writes the code to `sink`, and nothing else. */
export function logSender(sink: (line: string) => void): OtpSender {
  return {
    name: 'log',
    async send(phone, code, channel, purpose) {
      const what = purpose === 'contact_proof' ? 'contact-number proof code'
        : purpose === 'account_delete' ? 'ACCOUNT DELETION code'
        : purpose === 'phone_change_old' ? 'NUMBER CHANGE code (current number)'
        : purpose === 'phone_change_new' ? 'NUMBER CHANGE code (new number)' : 'sign-in code';
      sink(`${what} for ${phone} (${channel}): ${code}`);
    },
  };
}
