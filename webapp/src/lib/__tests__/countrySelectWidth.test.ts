// منصة مقاولون — the country select on the sign-in and sign-up forms is wide enough for «🇸🇦 السعودية +966» closed (V7's finding,
// 19 Nov 2026: at 7.5rem / 8rem it showed «السعودية +» at 390 and «السعودية +9» at 1440, the dial code cut). Measured on V5's
// login render with the compiled CSS (sA8-measure.mjs): the label is 114px of text, and at 9.75rem (156px) it shows whole with its
// arrow at 390 and 1440; the number field beside it is then 136px at 390 and 218px at 1440. One width at every size: a
// breakpoint that narrows it again would cut the code again.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const AUTH = join(__dirname, "..", "..", "components", "auth");
const select = (file: string): string => {
  const src = readFileSync(join(AUTH, file), "utf8");
  const at = src.indexOf('aria-label="رمز الدولة"');
  const tag = src.slice(src.lastIndexOf("<select", at === -1 ? 0 : at), src.indexOf(">", src.indexOf("className=", at)) + 1);
  return /className="([^"]*)"/.exec(tag)?.[1] ?? "";
};

describe("the country select's width", () => {
  it.each(["PhoneOtpFlow.tsx", "SignupForm.tsx"])("%s: 9.75rem at every size, and nothing narrows it", (file) => {
    const classes = select(file).split(/\s+/);
    expect(classes, "CONTROL: the select is found").toContain("shrink-0");
    expect(classes.filter((c) => /(^|:)w-/.test(c))).toEqual(["w-[9.75rem]"]);
    expect(classes.filter((c) => /(^|:)max-w-/.test(c))).toEqual([]);
  });
});
