// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// An offer's terms in words (the app's quote_terms.dart, ff3b3cf67 and a86f48bd7): the Riyadh days, the period, the days
// counted, when a milestone ends and the hint beside a date the hire moved, each held to the Dart and run through its cases.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { applicationFromJson } from "@/lib/models/application";
import {
  offerMovedHint, quoteDayLabel, quoteDayPlus, quoteDaysLabel, quotePeriodDays, quotePeriodLabel, quotePeriodWithDays,
  riyadhToday, stageEndLabel,
} from "@/lib/models/quoteTerms";

const ROOT = join(__dirname, "..", "..", "..", "..");
const terms = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/quotes/quote_terms.dart"), "utf8");

describe("the words are quote_terms.dart's", () => {
  it("each function's literal parts", () => {
    for (const w of [
      "arabicCounted(n, const <String>['يوم واحد', 'يومان', 'أيام', 'يومًا'])",
      "(now ?? DateTime.now()).toUtc().add(const Duration(hours: 3))",
      "quoteDate(to).difference(quoteDate(from)).inDays + 1",
      "return d.year == quoteDate(today).year ? dm : '$dm ${d.year}';",
      "'من ${quoteDayLabel(from, today: today)} إلى ${quoteDayLabel(to, today: today)}'",
      "return days > 0 ? '$period · ${quoteDaysLabel(days)}' : period;",
      "'نُقل إلى هذا التاريخ لأن العرض قُبل في ${quoteDayLabel(hiredOn, today: today)}'",
      "if (s.hasEnd) return 'حتى ${quoteDayLabel(s.endsOn, today: today)}';",
      "return s.durationDays > 0 ? quoteDaysLabel(s.durationDays) : '';",
    ]) expect(terms, w).toContain(w);
  });
});

describe("the days and the period", () => {
  it("counts days in Arabic, and today in Riyadh whatever the clock's zone", () => {
    expect([1, 2, 5, 10, 11, 31, 100].map(quoteDaysLabel)).toEqual(["يوم واحد", "يومان", "5 أيام", "10 أيام", "11 يومًا", "31 يومًا", "100 يوم"]);
    // 21:30 UTC is already the next day in Riyadh; 20:59 is not.
    expect(riyadhToday(new Date("2026-11-30T21:30:00Z"))).toBe("2026-12-01");
    expect(riyadhToday(new Date("2026-11-30T20:59:00Z"))).toBe("2026-11-30");
    expect(quoteDayPlus("2026-12-31", 1)).toBe("2027-01-01");
    expect(quoteDayPlus("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("a period holds both its ends; a day says its year only where it is not today's", () => {
    expect(quotePeriodDays("2026-12-01", "2026-12-31")).toBe(31);
    expect(quotePeriodDays("2026-12-01", "2026-12-01")).toBe(1);
    expect(quoteDayLabel("2026-12-01", "2026-11-23")).toBe("1 ديسمبر");
    expect(quoteDayLabel("2027-01-10", "2026-11-23")).toBe("10 يناير 2027");
    expect(quotePeriodLabel("2026-12-01", "2026-12-31", "2026-11-23")).toBe("من 1 ديسمبر إلى 31 ديسمبر");
    const dated = applicationFromJson({ startsOn: "2026-12-01", endsOn: "2026-12-31" });
    expect(quotePeriodWithDays(dated, "2026-11-23")).toBe("من 1 ديسمبر إلى 31 ديسمبر · 31 يومًا");
    expect(quotePeriodWithDays(applicationFromJson({ startsOn: "2026-12-30", endsOn: "2027-01-01" }), "2026-11-23"))
      .toBe("من 30 ديسمبر إلى 1 يناير 2027 · 3 أيام");
    // None, half of one, or a day that is no day: no period.
    expect(quotePeriodWithDays(applicationFromJson({}), "2026-11-23")).toBe("");
    expect(quotePeriodWithDays(applicationFromJson({ startsOn: "2026-12-01" }), "2026-11-23")).toBe("");
    expect(quotePeriodWithDays(applicationFromJson({ startsOn: "2026-02-30", endsOn: "2026-03-05" }), "2026-11-23")).toBe("");
    // Both or neither, as the server keeps them (0501's applications_period_both): half of one is read as none at all.
    expect(applicationFromJson({ startsOn: "2026-12-01" })).toMatchObject({ startsOn: "", endsOn: "" });
    expect(applicationFromJson({ endsOn: "2026-12-31" })).toMatchObject({ startsOn: "", endsOn: "" });
    expect(applicationFromJson({ startsOn: "2026-12-01", endsOn: "2026-12-31T00:00:00Z" })).toMatchObject({ startsOn: "", endsOn: "" });
  });

  it("a milestone ends on its day, or an older one in its days, or says nothing; a moved date names the hire's day", () => {
    expect(stageEndLabel({ endsOn: "2026-12-15", durationDays: 0 }, "2026-11-23")).toBe("حتى 15 ديسمبر");
    expect(stageEndLabel({ endsOn: "2027-01-15", durationDays: 9 }, "2026-11-23")).toBe("حتى 15 يناير 2027");
    expect(stageEndLabel({ durationDays: 7 }, "2026-11-23")).toBe("7 أيام");
    expect(stageEndLabel({ endsOn: "", durationDays: 0 }, "2026-11-23")).toBe("");
    expect(offerMovedHint("2026-12-10", "2026-11-23")).toBe("نُقل إلى هذا التاريخ لأن العرض قُبل في 10 ديسمبر");
    expect(offerMovedHint("2025-12-10", "2026-11-23")).toBe("نُقل إلى هذا التاريخ لأن العرض قُبل في 10 ديسمبر 2025");
  });
});
