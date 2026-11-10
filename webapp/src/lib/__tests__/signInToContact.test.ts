// منصة مقاولون — a signed-out visitor's «اتصال» and «واتساب» on a contractor's profile ask them to sign in, as the
// app's do (each_worker_page.dart, `_externalContactButton`; the owner, 9 November 2026: "yes it should ask for sign
// in"), and WhatsApp opens with the app's words typed (`profileWhatsAppUri`; main2's parity sweep C, H2). The site's
// buttons dialled for anybody, and its WhatsApp opened empty. SignInToContact runs as a function, its state held by a
// stand-in for React's useState, so a tap is the handler the browser calls.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0 }));
const who = vi.hoisted(() => ({ signedIn: false }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
}));
vi.mock("@/components/auth/AccountMenu", () => ({ readSignedIn: () => who.signedIn }));
vi.mock("@/components/nav/AppLink", () => ({ AppLink: function AppLink() { return null; } }));

import { SIGN_IN_TO_CONTACT, SignInToContact } from "@/components/SignInToContact";
import { AppLink } from "@/components/nav/AppLink";

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, type: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (el.type === type) out.push(el);
  all(el.props.children, type, out);
  return out;
}
const words = (el: El) => [el.props.children].flat(3).filter((c) => typeof c === "string").join("").trim();

const BACK = "/contractor/مؤسسة-البناء";
// What the page hands it: the two links, as CallLinks draws them.
const links = [
  { type: "a", props: { href: "tel:+966552160012", children: "اتصال" } },
  { type: "a", props: { href: "https://wa.me/966552160012?text=x", children: "واتساب" } },
];
const draw = () => { hooks.i = 0; return SignInToContact({ back: BACK, className: "space-y-2.5", children: links as unknown as React.ReactNode }) as unknown as El; };
/** The element that listens: the one carrying onClickCapture. */
const catcher = () => all(draw(), "div").find((d) => typeof d.props.onClickCapture === "function")!;
/** A tap on something inside it, through the capture handler the browser calls. */
function tap(kind: "onClickCapture" | "onAuxClickCapture", onLink = true) {
  let prevented = false;
  const target = { closest: (sel: string) => (onLink && sel === "a[href]" ? {} : null) };
  (catcher().props[kind] as (e: unknown) => void)({ target, preventDefault: () => { prevented = true; } });
  return prevented;
}
const notice = () => all(draw(), "p").find((p) => p.props.role === "status");

beforeEach(() => { hooks.states = []; who.signedIn = false; });
afterEach(() => vi.unstubAllGlobals());

describe("SignInToContact: a guest's tap asks sign-in, as the app's", () => {
  it("draws the links and nothing else before a tap", () => {
    expect(all(draw(), "a").map((a) => a.props.href)).toEqual(["tel:+966552160012", "https://wa.me/966552160012?text=x"]);
    expect(notice()).toBeUndefined();
  });

  it("signed out: the tap is stopped and the app's line comes up, with the way to sign in and come back", () => {
    expect(tap("onClickCapture")).toBe(true);
    const p = notice()!;
    expect(words(p)).toBe("الرجاء تسجيل الدخول للتواصل مع المقاول");
    const signIn = all(p, AppLink);
    expect(signIn).toHaveLength(1);
    expect(signIn[0].props.href).toBe(`/login?next=${encodeURIComponent(BACK)}`);
    expect(words(signIn[0])).toBe("تسجيل الدخول");
  });

  it("signed out: a middle click is stopped too", () => {
    expect(tap("onAuxClickCapture")).toBe(true);
    expect(notice()).toBeDefined();
  });

  it("signed in: the tap goes through, nothing is said", () => {
    who.signedIn = true;
    expect(tap("onClickCapture")).toBe(false);
    expect(tap("onAuxClickCapture")).toBe(false);
    expect(notice()).toBeUndefined();
  });

  it("a tap beside the links is not one: nothing stopped, nothing said", () => {
    expect(tap("onClickCapture", false)).toBe(false);
    expect(notice()).toBeUndefined();
  });

  it("the line sits outside the listening element, so its own sign-in link is never stopped", () => {
    tap("onClickCapture");
    expect(all(catcher(), "p")).toHaveLength(0);
    expect(all(catcher(), AppLink)).toHaveLength(0);
    expect(notice()).toBeDefined();
  });

  it("the words are the app's, word for word", () => {
    expect(SIGN_IN_TO_CONTACT).toBe("الرجاء تسجيل الدخول للتواصل مع المقاول");
    // The app's profile has no call or WhatsApp button any more (owner, 10 Nov 2026: contact is through the app only), so
    // there is no `_externalContactButton` to read the words from. The site's buttons stay until its half is built (the
    // site is paused until the app ships); pinned as it stands, so the app's buttons coming back is seen.
    const dart = readFileSync(join(REPO, "mobile-app/lib/ui/pages/each_worker_page.dart"), "utf8");
    expect(dart).not.toContain("_externalContactButton(");
  });
});

const REPO = join(new URL(".", import.meta.url).pathname, "../../../..");
const PAGE = join(REPO, "webapp/src/app/contractor/[address]/page.tsx");

describe("the contractor page wires it", () => {
  const src = readFileSync(PAGE, "utf8");
  const callLinks = src.slice(src.indexOf("function CallLinks("));

  it("both links are inside SignInToContact, which returns to the profile", () => {
    expect(callLinks).toMatch(/^function CallLinks\(\{ phone, whatsapp, back \}[^)]*\) \{\s*return \(\s*<SignInToContact back=\{back\} className="space-y-2\.5">\s*<a href=\{`tel:\$\{phone\}`\}[\s\S]*?<a\s+href=\{`https:\/\/wa\.me\/[\s\S]*?<\/a>\s*<\/SignInToContact>\s*\);\s*\}/);
    const uses = [...src.matchAll(/<CallLinks [^>]*\/>/g)].map((m) => m[0]);
    expect(uses).toEqual([
      "<CallLinks phone={worker.phone} whatsapp={worker.whatsapp} back={worker.canonicalPath} />",
      "<CallLinks phone={worker.phone} whatsapp={worker.whatsapp} back={worker.canonicalPath} />",
    ]);
  });

  it("WhatsApp opens with the app's words typed", () => {
    expect(callLinks).toContain('href={`https://wa.me/${(whatsapp || phone).replace(/\\D/g, "")}?text=${encodeURIComponent(WHATSAPP_HELLO)}`}');
    expect(src).toContain('const WHATSAPP_HELLO = "مرحبا، أتواصل معك عبر منصة مقاولون";');
    // The app's `profileWhatsAppUri` went with its buttons (owner, 10 Nov 2026); the site's words stay until its half is built.
    const dart = readFileSync(join(REPO, "mobile-app/lib/ui/pages/each_worker_page.dart"), "utf8");
    expect(dart).not.toContain("profileWhatsAppUri");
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
