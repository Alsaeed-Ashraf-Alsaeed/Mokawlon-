// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The two helpers that outlived a guest's saved list (the owner, 24 Nov 2026: «the user can't save anything unless they are signed in»):
// the API's own id, as the app reads one, and the browser's storage that a private window or blocked site data may refuse.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserStorage, isApiId } from "@/lib/browserStorage";

const dart = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib", p), "utf8");

afterEach(() => vi.unstubAllGlobals());

describe("isApiId", () => {
  it("is the API's uuid, as saved_remote.dart's isApiId", () => {
    expect(dart("data/api/saved_remote.dart")).toContain(
      "RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', caseSensitive: false);",
    );
    const id = "0b6f1a52-6c1e-4a57-9a0e-2f3a4b5c6d7e";
    expect(isApiId(id)).toBe(true);
    expect(isApiId(id.toUpperCase())).toBe(true);
    expect(isApiId("+9665XXXXXXXX|2026-11-19")).toBe(false);
    expect(isApiId(`${id}x`)).toBe(false);
    expect(isApiId(7)).toBe(false);
  });
});

describe("browserStorage", () => {
  it("is none with no window, none where reading it throws, and the window's storage otherwise", () => {
    expect(browserStorage()).toBeNull();
    const store = { getItem: () => null } as unknown as Storage;
    vi.stubGlobal("window", { localStorage: store });
    expect(browserStorage()).toBe(store);
    vi.stubGlobal("window", {
      get localStorage(): Storage {
        throw new Error("SecurityError");
      },
    });
    expect(browserStorage()).toBeNull();
  });
});
