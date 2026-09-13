// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Writes a composed [NotificationEvent] into somebody's inbox — the browser
 * half of `NotificationsFirestore.createEvent` / `createEventForMany`.
 *
 * ## One write buys both halves
 *
 * `users/{phone}/notifications/{id}` is the in-app inbox row **and** the trigger
 * for push delivery: `onNotificationCreated` in `backend/functions/index.js` watches the
 * subcollection and fans the same title and body out to every device that
 * account has registered, Android and iOS alike. So a call site here never
 * touches a device token, FCM, or an API key — and the notification reaches the
 * phone app even though it was raised from a browser, which is the whole point
 * of this file existing.
 *
 * ## Never throws, and never fails the action it announces
 *
 * Mirrors `_notify` in `user_cubit.dart`. The notification is the courtesy; the
 * offer, the acceptance, the stage approval is the record. A "تعذر" toast over a
 * write that actually committed is a lie, and one over a *notification* that
 * failed is a lie about something the user did not ask for. Every function here
 * swallows its error and reports it to the console.
 *
 * ## What the rules require of the row
 *
 * `firestore.rules` admits a client row only when it is **signed** — the actor
 * named in `actorPhone` is the session writing it — or the recipient is writing
 * to itself, or the writer is an elevated moderator. It also refuses `bySystem`
 * to any client (that key is what exempts an Admin SDK row from the per-actor
 * push ceiling), requires `read == false`, and requires `createdAt` to be the
 * server's own clock. All four are handled here so no call site has to know.
 */
import {
  collection,
  doc,
  serverTimestamp,
  setDoc,
  writeBatch,
} from "firebase/firestore";

import { db } from "@/lib/firebase/client";

import type { NotificationEvent } from "./events";

/** Firestore hard-caps a batch at 500 operations; stay under it, exactly as
 *  `NotificationsFirestore._markAllBatchSize` does. */
const BATCH_LIMIT = 400;

/** The document body, identical field for field to `NotificationModel.toJson`.
 *
 *  The three optional fields are written as explicit `null` rather than omitted,
 *  which is what the Dart writes — `isStringOrNull`/`isOneOfOrNull`/
 *  `isPhoneOrNull` in the rules accept either, but a row that reads the same on
 *  both front ends is one less difference to reason about. */
function body(event: NotificationEvent): Record<string, unknown> {
  return {
    type: event.type,
    title: event.title,
    body: event.body,
    read: false,
    createdAt: serverTimestamp(),
    targetId: event.targetId ?? null,
    targetType: event.targetType ?? null,
    actorPhone: event.actorPhone ?? null,
  };
}

/**
 * Announces [event] to [recipient].
 *
 * Skips a recipient who is the actor themselves — nobody needs telling about
 * their own action, and `welcome` (which deliberately does) carries no
 * `actorPhone` for exactly that reason. Returns whether a row was written.
 */
export async function notify(
  recipient: string | null | undefined,
  event: NotificationEvent,
): Promise<boolean> {
  const to = (recipient ?? "").trim();
  if (to === "") return false;
  if (event.actorPhone && to === event.actorPhone) return false;

  try {
    // `doc(collection(...))` with no id mints Firestore's own auto-id offline,
    // exactly as the Dart's `_inbox(phone).doc()` does — no round trip, and no
    // dependence on `crypto.randomUUID` being present in the browser.
    await setDoc(doc(collection(db, "users", to, "notifications")), body(event));
    return true;
  } catch (err) {
    console.warn("notify failed", event.type, err);
    return false;
  }
}

/**
 * Writes the same event into many inboxes in one batched commit.
 *
 * Used by the fan-outs where one action affects a group — a customer editing a
 * request has to reach everyone who applied to it, an author publishing an ad
 * has to reach every moderator.
 *
 * Still one billed write per recipient (Firestore has no bulk-write primitive),
 * but a batch is a single round trip and applies atomically, so half the
 * applicants cannot be told a request changed while the rest hear nothing.
 * `recipients` is deduplicated by digits and blank entries are dropped, so a
 * caller may pass a raw list straight from a query.
 *
 * Returns the number of inboxes written to.
 */
export async function notifyMany(
  recipients: Iterable<string | null | undefined>,
  event: NotificationEvent,
  options: { exclude?: string | null } = {},
): Promise<number> {
  // Compared by digits, as `isModerator` and the plan roles are: one side of
  // this product may hold a number as `+966…` and the other as `966…`, and a
  // `+` of difference must not double-notify or fail to exclude the actor.
  const digits = (p: string) => p.replace(/\D/g, "");
  const skip = new Set<string>();
  if (options.exclude) skip.add(digits(options.exclude));
  if (event.actorPhone) skip.add(digits(event.actorPhone));

  const seen = new Set<string>();
  const targets: string[] = [];
  for (const raw of recipients) {
    const phone = (raw ?? "").trim();
    if (phone === "") continue;
    const key = digits(phone);
    if (key === "" || skip.has(key) || seen.has(key)) continue;
    seen.add(key);
    targets.push(phone);
  }
  if (targets.length === 0) return 0;

  let written = 0;
  try {
    for (let start = 0; start < targets.length; start += BATCH_LIMIT) {
      const slice = targets.slice(start, start + BATCH_LIMIT);
      const batch = writeBatch(db);
      for (const phone of slice) {
        batch.set(
          doc(collection(db, "users", phone, "notifications")),
          body(event),
        );
      }
      await batch.commit();
      written += slice.length;
    }
  } catch (err) {
    console.warn("notifyMany failed", event.type, err);
  }
  return written;
}
