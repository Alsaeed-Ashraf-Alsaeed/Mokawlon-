// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A GUEST ON «دفاتر أفكاري» (the app's fixI review, item 1; the owner, 24 Nov 2026: «the user can't save anything unless they are signed in»).
// The app's page draws a guest ONE sentence, «سجل الدخول لاستخدام حسابك», and ONE button, «تسجيل الدخول», which does what the home header's
// «تسجيل الدخول» chip does (`signInFromGuest`: the guest flag and the phone dropped, the app restarted into the welcome screen); the save
// hint «احفظ صور الأعمال التي تعجبك…», the gallery button «تصفح معرض الأفكار» and «لا توجد دفاتر بعد» are for a signed-in visitor's empty shelf
// alone. The site has no such page for a guest, on purpose, and the same thing happens: `/me` is the site's signed-in tree, so a guest who
// asks for «دفاتر أفكاري» is sent to /login by the proxy (no sign-in mark) and, with a stale mark, by the page itself, to the header's own
// «دخول» destination with the way back (`signInHref`), where the sign-in's words are. Nothing of the shelf is drawn for a guest, so none of the
// three signed-in lines is. Held here: the Dart's lines, the site's two doors and their destination, the signed-in empty state unchanged, and that
// the site names no account in a save (the app's `_mine` / `ideabookOwner` rules have no twin gap: see the second half).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { signInHref } from "@/components/auth/AccountMenu";

const SRC = join(__dirname, "..", "..");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const dart = (p: string) => repo(`mobile-app/lib/${p}`);
const site = (p: string) => readFileSync(join(SRC, p), "utf8");

describe("the app's guest page, line by line", () => {
  const page = dart("ui/pages/ideabooks_page.dart");
  const gate = dart("ui/widgets/require_sign_in.dart");

  it("a guest gets one sentence and one button, and nothing else: no message, no browse button", () => {
    expect(page).toContain(
      "                if (!SignedIn.isIn) {\n                  return AppEmptyState(\n                    icon: Icons.lock_outline,\n                    title: kSignInToUseAccount,\n                    actionLabel: kSignInLabel,\n                    onAction: () => signInFromGuest(context),\n                  );\n                }",
    );
    // The guest's call has no `message:` and no `_browse`: the block ends at its own closing parenthesis.
    const guest = page.slice(page.indexOf("if (!SignedIn.isIn) {"), page.indexOf("return AppEmptyState(", page.indexOf("if (!SignedIn.isIn) {") + 60 + 5));
    expect(guest).not.toContain("message:");
    expect(guest).not.toContain("_browse");
    expect(guest).not.toContain("تصفح");
  });

  it("the signed-in empty shelf is the one that keeps the hint, the gallery button and «لا توجد دفاتر بعد»", () => {
    expect(page).toContain(
      "                return AppEmptyState(\n                  icon: Icons.collections_bookmark_outlined,\n                  title: 'لا توجد دفاتر بعد',\n                  message: 'احفظ صور الأعمال التي تعجبك من معرض الأفكار، '\n                      'ثم أرسل الدفتر كله في طلب واحد.',\n                  actionLabel: 'تصفح معرض الأفكار',\n                  onAction: _browse,\n                );",
    );
    // And the old guest branch (one empty state whose icon, title were chosen by `guest`) is gone.
    expect(page).not.toContain("final bool guest = !SignedIn.isIn;");
    expect(page).not.toContain("guest ? kSignInToUseAccount");
  });

  it("the button's word and its action are the home header chip's: one label, one action", () => {
    expect(gate).toContain("const String kSignInLabel = 'تسجيل الدخول';");
    expect(gate).toContain("void signInFromGuest(BuildContext context) {\n  isGuestUser = false;\n  userPhone = null;\n  restartApp(context);\n}");
    const header = dart("ui/widgets/home/home_header.dart");
    expect(header).toContain("onTap: () => signInFromGuest(context),");
    expect(header).toContain("          kSignInLabel,");
    expect(header).toContain("import 'package:real_state/ui/widgets/require_sign_in.dart' show kSignInLabel, signInFromGuest;");
    // The chip's old inline action is gone: there is one.
    expect(header).not.toContain("isGuestUser = false;");
  });
});

describe("the site: a guest is sent to the header's own sign-in, with the way back; the signed-in empty shelf is as it was", () => {
  it("the page's guest door is /login with `next` the shelf: the same address the header's «دخول» builds from this page", () => {
    expect(signInHref("/me/ideabooks", "")).toBe("/login?next=%2Fme%2Fideabooks");
    const pageSource = site("app/me/ideabooks/page.tsx");
    expect(pageSource).toContain('if (!read) redirect("/login?next=%2Fme%2Fideabooks");');
    expect(pageSource).toContain('import { redirect } from "next/navigation";');
  });

  it("and the proxy sends a guest with no sign-in mark to /login before the page runs, for the shelf and every book (the site's signed-in tree)", () => {
    const proxy = site("proxy.ts");
    expect(proxy).toContain('const SIGNED_IN_ROUTES = ["/me", "/admin"];');
    expect(proxy).toContain("if (isSignedInRoute(pathname) && !request.cookies.has(signedInCookie(process.env))) {");
    expect(proxy).toContain('login.searchParams.set("next", `${pathname}${search}`);');
    expect(proxy).toContain("return NextResponse.redirect(login, 307);");
  });

  it("nothing of the guest's old three lines is on the site's page, and the signed-in empty shelf is unchanged", () => {
    const pageSource = site("app/me/ideabooks/page.tsx");
    expect(pageSource).toContain('text="لم تنشئ أي دفتر بعد. افتح أي صورة في معرض الأفكار واحفظها في دفتر جديد."');
    expect(pageSource).toContain("تصفح الأفكار");
    // No guest branch, no sign-in sentence, no lock icon: the page is the signed-in visitor's alone.
    expect(pageSource).not.toContain("سجل الدخول لاستخدام حسابك");
    expect(pageSource).not.toMatch(/SIGN_IN_TO_USE_ACCOUNT|saySignInToUse|\block_outline\b/);
  });
});

describe("the app's `_mine` and `ideabookOwner` rules have no twin gap on the site: no save, shelf write or kept press names an account the session is not", () => {
  const saved = dart("logic/favourites/saved_contractors.dart");
  const books = dart("logic/ideas/ideabooks_store.dart");
  const owner = dart("ui/widgets/require_sign_in.dart");

  it("the app's two rules, pinned: a store refuses a write for another account, and every door resolves its owner one way", () => {
    expect(saved).toContain("bool _mine(String ownerPhone) => ownerPhone.isNotEmpty && ownerPhone == _owner;");
    expect(books).toContain("bool _mine(String ownerPhone) => ownerPhone.isNotEmpty && ownerPhone == _owner;");
    expect(owner).toContain("String ideabookOwner(String cubitPhone) => cubitPhone.isNotEmpty ? cubitPhone : SignedIn.account;");
    expect(dart("ui/pages/idea_photo_page.dart")).toContain("if (mounted && !Ideabooks.instance.isSaved(_photo.id)) showDoneToast('أُزيلت من دفاترك', context);");
  });

  it("the site's saved writes and its shelf's writes carry no account of the browser's choosing: the API takes it from the session, and the controls' `owner` is dropped by the API's engine", () => {
    // The saved lists: PUT and DELETE /me/saved/:kind/:id, no account in the path or the body.
    const api = site("lib/api/saved.ts");
    expect(api).toContain("const path = (kind: ApiSavedKind) => `/me/saved/${kind}`;");
    expect(api).toContain('apiRequest<unknown>("PUT", `${path(kind)}/${encodeURIComponent(id)}`, {}, fetcher);');
    expect(api).toContain('apiRequest<unknown>("DELETE", `${path(kind)}/${encodeURIComponent(id)}`, undefined, fetcher);');
    expect(api).not.toMatch(/accountId|ownerPhone|owner:/);
    // The shelf: the new backend's engine ignores the owner the controls pass (`_owner`); only Firebase's, which names its document's path, uses it.
    const engine = site("components/me/ideabooks/apiIdeabookEngine.ts");
    for (const door of ["async rename(_owner, bookId, title)", "async drop(_owner, bookId)", "async removePhoto(_owner, bookId, key)"]) expect(engine, door).toContain(door);
    expect(site("lib/api/ideabooks.ts")).not.toMatch(/owner|accountId/i);
    // The sheet's save and create: through N2/N3 by the book's id and the photo, never by an account.
    expect(site("components/ideabookSave/apiSaveSheetEngine.ts")).not.toMatch(/owner|accountId/i);
  });

  it("the one place the browser names an account is a kept press's key: the id of the account the page holds, or, with none, the session's own (`GET /me`)", () => {
    const pending = site("lib/savedPending.ts");
    expect(pending).toContain("account: async () => known() ?? deps.account(),");
    expect(pending).toContain("account: () => withinTime(askMyAccountId(), SEND_TIMEOUT_MS, null),");
    expect(pending).toContain("export const pendingKey = (listKey: string, account: string): string => `${listKey}|${account}|pending`;");
    // And a resend sends only the marks of the account the SESSION names now, as the app's store is loaded for one.
    expect(pending).toContain("const account = await deps.account();\n    if (!account) return {};\n    const store = deps.store;\n    // Whose sign-in these marks are sent under: if it changes hands while they wait, they are not sent as the next account.\n    const born = signInHands();\n    for (const id of Object.keys(readMarks(store, listKey, account))) {");
  });
});
