// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { heldStripStats, STATS_TTL_MS, stripStatsFor, stripStatsFromPostgres } from "@/lib/data/siteStatsPostgres";

/** C5's three statements: the directory, the live listings, the live properties. */
function fakeC5(fail = false) {
  let statements = 0;
  const db = { query: async (sql: string) => {
    statements++;
    if (fail) throw new Error("down");
    if (/contractor_directory/.test(sql)) return { rows: [{ contractors: "2512", cities: "40", regions: "11" }] };
    return { rows: [{ n: "7" }] };
  } };
  return { db, count: () => statements };
}

describe("the home page's trust strip from Postgres (10)", () => {
  it("«منطقة ومدينة» is the counted REGIONS, as the live strip's 13 was the region count", async () => {
    const c5 = fakeC5();
    expect(await stripStatsFromPostgres(c5.db)).toEqual({ contractors: 2512, cities: 11 });
    // The directory's figures alone: one statement, not C5's three.
    expect(c5.count()).toBe(1);
  });

  it("held: repeated renders are one read, and a new one after the window", async () => {
    let clock = 0;
    const c5 = fakeC5();
    const get = heldStripStats(async () => c5.db, () => clock);
    await Promise.all([get(), get()]);
    await get();
    const once = c5.count();
    clock = STATS_TTL_MS;
    await get();
    expect(c5.count()).toBe(once * 2);
  });

  it("chosen by mode; a failed Postgres read renders no strip rather than failing the page", async () => {
    const fs = async () => ({ contractors: 1, cities: 13 });
    const pg = async () => ({ contractors: 2, cities: 11 });
    expect(await stripStatsFor({}, pg, fs)).toEqual({ contractors: 1, cities: 13 });
    expect(await stripStatsFor({ MOKAWLON_PUBLIC_READS: "postgres" }, pg, fs)).toEqual({ contractors: 2, cities: 11 });
    const down = async () => { throw new Error("down"); };
    expect(await stripStatsFor({ MOKAWLON_PUBLIC_READS: "postgres" }, down, fs)).toBeNull();
  });

  it("siteStats.ts serves exactly the held strip", () => {
    const src = readFileSync(resolve(__dirname, "../data/siteStats.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/\/\/.*$/, "")).join("\n");
    expect(src).toContain("\nconst postgresStats = heldStripStats(publicReader);\n");
    expect(src.match(/\bpostgresStats\b/g)).toHaveLength(2);
  });
});
