// منصة مقاولون — how a sign-in code reaches a phone.
//
// A seam, because the only real sender is a paid WhatsApp gateway (functions/index.js,
// Appsender) whose secret lives on the server, and servers come last (owner, 13 September
// 2026). Until it is ported:
//
//  - `log` hands the code to a sink the entrypoint names — the development console — so a
//    developer can sign in on their own machine. REFUSED in production by `authFromEnv`:
//    a code in a production log is a code anyone reading the log can sign in with.
//  - no sender at all makes the sign-in routes answer 503 `unavailable`, never a fake
//    success: a client told "sent" for a code nobody sent waits for a message that does
//    not come.
//
// A sender that throws fails A1 with 502 `send_failed`. The code stays issued and the
// cooldown stays charged, so a failing gateway cannot be retried into a flood.

import type { Channel } from '../../core/src/auth.ts';

export interface OtpSender {
  readonly name: string;
  send(phone: string, code: string, channel: Channel): Promise<void>;
}

/** The development sender: writes the code to `sink`, and nothing else. */
export function logSender(sink: (line: string) => void): OtpSender {
  return {
    name: 'log',
    async send(phone, code, channel) {
      sink(`sign-in code for ${phone} (${channel}): ${code}`);
    },
  };
}
