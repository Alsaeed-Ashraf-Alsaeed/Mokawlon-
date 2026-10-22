// منصة مقاولون — the wall's checks before it asks for an account (T-1): a name, then «الموافقة على الشروط», each in
// the app's words (signup_wall_page.dart), the first thing missing first.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { wallRefusal } from "@/components/auth/wallChecks";

describe("wallRefusal", () => {
  it("no name: the name first, whatever the box says", () => {
    for (const accepted of [false, true]) expect(wallRefusal("  ", accepted)).toBe("برجاء إدخال الاسم");
  });

  it("a name and no acceptance: the terms", () => {
    expect(wallRefusal("سالم", false)).toBe("برجاء الموافقة على الشروط والأحكام");
  });

  it("both: nothing missing", () => {
    expect(wallRefusal("سالم", true)).toBeNull();
  });

  it("the sentences are the app's wall's and its signup pages'", () => {
    const repo = (p: string) => join(__dirname, "..", "..", "..", "..", p);
    expect(readFileSync(repo("mobile-app/lib/ui/pages/signup_wall_page.dart"), "utf8")).toContain("'برجاء إدخال الاسم'");
    expect(readFileSync(repo("mobile-app/lib/ui/pages/signup_wall_page.dart"), "utf8")).toContain("'برجاء الموافقة على الشروط والأحكام'");
  });
});
