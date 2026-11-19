// منصة مقاولون — «عرضي الافتراضي» on /me/settings asks no validity window any more: an offer never expires (the app's
// 6ebdb435; the owner, 16 Nov 2026: «the offer should never expire»), and a window an older version saved is cleared on
// the next save, as the app's bid_defaults.dart removes its key.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = join(__dirname, "..", "..");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");

describe("/me/settings: no «مدة سريان السعر»", () => {
  it("the field is gone, as it is from the app's page", () => {
    const panel = readFileSync(join(SRC, "components/me/SettingsPanel.tsx"), "utf8");
    for (const gone of ["مدة سريان السعر", "validDays: Number(", "bids.validDays"]) expect(panel, gone).not.toContain(gone);
    expect(repo("mobile-app/lib/ui/pages/bid_defaults_page.dart")).not.toContain("مدة سريان السعر");
  });

  it("a save clears a window an older version saved", () => {
    const panel = readFileSync(join(SRC, "components/me/SettingsPanel.tsx"), "utf8");
    expect(panel).toContain("saveBidDefaults({ ...bids, validDays: 0 });");
    expect(repo("mobile-app/lib/logic/favourites/bid_defaults.dart")).toContain("await _prefs?.remove(_validDaysKey);");
  });
});
