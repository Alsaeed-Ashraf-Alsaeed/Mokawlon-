// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * Device-local preferences, ported from the app's `SharedPreferences` stores.
 *
 * On a phone these live in platform storage; here they are `localStorage`,
 * which is the closest equivalent and carries the same property that matters:
 * the setting follows the device, not the account. Someone who mutes a channel
 * on their laptop still gets it on their phone — true of the app too, and worth
 * knowing rather than surprising.
 *
 * Every read is wrapped: `localStorage` throws outright in a private window
 * with site data blocked, and a settings page is not worth a crash.
 */

/* --------------------------------------------------------- bid defaults */

export type Materials = "unspecified" | "included" | "excluded";

export interface BidDefaults {
  message: string;
  validDays: number;
  materials: Materials;
}

/** `BidDefaults.maxMessageLength`. */
export const MAX_BID_MESSAGE = 500;

const BID_KEYS = {
  message: "bidDefaultMessage",
  validDays: "bidDefaultValidDays",
  materials: "bidDefaultMaterials",
} as const;

/** `kMaxQuoteDurationDays`, the ceiling `BidDefaults._clampDays` and the
 *  `applications` rule both enforce. */
export const MAX_BID_VALID_DAYS = 3650;

/**
 * `validDays: 0` — open-ended — matching `BidDefaults` in the app.
 *
 * It read 7 here, which meant the same device-local keys said different things
 * on the two front ends: an offer form pre-filled on the phone held its price
 * open-ended and the same account on the site silently held it for a week.
 * Open-ended is the app's default because plenty of small jobs genuinely are;
 * the setting exists to give contractors the option, not to impose a deadline.
 */
const DEFAULT_BIDS: BidDefaults = {
  message: "",
  validDays: 0,
  materials: "unspecified",
};

export function readBidDefaults(): BidDefaults {
  try {
    const materials = localStorage.getItem(BID_KEYS.materials) as Materials | null;
    const days = Number(localStorage.getItem(BID_KEYS.validDays));
    return {
      message: localStorage.getItem(BID_KEYS.message) ?? DEFAULT_BIDS.message,
      validDays:
        Number.isFinite(days) && days > 0
          ? Math.min(Math.trunc(days), MAX_BID_VALID_DAYS)
          : DEFAULT_BIDS.validDays,
      materials:
        materials === "included" || materials === "excluded" || materials === "unspecified"
          ? materials
          : DEFAULT_BIDS.materials,
    };
  } catch {
    return DEFAULT_BIDS;
  }
}

export function writeBidDefaults(v: BidDefaults): void {
  try {
    // Trimmed and clamped on the way in, as `BidDefaults.save` does. A stored
    // value the offer form would then have to reject is a setting that looks
    // saved and is not.
    localStorage.setItem(
      BID_KEYS.message,
      v.message.trim().slice(0, MAX_BID_MESSAGE),
    );
    localStorage.setItem(
      BID_KEYS.validDays,
      String(Math.min(Math.max(Math.trunc(v.validDays) || 0, 0), MAX_BID_VALID_DAYS)),
    );
    localStorage.setItem(BID_KEYS.materials, v.materials);
  } catch {
    /* A refused write is a setting that does not persist, not a broken page. */
  }
}

/* -------------------------------------------------- notification channels */

export type NotificationChannel =
  | "matchingProjects"
  | "myWork"
  | "reputationAndLeads"
  | "messages"
  | "moderation";

export const CHANNELS: readonly NotificationChannel[] = [
  // First because it is the loudest: publishing one project now tells every
  // contractor (0392; the owner, 10 Nov 2026 — it was up to 25 in the matching
  // trades), and this is the switch that makes that survivable, for someone in a
  // busy trade or anyone who does not want every project.
  "matchingProjects",
  "myWork",
  "reputationAndLeads",
  "messages",
  // Last, as in the app: the two nobody may switch off (0404, M1 — the owner, 11 Nov 2026: a moderator's notices "always show").
  "moderation",
];

export const CHANNEL_LABEL: Record<NotificationChannel, string> = {
  matchingProjects: "مشاريع جديدة",
  myWork: "تحديثات أعمالك وعروضك",
  reputationAndLeads: "التقييمات والتعليقات والاهتمام",
  messages: "الرسائل",
  moderation: "قرارات الإدارة",
};

export const CHANNEL_DESCRIPTION: Record<NotificationChannel, string> = {
  matchingProjects: "يصلك إشعار عند نشر أي مشروع جديد على المنصة",
  myWork: "قبول عروضك، ومراحل التنفيذ والدفعات",
  reputationAndLeads: "عند تقييمك أو التعليق على ملفك أو الاهتمام بمنتجاتك",
  messages: "رسائل المحادثات المباشرة",
  moderation: "قرارات الإدارة في بلاغاتك وإعلاناتك ومشاريعك وتقييماتك وحسابك، وما يجري في الشكاوى التي تخصك",
};

/**
 * `messages` and `moderation` cannot be muted.
 *
 * A direct message is a person waiting for an answer, and silently swallowing
 * it is how a marketplace loses a deal and gets blamed for it. A moderator's
 * decision about your report, your advert, your project, your review or your
 * account is news about what is yours: a person who switched work updates off
 * must still learn that something of theirs was taken down, put back or
 * decided. Each is still *listed*, with the switch fixed on and its own
 * reason, so "why am I still getting these?" has a visible, honest answer
 * instead of looking like a bug.
 */
export const canMute = (c: NotificationChannel): boolean => c !== "messages" && c !== "moderation";

/**
 * Why a fixed channel's switch will not move: one reason per channel, because
 * the messages' one (a person waiting for an answer) is untrue of a decision.
 * The `moderation` line is the app's `whyFixed`, word for word (pinned in
 * `notificationPrefsCopy.test.ts`); the `messages` line is this page's own.
 */
export const CHANNEL_WHY_FIXED: Partial<Record<NotificationChannel, string>> = {
  messages: "لا يمكن إيقاف الرسائل — شخص ينتظر ردك.",
  moderation: "لا يمكن إيقافها، فهي تخص حسابك ومحتواك",
};

/**
 * Which channel a wire type belongs to, from `channelFor` in
 * `notification_prefs.dart`.
 *
 * Total by construction: every `NotificationType` the rules accept maps
 * somewhere, so a type added later cannot silently become unmutable *or*
 * unroutable. The Dart comment records what happened when it was not — while
 * `serviceRequested` still carried matching projects, `matchingProjects` was
 * reachable from no type at all and the first switch on the settings screen was
 * wired to nothing.
 */
/** Exported for the totality test in `parse.test.ts`, which reads the wire
 * types out of `firestore.rules` and asserts each one is a key here. */
export const CHANNEL_OF: Record<string, NotificationChannel> = {
  newMessage: "messages",

  newRating: "reputationAndLeads",
  newComment: "reputationAndLeads",
  goodInterest: "reputationAndLeads",
  contactRequest: "reputationAndLeads",

  applicationUpdate: "myWork",
  requestUpdate: "myWork",
  // Everything about work already in flight that happens to be shaped like a
  // project: a bid invitation, a plan proposed or accepted, a stage moved.
  serviceRequested: "myWork",
  // An admin's decision on your announcement, and the notice that one is
  // waiting. Both are "something of mine moved".
  sponsoredAdUpdate: "myWork",
  // And the same for a property listing and a marketplace offer. Both were
  // missing: the `?? "myWork"` fallback below gave them the right channel by
  // accident, which is exactly how a map that claims to be total stops being
  // one without anything failing. Note what this grouping means for a
  // moderator — muting work updates mutes the review doorbell as well, for
  // both queues at once. That is the honest reading of the switch, and it is
  // why neither queue relies on the notification to be worked.
  propertyUpdate: "myWork",
  listingUpdate: "myWork",
  system: "myWork",

  // The fan-out the switch exists for: a project matching your trades. Nothing
  // else routes here, so muting it can never cost somebody a stage approval.
  matchingProject: "matchingProjects",

  // What a moderator's decision tells (0404): a channel of its own that cannot
  // be muted. The site's inbox reads Firebase today and nothing there writes
  // this type; the line exists so the day it arrives it is not `myWork`'s.
  moderation: "moderation",

  // The property deal (0395) and a project's milestones (0481), as notification_prefs.dart files them: a proposal waiting on
  // your answer and a milestone's ask are a person waiting, the messages' channel, which cannot be muted; a rating of the
  // publisher is reputation; the answer to your own proposal is your work moving.
  dealProposed: "messages",
  projectMilestone: "messages",
  propertyRated: "reputationAndLeads",
  dealConfirmed: "myWork",
  dealDeclined: "myWork",
};

/** An unknown type is treated as `myWork` — visible rather than swallowed. */
export const channelFor = (type: string): NotificationChannel =>
  CHANNEL_OF[type] ?? "myWork";

/** Whether this device wants to see a notification of this type. */
export const allowsType = (
  type: string,
  muted: Set<NotificationChannel>,
): boolean => {
  const channel = channelFor(type);
  return !canMute(channel) || !muted.has(channel);
};

const MUTED_KEY = "mutedNotificationChannels";

export function readMuted(): Set<NotificationChannel> {
  try {
    const raw = localStorage.getItem(MUTED_KEY);
    if (!raw) return new Set();
    const names = JSON.parse(raw) as unknown;
    if (!Array.isArray(names)) return new Set();
    return new Set(
      names
        .filter((n): n is NotificationChannel =>
          CHANNELS.includes(n as NotificationChannel),
        )
        // A channel that stopped being mutable must not stay muted from an
        // older stored value.
        .filter(canMute),
    );
  } catch {
    return new Set();
  }
}

export function writeMuted(muted: Set<NotificationChannel>): void {
  try {
    localStorage.setItem(MUTED_KEY, JSON.stringify([...muted].filter(canMute)));
  } catch {
    /* see writeBidDefaults */
  }
}

/* ------------------------------------------------------- reading in React */

let version = 0;
const listeners = new Set<() => void>();

/** Bumped after every write so `useSyncExternalStore` re-reads. Also fires on
 *  the `storage` event, which is how another tab's change arrives. */
function notify(): void {
  version += 1;
  for (const l of listeners) l();
}

export function subscribePrefs(onChange: () => void): () => void {
  listeners.add(onChange);
  const onStorage = () => notify();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * A version counter rather than the values themselves.
 *
 * `useSyncExternalStore` compares snapshots by identity, and `readMuted()`
 * returns a fresh Set every call — so returning the values directly would look
 * like a change on every render and loop forever. The number is stable between
 * writes; the component re-reads when it moves.
 *
 * It starts at **1**, never 0, and that is load-bearing. The server snapshot is
 * 0, so the two differ from the very first client render — which is what makes
 * React re-render after hydration and pick up the stored values. If both
 * returned 0 there would be no re-render, and any component reading
 * localStorage during render would produce markup that disagrees with the HTML
 * the server already sent.
 */
export const prefsSnapshot = (): number => version + 1;

/** The server has no localStorage, so it reports "nothing loaded yet". A
 *  component keyed off this renders defaults, which is exactly what the client
 *  must also render while hydrating. */
export const prefsServerSnapshot = (): number => 0;

/** Wraps a write so subscribers re-read. Called by «حفظ» only, never per keystroke: the write trims, and a
 *  controlled field re-read from a trimmed store loses the space just typed — the site's quote message could not
 *  hold two words. The app trims at «حفظ» too (`BidDefaults.save`). */
export function saveBidDefaults(v: BidDefaults): void {
  writeBidDefaults(v);
  notify();
}

/** «مسح الافتراضيات» — `BidDefaults.clear`: the three keys removed, so every read falls back to `DEFAULT_BIDS`. */
export function clearBidDefaults(): void {
  try {
    for (const key of Object.values(BID_KEYS)) localStorage.removeItem(key);
  } catch {
    /* As writeBidDefaults: a refused write is a setting that does not persist. */
  }
  notify();
}

export function saveMuted(muted: Set<NotificationChannel>): void {
  writeMuted(muted);
  notify();
}

/* ------------------------------------------------- the request form's draft */

/**
 * The unpublished project brief, kept while it is being written.
 *
 * The app has had this since the request sheet existed, and the reasoning in
 * `RequestFormPage` applies just as hard here: a brief is the longest thing a
 * customer ever composes in this product — six sections, up to thirty-five
 * questions and photographs that took real time to upload — and in a browser a
 * closed tab takes all of it with no confirmation. Losing that work teaches
 * customers to write two-word requests, and two-word requests are the ones
 * contractors cannot price.
 *
 * Keyed by phone so drafts cannot leak between accounts on a shared machine,
 * and expired at seven days: restoring last month's half-written brief reads as
 * the site inventing text. Wrapped like everything else here — `localStorage`
 * throws outright in a private window, and a form that cannot save a draft must
 * still be a form.
 */
const REQUEST_DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const requestDraftKey = (phone: string) => `requestFormDraft|${phone}`;

export function readRequestDraft(phone: string): Record<string, unknown> | null {
  if (!phone) return null;
  try {
    const raw = localStorage.getItem(requestDraftKey(phone));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number };
    if (
      typeof parsed?.savedAt !== "number" ||
      Date.now() - parsed.savedAt > REQUEST_DRAFT_TTL_MS
    ) {
      localStorage.removeItem(requestDraftKey(phone));
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function writeRequestDraft(
  phone: string,
  draft: Record<string, unknown>,
): void {
  if (!phone) return;
  try {
    localStorage.setItem(
      requestDraftKey(phone),
      JSON.stringify({ ...draft, savedAt: Date.now() }),
    );
  } catch {
    // A draft that fails to persist must never break the form it shadows.
  }
}

export function clearRequestDraft(phone: string): void {
  if (!phone) return;
  try {
    localStorage.removeItem(requestDraftKey(phone));
  } catch {}
}
