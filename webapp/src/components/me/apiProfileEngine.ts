// منصة مقاولون — the profile's save on the new backend (W-2b): B2 (PATCH /me) with the name, the city by the
// catalogue's id and the about, and for a contractor the availability and the hourly rate; then B3 (PUT
// /me/services) with the trades by id, as the app's MeApi sends them; then the photo by its own route (W-2d). A
// refusal reads as the app's sentence for its code (`apiMessage`). A picked photo goes up first, at the app's three
// sizes (`@/lib/photoLadder`), through U1, the store and U2 (`@/lib/api/uploads`), and the save attaches it; a refused
// photo reads as every photo path reads one (`photoMessage`, W-2i).
import { cityIdFor, knownTradeIds } from "@/lib/api/catalogues";
import { MAX_TRADES, deleteMyPhoto, patchMe, putMyPhoto, putMyTrades } from "@/lib/api/me";
import { apiMessage, photoMessage } from "@/lib/api/messages";
import { uploadPhoto } from "@/lib/api/uploads";
import { ladderPhoto } from "@/lib/photoLadder";
import type { ProfileEngine } from "./profileEngine";

/** What a save says when the city it was given has no id in the catalogue, or a catalogue it needs cannot be read. */
export const UNRESOLVED = "تعذر الحفظ، برجاء المحاولة مرة أخرى";

/** What a save says when more trades are chosen than B3 takes, in the app's wording for a cap («… كحد أقصى»). */
export const TOO_MANY_TRADES = `يمكن اختيار ${MAX_TRADES} تخصصًا كحد أقصى`;

export const apiProfileEngine: ProfileEngine = {
  async save(draft) {
    // The editor has checked the city against the site's list; the catalogue is the API's, and a city it does not
    // know is not sent as some other id, nor left out of a save that says it was made.
    const cityId = await cityIdFor(draft.location);
    if (cityId === null) return { ok: false, message: UNRESOLVED };
    // A contractor's trades by id, resolved before anything is written: B3 REPLACES the list, so no trade chosen is
    // left out of a save that says it was made. More than B3 takes, a label the catalogue does not know, and a
    // catalogue that cannot be read each stop the save, where a cut or a skip would remove trades under «تم الحفظ»
    // (the W-2b review's F1 and F2). Each once, in the order chosen; none chosen is a contractor with no trades,
    // which the route takes and the form warns about.
    const chosen = draft.contractor ? [...new Set(draft.services.map((s) => s.trim()))] : [];
    if (chosen.length > MAX_TRADES) return { ok: false, message: TOO_MANY_TRADES };
    const tradeIds = draft.contractor ? await knownTradeIds(chosen) : [];
    if (tradeIds === null) return { ok: false, message: UNRESOLVED };
    const patched = await patchMe({
      name: draft.name.trim(),
      cityId,
      aboutMe: draft.aboutMe.trim(),
      ...(draft.contractor
        ? { contractor: { isAvailable: draft.isAvailable, hourlyRateText: draft.hourlyRate.trim() || null } }
        : {}),
    });
    if (!patched.ok) return { ok: false, message: apiMessage(patched.error) };
    if (draft.contractor) {
      const traded = await putMyTrades(tradeIds);
      if (!traded.ok) return { ok: false, message: apiMessage(traded.error) };
    }
    // The photo by its own route (0235): the upload picked since the form opened, or none.
    if (draft.photo.kind !== "kept") {
      const done = draft.photo.kind === "uploaded" ? await putMyPhoto(draft.photo.upload) : await deleteMyPhoto();
      if (!done.ok) return { ok: false, message: apiMessage(done.error) };
    }
    return { ok: true };
  },

  async upload(file) {
    const laddered = await ladderPhoto(file);
    if (!laddered.ok) return { ok: false, message: photoMessage({ code: laddered.code }) };
    const up = await uploadPhoto({ contentType: laddered.contentType, full: laddered.full, rungs: laddered.rungs });
    if (!up.ok) return { ok: false, message: photoMessage(up.error) };
    return { ok: true, url: up.data.url, upload: up.data.id };
  },
};
