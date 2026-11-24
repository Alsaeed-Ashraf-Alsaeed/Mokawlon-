// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A GUEST SAVES NOTHING (the owner, 24 Nov 2026, first-hand: «the user can't save anything unless they are signed in»). The app's every
// save door asks `signedInOrToast(context)` first and says «سجل الدخول لاستخدام حسابك»; the site's doors say the same sentence, as the same
// alert toast, from one place. This holds the sentence and the toast to the Dart, and every door's Dart line to its door.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SIGN_IN_TO_USE_ACCOUNT, saySignInToUse } from "@/components/save/signInToUse";
import { toasts } from "@/components/ui/toastStore";

const SRC = join(__dirname, "..", "..");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const site = (p: string) => readFileSync(join(SRC, p), "utf8");
const lib = (p: string) => repo(`mobile-app/lib/${p}`);

afterEach(() => vi.restoreAllMocks());

describe("the sentence, and what saying it is", () => {
  const gate = lib("ui/widgets/require_sign_in.dart");

  it("is the app's `kSignInToUseAccount`, word for word, and «حسابي»'s own sentence", () => {
    expect(gate).toContain("const String kSignInToUseAccount = 'سجل الدخول لاستخدام حسابك';");
    expect(SIGN_IN_TO_USE_ACCOUNT).toBe("سجل الدخول لاستخدام حسابك");
    const profile = lib("ui/pages/profile_page.dart");
    expect(profile).toContain("showAlertToast(kSignInToUseAccount, context);");
    expect(lib("ui/widgets/profile/profile_shell.dart")).toContain("kSignInToUseAccount,\n            textAlign: TextAlign.center,");
  });

  it("is said as the app's alert toast: shared.dart's showAlertToast, four seconds, and nothing else happens", () => {
    expect(gate).toContain("if (!SignedIn.isIn) {\n    showAlertToast(kSignInToUseAccount, context);\n    return null;\n  }\n  return SignedIn.account;");
    expect(lib("shared.dart")).toMatch(/void showAlertToast\(String message, context\) \{[^}]*duration: const Duration\(seconds: 4\)[^}]*backgroundColor: Colors\.redAccent/);
    const before = toasts.snapshot().length;
    saySignInToUse();
    const now = toasts.snapshot();
    expect(now.length).toBe(before + 1);
    expect(now[now.length - 1]).toMatchObject({ message: "سجل الدخول لاستخدام حسابك", tone: "error", duration: 4000 });
    const said: string[] = [];
    saySignInToUse((m) => said.push(m));
    expect(said).toEqual(["سجل الدخول لاستخدام حسابك"]);
  });

  it("who counts as signed in is the app's: not the guest the welcome screen makes, and a phone behind the session", () => {
    const signedIn = lib("logic/session/signed_in.dart");
    expect(signedIn).toContain("static bool get isIn => !isGuestUser && phone.isNotEmpty;");
    expect(signedIn).toContain("static String get account => isIn ? phone : '';");
  });
});

describe("every save door of the app asks first, and every one has its door on the site", () => {
  const ask = "final String? owner = signedInOrToast(context);\n            if (owner == null) return;";
  const doors: Array<[string, string, string[]]> = [
    ["the heart on a contractor", "ui/widgets/request/save_contractor_button.dart", ["components/contractors/ContractorHeart.tsx"]],
    ["the heart on a property", "ui/widgets/properties/save_property_button.dart", ["components/SaveToggle.tsx"]],
    ["the heart on a listing", "ui/widgets/marketplace/save_listing_button.dart", ["components/SaveToggle.tsx"]],
    ["the bookmark on a project", "ui/widgets/request/save_request_button.dart", ["components/requests/CardSaveButton.tsx", "components/SaveToggle.tsx"]],
  ];
  for (const [name, dart, files] of doors) {
    it(`${name}: the app says why and saves nothing, and the site's door says the same`, () => {
      expect(lib(dart), dart).toContain(ask);
      expect(lib(dart), dart).not.toContain("isGuestUser");
      for (const f of files) expect(site(f), f).toContain("saySignInToUse");
    });
  }

  it("«احفظ في دفتر»: the sheet is the one door into a book, a guest is not shown it, and the site's button says the sentence instead of opening it", () => {
    const sheet = lib("ui/widgets/ideas/save_to_ideabook_sheet.dart");
    expect(sheet).toContain("final String? account = signedInOrToast(context);\n  if (account == null) return;\n  await showModalBottomSheet<void>(");
    expect(site("components/SaveToIdeabook.tsx")).toContain("saySignInToUse");
  });

  it("«دفاتر أفكاري»: «+» saves nothing for a guest (the site has no «+»: a book is made by saving a photo into it), and the guest's page asks him to sign in (the site's /me pages send a guest to /login)", () => {
    const page = lib("ui/pages/ideabooks_page.dart");
    expect(page).toContain("final String? owner = signedInOrToast(context);\n    if (owner == null) return;\n    if (Ideabooks.instance.isFull) {");
    expect(page).toContain("title: guest ? kSignInToUseAccount : 'لا توجد دفاتر بعد',");
    expect(site("app/me/ideabooks/page.tsx")).toContain('if (!read) redirect("/login?next=%2Fme%2Fideabooks");');
  });
});
