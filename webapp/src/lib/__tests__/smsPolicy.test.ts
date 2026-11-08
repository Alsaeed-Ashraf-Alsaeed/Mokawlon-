// منصة مقاولون — FIREBASE-SMS: the policy the sign-in page is served under lets Firebase text a code. The SMS sign-in
// (smsEngine.ts) draws Firebase's invisible reCAPTCHA first: its script from www.google.com/recaptcha/ and
// www.gstatic.com/recaptcha/, its frame from www.google.com/recaptcha/ or recaptcha.google.com/recaptcha/. Without
// them the browser refuses the loader and the person reads «الخدمة غير متاحة» — found walking the site against the local
// Auth emulator, whose own address the policy refused the same way. Read from the header the proxy answers /login
// with, not from proxy.ts's text.
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/postgres/mode", async (orig) => ({ ...(await orig<object>()), publicReadsFrom: () => "postgres" }));
vi.mock("@/lib/postgres/reader", () => ({ publicReader: async () => ({ query: async () => ({ rows: [] }) }) }));

const SITE = "https://mokawlon.com";
const directive = (csp: string, name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `))?.split(" ").slice(1) ?? [];
const loginPolicy = async () => {
  const { proxy } = await import("@/proxy");
  const csp = (await proxy(new NextRequest(`${SITE}/login?next=%2Fme`))).headers.get("content-security-policy");
  expect(csp, "the sign-in page is served without a policy").toBeTruthy();
  return csp!;
};

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

describe("the sign-in page's policy and the SMS sign-in", () => {
  it("allows reCAPTCHA's script and frame, of their /recaptcha/ paths alone", async () => {
    const csp = await loginPolicy();
    const script = directive(csp, "script-src"), frame = directive(csp, "frame-src");
    expect(script).toEqual(expect.arrayContaining(["https://www.google.com/recaptcha/", "https://www.gstatic.com/recaptcha/"]));
    expect(frame).toEqual(expect.arrayContaining(["https://www.google.com/recaptcha/", "https://recaptcha.google.com/recaptcha/"]));
    // No more of Google's hosts than that path: a bare host would allow every script and page on it.
    for (const s of [...script, ...frame].filter((x) => /google\.com|gstatic\.com/.test(x) && x !== "https://apis.google.com"))
      expect(s, s).toMatch(/\/recaptcha\/$/);
  });

  it("the code check reaches Google's identitytoolkit and securetoken hosts", async () => {
    const connect = directive(await loginPolicy(), "connect-src");
    expect(connect).toContain("https://*.googleapis.com");
    expect(connect).toContain("https://securetoken.googleapis.com");
  });

  it("no emulator named: no http source at all; a loopback emulator: that one, for connections only", async () => {
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST", "");
    expect((await loginPolicy()).match(/http:\/\//g), "an unset emulator opened an http source").toBeNull();
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST", "127.0.0.1:9099");
    const csp = await loginPolicy();
    expect(directive(csp, "connect-src")).toContain("http://127.0.0.1:9099");
    expect(csp.match(/http:\/\/127\.0\.0\.1:9099/g)).toHaveLength(1);
  });

  it("an emulator named anywhere but this machine's loopback gains nothing", async () => {
    const { authEmulatorSource } = await import("@/proxy");
    expect(authEmulatorSource("localhost:9099")).toBe("http://localhost:9099");
    for (const h of ["evil.example:9099", "127.0.0.1.evil.example:9099", "127.0.0.1:9099/x", "10.0.0.1:9099", "127.0.0.1", " 127.0.0.1:9099", undefined])
      expect(authEmulatorSource(h), String(h)).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST", "evil.example:9099");
    expect(await loginPolicy()).not.toContain("evil.example");
  });
});
