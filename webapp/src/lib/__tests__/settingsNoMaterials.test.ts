// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// منصة مقاولون — «عرضي الافتراضي» on /me/settings asks no materials answer any more: «شروط السعر» left the offer sheet (the owner,
// 20 Nov 2026: «pricing constraints toggel now remove it»), and the app's 945127ae0 removed the «المواد» row, its stored answer
// and the page's hint's old half. A value an older version saved is removed on the next save, as bid_defaults.dart removes its
// key, and by «مسح الافتراضيات».
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { clearBidDefaults, readBidDefaults, saveBidDefaults } from "@/lib/prefs";

const SRC = join(__dirname, "..", "..");
const site = (p: string) => readFileSync(join(SRC, p), "utf8");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");

function storage(start: Record<string, string>) {
  const kept = new Map(Object.entries(start));
  return {
    kept,
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  };
}

describe("/me/settings: no «المواد» row", () => {
  it("the row is gone from the panel, as from the app's page, and the hint is the app's", () => {
    const panel = site("components/me/SettingsPanel.tsx");
    const dart = repo("mobile-app/lib/ui/pages/bid_defaults_page.dart");
    for (const gone of ["المواد", "MATERIALS_LABEL", "شامل المواد", "مصنعية فقط", "Materials", "materials"]) expect(panel, gone).not.toContain(gone);
    for (const gone of ["'المواد'", "QuoteMaterials"]) expect(dart, gone).not.toContain(gone);
    const hint = "خبرتك، وطريقة تنفيذك، وما يشمله السعر وما لا يشمله عادة";
    expect(dart).toContain(`hintText: '${hint}'`);
    expect(panel).toContain(`placeholder="${hint}"`);
  });

  it("the app removes the saved answer on a save, and the site's save does too", () => {
    const dart = repo("mobile-app/lib/logic/favourites/bid_defaults.dart");
    expect(dart).toContain("await _prefs?.remove(_materialsKey);");
    expect(dart).toContain("Future<void> save({required String message}) async {");
    const prefs = site("lib/prefs.ts");
    expect(prefs).toContain("localStorage.removeItem(BID_KEYS.materials);");
    expect(prefs).not.toContain("localStorage.setItem(BID_KEYS.materials");
  });
});

describe("the stored bid defaults carry no materials answer", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { addEventListener: () => {}, removeEventListener: () => {} });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("a read is the message and the open-ended window, whatever an older version saved", () => {
    vi.stubGlobal("localStorage", storage({ bidDefaultMessage: "رسالتي", bidDefaultMaterials: "included" }));
    expect(readBidDefaults()).toEqual({ message: "رسالتي", validDays: 0 });
  });

  it("«حفظ» removes a saved answer an older version left, and keeps the message", () => {
    const s = storage({ bidDefaultMaterials: "excluded", bidDefaultValidDays: "14" });
    vi.stubGlobal("localStorage", s);
    saveBidDefaults({ message: "  رسالتي  ", validDays: 0 });
    expect(s.kept.has("bidDefaultMaterials")).toBe(false);
    expect(s.kept.get("bidDefaultMessage")).toBe("رسالتي");
    expect(s.kept.get("bidDefaultValidDays")).toBe("0");
  });

  it("«مسح الافتراضيات» removes it too", () => {
    const s = storage({ bidDefaultMessage: "رسالتي", bidDefaultMaterials: "included" });
    vi.stubGlobal("localStorage", s);
    clearBidDefaults();
    expect([...s.kept.keys()]).toEqual([]);
  });
});
