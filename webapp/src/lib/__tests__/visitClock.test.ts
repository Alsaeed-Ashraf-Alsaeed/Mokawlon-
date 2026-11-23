// منصة مقاولون — the site visit's picker on Riyadh's clock (visitClock.ts): written, read and bounded as Riyadh's wall
// time in a browser whose own zone is not +3, so the hour picked is the hour the card then says (MOMENT, Asia/Riyadh)
// and the instant sent is UTC with its Z.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fromRiyadhInput, riyadhInputValue, visitWindow } from "@/lib/models/visitClock";
import { formatVisitMoment, visitWallClock } from "@/lib/models/myOffers";
import { quoteDateWord } from "@/lib/models/quoteJourney";

const DART_CARD = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/widgets/quotes/site_visit_card.dart"), "utf8");

const was = process.env.TZ;
afterAll(() => {
  if (was === undefined) delete process.env.TZ;
  else process.env.TZ = was;
});

// The zones the app's own test runs under (site_visit_riyadh_clock_test.dart: UTC, New York, Riyadh, Kiritimati) and the owner's
// phones'; Europe/Paris and America/New_York are the ones the CATCH-UP entry names (70af5f945).
for (const [zone, offset] of [
  ["America/Los_Angeles", 480], ["Asia/Tokyo", -540], ["UTC", 0], ["Europe/Paris", -60], ["America/New_York", 300],
] as const) {
  describe(`in a browser on ${zone}`, () => {
    beforeAll(() => {
      process.env.TZ = zone;
    });

    it("the zone is really the browser's: a local reading of the instant is not Riyadh's", () => {
      // 21:30 UTC is 00:30 the next day in Riyadh, and something else on this clock.
      expect(new Date("2026-11-19T21:30:00.000Z").getTimezoneOffset()).toBe(offset);
      expect(new Date("2026-11-19T21:30:00.000Z").getHours()).not.toBe(0);
    });

    it("an instant is written into the input as Riyadh's wall clock", () => {
      expect(riyadhInputValue(new Date("2026-11-19T21:30:00.000Z"))).toBe("2026-11-20T00:30");
      expect(riyadhInputValue(new Date("2026-11-20T13:05:59.000Z"))).toBe("2026-11-20T16:05");
    });

    it("the input is read back as Riyadh's wall clock and sent as UTC with its Z; a blank or a stray value is no instant", () => {
      expect(fromRiyadhInput("2026-11-20T00:30").toISOString()).toBe("2026-11-19T21:30:00.000Z");
      expect(fromRiyadhInput("2026-11-20T16:30").toISOString()).toBe("2026-11-20T13:30:00.000Z");
      for (const bad of ["", "2026-11-20", "2026-11-20T16:30Z", "x"]) expect(Number.isNaN(fromRiyadhInput(bad).getTime()), bad).toBe(true);
      const at = new Date("2027-02-03T09:41:00.000Z");
      expect(fromRiyadhInput(riyadhInputValue(at)).getTime()).toBe(at.getTime());
    });

    it("tomorrow at 10:00 and the last day four months out are Riyadh's days", () => {
      // 22:00 UTC on the 19th is 01:00 on the 20th in Riyadh: tomorrow is the 21st there.
      const w = visitWindow(new Date("2026-11-19T22:00:00.000Z"));
      expect(w.tomorrow.toISOString()).toBe("2026-11-21T07:00:00.000Z");
      expect(riyadhInputValue(w.tomorrow)).toBe("2026-11-21T10:00");
      expect(w.maxDay.toISOString()).toBe("2027-03-19T21:00:00.000Z");
      expect(riyadhInputValue(w.maxDay)).toBe("2027-03-20T00:00");
      // The year's last evening in Riyadh: tomorrow is the new year's first day.
      expect(visitWindow(new Date("2026-12-31T20:00:00.000Z")).tomorrow.toISOString()).toBe("2027-01-01T07:00:00.000Z");
    });

    it("what every place says of a visit is Riyadh's, never this zone's: its card's moment, its path's day", () => {
      // «10:00 ص» picked in Riyadh is 07:00 UTC; read back as the clock, the API's UTC drew «7:00 ص» (the path walk's B01).
      expect(formatVisitMoment(visitWallClock("2026-11-24T07:00:00.000Z")!)).toBe("الثلاثاء 24 نوفمبر، 10:00 ص");
      expect(quoteDateWord(new Date("2026-11-24T07:00:00.000Z"))).toBe("24 نوفمبر");
      // Between 21:00 and midnight UTC the day is the next one in Riyadh: the card and the path say the same day.
      expect(formatVisitMoment(visitWallClock("2026-11-23T22:30:00.000Z")!)).toBe("الثلاثاء 24 نوفمبر، 1:30 ص");
      expect(quoteDateWord(new Date("2026-11-23T22:30:00.000Z"))).toBe("24 نوفمبر");
      // The pick and the draw meet: «10:00 ص» typed into the input is sent as 07:00 UTC and drawn «10:00 ص».
      const sent = fromRiyadhInput("2026-11-24T10:00");
      expect(sent.toISOString()).toBe("2026-11-24T07:00:00.000Z");
      expect(formatVisitMoment(visitWallClock(sent.toISOString())!)).toBe("الثلاثاء 24 نوفمبر، 10:00 ص");
    });
  });
}

describe("the card writes and reads its picker through the Riyadh clock", () => {
  it("no browser-zone reading or writing is left in it", () => {
    const card = readFileSync(join(__dirname, "..", "..", "components/offers/SiteVisitCard.tsx"), "utf8");
    // The app's two pickers (`pickSiteVisit`): the day, then the hour, each on Riyadh's wall clock, sent as one instant.
    expect(card).toContain("const { tomorrow, maxDay } = visitWindow(now);");
    expect(card).toContain("const base = riyadhInputValue(valid && at > now ? at : tomorrow);");
    expect(card).toContain("const [day, setDay] = useState(base.slice(0, 10));");
    expect(card).toContain("const [time, setTime] = useState(`${base.slice(11, 13)}:00`);");
    expect(card).toContain("const picked = fromRiyadhInput(`${day}T${time}`);");
    expect(card).toContain('await write("proposed", picked.toISOString());');
    expect(card).toContain("min={riyadhInputValue(now).slice(0, 10)}");
    expect(card).toContain("max={riyadhInputValue(maxDay).slice(0, 10)}");
    // Said on Riyadh's wall clock, in the app's shape (myOffers.ts's formatVisitMoment over visitWallClock).
    expect(card).toContain('const wallAt = valid ? visitWallClock(offer.visitAt ?? "") : null;');
    expect(card).toContain("const moment = wallAt ? formatVisitMoment(wallAt) : \"\";");
    for (const gone of ["getHours(", "getDate()", "getFullYear()", "new Date(when)", "toInputValue", "Intl.DateTimeFormat"]) {
      expect(card, gone).not.toContain(gone);
    }
  });

  it("the app's pickers are Riyadh's too (70af5f945), which is what the input above is: the day from Riyadh's today, the visit on the table on its Riyadh day and hour, the pick sent as that wall time's instant", () => {
    expect(DART_CARD).toContain("final DateTime today = riyadhDate(moment);");
    expect(DART_CARD).toContain("final DateTime? ahead = initial != null && initial.isAfter(moment) ? riyadhClock(initial) : null;");
    expect(DART_CARD).toContain("DateTime(today.year, today.month, today.day + 1);");
    expect(DART_CARD).toContain("final int hour0 = ahead?.hour ?? 10;");
    expect(DART_CARD).toContain("firstDate: today,");
    expect(DART_CARD).toContain("initialTime: TimeOfDay(hour: hour0, minute: 0),");
    expect(DART_CARD).toContain("return riyadhMoment(day.year, day.month, day.day, time.hour, time.minute);");
  });
});
