// منصة مقاولون — FIREBASE-SMS on every form of this site that sends a code (owner, 7 Nov, first-hand: "app sender for the
// whatsapp and firebase for sms"): /login, /join and /request-quote each draw the one picker and the one reCAPTCHA anchor,
// send by the channel picked, and say what the app says by that channel. The app's words are read from its Dart here,
// never restated, and the set of forms is read from the code, so a fourth form that sends a code cannot miss the choice.
import { describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { OtpChannelPicker, SmsAnchor } from "@/components/auth/OtpChannelPicker";
import { RECAPTCHA_ELEMENT, sendingNotice, sentToLine } from "@/components/auth/otpChannel";

const WEBAPP = join(__dirname, "..", "..", "..");
const SRC = join(WEBAPP, "src");
const read = (p: string) => readFileSync(join(WEBAPP, p), "utf8");
const app = (p: string) => read(join("..", "mobile-app", "lib", p));

/** Every source file under src, by its path from src, tests left out. */
function sources(dir = SRC): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : sources(path);
    return /\.(ts|tsx)$/.test(name) ? [relative(SRC, path)] : [];
  });
}
const FORMS = ["components/QuoteRequestForm.tsx", "components/auth/PhoneOtpFlow.tsx", "components/auth/SignupForm.tsx"];

type El = ReactElement<Record<string, unknown>>;
/** The elements a component returned, depth first. */
function all(node: ReactNode): El[] {
  if (Array.isArray(node)) return node.flatMap(all);
  if (!isValidElement(node)) return [];
  const el = node as El;
  return [el, ...all(el.props.children as ReactNode)];
}
const text = (node: ReactNode): string =>
  Array.isArray(node) ? node.map(text).join("") : isValidElement(node) ? text((node as El).props.children as ReactNode)
    : typeof node === "string" ? node : "";

describe("the words are the app's, by the channel the code went by", () => {
  it("the toast once a code is asked for: auth_cubit.dart's sendingToast, both arms", () => {
    const m = app("logic/auth_cubit/auth_cubit.dart").match(/String sendingToast\(String\? by\) => by == 'sms'\s*\?\s*'([^']+)'\s*:\s*'([^']+)';/);
    expect(m, "sendingToast moved in the app").not.toBeNull();
    expect([sendingNotice("sms"), sendingNotice("whatsapp")]).toEqual([m![1], m![2]]);
  });

  it("the line above the number on the code screen: otp_page.dart's, both arms", () => {
    const m = app("ui/pages/otp_page.dart").match(/sentBy == 'sms' \? '([^']+)' : '([^']+)'/);
    expect(m, "the code screen's line moved in the app").not.toBeNull();
    expect([sentToLine("sms"), sentToLine("whatsapp")]).toEqual([m![1], m![2]]);
  });

  it("the picker's three strings are the app's OtpChannelPicker's", () => {
    const dart = app("ui/widgets/otp_channel_picker.dart");
    const els = all(OtpChannelPicker({ channel: "whatsapp", onChange: () => {}, disabled: false }));
    const shown = [text(els.find((e) => e.type === "p")!.props.children as ReactNode),
      ...els.filter((e) => e.props.role === "radio").map((e) => text(e.props.children as ReactNode).replace(/[✓○]/g, "").trim())];
    expect(shown).toEqual(["طريقة استلام كود التحقق", "واتساب", "أو عبر رسالة نصية"]);
    for (const s of shown) expect(dart, s).toContain(`'${s}'`);
  });
});

describe("the picker", () => {
  const radios = (channel: "whatsapp" | "sms", disabled = false, onChange = vi.fn()) =>
    all(OtpChannelPicker({ channel, onChange, disabled })).filter((e) => e.props.role === "radio");

  it("WhatsApp is the tile and preselected; SMS the line under it; whichever is armed, the other is not", () => {
    expect(radios("whatsapp").map((r) => r.props["aria-checked"])).toEqual([true, false]);
    expect(radios("sms").map((r) => r.props["aria-checked"])).toEqual([false, true]);
  });

  it("each picks its own channel, and neither can be touched while a step is under way", () => {
    const onChange = vi.fn();
    const [wa, sms] = radios("whatsapp", false, onChange);
    (sms.props.onClick as () => void)();
    (wa.props.onClick as () => void)();
    expect(onChange.mock.calls).toEqual([["sms"], ["whatsapp"]]);
    expect(radios("sms", true).map((r) => r.props.disabled)).toEqual([true, true]);
  });

  it("the anchor is the element smsEngine renders Firebase's reCAPTCHA into, and smsEngine reads that one name", () => {
    expect(SmsAnchor().props).toEqual({ id: RECAPTCHA_ELEMENT });
    expect(RECAPTCHA_ELEMENT).toBe("sms-recaptcha");
    const engine = read("src/components/auth/smsEngine.ts");
    expect(engine).toContain('import { RECAPTCHA_ELEMENT } from "./otpChannel";');
    expect(engine).toContain("new RecaptchaVerifier(a, RECAPTCHA_ELEMENT, { size: \"invisible\" })");
  });
});

describe("every form that sends a code offers the choice", () => {
  it("the new backend's code is asked in one place, the sign-in's engine, which can text it too", () => {
    expect(sources().filter((p) => /\brequestCode\(/.test(read(join("src", p))) && !p.startsWith("lib/api/"))).toEqual(["components/auth/apiEngine.ts"]);
  });

  it("the forms that send a code are these three, and each sends and checks it by the channel picked", () => {
    const sending = sources().filter((p) => p.endsWith(".tsx") && /\.send\(phone/.test(read(join("src", p))));
    expect(sending.sort()).toEqual(FORMS);
    for (const f of FORMS) {
      const form = read(join("src", f));
      expect(form, f).toMatch(/\.send\(phone, channel\)/);
      expect(form, f).toMatch(/\.(verify|finish)\(phone, code, [^)]*channel\)/);
    }
  });

  it("each draws the one picker and the one anchor when its engine can text, and no copy of either", () => {
    for (const f of FORMS) {
      const form = read(join("src", f));
      expect(form, f).toContain("{smsOffered && <OtpChannelPicker channel={channel} onChange={setChannel} disabled={busy} />}");
      expect(form, f).toContain("{smsOffered && <SmsAnchor />}");
      expect(form, f).toMatch(/setSmsOffered\((e|engine)\.sms === true\)/);
      expect(form, f).toContain('useState<Channel>("whatsapp")');
      for (const copy of ['id="sms-recaptcha"', "أو عبر رسالة نصية", "طريقة استلام كود التحقق", "جاري إرسال كود التحقق على رقم الهاتف"]) {
        expect(form, `${f}: ${copy}`).not.toContain(copy);
      }
    }
    // The name of the anchor lives in one module; the two that render into it or draw it import it.
    expect(sources().filter((p) => read(join("src", p)).includes("RECAPTCHA_ELEMENT")).sort())
      .toEqual(["components/auth/OtpChannelPicker.tsx", "components/auth/otpChannel.ts", "components/auth/smsEngine.ts"]);
  });

  it("the anchor outlives the switch to the code screen, where the resend renders a fresh check into it", () => {
    // /join returns its form and its code screen separately: the anchor is in both, in the same place.
    const join_ = read("src/components/auth/SignupForm.tsx");
    expect(join_.match(/\{smsOffered && <SmsAnchor \/>\}/g)).toHaveLength(2);
    // /request-quote draws its screens one at a time inside one panel: the anchor is after the last of them.
    const quote = read("src/components/QuoteRequestForm.tsx");
    expect(quote.indexOf("{smsOffered && <SmsAnchor />}")).toBeGreaterThan(quote.lastIndexOf('{step === "name" && ('));
    // /login keeps it outside its stages, as before.
    const login = read("src/components/auth/PhoneOtpFlow.tsx");
    expect(login.indexOf("{smsOffered && <SmsAnchor />}")).toBeGreaterThan(login.indexOf("</AnimatePresence>"));
  });

  it("the toast is the app's by channel on /login and /join; /join and /request-quote name the channel over the number", () => {
    for (const f of ["components/auth/PhoneOtpFlow.tsx", "components/auth/SignupForm.tsx"]) expect(read(join("src", f)), f).toContain("setNotice(sendingNotice(channel));");
    expect(read("src/components/auth/SignupForm.tsx")).toContain('{sentToLine(channel)} <span dir="ltr">{phone}</span>');
    const quote = read("src/components/QuoteRequestForm.tsx");
    expect(quote).toContain('hint={`${sentToLine(channel)} ${phone}`}');
    expect(quote).toContain('hint={`نرسل لك كود تأكيد ${channel === "sms" ? "برسالة نصية" : "على واتساب"}. لن يظهر رقمك في صفحة الطلب.`}');
  });
});
