// منصة مقاولون — what a form says once its save is in: the app's showDoneToast after a new project, goods advert or
// sponsored ad, word for word, in the site's toast; and the ✓ face's short line on the site's morphing button.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { EDIT_TOAST, SEND_TERMS, SENT_FACE, SENT_TOAST, editSentBack, editToast, sentFace } from "@/lib/models/sendWords";
import { requestDoneFace } from "@/lib/models/requestRejectedEdit";

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (path: string) => readFileSync(join(ROOT, "mobile-app/lib", path), "utf8");
const SRC = join(__dirname, "..", "..");
const site = (path: string) => readFileSync(join(SRC, path), "utf8");

describe("the toasts are the app's, word for word", () => {
  it("a new project: the cubit's, once the project is sent", () => {
    expect(dart("logic/users_cubit/user_cubit.dart")).toContain(`showDoneToast('${SENT_TOAST.request}', context);`);
  });

  it("a new goods advert: the form's own, when it is not an edit", () => {
    expect(dart("ui/pages/listing_form_page.dart")).toContain(
      `_isEditing && done is ListingsActionSuccessState ? done.message : '${SENT_TOAST.listing}';`,
    );
  });
});

describe("an edit's toast is the cubit's, by what the edit's answer says (R22-W13-1, 0347)", () => {
  const listings = dart("logic/listings_cubit/listings_cubit.dart");
  const sponsored = dart("logic/sponsored_cubit/sponsored_cubit.dart");

  it("the words: back into review, or each cubit's unchangedEditText, word for word", () => {
    for (const cubit of [listings, sponsored]) {
      expect(cubit).toContain(`message: sentBack ? '${EDIT_TOAST.sentBack}' : unchangedEditText,`);
    }
    expect(listings).toContain(`static const String unchangedEditText = '${EDIT_TOAST.unchanged.listing}';`);
    expect(sponsored).toContain(`static const String unchangedEditText = '${EDIT_TOAST.unchanged.advert}';`);
    // And the forms show the cubit's message only for an edit, the form's own line for a new one.
    expect(dart("ui/pages/listing_form_page.dart")).toContain("_isEditing && done is ListingsActionSuccessState ? done.message :");
    expect(dart("ui/pages/sponsored_ad_form_page.dart")).toContain("(_isEditing && done is SponsoredActionSuccessState ? done.message : null) ??");
  });

  it("sent back unless the answer names a status the app knows other than pending — none, or an unknown one, is sent back", () => {
    // The app's read of H5's and I4's answer, and the enums it reads into.
    expect(dart("data/api/listings_writes.dart")).toContain("return ListingStatus.values.asNameMap()[answer['status']] ?? ListingStatus.pending;");
    expect(dart("data/api/sponsored_ads_writes.dart")).toContain("return SponsoredAdStatus.values.asNameMap()[answer['status']] ?? SponsoredAdStatus.pending;");
    expect(dart("logic/listings_cubit/listings_cubit.dart")).toContain("final bool sentBack = await _writes.updateContent(listing) == ListingStatus.pending;");
    const listingEnum = /enum ListingStatus \{ ([^}]+) \}/.exec(dart("data/models/listing_model.dart"))?.[1].split(", ") ?? [];
    const adEnum = [...(/enum SponsoredAdStatus \{([\s\S]*?);/.exec(dart("data/models/sponsored_ad_model.dart"))?.[1] ?? "")
      .replace(/\/\/\/[^\n]*/g, "").matchAll(/(\w+)/g)].map((m) => m[1]);
    expect(listingEnum).toEqual(["pending", "approved", "rejected"]);
    expect(adEnum).toEqual(listingEnum);
    for (const status of listingEnum) expect(editSentBack({ id: "x", status }), status).toBe(status === "pending");
    for (const answer of [{ id: "x" }, { id: "x", status: "expired" }, { id: "x", status: "APPROVED" }, { id: "x", status: 1 }, null, "approved"]) {
      expect(editSentBack(answer), JSON.stringify(answer)).toBe(true);
    }
  });

  it("the toast for an edit: kept as it was only when the save says so", () => {
    expect(editToast("listing", { unchanged: true })).toBe(EDIT_TOAST.unchanged.listing);
    expect(editToast("advert", { unchanged: true })).toBe(EDIT_TOAST.unchanged.advert);
    expect(editToast("listing", {})).toBe(EDIT_TOAST.sentBack);
    expect(editToast("advert", {})).toBe(EDIT_TOAST.sentBack);
  });

  it("the ✓ face follows the save: «تم الحفظ» for an edit that changed nothing, «تم الإرسال» for a new one or one sent back", () => {
    expect(SENT_FACE).toEqual({ sent: "تم الإرسال", saved: "تم الحفظ" });
    expect(sentFace(true, { unchanged: true })).toBe(SENT_FACE.saved);
    expect(sentFace(true, {})).toBe(SENT_FACE.sent);
    expect(sentFace(false, {})).toBe(SENT_FACE.sent);
    // A new one is sent whatever its answer carries: only an edit can be kept as it was.
    expect(sentFace(false, { unchanged: true })).toBe(SENT_FACE.sent);
  });
});

describe("the sponsored-ad form (sponsored_ad_form_page.dart)", () => {
  const form = site("components/me/AdForm.tsx");

  it("the toast is the form's own for a new ad, and is said only then, before «إعلاناتي الممولة» opens", () => {
    expect(dart("ui/pages/sponsored_ad_form_page.dart")).toContain(
      `(_isEditing && done is SponsoredActionSuccessState ? done.message : null) ?? '${SENT_TOAST.advert}',`,
    );
    expect(form).toMatch(/if \(done\.ok\) \{\n(?:\s*\/\/[^\n]*\n)*\s*toast\(existing \? editToast\("advert", done\) : SENT_TOAST\.advert\);\n\s*setSent\(sentFace\(Boolean\(existing\), done\)\);\n\s*router\.replace\("\/me\/ads"\);/);
    expect(form.match(/toast\(/g)).toHaveLength(1);
    // The ✓ is the face the save earned: «تم الحفظ» for an edit that changed nothing (sentFace, below).
    expect(form).toContain("phase={sendPhase({ sent: sent !== null, busy, uploading: wait.uploading > 0 })}");
    expect(form).toContain("doneLabel={sent ?? SENT_FACE.sent}");
  });

  it("ends on the app's line under its send, word for word, and no longer on the site's own", () => {
    // The Dart's two adjacent literals joined, as the sentence reads on screen: the Text right under the send.
    const page = dart("ui/pages/sponsored_ad_form_page.dart").replace(/'\s*\n\s*'/g, "");
    expect(page).toMatch(new RegExp(
      `onTap: _submit,\\n\\s*\\),\\n\\s*SizedBox\\(height: 10\\.h\\),\\n\\s*Text\\(\\n\\s*'${SEND_TERMS.advert.replace(/[.]/g, "\\.")}',`,
    ));
    expect(form.match(/\{SEND_TERMS\.advert\}/g)).toHaveLength(1);
    // After the send (and its wait line), the form's last element, as the app's last widget.
    expect(form).toMatch(/<UploadWaitLine [^\n]*\n(?:\s*\{\/\*[^\n]*\*\/\}\n)?\s*<p [^>]*>\{SEND_TERMS\.advert\}<\/p>\n\s*<\/form>/);
    expect(form).not.toContain("يُراجَع الإعلان قبل نشره");
  });
});

describe("the goods form (listing_form_page.dart)", () => {
  const form = site("components/me/ListingForm.tsx");

  it("says the toast after a new advert lands, then holds its ✓ while «بضائعي» opens", () => {
    expect(form).toMatch(/if \(done\.ok\) \{\n(?:\s*\/\/[^\n]*\n)*\s*toast\(existing \? editToast\("listing", done\) : SENT_TOAST\.listing\);\n\s*setSent\(sentFace\(Boolean\(existing\), done\)\);\n\s*router\.push\("\/me\/goods"\);/);
    expect(form.match(/toast\(/g)).toHaveLength(1);
    expect(form).toContain("phase={sendPhase({ sent: sent !== null, busy, uploading: wait.uploading > 0 })}");
    expect(form).toContain("doneLabel={sent ?? SENT_FACE.sent}");
  });
});

describe("«انشر مشروعك» (request_form_page.dart)", () => {
  const form = site("components/me/RequestForm.tsx");

  it("says the toast after a new project lands, before the page moves on — after an edit the app's own line, «أُعيد إرسال طلبك للمراجعة» (the only edit there is makes a NEW project, 0511; requestRejectedEdit.test.ts), and then opens the new project", () => {
    expect(form).toMatch(/clearRequestDraft\(phone\);\n(?:\s*\/\/[^\n]*\n)*\s*if \(!existing\) toast\(SENT_TOAST\.request\);\n\s*else toast\(done\.recovered \? REPLACE_SENT_LINE : saidAfter\);\n(?:\s*\/\/[^\n]*\n)*\s*router\.push\(existing && done\.id \? `\/me\/requests\/\$\{encodeURIComponent\(done\.id\)\}` : engine\.landing\);/);
    expect(form.match(/toast\(SENT_TOAST\./g)).toHaveLength(1);
  });

  it("the ✓ says «تم الإرسال» for a new project and «تم الحفظ» for an edit — the app's «أُعيد إرسال طلبك للمراجعة» for a refused project's, which goes back to the moderators", () => {
    expect(SENT_FACE).toEqual({ sent: "تم الإرسال", saved: "تم الحفظ" });
    expect(form).toContain("doneLabel={requestDoneFace(existing)}");
    expect(requestDoneFace(null)).toBe(SENT_FACE.sent);
    expect(requestDoneFace({ status: "open" } as never)).toBe(SENT_FACE.saved);
    // A taken-down project's edit made a new project too (0511): the app's line, whatever status it kept.
    expect(requestDoneFace({ status: "open", takenDown: true } as never)).toBe("أُعيد إرسال طلبك للمراجعة");
    expect(requestDoneFace({ status: "rejected" } as never)).toBe("أُعيد إرسال طلبك للمراجعة");
  });
});
