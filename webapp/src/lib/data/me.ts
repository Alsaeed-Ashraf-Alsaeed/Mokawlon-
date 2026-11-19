// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import "server-only";
import { askedServiceFromJson, awaitingReview, requestSlugFor } from "@/lib/models/askedService";
import { requestCompleteness, type RequestReadiness } from "@/lib/models/completeness";
import { projectCardPlace, projectCardTitle, projectPriceSentence } from "@/lib/models/requestCard";

/**
 * Server-side reads of one signed-in user's own data.
 *
 * Every collection here is `allow read: if true` and `allow create, update: if
 * isOwner(phone)` under the deployed rules, so reading with the Admin SDK
 * discloses nothing the rules were hiding — but each function still takes the
 * caller's phone explicitly and scopes to it. Nothing in this file may take a
 * phone from a URL: these paths are only ever called with the value from
 * `currentPhone()`, which comes from a verified session cookie.
 *
 * Writes never go through here. They belong on the client SDK, where
 * `isOwner()` is checked by the database rather than by us.
 */
import { adminDb } from "@/lib/firebase/admin";
import { goodFromJson, type GoodModel } from "@/lib/models/good";
import { applicationFromJson, type Application } from "@/lib/models/application";

const configured = (): boolean => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT);

/* -------------------------------------------------------------------- goods */

export async function myGoods(phone: string): Promise<GoodModel[]> {
  if (!configured()) return [];
  const snap = await adminDb()
    .collection("users")
    .doc(phone)
    .collection("goods")
    .orderBy("date", "desc")
    .limit(60)
    .get();
  return snap.docs.map((d) =>
    goodFromJson(d.data() as Record<string, unknown>, {
      id: d.id,
      sellerPhone: phone,
    }),
  );
}

/* ------------------------------------------------------------- notifications */

export interface NotificationRow {
  id: string;
  title: string;
  body: string;
  type: string;
  read: boolean;
  /** `createdAt` is a server timestamp, so it arrives as a Firestore Timestamp
   *  and has to be flattened before it can cross to a client component. */
  createdAtMs: number | null;
  targetType: string | null;
  targetId: string | null;
}

export async function myNotifications(phone: string): Promise<NotificationRow[]> {
  if (!configured()) return [];
  const snap = await adminDb()
    .collection("users")
    .doc(phone)
    .collection("notifications")
    .orderBy("createdAt", "desc")
    .limit(50)
    .get();

  return snap.docs.map((d) => {
    const v = d.data() as Record<string, unknown>;
    const created = v.createdAt as { toMillis?: () => number } | undefined;
    return {
      id: d.id,
      title: typeof v.title === "string" ? v.title : "",
      body: typeof v.body === "string" ? v.body : "",
      type: typeof v.type === "string" ? v.type : "system",
      read: v.read === true,
      createdAtMs: typeof created?.toMillis === "function" ? created.toMillis() : null,
      targetType: typeof v.targetType === "string" ? v.targetType : null,
      targetId: typeof v.targetId === "string" ? v.targetId : null,
    };
  });
}

export async function unreadCount(phone: string): Promise<number> {
  if (!configured()) return 0;
  try {
    const snap = await adminDb()
      .collection("users")
      .doc(phone)
      .collection("notifications")
      .where("read", "==", false)
      .count()
      .get();
    return snap.data().count;
  } catch {
    // A badge is not worth failing a page over.
    return 0;
  }
}

/* ------------------------------------------------------------------ requests */

export interface RequestRow {
  id: string;
  serviceDetails: string;
  location: string;
  date: string;
  isOpen: boolean;
  status: string;
  applicationsCount: number;
  /** Null where the read carries none: the new backend's owner view (D9) has no view count, and the app's list shows
   *  none (W-2n). */
  views: number | null;
  services: string[];
  isUrgent: boolean;
  /** Why an admin turned it down. Only ever non-empty on the owner's own list —
   *  a rejected project is on no board, so there is nobody else to tell. */
  reviewNote: string;
  /** The project's public page by its canonical address, or null where the public page shows none — awaiting review or
   *  turned down. Never an address the page answers with a redirect: a link in view is prefetched, and a prefetched
   *  redirect was fetched again without end (the W-2n review's F1). */
  publicPath: string | null;
  /** TAKEDOWN-RO (0384), the new backend's alone: a report's takedown hid it — drawn read-only, with no link and no
   *  action. Absent on Firebase's rows. */
  takenDown?: boolean;
  /** «إلغاء المشروع» (0390), the new backend's alone: the customer cancelled this hired project. Its status is then
   *  `closed`; this makes it «ملغي» and takes the reopen away (D5 refuses it). Absent on Firebase's rows. */
  cancelled?: boolean;
  /** Which of the three readiness buckets this request is in.
   *
   *  Computed HERE rather than shipped as raw fields: the projection exists to
   *  keep the payload small, and `specs` on fifty requests is a lot of bytes to
   *  send a browser so it can derive one word. The read cost is unchanged
   *  either way — the documents are already fetched. */
  readiness: RequestReadiness;
  /** What «مشاريعي»'s card draws (design D, cab3fd12): the board card's title, the price as one line, the place line
   *  and the first site photo, each by the app's rule (requestCard.ts). */
  card: MyProjectCardBits;
}

export interface MyProjectCardBits {
  /** `projectCardTitle`: the type's name, else the trades, else «طلب مشروع». */
  title: string;
  /** `projectPriceSentence`: «من 20,000 إلى 40,000 ريال», or null with no budget («بدون ميزانية»). */
  price: string | null;
  /** `projectCardPlace`: «توريد وتنفيذ · الرياض، الملقا». */
  placeLine: string;
  /** The first site photo, or null: the card draws the app's green with a tool. */
  photo: string | null;
}

function requestRow(id: string, v: Record<string, unknown>): RequestRow {
  // The full model, only to score it. Nothing else here needs it, and none of
  // it is returned.
  const full = askedServiceFromJson(v, { id });
  const services = Array.isArray(v.services)
    ? v.services.filter((s): s is string => typeof s === "string" && s.trim() !== "")
    : [];
  return {
    id,
    serviceDetails: typeof v.serviceDetails === "string" ? v.serviceDetails : "",
    location: typeof v.location === "string" ? v.location : "",
    date: typeof v.date === "string" ? v.date : id,
    // Absent field means open — every request posted before the lifecycle
    // existed has no `isOpen`.
    isOpen: v.isOpen !== false,
    status: typeof v.status === "string" ? v.status : v.isOpen === false ? "closed" : "open",
    applicationsCount: typeof v.applicationsCount === "number" ? v.applicationsCount : 0,
    views: typeof v.views === "number" ? v.views : 0,
    services,
    readiness: requestCompleteness(full).readiness,
    isUrgent: v.isUrgent === true,
    reviewNote: typeof v.reviewNote === "string" ? v.reviewNote : "",
    publicPath: awaitingReview(full.status) ? null : `/requests/${requestSlugFor(id)}`,
    card: {
      title: projectCardTitle(full.projectType, services),
      price: projectPriceSentence(full.budgetMin, full.budgetMax),
      placeLine: projectCardPlace(full.contractScope, full.location.trim() || "مدينة غير محددة", null),
      photo: full.images[0] ?? null,
    },
  };
}

export async function myRequests(phone: string): Promise<RequestRow[]> {
  if (!configured()) return [];
  const snap = await adminDb()
    .collection("users")
    .doc(phone)
    .collection("askedServices")
    .orderBy("date", "desc")
    .limit(50)
    .get();
  return snap.docs.map((d) => requestRow(d.id, d.data() as Record<string, unknown>));
}

/**
 * One of my projects, by its date, or `null`.
 *
 * A direct read by known path — the caller's own phone from the session cookie
 * plus the date from the URL — so this cannot be pointed at anybody else's
 * project however the URL is edited.
 */
export async function myRequest(
  phone: string,
  date: string,
): Promise<RequestRow | null> {
  if (!configured() || !phone || !date) return null;
  const doc = await adminDb()
    .collection("users")
    .doc(phone)
    .collection("askedServices")
    .doc(date)
    .get();
  if (!doc.exists) return null;
  return requestRow(doc.id, doc.data() as Record<string, unknown>);
}

/**
 * The offers on one of my projects, newest first.
 *
 * `applications` is `allow read: if true` — the app's own contractor-side
 * screens depend on that — so this discloses nothing the rules hide. It is
 * still scoped to the caller's own phone, because the page that renders it also
 * offers accept and reject, and a list you can act on should never be a list
 * you reached by editing a URL.
 *
 * Bounded at 60. The count on the project document is the number the customer
 * is shown; this is the list they read, and a project with more offers than
 * this has a different problem than pagination.
 */
export async function requestOffers(
  phone: string,
  date: string,
): Promise<Application[]> {
  if (!configured() || !phone || !date) return [];
  const snap = await adminDb()
    .collection("users")
    .doc(phone)
    .collection("askedServices")
    .doc(date)
    .collection("applications")
    .limit(60)
    .get();
  return snap.docs
    .map((d) => applicationFromJson(d.data() as Record<string, unknown>, d.id))
    // Ordered here rather than by the query: `date` is absent on the oldest
    // offers, and an `orderBy` would drop those documents entirely instead of
    // sorting them last.
    .sort((a, b) => b.date.localeCompare(a.date));
}

/* -------------------------------------------------------------------- offers */

export interface OfferRow {
  /** Full document path, so the project it belongs to can be reached. */
  path: string;
  customerPhone: string;
  serviceDate: string;
  message: string;
  price: number | null;
  durationDays: number | null;
  materials: string;
  status: string;
  date: string;
  /** The project's public page, where the list links it: on Firebase by the slug its date makes; on the new backend by
   *  the project's slug, and null where the public page shows no project (W-2q). */
  href: string | null;
  /** The project's payment schedule, where the hired contractor works it (/me/offers/[id]/plan): an approved quote's on
   *  the new backend, as the app draws its «مراحل المشروع والدفعات» card once hired; null otherwise, and on Firebase. */
  planHref: string | null;
  /** The project's id, where «عروضي» may withdraw the quote by it (D14): the new backend's, from D19's row; null where
   *  D19 lists no project, and on Firebase, whose list withdraws nothing. */
  requestId: string | null;
}

/**
 * Offers this contractor has filed, newest first.
 *
 * A collection-group query over `applications` filtered on `contractorPhone`,
 * matching `paginateMyOffers`. The document id is also the contractor's phone
 * — a second application to the same project edits the first rather than
 * queueing — but a collection-group query cannot filter on document id, hence
 * the field.
 */
export async function myOffers(phone: string): Promise<OfferRow[]> {
  if (!configured()) return [];
  const snap = await adminDb()
    .collectionGroup("applications")
    .where("contractorPhone", "==", phone)
    .orderBy("date", "desc")
    .limit(50)
    .get();

  return snap.docs.map((d) => {
    const v = d.data() as Record<string, unknown>;
    // users/{customerPhone}/askedServices/{serviceDate}/applications/{phone}
    const parts = d.ref.path.split("/");
    return {
      path: d.ref.path,
      customerPhone: parts[1] ?? "",
      serviceDate: parts[3] ?? "",
      message: typeof v.message === "string" ? v.message : "",
      price: typeof v.price === "number" ? v.price : null,
      durationDays: typeof v.durationDays === "number" ? v.durationDays : null,
      materials: typeof v.materials === "string" ? v.materials : "unspecified",
      status: typeof v.status === "string" ? v.status : "pending",
      date: typeof v.date === "string" ? v.date : "",
      href: `/requests/${requestSlugFor(parts[3] ?? "")}`,
      planHref: null,
      requestId: null,
    };
  });
}

/* --------------------------------------------------------------------- saved */

export interface SavedSets {
  contractors: string[];
  goods: string[];
  requests: string[];
  properties: string[];
}

/** Ids read per shortlist. The page shows at most 30 of any one of them. */
const SAVED_LIMIT = 50;

export async function mySaved(phone: string): Promise<SavedSets> {
  if (!configured()) {
    return { contractors: [], goods: [], requests: [], properties: [] };
  }
  const base = adminDb().collection("users").doc(phone);
  // Bounded. These are shortlists, and the page fans the first few out into
  // per-item reads — an unbounded query here was one hostile account away
  // from making its own `/me/saved` cost hundreds of reads a visit. The same
  // ceiling `blockedSet` puts on the block list, for the same reason.
  const [c, g, r, p] = await Promise.all([
    base.collection("saved").limit(SAVED_LIMIT).select().get(),
    base.collection("savedGoods").limit(SAVED_LIMIT).select().get(),
    base.collection("savedRequests").limit(SAVED_LIMIT).select().get(),
    base.collection("savedProperties").limit(SAVED_LIMIT).select().get(),
  ]);
  return {
    contractors: c.docs.map((d) => d.id),
    goods: g.docs.map((d) => d.id),
    requests: r.docs.map((d) => d.id),
    properties: p.docs.map((d) => d.id),
  };
}
