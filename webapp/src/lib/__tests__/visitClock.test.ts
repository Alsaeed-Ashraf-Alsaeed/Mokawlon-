// منصة مقاولون — the site visit's picker on Riyadh's clock (visitClock.ts): written, read and bounded as Riyadh's wall
// time in a browser whose own zone is not +3, so the hour picked is the hour the card then says (MOMENT, Asia/Riyadh)
// and the instant sent is UTC with its Z.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fromRiyadhInput, riyadhInputValue, visitWindow } from "@/lib/models/visitClock";

const was = process.env.TZ;
afterAll(() => {
  if (was === undefined) delete process.env.TZ;
  else process.env.TZ = was;
});

for (const [zone, offset] of [["America/Los_Angeles", 480], ["Asia/Tokyo", -540], ["UTC", 0]] as const) {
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
});
