// منصة مقاولون — how a notification reaches a phone (plan §6, "Push").
//
// A seam, like the code sender: the only real push path is FCM v1, which needs a Google
// service account on the server, and servers come last (owner, 13 September 2026). Until it
// is ported:
//
//  - `log` writes what it would have sent to a sink the worker names, so a developer can see
//    the fan-out without a Google account. It reports every token as delivered.
//  - no sender at all means the worker delivers nothing and says so once a round, rather
//    than marking the queue done: a push nobody sent must not be recorded as sent.
//
// FCM IS THE ONE THING THAT CANNOT LEAVE GOOGLE (the plan's "honest ceiling"): Android has
// one push path. What crosses this seam is a title, a body and a target id — never a phone
// number, a name or anything else the payload does not need.
//
// A token that FCM calls UNREGISTERED or INVALID_ARGUMENT is dead: the app was uninstalled,
// or the token was replaced. The worker retires those (`push_token_bury`). Anything else —
// a 429, a 5xx, a network failure — is the gateway's weather, and the event is tried again.

export interface PushTarget { token: string; platform: string }

export interface PushMessage {
  title: string;
  body: string;
  /** What to open: the target's kind and id, as the clients' deep links expect. */
  targetType: string | null;
  targetId: string | null;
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
