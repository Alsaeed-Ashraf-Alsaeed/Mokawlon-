// منصة مقاولون — «تحقق الآن» on the publisher's licences (0484), held to the app's rega_checks.dart, fal_check_card.dart
// and property_form_page.dart: every word read out of the Dart, the answers parsed as the app parses them, and the
// three calls as the app makes them (no connection is `unavailable`, every other refusal its own code).
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  AD_LICENCE_STATUSES, REGA_WORDS, adCheckKey, adLicenceAnswerText, adLicenceCheckFrom, adOkText, checkAdLicence,
  checkFal, falAnswerText, falOkText, falViewFrom, readFal, regaFailureText,
} from "@/lib/rega";

const APP = join(__dirname, "..", "..", "..", "..", "mobile-app/lib");
const dart = (p: string) => readFileSync(join(APP, p), "utf8");
const checks = dart("data/rega/rega_checks.dart");
const card = dart("ui/widgets/rega/fal_check_card.dart");
const form = dart("ui/pages/property_form_page.dart");

/** Each `'code' => 'words',` arm of a Dart switch, by its function's name. */
function arms(src: string, fn: string): Record<string, string> {
  const body = src.slice(src.indexOf(`String ${fn}(String code) => switch (code) {`));
  const end = body.indexOf("};");
  const out: Record<string, string> = {};
  for (const m of body.slice(0, end).matchAll(/'(\w+)' => '([^']+)',/g)) out[m[1]] = m[2];
  const fallback = /_ => '([^']+)',/.exec(body.slice(0, end));
  if (fallback) out._ = fallback[1];
  return out;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("the words are the app's, word for word", () => {
  it("every refusal of a check (regaFailureText), with its own fallback", () => {
    const app = arms(checks, "regaFailureText");
    expect(Object.keys(app).sort()).toEqual(["_", "not_configured", "provider_unavailable", "too_many_attempts", "unavailable"]);
    for (const [code, words] of Object.entries(app)) expect(regaFailureText(code === "_" ? "teapot" : code), code).toBe(words);
  });

  it("every ad licence answer, and a refusal falls to regaFailureText", () => {
    const app = arms(checks, "adLicenceAnswerText");
    expect(Object.keys(app).sort()).toEqual(["city_mismatch", "expired", "in_use", "not_found", "type_mismatch"]);
    for (const [code, words] of Object.entries(app)) expect(adLicenceAnswerText(code), code).toBe(words);
    expect(adLicenceAnswerText("provider_unavailable")).toBe(regaFailureText("provider_unavailable"));
    expect(checks).toMatch(/_ => regaFailureText\(code\),\s+\};\s+\/\/\/ The Arabic for a FAL answer/);
  });

  it("every FAL answer", () => {
    const app = arms(checks, "falAnswerText");
    expect(Object.keys(app).sort()).toEqual(["expired", "not_found"]);
    for (const [code, words] of Object.entries(app)) expect(falAnswerText(code), code).toBe(words);
    expect(falAnswerText("too_many_attempts")).toBe(regaFailureText("too_many_attempts"));
  });

  it("the form's and the card's own lines", () => {
    for (const [name, words] of Object.entries(REGA_WORDS)) {
      const src = name.startsWith("fal") && name !== "falUnchecked" ? card : form;
      const flat = src.replace(/'\s*\n\s*'/g, "");
      expect(flat, `${name}: «${words}»`).toContain(name === "falLapsed" ? `'${words}'` : words);
    }
    expect(form).toContain("'تم التحقق لدى الهيئة العامة للعقار — ينتهي الترخيص في $day'");
    expect(card).toContain("' — تنتهي في ${fal.expiresOn}'");
    expect(adOkText("2027-05-01T00:00:00Z")).toBe("تم التحقق لدى الهيئة العامة للعقار — ينتهي الترخيص في 2027-05-01");
    expect(adOkText(null)).toBe(REGA_WORDS.adOk);
    expect(falOkText("2027-02-02")).toBe("رخصة فال موثّقة لدى الهيئة العامة للعقار — تنتهي في 2027-02-02");
  });

  it("the check is for the number, the type and the city, as the app keys it, and is kept 24 hours", () => {
    expect(form).toContain("String get _adKey => '${_adLicense.text.trim()}|$_typeKey|${_location.city.trim()}';");
    expect(adCheckKey(" 7200012345 ", "villa", " الرياض")).toBe("7200012345|villa|الرياض");
    expect(form).toContain("const Duration kAdCheckKeptFor = Duration(hours: 24);");
  });
});

describe("an answer parsed as the app parses it", () => {
  it("an ad licence answer: the six statuses only, an id required, the end date when given", () => {
    expect([...AD_LICENCE_STATUSES]).toEqual(["valid", "not_found", "expired", "city_mismatch", "type_mismatch", "in_use"]);
    expect(checks).toContain("'valid', 'not_found', 'expired', 'city_mismatch', 'type_mismatch', 'in_use',");
    expect(adLicenceCheckFrom({ status: "valid", checkId: "c-1", expiresOn: "2027-01-01" }))
      .toEqual({ status: "valid", checkId: "c-1", expiresOn: "2027-01-01" });
    expect(adLicenceCheckFrom({ status: "valid", checkId: "c-1", expiresOn: "" })?.expiresOn).toBeNull();
    expect(adLicenceCheckFrom({ status: "sold", checkId: "c-1" })).toBeNull();
    expect(adLicenceCheckFrom({ status: "valid", checkId: "" })).toBeNull();
    expect(adLicenceCheckFrom(null)).toBeNull();
  });

  it("a FAL: `current` and `lapsed` only when true, an empty number is none", () => {
    expect(falViewFrom({ number: "", current: "yes", expiresOn: null, lapsed: 1 }))
      .toEqual({ number: null, current: false, expiresOn: null, lapsed: false });
    expect(falViewFrom({ number: "1100012345", current: true, expiresOn: "2027-01-01", lapsed: false }))
      .toEqual({ number: "1100012345", current: true, expiresOn: "2027-01-01", lapsed: false });
  });
});

describe("the three calls", () => {
  const answer = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json" },
  }));

  it("the ad licence: the route's body, the edited advert's id only when given; a refusal by its code", async () => {
    const f = answer(200, { status: "in_use", checkId: "c-9", expiresOn: null });
    const r = await checkAdLicence({ number: "7200012345", propertyType: "villa", cityId: 10 }, f as unknown as typeof fetch);
    expect(r).toEqual({ ok: true, value: { status: "in_use", checkId: "c-9", expiresOn: null } });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/api/v1/rega/ad-licence/check");
    expect(JSON.parse(String(init.body))).toEqual({ number: "7200012345", propertyType: "villa", cityId: 10 });
    const refused = answer(503, { error: { code: "provider_unavailable" } });
    expect(await checkAdLicence({ number: "1", propertyType: "villa", cityId: null, propertyId: "p-1" }, refused as unknown as typeof fetch))
      .toEqual({ ok: false, code: "provider_unavailable" });
    expect(JSON.parse(String((refused.mock.calls[0] as unknown as [string, RequestInit])[1].body)).propertyId).toBe("p-1");
  });

  it("no connection is `unavailable`, as the app's `_call` says it", async () => {
    const down = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
    expect(await readFal(down as unknown as typeof fetch)).toEqual({ ok: false, code: "unavailable" });
    expect(checks).toContain("if (e.status == 0) throw const RegaFailure('unavailable');");
  });

  it("the FAL check: verified · not_found · expired, and the account's FAL after it; anything else is an error", async () => {
    const ok = answer(200, { status: "verified", expiresOn: "2027-01-01", fal: { number: "11", current: true, expiresOn: "2027-01-01", lapsed: false } });
    expect(await checkFal("11", ok as unknown as typeof fetch))
      .toEqual({ ok: true, value: { status: "verified", fal: { number: "11", current: true, expiresOn: "2027-01-01", lapsed: false } } });
    expect(await checkFal("11", answer(200, { status: "maybe" }) as unknown as typeof fetch)).toEqual({ ok: false, code: "error" });
    expect(await checkFal("11", answer(429, { error: { code: "too_many_attempts" } }) as unknown as typeof fetch))
      .toEqual({ ok: false, code: "too_many_attempts" });
  });
});
