// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Ideas and ideabooks, ported from
 * `mobile-app/lib/data/models/idea_model.dart`.
 *
 * There is no `ideas` collection. An idea photo is **derived** from a
 * contractor's `projects` array, which is why the gallery is a view over the
 * directory rather than a store of its own — and why a photo's id has to be
 * computed from its URL instead of read off a document.
 */
import { asBool, asString, asStringList } from "./parse";
import { decodeSegment } from "@/lib/safe";
import type { UserModel } from "./user";
import { isVerified } from "./user";

/** `kMaxIdeabookItems`. The rules cap `items` at the same 60; the two numbers
 *  have to change together, and the cap is what keeps a book — read as one
 *  document on every open — clear of Firestore's 1 MB ceiling. */
export const MAX_IDEABOOK_ITEMS = 60;

export interface IdeaPhoto {
  /** Derived from the URL, since there is no document to carry an id. */
  id: string;
  imageUrl: string;
  title: string;
  note: string;
  contractorPhone: string;
  contractorName: string;
  contractorImageUrl: string;
  contractorLocation: string;
  contractorVerified: boolean;
  trades: string[];
  date: string;
}

/**
 * A stable id for a photo.
 *
 * The URL is the only thing that identifies one, so it is the id — encoded so
 * it survives a URL path segment. Two projects sharing a URL are one duplicate
 * publish, not two pieces of work.
 */
export const photoIdFor = (imageUrl: string): string =>
  encodeURIComponent(imageUrl.trim());

/**
 * The inverse of {@link photoIdFor} — for an id that is still encoded.
 *
 * Do NOT reach for this on a Next route param: `params.id` has already been
 * decoded once by the router, so this decodes it a second time and mangles any
 * percent-escape the URL genuinely contains. That is what 404'd every
 * `/ideas/[id]` page, since Firebase Storage URLs embed `%2F` in the object
 * path. See the note on `findPhoto`.
 */
export const photoUrlFromId = (id: string): string => decodeSegment(id);

export interface ProjectEntry {
  name: string;
  date: string;
  comment: string;
  imageUrl: string;
}

export function projectFromJson(e: Record<string, unknown>): ProjectEntry {
  return {
    name: asString(e.name),
    date: asString(e.date),
    comment: asString(e.comment),
    imageUrl: asString(e.imageUrl),
  };
}

/**
 * Every portfolio photo one contractor has published.
 *
 * Customers are skipped rather than filtered later — a customer account has no
 * portfolio, and the gallery is a directory of work offered for hire. Entries
 * with no photo are skipped too: the app allows a project with only a name, and
 * a tile with nothing in it is worse than one fewer tile.
 */
export function photosFromContractor(user: UserModel): IdeaPhoto[] {
  if (user.wasCustomer) return [];

  const trades = user.services.map((s) => s.trim()).filter(Boolean);
  const photos: IdeaPhoto[] = [];
  const seen = new Set<string>();

  for (const raw of user.projects) {
    if (typeof raw !== "object" || raw === null) continue;
    const project = projectFromJson(raw as Record<string, unknown>);
    if (!project.imageUrl.trim()) continue;

    // The same photo twice in one portfolio is a duplicate publish, and two
    // identical tiles side by side read as a bug.
    const id = photoIdFor(project.imageUrl);
    if (seen.has(id)) continue;
    seen.add(id);

    photos.push({
      id,
      imageUrl: project.imageUrl,
      title: project.name,
      note: project.comment,
      contractorPhone: user.phone,
      contractorName: user.name,
      contractorImageUrl: user.imageUrl,
      contractorLocation: user.location,
      contractorVerified: isVerified(user.verificationStatus),
      trades,
      date: project.date,
    });
  }

  return photos;
}

/* ---------------------------------------------------------------- ideabooks */

export interface IdeaItem {
  id: string;
  photo: IdeaPhoto;
  savedAt: string;
}

export interface Ideabook {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  items: IdeaItem[];
}

function itemFromJson(e: Record<string, unknown>): IdeaItem | null {
  const photoRaw =
    typeof e.photo === "object" && e.photo !== null
      ? (e.photo as Record<string, unknown>)
      : e;
  const imageUrl = asString(photoRaw.imageUrl);
  if (!imageUrl.trim()) return null;

  return {
    id: asString(e.id) || photoIdFor(imageUrl),
    savedAt: asString(e.savedAt),
    photo: {
      id: photoIdFor(imageUrl),
      imageUrl,
      title: asString(photoRaw.title),
      note: asString(photoRaw.note),
      contractorPhone: asString(photoRaw.contractorPhone),
      contractorName: asString(photoRaw.contractorName),
      contractorImageUrl: asString(photoRaw.contractorImageUrl),
      contractorLocation: asString(photoRaw.contractorLocation),
      contractorVerified: asBool(photoRaw.contractorVerified),
      trades: asStringList(photoRaw.trades),
      date: asString(photoRaw.date),
    },
  };
}

export function ideabookFromJson(
  e: Record<string, unknown>,
  id: string,
): Ideabook {
  const rawItems = Array.isArray(e.items) ? e.items : [];
  return {
    id,
    title: asString(e.title),
    createdAt: asString(e.createdAt),
    updatedAt: asString(e.updatedAt),
    items: rawItems
      .map((r) =>
        typeof r === "object" && r !== null
          ? itemFromJson(r as Record<string, unknown>)
          : null,
      )
      .filter((i): i is IdeaItem => i !== null),
  };
}

export const coverUrl = (b: Ideabook): string => b.items[0]?.photo.imageUrl ?? "";
export const isFull = (b: Ideabook): boolean => b.items.length >= MAX_IDEABOOK_ITEMS;
