// منصة مقاولون — what a form says once its save is in: the app's showDoneToast after a new project, goods advert or
// sponsored ad, word for word, in the site's toast; and the ✓ face's short line on the site's morphing button.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SEND_TERMS, SENT_FACE, SENT_TOAST } from "@/lib/models/sendWords";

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

describe("the sponsored-ad form (sponsored_ad_form_page.dart)", () => {
  const form = site("components/me/AdForm.tsx");

  it("the toast is the form's own for a new ad, and is said only then, before «إعلاناتي الممولة» opens", () => {
    expect(dart("ui/pages/sponsored_ad_form_page.dart")).toContain(
      `(_isEditing && done is SponsoredActionSuccessState ? done.message : null) ?? '${SENT_TOAST.advert}',`,
    );
    expect(form).toMatch(/if \(done\.ok\) \{\n(?:\s*\/\/[^\n]*\n)*\s*if \(!existing\) toast\(SENT_TOAST\.advert\);\n\s*setSent\(true\);\n\s*router\.replace\("\/me\/ads"\);/);
    expect(form.match(/toast\(SENT_TOAST\./g)).toHaveLength(1);
    expect(form).toContain("doneLabel={SENT_FACE.sent}");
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
    expect(form).toMatch(/if \(done\.ok\) \{\n(?:\s*\/\/[^\n]*\n)*\s*if \(!existing\) toast\(SENT_TOAST\.listing\);\n\s*setSent\(true\);\n\s*router\.push\("\/me\/goods"\);/);
    expect(form.match(/toast\(SENT_TOAST\./g)).toHaveLength(1);
    expect(form).toContain("doneLabel={SENT_FACE.sent}");
  });
});

describe("«انشر مشروعك» (request_form_page.dart)", () => {
  const form = site("components/me/RequestForm.tsx");

  it("says the toast after a new project lands, before the page moves on — never after an edit, as the app", () => {
    expect(form).toMatch(/clearRequestDraft\(phone\);\n(?:\s*\/\/[^\n]*\n)*\s*if \(!existing\) toast\(SENT_TOAST\.request\);\n\s*router\.push\(engine\.landing\);/);
    expect(form.match(/toast\(SENT_TOAST\./g)).toHaveLength(1);
  });

  it("the ✓ says «تم الإرسال» for a new project and «تم الحفظ» for an edit", () => {
    expect(SENT_FACE).toEqual({ sent: "تم الإرسال", saved: "تم الحفظ" });
    expect(form).toContain("doneLabel={existing ? SENT_FACE.saved : SENT_FACE.sent}");
  });
});
