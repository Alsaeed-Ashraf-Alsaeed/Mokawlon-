// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// منصة مقاولون — D12's quote as the site's offer carries the offer sheet's terms (0501), key for key as the app's
// quoteJsonFromApi passes them: how it is priced, its own lines, the period, the warranty, each milestone's end day, and what
// the offer was FILED at. «عرضي على هذا المشروع» reads its quote through applicationFromMine, so a term left out there is a term
// the page never shows (the round-14 wave-B finding: /me/offers/[id] showed none of them).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { applicationFromMine } from "@/lib/api/quotes";
import { priceMovedSinceSent } from "@/lib/models/application";
import { priceLinesTitle } from "@/lib/models/myOffers";

const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");

/** D12's answer for a staged, priced-by-lines offer a price talk moved: 20,000 as filed, 18,000 as it stands. */
const row = (extra: Record<string, unknown> = {}) => ({
  id: "01a16910-aaaa-7e4f-8a9b-0c1d2e3f4a11", requestId: "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b",
  message: "نستطيع البدء خلال أسبوع", status: "pending", negotiation: "agreed", filedAt: "2026-11-20T08:00:00.000Z",
  price: 18000, durationDays: 12, validDays: 0, materials: "unspecified", vat: "unspecified", vatRate: 0,
  costLabour: 0, costMaterials: 0, costEquipment: 0, costOther: 0,
  priceMode: "parts", priceLines: [{ label: "المصنعية", amount: 12000 }, { label: "المواد", amount: 8000 }],
  startsOn: "2026-12-01", endsOn: "2026-12-12", filedPrice: 20000, warranty: "سنتان على العزل",
  proposedStages: [
    { stageKey: "a1", title: "الأساسات", amount: 9000, durationDays: 0, note: "", endsOn: "2026-12-05" },
    { stageKey: "a2", title: "التشطيب", amount: 9000, durationDays: 0, note: "", endsOn: "2026-12-12" },
  ],
  thread: [], visitAt: null, visitStatus: "none",
  ...extra,
});

describe("D12's quote carries the offer sheet's terms", () => {
  it("how it is priced, its lines, its period, its warranty and each milestone's end day", () => {
    const a = applicationFromMine(row());
    expect(a.priceMode).toBe("parts");
    expect(a.priceLines).toEqual([{ label: "المصنعية", amount: 12000 }, { label: "المواد", amount: 8000 }]);
    expect([a.startsOn, a.endsOn]).toEqual(["2026-12-01", "2026-12-12"]);
    expect(a.warranty).toBe("سنتان على العزل");
    expect(a.proposedStages.map((s) => [s.id, s.endsOn])).toEqual([["a1", "2026-12-05"], ["a2", "2026-12-12"]]);
  });

  it("the price as filed and its days: the card strikes the filed lines' total beside the price that stands", () => {
    const a = applicationFromMine(row());
    // 0501 keeps no days of its own as sent (a talk moves the price alone): the offer's own are the days as sent.
    expect([a.filedPrice, a.filedDurationDays]).toEqual([20000, 12]);
    expect(priceMovedSinceSent(a)).toBe(true);
    expect(priceLinesTitle(a)).toBe("تفصيل السعر كما أُرسل: 20,000 ريال");
    // A day count the server does send is the one kept.
    expect(applicationFromMine(row({ filedDurationDays: 9 })).filedDurationDays).toBe(9);
  });

  it("a server before 0501 sent none: no price as filed, no days as filed, and nothing struck", () => {
    const old = row();
    delete (old as Record<string, unknown>).filedPrice;
    const a = applicationFromMine(old);
    expect([a.filedPrice, a.filedDurationDays, priceMovedSinceSent(a)]).toEqual([0, 0, false]);
  });

  it("is the app's table: the keys quoteJsonFromApi writes for them, and when", () => {
    const dart = repo("mobile-app/lib/data/api/quotes_api.dart");
    for (const line of [
      "if (q['filedPrice'] != null) 'filedPrice': q['filedPrice'],",
      "if (q['filedDurationDays'] != null) 'filedDurationDays': q['filedDurationDays']",
      "else if (q['filedPrice'] != null) 'filedDurationDays': q['durationDays'] ?? 0,",
      "'priceMode': q['priceMode'] ?? 'total',",
      "'warranty': q['warranty'] ?? '',",
      "'durationDays': s['durationDays'] ?? 0, 'note': s['note'] ?? '', 'endsOn': s['endsOn'],",
    ]) expect(dart, line).toContain(line);
  });
});
