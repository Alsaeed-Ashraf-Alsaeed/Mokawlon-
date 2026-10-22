// منصة مقاولون — the profile's save as the editor made it before W-2b, moved here word for word: one write to the
// account's `users` document, which `firestore.rules` holds to its owner and its shape; and its photo's upload, the
// editor's before W-2d, to Firebase's storage, the address then saved with the rest.
import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import type { ProfileEngine } from "./profileEngine";

export const firebaseProfileEngine: ProfileEngine = {
  async save(draft) {
    try {
      await updateDoc(doc(db, "users", draft.phone), {
        name: draft.name.trim(),
        location: draft.location.trim(),
        aboutMe: draft.aboutMe.trim(),
        hourlyRate: draft.hourlyRate.trim(),
        isAvailable: draft.isAvailable,
        services: draft.services,
        imageUrl: draft.imageUrl,
      });
      return { ok: true };
    } catch (e) {
      // permission-denied here is almost always a shape the rules refuse — a
      // field too long, a value of the wrong type — or a session that has
      // expired. Both are actionable, so say which rather than "went wrong".
      const code = (e as { code?: string }).code ?? "";
      return {
        ok: false,
        message:
          code === "permission-denied"
            ? "تعذر الحفظ: تأكد من صحة البيانات وأنك مسجل الدخول بهذا الرقم"
            : "تعذر الحفظ، برجاء المحاولة مرة أخرى",
      };
    }
  },

  async upload(file) {
    try {
      // Loaded when a photo is picked: it brings Firebase's storage SDK, which nothing else here needs.
      const { uploadPublicImage } = await import("@/lib/uploadImage");
      const { url } = await uploadPublicImage(file);
      return { ok: true, url, upload: null };
    } catch {
      return { ok: false, message: "تعذر رفع الصورة، برجاء المحاولة مرة أخرى" };
    }
  },
};
