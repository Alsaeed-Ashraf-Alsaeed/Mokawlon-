// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import "server-only";

/**
 * The ideas gallery and one user's ideabooks.
 *
 * There is no `ideas` collection: a photo is derived from a contractor's
 * `projects` array. So the gallery is assembled by sweeping the directory,
 * which is expensive enough that it is only ever done behind ISR — never per
 * request.
 */
import { adminDb } from "@/lib/firebase/admin";
import { userFromJson } from "@/lib/models/user";
import {
  ideabookFromJson,
  photosFromContractor,
  type Ideabook,
  type IdeaPhoto,
} from "@/lib/models/idea";

const configured = (): boolean => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT);

/**
 * Portfolio photos across the directory, newest project first.
 *
 * `projects` cannot be queried — it is an array inside a user document, so
 * there is no index over its contents and no way to ask Firestore for "users
 * with at least one project". The sweep reads contractor documents and keeps
 * the ones that have photos, which is why `scan` is bounded and the page is
 * revalidated rather than dynamic.
 */
export async function galleryPhotos(
  limit = 60,
  scan = 600,
): Promise<IdeaPhoto[]> {
  if (!configured()) return [];
  const snap = await adminDb()
    .collection("users")
    .where("wasCustomer", "==", false)
    .orderBy("date", "desc")
    .limit(scan)
    .get();

  const photos: IdeaPhoto[] = [];
  for (const d of snap.docs) {
    const user = userFromJson(d.data() as Record<string, unknown>, d.id);
    photos.push(...photosFromContractor(user));
    if (photos.length >= limit * 2) break;
  }

  return photos
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit);
}

/** Every photo one contractor has published. */
export async function contractorPhotos(phone: string): Promise<IdeaPhoto[]> {
  if (!configured()) return [];
  const doc = await adminDb().collection("users").doc(phone).get();
  if (!doc.exists) return [];
  return photosFromContractor(
    userFromJson(doc.data() as Record<string, unknown>, doc.id),
  );
}

export async function myIdeabooks(phone: string): Promise<Ideabook[]> {
  if (!configured()) return [];
  const snap = await adminDb()
    .collection("users")
    .doc(phone)
    .collection("ideabooks")
    .limit(50)
    .get();
  return snap.docs
    .map((d) => ideabookFromJson(d.data() as Record<string, unknown>, d.id))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getIdeabook(
  phone: string,
  id: string,
): Promise<Ideabook | null> {
  if (!configured()) return null;
  const doc = await adminDb()
    .collection("users")
    .doc(phone)
    .collection("ideabooks")
    .doc(id)
    .get();
  if (!doc.exists) return null;
  return ideabookFromJson(doc.data() as Record<string, unknown>, doc.id);
}
