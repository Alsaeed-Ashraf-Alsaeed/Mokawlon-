// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «حسابي» shows the account's own «نفاذ» and «فال» badges under its name and above its type, as the app's ProfileHeaderCard
// draws them since e17d9ec3 (the owner, 19 Nov 2026: «verification badges should appear in the user profile page so if the
// current user pressed profile they can see it»): from the one /me read the page already makes, badges and never a number.
import { describe, expect, it, vi } from "vitest";
import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OFFICIAL_MARKS } from "@/components/badges/OfficialBadge";
import { roleLabel } from "@/lib/signupRoles";

const server = vi.hoisted(() => ({ nafath: false, fal: false, reads: 0 }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
vi.mock("@/lib/auth/account", async () => {
  const { GATE_OFF } = await import("@/lib/nafath");
  return {
    currentMe: async () => {
      server.reads += 1;
      return {
        me: {
          phone: null, name: "حساب للاختبار", city: { id: 1, name: "جدة" }, nafathVerified: server.nafath,
          falVerified: server.fal, contractor: null, role: "customer",
        },
        gate: GATE_OFF,
        also: "none",
      };
    },
  };
});
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/auth/moderators", () => ({ isModerator: () => false }));
vi.mock("@/lib/data/contractors", () => ({ getContractor: async () => null }));
vi.mock("@/lib/firebase/admin", () => ({ adminDb: () => { throw new Error("Firebase read on the API build"); } }));
vi.mock("@/components/me/NafathNotice", () => ({ NafathBanner: () => null }));
vi.mock("@/components/me/MeShell", () => ({
  MeShell: function MeShell(p: { title: string; children?: ReactNode }) { return createElement("main", { "data-title": p.title }, p.children); },
}));
vi.mock("@/components/nav/AppLink", () => ({
  AppLink: function AppLink(p: { href: string; children?: ReactNode }) { return createElement("a", { href: p.href }, p.children); },
}));
vi.mock("@/components/nav/ReadsAgainWhenShown", () => ({ ReadsAgainWhenShown: function ReadsAgainWhenShown() { return null; } }));
vi.mock("next/image", () => ({ default: (p: { src: string; alt: string }) => createElement("img", { src: p.src, alt: p.alt }) }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  usePathname: () => "/me",
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
}));

const SHELL = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/widgets/profile/profile_shell.dart"), "utf8");

/** «حسابي» as the HTML a browser gets, for an account holding these marks. */
async function hub(nafath: boolean, fal: boolean): Promise<string> {
  Object.assign(server, { nafath, fal, reads: 0 });
  const { default: MePage } = await import("@/app/me/page");
  return renderToStaticMarkup((await MePage()) as ReactElement);
}
const marksOf = (html: string) => /<div data-profile-marks=""[^>]*>([\s\S]*?)<\/div><p /.exec(html)?.[1] ?? null;
const drawnMarks = (html: string) => [...html.matchAll(/data-official-badge="(\w+)"/g)].map((m) => m[1]);

describe("«حسابي»'s own «نفاذ» and «فال»", () => {
  it("are the app's: under the name, above the type, «نفاذ» then «فال», for a signed-in account holding either", () => {
    const header = SHELL.slice(SHELL.indexOf("class ProfileHeaderCard"));
    const marks = header.indexOf("if (!isGuest && u != null && (u.nafathVerified || u.falVerified)) ...<Widget>[");
    expect(marks).toBeGreaterThan(-1);
    const nafath = header.indexOf("if (u.nafathVerified) const OfficialBadge(OfficialMark.nafath", marks);
    const fal = header.indexOf("if (u.falVerified) const OfficialBadge(OfficialMark.fal", marks);
    expect(nafath).toBeGreaterThan(marks);
    expect(fal).toBeGreaterThan(nafath);
    expect(header.indexOf("_rolePill(),", marks)).toBeGreaterThan(fal);
  });

  it("both: the two badges, in the app's order, before the account's type, from the page's one /me read", async () => {
    const html = await hub(true, true);
    expect(server.reads).toBe(1);
    expect(drawnMarks(html)).toEqual(["nafath", "fal"]);
    const marks = marksOf(html);
    expect(marks, "the marks' row, right before the number and type line").not.toBeNull();
    expect(marks).toContain(`aria-label="${OFFICIAL_MARKS.nafath.meaning}"`);
    expect(marks).toContain(`aria-label="${OFFICIAL_MARKS.fal.meaning}"`);
    // A badge, never a number (the owner, 13 and 18 Nov 2026): no digit in what the row says, shown or read aloud.
    const said = (marks ?? "").replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ");
    expect(said.trim().split(/\s+/)).toEqual([OFFICIAL_MARKS.nafath.label, OFFICIAL_MARKS.fal.label]);
    for (const [, label] of (marks ?? "").matchAll(/aria-label="([^"]*)"/g)) expect(label).not.toMatch(/[0-9٠-٩]/);
    expect(html.indexOf("data-profile-marks")).toBeLessThan(html.indexOf(`>${roleLabel(true)}</span>`));
  });

  it("each alone, and none for an account holding neither", async () => {
    expect(drawnMarks(await hub(true, false))).toEqual(["nafath"]);
    expect(drawnMarks(await hub(false, true))).toEqual(["fal"]);
    const none = await hub(false, false);
    expect(none).not.toContain("data-profile-marks");
    expect(drawnMarks(none)).toEqual([]);
  });
});
