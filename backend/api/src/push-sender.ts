// منصة مقاولون — how a notification reaches a phone (plan §6, "Push").
//
// A seam, like the code sender: the only real push path is FCM v1, which needs a Google
// service account on the server. It is `fcm-sender.ts` (10 Nov), chosen by PUSH_SENDER=fcm
// (`pushSenderFromEnv`, below); servers come last (owner, 13 September 2026), so what was
// built is tested against a stand-in, and nothing was sent to Google. Besides it:
//
//  - `log` writes what it would have sent to a sink the worker names, so a developer can see
//    the fan-out without a Google account. It reports every token as delivered.
//  - no sender at all means the worker delivers nothing and says so once a round, rather
//    than marking the queue done: a push nobody sent must not be recorded as sent.
//
// FCM IS THE ONE THING THAT CANNOT LEAVE GOOGLE (the plan's "honest ceiling"): Android has
// one push path. What crosses this seam is a title, a body, a target, the notice's type (0416) and
// the notice's id (14 Nov 2026) — never a phone number, a name or anything else the payload does not need.
//
// A token that FCM calls UNREGISTERED (or INVALID_ARGUMENT in words that name the registration
// token) is dead: the app was uninstalled, or the token was replaced. The worker retires those
// (`push_token_bury`). Anything else — a 429, a 5xx, a network failure, an INVALID_ARGUMENT about
// the payload — is the gateway's weather or ours, and the event is tried again.

import { fcmSender, readServiceAccount } from './fcm-sender.ts';

export interface PushTarget { token: string; platform: string }

export interface PushMessage {
  title: string;
  body: string;
  /** What to open: the target's kind and id, as the clients' deep links expect. */
  targetType: string | null;
  targetId: string | null;
  /**
   * The notice's type, the word the clients' NotificationType reads (0416): the app honours its mute switch and
   * refreshes its deal strip by it when a push arrives while it is open. A chat message is `newMessage`.
   */
  type: string | null;
  /**
   * The notice's own id, its inbox row (the owner, 14 Nov 2026: a pressed notification opens its exact place): the app marks
   * THAT notice read when the push is tapped. One push is one notice, so the id is never shared. A chat message writes no
   * notice, so its push names none: null.
   */
  notificationId: string | null;
  /**
   * The offer a notice about an offer is about (0537, offrw C): the customer's tap on the push opens the offers list at that
   * offer, as a tap on the inbox row does. The notice's own `application_id`, an id its receiver can already read: no name, no
   * text. Null for a notice that names no offer and for a chat message, whose push names none.
   */
  applicationId: string | null;
}

/** Per token, because one device's dead token says nothing about the others. */
export type PushResult =
  | { token: string; ok: true }
  | { token: string; ok: false; dead: boolean; why: string };

export interface PushSender {
  readonly name: string;
  send(targets: readonly PushTarget[], message: PushMessage): Promise<PushResult[]>;
}

/** The development sender: writes one line per push to `sink`, and reports them delivered. */
export function logPushSender(sink: (line: string) => void): PushSender {
  return {
    name: 'log',
    async send(targets, message) {
      for (const t of targets) {
        sink(`push to ${t.platform} ${t.token.slice(0, 8)}…: ${message.title}`);
      }
      return targets.map((t) => ({ token: t.token, ok: true as const }));
    },
  };
}

/**
 * The sender the worker runs, chosen by PUSH_SENDER:
 *   - unset: none — the queue is left alone and the worker says so (a push nobody sent is not recorded as sent);
 *   - `log`: the development sender, refused in production;
 *   - `fcm`: FCM v1 (fcm-sender.ts), with the service account read from the FILE FCM_SERVICE_ACCOUNT_FILE names.
 * A setting this build does not know, or `fcm` with a file it cannot use, THROWS: a worker that boots without the
 * sender the operator asked for would look healthy and deliver nothing. The message says what is wrong, never what
 * is in the file. FCM_URL and FCM_TOKEN_URL point the sender at a stand-in and are refused in production — the
 * signed assertion and the access token go wherever the token URL says.
 */
export function pushSenderFromEnv(env: Record<string, string | undefined>, report: (line: string) => void): PushSender | null {
  const choice = (env.PUSH_SENDER ?? '').trim();
  const production = env.NODE_ENV === 'production';
  if (choice === '') return null;
  if (choice === 'log') return production ? null : logPushSender(report);
  if (choice !== 'fcm') throw new Error(`PUSH_SENDER=${choice.slice(0, 20)} is not a sender this build has (log, fcm)`);
  const file = (env.FCM_SERVICE_ACCOUNT_FILE ?? '').trim();
  if (!file) throw new Error('PUSH_SENDER=fcm needs FCM_SERVICE_ACCOUNT_FILE, the path of the service account JSON');
  if (production && (env.FCM_URL || env.FCM_TOKEN_URL)) throw new Error('FCM_URL and FCM_TOKEN_URL are for stand-ins and are refused in production');
  return fcmSender({ account: readServiceAccount(file), url: env.FCM_URL || undefined, tokenUrl: env.FCM_TOKEN_URL || undefined, report });
}
