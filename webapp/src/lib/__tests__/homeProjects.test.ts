// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The home's projects strip, the app's «المشاريع المعروضة» (home_feed.dart, asked_services_carousel.dart): its words
// read back from the Dart, who is shown it (seesProjectsBoard), how many (RequestsApi.pageSize), the board's own read,
// the empty case, and the carousel's compact card.
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/components/nav/CardLink", async () => {
  const react = await import("react");
  return {
    CardLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) =>
      react.createElement("a", { href, className }, children),
  };
});

// The save button draws nothing until it hydrates; a marker stands in for it, so a card that carries it says so.
vi.mock("@/components/requests/CardSaveButton", async () => {
  const react = await import("react");
  return { CardSaveButton: () => react.createElement("i", { "data-save-stand-in": "" }) };
});

const asked: unknown[] = [];
const state: { cards: RequestCardView[] } = { cards: [] };
vi.mock("@/lib/data/requestCards", () => ({
  listRequestCards: async (opts: unknown) => {
    asked.push(opts);
    return { cards: state.cards, nextCursor: null };
  },
}));

import { HomeProjects, ProjectsSection } from "@/components/home/HomeProjects";
import { SignedInBoard } from "@/components/home/SeesProjectsBoard";
import { RequestCard } from "@/components/RequestCard";
import {
  HOME_PROJECTS, HOME_PROJECTS_BOARD, HOME_PROJECTS_LIMIT, HOME_PROJECTS_POST, seesBoardFromAnswer,
} from "@/lib/models/homeProjects";
import type { RequestCardView } from "@/lib/models/requestCard";
import type { ApiResult } from "@/lib/api/client";

const REPO = join(__dirname, "..", "..", "..", "..");
const dart = (p: string) => readFileSync(join(REPO, "mobile-app/lib", p), "utf8");
const FEED = dart("ui/widgets/home/home_feed.dart");
const CAROUSEL = dart("ui/widgets/home/asked_services_carousel.dart");

/** The one quoted string after `marker` in `src`. */
function quoted(src: string, marker: RegExp): string {
  const m = src.match(marker);
  if (!m) throw new Error(`not in the Dart: ${marker}`);
  return m[1];
}

function card(n: number, over: Partial<RequestCardView> = {}): RequestCardView {
  return {
    href: `/requests/p-${n}`, title: `ترميم ${n}`, placeLine: "ترميم · الرياض، الملقا", details: "وصف المشروع",
    price: null, cover: null, trades: ["سباك", "كهربائي", "دهان"], postedAt: null, status: "open", isUrgent: false,
    applicationsCount: 2, views: 47, photoCount: 0, start: null, saveId: `s-${n}`, ...over,
  };
}

const ok = (data: unknown): ApiResult<unknown> => ({ ok: true, status: 200, data }) as ApiResult<unknown>;
const refused = (status: number): ApiResult<unknown> =>
  ({ ok: false, status, error: { code: "unauthorized", message: "" } }) as unknown as ApiResult<unknown>;

describe("the app's words, read back from the Dart", () => {
  it("the title and the subtitle are the section header's over the carousel", () => {
    // The app's ternary: the narrowed title only for a contractor whose feed is narrowed to their trades, which the
    // site never narrows (no «تناسب خدماتي»): its strip always carries the other branch.
    expect(FEED).toContain("title: _isContractor && usersCubit.askedServicesTrades.isNotEmpty");
    expect(quoted(FEED, /askedServicesTrades\.isNotEmpty\s*\?\s*'[^']+'\s*:\s*'([^']+)'/)).toBe(HOME_PROJECTS.title);
    expect(quoted(FEED, /'المشاريع المعروضة',\s*subtitle: '([^']+)'/)).toBe(HOME_PROJECTS.subtitle);
    expect(quoted(dart("ui/widgets/home/section_header.dart"), /PressableCard[\s\S]*?Text\(\s*'([^']+)'/)).toBe(HOME_PROJECTS.seeAll);
  });

  it("the empty case: the carousel's message, and «أنشر طلبك» for whoever is not a contractor", () => {
    expect(quoted(CAROUSEL, /message: '([^']+)'/)).toBe(HOME_PROJECTS.empty);
    expect(quoted(CAROUSEL, /actionText: onCreateRequest == null \? null : '([^']+)'/)).toBe(HOME_PROJECTS.post);
    expect(FEED).toContain("onCreateRequest: _isContractor ? null : widget.onRequestService,");
  });

  it("who: the board's reader alone (seesProjectsBoard), a customer being `wasCustomer`, read off the role", () => {
    expect(FEED).toMatch(/if \(_seesBoard\) \.\.\.<Widget>\[\s*SectionHeader\(/);
    expect(dart("logic/users_cubit/projects_board.dart")).toContain("guest || (user != null && !user.wasCustomer);");
    expect(dart("data/api/me_api.dart")).toContain("'wasCustomer': m['role'] == 'customer',");
  });

  it("how many: one board page, and «الكل» opens the board", () => {
    expect(Number(quoted(dart("data/api/requests_api.dart"), /static const int pageSize = (\d+);/))).toBe(HOME_PROJECTS_LIMIT);
    expect(FEED).toContain("onSeeMore: () => _push(const AskedServicesPage()),");
    expect(HOME_PROJECTS_BOARD).toBe("/requests");
    expect(CAROUSEL).toMatch(/ProjectCard\(\s*askedService: askedService,\s*width: 270\.w,\s*compact: true,/);
  });

  it("where: after the properties, before the market and the rated contractors", () => {
    const at = (s: string) => FEED.indexOf(s);
    expect(at("const SponsoredStrip(),")).toBeLessThan(at("const PropertiesHomeSection(),"));
    expect(at("const PropertiesHomeSection(),")).toBeLessThan(at("if (_seesBoard) ...<Widget>["));
    expect(at("if (_seesBoard) ...<Widget>[")).toBeLessThan(at("title: 'سوق المواد والمعدات',"));
    expect(at("title: 'سوق المواد والمعدات',")).toBeLessThan(at("RatedWorkersSection("));
  });
});

describe("the home mounts it where the app draws it", () => {
  it("the mount is a boundary around the section, which reads when it renders", () => {
    const strip = readFileSync(join(REPO, "webapp/src/components/home/HomeProjects.tsx"), "utf8");
    expect(strip).toMatch(/<Suspense fallback=\{null\}>\s*<ProjectsSection \/>\s*<\/Suspense>/);
    expect(strip).toContain('const { listRequestCards } = await import("@/lib/data/requestCards");');
    expect(strip).not.toMatch(/^import .*@\/lib\/data\//m);
    expect(renderToStaticMarkup(createElement(HomeProjects))).toBe("");
  });

  it("after the sponsored row (and the properties above it), before the contractors and the market", () => {
    const home = readFileSync(join(REPO, "webapp/src/app/page.tsx"), "utf8");
    const at = (s: string) => home.indexOf(s);
    expect(home.match(/<HomeProjects \/>/g)).toHaveLength(1);
    expect(at('title="عقارات معروضة الآن"')).toBeLessThan(at("<HomeProjects />"));
    expect(at("<AdCard key={a.href} ad={a} index={i} />")).toBeLessThan(at("<HomeProjects />"));
    expect(at("<HomeProjects />")).toBeLessThan(at("<ContractorCard key={w.href} worker={w} index={i} />"));
    expect(at("<HomeProjects />")).toBeLessThan(at('title="سوق المواد والمعدات"'));
  });
});

describe("who is shown it: a signed-in visitor by their own account's answer", () => {
  it("a contractor's account sees the board; a customer's never does", () => {
    expect(seesBoardFromAnswer(ok({ role: "contractor" }))).toBe(true);
    expect(seesBoardFromAnswer(ok({ role: "customer" }))).toBe(false);
  });

  it("no profile (a refusal, a failure, nothing) is the app's `user == null`: not shown", () => {
    expect(seesBoardFromAnswer(refused(401))).toBe(false);
    expect(seesBoardFromAnswer(refused(0))).toBe(false);
    expect(seesBoardFromAnswer(ok(null))).toBe(false);
    expect(seesBoardFromAnswer({ ok: true, status: 204, data: { role: "contractor" } } as ApiResult<unknown>)).toBe(false);
  });

  it("nothing is drawn for a signed-in visitor until the account answers", () => {
    expect(renderToStaticMarkup(createElement(SignedInBoard, null, createElement("p", null, "x")))).toBe("");
  });
});

describe("the strip", () => {
  it("reads the board once, with the app's limit, and draws each project as the carousel's card", async () => {
    asked.length = 0;
    state.cards = Array.from({ length: HOME_PROJECTS_LIMIT }, (_, i) => card(i));
    const html = renderToStaticMarkup(await ProjectsSection());
    expect(asked).toEqual([{ limit: 15 }]);
    expect(html.match(/<li class="rise-in"/g)).toHaveLength(15);
    expect(html).toContain(`>${HOME_PROJECTS.title}</span></h2>`);
    expect(html).toContain(HOME_PROJECTS.subtitle);
    expect(html).toMatch(new RegExp(`href="${HOME_PROJECTS_BOARD}"[^>]*>${HOME_PROJECTS.seeAll}<svg`));
    // Each card is the compact one: no save button, no views, two trades on one line.
    expect(html).not.toContain('data-save-stand-in');
    expect(html).not.toContain(">47<");
    expect(html).not.toContain(">دهان<");
    expect(html).not.toContain(HOME_PROJECTS.empty);
    // A guest's view: the strip's wrapper, no viewer named.
    expect(html.startsWith('<div class="group/board"><section')).toBe(true);
  });

  it("empty: the app's sentence, and «أنشر طلبك» to the project form, a guest's alone", async () => {
    state.cards = [];
    const html = renderToStaticMarkup(await ProjectsSection());
    expect(html).toContain(HOME_PROJECTS.empty);
    expect(html).toMatch(
      new RegExp(`<span class="group-data-\\[board-viewer=contractor\\]/board:hidden"><a [^>]*href="${HOME_PROJECTS_POST}"[^>]*>${HOME_PROJECTS.post}</a>`),
    );
    expect(html).not.toContain('<li class="rise-in"');
  });
});

describe("the carousel's card (`compact: true`) against the board's", () => {
  const board = renderToStaticMarkup(createElement(RequestCard, { request: card(1) }));
  const compact = renderToStaticMarkup(createElement(RequestCard, { request: card(1), compact: true }));

  it("the board's card keeps its save button, its views, its three trades and its two place lines", () => {
    expect(board).toContain('data-save-stand-in');
    expect(board).toContain(">47<");
    expect(board).toContain(">دهان<");
    expect(board).toContain('class="mt-1 line-clamp-2 text-xs');
  });

  it("the carousel's: the place on one line, two trades, no views and no save button (`!compact`)", () => {
    expect(compact).not.toContain('data-save-stand-in');
    expect(compact).not.toContain(">47<");
    expect(compact).toContain(">كهربائي<");
    expect(compact).not.toContain(">دهان<");
    expect(compact).toContain(">+1<");
    expect(compact).toContain('class="mt-1 line-clamp-1 text-xs');
  });
});
