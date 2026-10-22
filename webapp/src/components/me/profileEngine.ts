// منصة مقاولون — what the profile editor hands its engine, and what it hears back: the editor owns the fields and
// their checks, the engine what a save sends and what a refusal says, fixed at build (`./profileChoice`).

/** The form as the person left it, checked by the editor (the name and the city) before it is handed over. */
export interface ProfileDraft {
  phone: string;
  name: string;
  location: string;
  aboutMe: string;
  hourlyRate: string;
  isAvailable: boolean;
  services: string[];
  imageUrl: string;
  /** What became of the photo since the form opened. The new backend writes it by a route of its own (B2's photo,
   *  0235); Firebase's save writes `imageUrl` and reads none of this. */
  photo: PhotoChange;
  /** Whether the account is a contractor's, whose rate, availability and trades the form shows. */
  contractor: boolean;
}

/** Kept as it was, removed, or replaced by a photo uploaded since (U2's id for it, on the new backend). */
export type PhotoChange = { kind: "kept" } | { kind: "removed" } | { kind: "uploaded"; upload: string };

/**
 * What the editor holds of the photo once a save that sent `sent` has succeeded: kept, unless the photo changed while
 * the save was in flight — a pick that landed, «إزالة» pressed — which that save did not send, so the next one must
 * (the W-2d review's F1: an answer must not reset state it did not send). Told apart by identity: each change is a new
 * value.
 */
export function photoAfterSave(sent: PhotoChange, current: PhotoChange): PhotoChange {
  return current === sent ? { kind: "kept" } : current;
}

export type ProfileSaved = { ok: true } | { ok: false; message: string };

/** A picked photo, uploaded: the address the form shows, and the upload a save attaches (null where the save writes
 *  the address itself, as Firebase's does). */
export type PhotoPicked = { ok: true; url: string; upload: string | null } | { ok: false; message: string };

export interface ProfileEngine {
  save(draft: ProfileDraft): Promise<ProfileSaved>;
  /** Uploads a picked photo where the build's photos go; the save that follows keeps it. */
  upload(file: File): Promise<PhotoPicked>;
}
