// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { meetsRoomFilter, propertyFromJson } from "@/lib/models/property";
import { raw } from "./property-card-oracle";

/**
 * THE BOARD'S ROOMS AND BATHS FILTER, as cases. It lived inside the Firestore query
 * with no test, under `asNum` and then under `specCount` (`mokawlon-3e`: a `?? 1`
 * where `?? 0` stands would pass a listing that states no count under "1 or more",
 * and nothing would say so). The cases are written out rather than derived, and
 * 5b-iii's SQL filter is to be held to the same ones: the website filters on the
 * GREATER of rooms and bedrooms, while its card shows rooms, else bedrooms
 * (`mokawlon-84`).
 */
const at = (specs: Record<string, unknown>) => propertyFromJson(raw({ specs }), "p");

describe("the rooms threshold reads the greater of rooms and bedrooms", () => {
  const cases: [string, Record<string, unknown>, number, boolean][] = [
    ["rooms meets it", { rooms: 3 }, 3, true],
    ["rooms falls short", { rooms: 2 }, 3, false],
    ["bedrooms alone meets it", { bedrooms: 3 }, 3, true],
    ["rooms 2 with bedrooms 4 passes 3 or more, though the card shows «2 غرف»", { rooms: 2, bedrooms: 4 }, 3, true],
    ["rooms 4 with bedrooms 2 passes too", { rooms: 4, bedrooms: 2 }, 3, true],
    ["no count at all passes no threshold, not even 1", {}, 1, false],
    ["a stated zero is no count", { rooms: 0 }, 1, false],
    ["Arabic-Indic digits count", { rooms: "٣" }, 3, true],
    ["a fraction is no count", { rooms: 2.5 }, 2, false],
    ["text that is not a count is none", { rooms: "0x10" }, 1, false],
  ];
  for (const [name, specs, rooms, passes] of cases) {
    it(name, () => expect(meetsRoomFilter(at(specs), rooms, null)).toBe(passes));
  }
});

describe("the baths threshold reads bathrooms alone", () => {
  const cases: [string, Record<string, unknown>, number, boolean][] = [
    ["bathrooms meets it", { bathrooms: 2 }, 2, true],
    ["bathrooms falls short", { bathrooms: 1 }, 2, false],
    ["no bathrooms passes no threshold", { rooms: 5 }, 1, false],
    ["Persian digits count", { bathrooms: "۲" }, 2, true],
  ];
  for (const [name, specs, baths, passes] of cases) {
    it(name, () => expect(meetsRoomFilter(at(specs), null, baths)).toBe(passes));
  }
});

describe("keys the rule must IGNORE, each beside a count it does read", () => {
  // Cases that give values only to the keys a rule reads cannot see it reading one
  // more: counting floors into rooms, or bedrooms into baths, left every earlier case
  // green (`mokawlon-84`). A decision that something does not count is a case here,
  // not a comment — hotels among them, whose rooms are `roomsCount`, never `rooms`.
  const cases: [string, Record<string, unknown>, number | null, number | null][] = [
    ["floors do not count as rooms", { floors: 5 }, 1, null],
    ["living rooms do not count as rooms", { livingRooms: 3 }, 1, null],
    ["a hotel's roomsCount does not count as rooms (decided, 5b-i)", { roomsCount: 200 }, 1, null],
    ["bedrooms do not count as baths", { bedrooms: 3 }, null, 1],
    ["rooms do not count as baths", { rooms: 3 }, null, 1],
    ["bathrooms do not count as rooms", { bathrooms: 4 }, 1, null],
    // And beside a key the rule reads, as the title says: a rule that counts floors
    // only when rooms are present — the shape an SQL `CASE WHEN rooms IS NOT NULL`
    // takes easily — passes every case above (`mokawlon-84`).
    ["floors do not lift rooms 2 to 3", { rooms: 2, floors: 5 }, 3, null],
    ["a hotel's roomsCount does not lift rooms 2 to 3", { rooms: 2, roomsCount: 200 }, 3, null],
    ["bedrooms do not lift bathrooms 1 to 2", { bathrooms: 1, bedrooms: 3 }, null, 2],
  ];
  for (const [name, specs, rooms, baths] of cases) {
    it(name, () => expect(meetsRoomFilter(at(specs), rooms, baths)).toBe(false));
  }
});

describe("the two thresholds together, and neither", () => {
  it("both must hold", () => {
    expect(meetsRoomFilter(at({ rooms: 3, bathrooms: 1 }), 3, 2)).toBe(false);
    expect(meetsRoomFilter(at({ rooms: 3, bathrooms: 2 }), 3, 2)).toBe(true);
  });
  it("CONTROL — with no threshold every listing passes, the one with no counts included", () => {
    expect(meetsRoomFilter(at({}), null, null)).toBe(true);
  });
});
