// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Chat threads and messages, ported from
 * `mobile-app/lib/data/models/chat_thread_model.dart` and
 * `chat_message_model.dart`.
 */
import { asNum, asString } from "./parse";

/** Digits only. */
const clean = (s: string) => s.replace(/\D/g, "");

/**
 * The thread id for two people: their numbers cleaned, sorted, and joined.
 *
 * Cleaned **before** sorting, not after, and the Dart comment explains why at
 * length: sorting the raw strings ordered by whatever punctuation they carried,
 * because `'+'` (0x2B) precedes every digit. So `'+966…2'` sorted before
 * `'966…1'`, and the same two people produced two different thread ids
 * depending on whether one number was written with a leading `+` — two
 * conversations, each invisible from the other side.
 *
 * For well-formed input (every number here is `+966…`, and the rules enforce
 * it) stripping a shared `+` does not change relative order, so existing thread
 * ids are unaffected.
 */
export function threadIdFor(a: string, b: string): string {
  const pair = [clean(a), clean(b)].sort();
  return `${pair[0]}_${pair[1]}`;
}

export interface ChatThread {
  id: string;
  participants: string[];
  participantNames: Record<string, string>;
  unread: Record<string, number>;
  lastMessageText: string;
  lastMessageAtMs: number | null;
  projectSummary: string;
  imageUrl: string;
}

export interface ChatMessage {
  id: string;
  senderPhone: string;
  text: string;
  sentAtMs: number | null;
  /** Absent on a text message, not empty — see {@link messagePayload}. */
  imageUrl: string;
}

/** Firestore Timestamps cannot cross to a client component, so every date is
 *  flattened to epoch millis at the boundary. */
function millis(v: unknown): number | null {
  if (v && typeof (v as { toMillis?: () => number }).toMillis === "function") {
    return (v as { toMillis: () => number }).toMillis();
  }
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const t = Date.parse(v.trim().replace(" ", "T"));
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

export function threadFromJson(
  e: Record<string, unknown>,
  id: string,
): ChatThread {
  const names: Record<string, string> = {};
  if (e.participantNames && typeof e.participantNames === "object") {
    for (const [k, v] of Object.entries(e.participantNames as object)) {
      names[k] = asString(v);
    }
  }

  const unread: Record<string, number> = {};
  if (e.unread && typeof e.unread === "object") {
    for (const [k, v] of Object.entries(e.unread as object)) {
      unread[k] = Math.trunc(asNum(v));
    }
  }

  return {
    id,
    participants: Array.isArray(e.participants)
      // Called through a lambda, not point-free: `asString` takes a `fallback`
      // second parameter, and `map` would pass the array index into it.
      ? e.participants.map((v) => asString(v)).filter(Boolean)
      : [],
    participantNames: names,
    unread,
    lastMessageText: asString(e.lastMessageText),
    lastMessageAtMs: millis(e.lastMessageAt),
    projectSummary: asString(e.projectSummary),
    imageUrl: asString(e.imageUrl),
  };
}

export function messageFromJson(
  e: Record<string, unknown>,
  id: string,
): ChatMessage {
  return {
    id,
    senderPhone: asString(e.senderPhone),
    text: asString(e.text),
    sentAtMs: millis(e.sentAt),
    imageUrl: asString(e.imageUrl),
  };
}

/** The other participant's phone, or empty when a thread is malformed. */
export const otherParty = (t: ChatThread, me: string): string =>
  t.participants.find((p) => clean(p) !== clean(me)) ?? "";

export const displayName = (t: ChatThread, phone: string): string =>
  t.participantNames[phone] || phone;

/**
 * The message payload to write.
 *
 * `imageUrl` is **omitted** on a text message rather than written empty. The
 * rules validate a field only when it is present, every message sent before
 * photos existed already lacks the key, and absence is therefore the canonical
 * "no image" — an empty string would be a third state nothing reads for.
 */
export function messagePayload(
  senderPhone: string,
  text: string,
  imageUrl?: string,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    senderPhone,
    text: text.trim(),
  };
  if (imageUrl) payload.imageUrl = imageUrl;
  return payload;
}
