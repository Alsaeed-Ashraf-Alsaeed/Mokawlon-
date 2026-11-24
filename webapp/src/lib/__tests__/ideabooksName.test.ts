// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE BOOKS' ROW AND PAGE ARE «دفاتر أفكاري», the app's name (round 3, the Opus review's R2-L2). The site said «دفاتر الأفكار» for the row on
// «حسابي», the rail's row and the page's title, where the app's row (`profile_page.dart`), its shelf page (`ideabooks_page.dart`) and the
// gallery's tooltip (`idea_gallery_page.dart`) say «دفاتر أفكاري». One name, defined with the saved list's words, held to each Dart line,
// drawn in the hub's row and the rail, and nowhere in the site's source under the old one.
import { describe, expect, it, vi } from "vitest";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), usePathname: () => "/me" }));

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib/ui/pages", p), "utf8");
const web = (p: string) => readFileSync(join(ROOT, "webapp/src", p), "utf8");

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== "__tests__") sources(p, out); }
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

describe("the name is the app's, in each Dart line", () => {
  it("the profile's row, the shelf's title and the gallery's tooltip say «دفاتر أفكاري»", async () => {
    const { IDEABOOKS_TITLE } = await import("@/lib/models/savedList");
    expect(IDEABOOKS_TITLE).toBe("دفاتر أفكاري");
    expect(dart("profile_page.dart")).toContain(`title: '${IDEABOOKS_TITLE}',`);
    expect(dart("ideabooks_page.dart")).toContain(`'${IDEABOOKS_TITLE}',`);
    expect(dart("idea_gallery_page.dart")).toContain(`tooltip: '${IDEABOOKS_TITLE}',`);
  });
});

describe("the site says it in the row, the rail and the page, and says no other", () => {
  it("the row is titled by it, and the page takes its title from the same constant", () => {
    expect(web("components/me/sections.ts")).toContain('{ href: "/me/ideabooks", title: IDEABOOKS_TITLE,');
    expect(web("app/me/ideabooks/page.tsx")).toContain("<MeShell title={IDEABOOKS_TITLE} action={<NewIdeabook owner={owner} count={books.length} />}>");
  });

  it("drawn: the hub's row and the rail's carry it", async () => {
    const { ME_SECTIONS } = await import("@/components/me/sections");
    expect(ME_SECTIONS.find((s) => s.href === "/me/ideabooks")?.title).toBe("دفاتر أفكاري");
    const { MeNav } = await import("@/components/me/MeNav");
    const html = renderToStaticMarkup(createElement(MeNav, { wasCustomer: false }) as ReactElement);
    expect(html).toContain("دفاتر أفكاري");
    expect(html).not.toContain("دفاتر الأفكار");
  });

  it("no source file of the site names it «دفاتر الأفكار» any more", () => {
    const files = sources(join(ROOT, "webapp/src")).filter((f) => readFileSync(f, "utf8").includes("دفاتر الأفكار"));
    expect(files.map((f) => f.replace(ROOT, ""))).toEqual([]);
  });
});
