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
  /** Whether the account is a contractor's, whose rate, availability and trades the form shows. */
  contractor: boolean;
}

export type ProfileSaved = { ok: true } | { ok: false; message: string };

export interface ProfileEngine {
  save(draft: ProfileDraft): Promise<ProfileSaved>;
}
