// منصة مقاولون — a contractor's profile offers no call and no WhatsApp, as the app's offers none (the owner, 10 November
// 2026: contact is through the app only; each_worker_page.dart dropped its tel: and WhatsApp in bfe078b90, and the
// site's page its links with W-P). The sign-in ask that stopped a guest's tap on them (SignInToContact, the app's
// «الرجاء تسجيل الدخول للتواصل مع المقاول»; the owner, 9 November 2026) wrapped nothing after that and no page drew it,
// so it went in round 11 (the lead's call); its line is in no app file. readSignedIn, which it read at the tap, stays:
// «اطلب مثله» (requests/RequestLikeThis.tsx) reads it the same way.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllGlobals());

const REPO = join(new URL(".", import.meta.url).pathname, "../../../..");
const PAGE = join(REPO, "webapp/src/app/contractor/[address]/page.tsx");

/** Every Dart file under the app's lib whose text says `line`, relative to lib with forward slashes, sorted. */
function dartSaying(line: string): string[] {
  const lib = join(REPO, "mobile-app/lib");
  return readdirSync(lib, { recursive: true, encoding: "utf8" })
    .filter((p) => p.endsWith(".dart") && readFileSync(join(lib, p), "utf8").includes(line))
    .map((p) => p.split(sep).join("/"))
    .sort();
}

describe("the contractor page draws no call or WhatsApp link since W-P, as the app's profile draws none", () => {
  const src = readFileSync(PAGE, "utf8");

  it("no call link, no WhatsApp link, and nothing that wrapped them", () => {
    expect(src).not.toMatch(/tel:|wa\.me|whatsapp:/);
    expect(src).not.toContain("CallLinks");
    expect(src).not.toContain("SignInToContact");
    expect(src).not.toContain("WHATSAPP_HELLO");
  });

  it("nor does the app's: «مراسلة» is its one door, and no tel: or WhatsApp is launched from it", () => {
    // The app's `profileWhatsAppUri` went with its buttons (owner, 10 Nov 2026), and so did `_externalContactButton`,
    // whose guest tap said the line below: its coming back is what this pin is for.
    const dart = readFileSync(join(REPO, "mobile-app/lib/ui/pages/each_worker_page.dart"), "utf8");
    expect(dart).not.toContain("profileWhatsAppUri");
    expect(dart).not.toContain("_externalContactButton(");
    // In its code: a comment that names the buttons it once had is not one (lines that are comments are left out).
    const code = dart.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
    expect(code).not.toMatch(/'tel:|whatsapp:\/\/|wa\.me/);
    // CONTROL: the comment is there, so the filter is what keeps it out.
    expect(dart).toContain("`tel:` and `whatsapp://`");
    expect(dart).toContain("«مراسلة» is the one door (owner, 10 Nov 2026: contact is through the app only — no call and");
  });

  it("nor the sign-in ask that stopped a guest's tap on them: its file is gone, and its line is in no app file", () => {
    expect(existsSync(join(REPO, "webapp/src/components/SignInToContact.tsx"))).toBe(false);
    // The app's toast went with its buttons (bfe078b90): no file under lib says it, so the site has nothing to mirror.
    expect(dartSaying("الرجاء تسجيل الدخول للتواصل مع المقاول")).toEqual([]);
    // CONTROLS: the path is read where the site's files are, and the walk reads the app's files: it finds the door.
    expect(existsSync(join(REPO, "webapp/src/components/chat/StartChatApi.tsx"))).toBe(true);
    expect(dartSaying("'مراسلة',")).toContain("ui/pages/each_worker_page.dart");
  });

  it("the encoded link is the one a browser opens", () => {
    expect(`https://wa.me/966552160012?text=${encodeURIComponent("مرحبا، أتواصل معك عبر منصة مقاولون")}`)
      .toBe("https://wa.me/966552160012?text=%D9%85%D8%B1%D8%AD%D8%A8%D8%A7%D8%8C%20%D8%A3%D8%AA%D9%88%D8%A7%D8%B5%D9%84%20%D9%85%D8%B9%D9%83%20%D8%B9%D8%A8%D8%B1%20%D9%85%D9%86%D8%B5%D8%A9%20%D9%85%D9%82%D8%A7%D9%88%D9%84%D9%88%D9%86");
  });
});

describe("readSignedIn, read at the tap", () => {
  it("is the build's cookie: on a Firebase build the uid, nothing else", async () => {
    const real = await vi.importActual<typeof import("@/components/auth/AccountMenu")>("@/components/auth/AccountMenu");
    vi.stubGlobal("document", { cookie: "" });
    expect(real.readSignedIn()).toBe(false);
    vi.stubGlobal("document", { cookie: "mk_in=1" });
    expect(real.readSignedIn()).toBe(false);
    vi.stubGlobal("document", { cookie: "a=b; mokawlon_uid=%2B966552160012" });
    expect(real.readSignedIn()).toBe(true);
  });
});
