// منصة مقاولون — «التقييمات», the account's own ratings card under the «حسابي» header (profile_rating_card.dart's ProfileRatingCard; S-R,
// the owner, 12 and 14 Nov 2026): the overall big with its stars and «التقييم العام (3 تقييمات)», a row per kind (its stars, average and
// count, or «لا توجد بعد»), «لا توجد تقييمات بعد» once for an account never rated, only its name and the way in when no summary is
// served; it opens «تقييماتي». Expectations are written out; the Dart is read only to hold the words, the guards and the door.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/nav/AppLink", async () => {
  const react = await import("react");
  return {
    AppLink: ({ href, className, children, ...rest }: { href: string; className?: string; children?: React.ReactNode }) =>
      react.createElement("a", { href, className, "data-profile-rating-card": (rest as Record<string, unknown>)["data-profile-rating-card"] }, children),
  };
});

import { ProfileRatingCard, PROFILE_RATINGS_HREF } from "@/components/ratings/ProfileRatingCard";
import type { RatingSummary } from "@/lib/models/ratings";

const ROOT = join(__dirname, "../../../..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");
const card = dart("ui/widgets/profile/profile_rating_card.dart");

const html = (summary: RatingSummary | null) => renderToStaticMarkup(createElement(ProfileRatingCard, { summary }));
const text = (h: string) => h.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
/** The rows the card drew, in order, each as its kind and its text. */
const rows = (h: string) =>
  [...h.matchAll(/data-rating-kind="(\w+)"[^>]*>([\s\S]*?)(?=<span data-rating-kind=|<\/span><\/span><\/a>)/g)].map((m) => [m[1], text(m[2])]);

const rated: RatingSummary = {
  overall: { count: 3, avg: 4.333 },
  project: { count: 2, avg: 4.5 },
  property: { count: 0, avg: null },
  good: { count: 1, avg: 4 },
};

describe("the ratings card's words and guards are the app's", () => {
  it("the overall line is «التقييم العام» and the count in brackets, a kind's count is its number in brackets", () => {
    expect(card).toContain("Text('$kRatingCardOverall ${kPublisherRatingCount(all.count)}',");
    expect(card).toContain("String kPublisherRatingCount(int n) => '(${ratingsCounted(n)})';");
    expect(card).toContain("Text('(${rating.count})',");
  });

  it("rated is a count and an average; a kind with no count or no average has none yet", () => {
    expect(card).toContain("final bool rated = all != null && all.count > 0 && avg != null;");
    expect(card).toContain("if (all != null && !rated) ...<Widget>[");
    expect(card).toContain("if (rating.count == 0 || avg == null)");
    expect(card).toContain("for (final RatingKind kind in RatingKind.values) _KindRow(");
  });

  it("it opens the account's own ratings, the page where they are answered", () => {
    const page = dart("ui/pages/profile_page.dart");
    expect(page).toContain("ProfileRatingCard(summary: user.ratings, onOpen: () => _openRatings(user)),");
    expect(page).toMatch(/void _openRatings\(UserModel user\) \{\s*Navigator\.of\(context\)\.push\(MaterialPageRoute<void>\(builder: \(_\) => RatingsPage\(/);
    expect(PROFILE_RATINGS_HREF).toBe("/me/ratings");
  });
});

describe("the card as drawn", () => {
  it("a rated account: the overall big, its stars, «التقييم العام (3 تقييمات)», then the three kinds in the app's order", () => {
    const h = html(rated);
    expect(h).toContain('href="/me/ratings"');
    expect(text(h).startsWith("التقييمات")).toBe(true);
    expect(h).toMatch(/data-rating-overall[\s\S]*?<span dir="ltr"[^>]*>4\.3<\/span>/);
    expect(h).toContain('aria-label="التقييم 4.3 من 5"');
    expect(text(h)).toContain("التقييم العام (3 تقييمات)");
    expect(rows(h)).toEqual([
      ["project", "المشاريع 4.5 (2)"],
      ["property", "العقارات لا توجد بعد"],
      ["good", "السلع 4.0 (1)"],
    ]);
    expect(text(h)).not.toContain("لا توجد تقييمات بعد");
  });

  it("a kind counted but with no average to draw has none yet, as the app's guard says", () => {
    const h = html({ ...rated, good: { count: 4, avg: null } });
    expect(rows(h)[2]).toEqual(["good", "السلع لا توجد بعد"]);
  });

  it("the count is worded as Arabic counts it, past a hundred by its last two digits", () => {
    expect(text(html({ ...rated, overall: { count: 1, avg: 5 } }))).toContain("التقييم العام (تقييم واحد)");
    expect(text(html({ ...rated, overall: { count: 2, avg: 5 } }))).toContain("التقييم العام (تقييمان)");
    expect(text(html({ ...rated, overall: { count: 103, avg: 3.96 } }))).toContain("التقييم العام (103 تقييمات)");
    expect(text(html({ ...rated, overall: { count: 112, avg: 3.96 } }))).toContain("التقييم العام (112 تقييمًا)");
  });

  it("an account never rated: «لا توجد تقييمات بعد» once, no number and no rows, and the card still opens the page", () => {
    const h = html({
      overall: { count: 0, avg: null }, project: { count: 0, avg: null }, property: { count: 0, avg: null }, good: { count: 0, avg: null },
    });
    expect(h).toContain('href="/me/ratings"');
    expect(text(h)).toBe("التقييمات لا توجد تقييمات بعد");
    expect(rows(h)).toEqual([]);
    expect(h).not.toContain("data-rating-overall");
  });

  it("an overall counted with no average is never rated: the app's `rated` needs both", () => {
    expect(text(html({ ...rated, overall: { count: 3, avg: null } }))).toBe("التقييمات لا توجد تقييمات بعد");
  });

  it("no summary served: only its name and the way in, and no number it did not count", () => {
    const h = html(null);
    expect(h).toContain('href="/me/ratings"');
    expect(text(h)).toBe("التقييمات");
  });

  it("the overall counts up and its stars fill in; the rows arrive one after another", () => {
    const h = html(rated);
    expect(h).toContain("mk-star-window");
    const delays = [...h.matchAll(/data-rating-kind="\w+" class="mk-row-in[^"]*" style="animation-delay:(\d+)ms"/g)].map((m) => Number(m[1]));
    expect(delays).toHaveLength(3);
    expect(delays[0]).toBeLessThan(delays[1]);
    expect(delays[1]).toBeLessThan(delays[2]);
  });
});

describe("the hub mounts it under the account's header, as the app's profile does", () => {
  const hub = readFileSync(join(ROOT, "webapp/src/app/me/page.tsx"), "utf8");

  it("the app: the header card, then the ratings card, then the نفاذ banner", () => {
    const page = dart("ui/pages/profile_page.dart");
    const at = (s: string) => page.indexOf(s);
    expect(at("ProfileHeaderCard(")).toBeGreaterThan(0);
    expect(at("ProfileHeaderCard(")).toBeLessThan(at("ProfileRatingCard(summary: user.ratings"));
    expect(at("ProfileRatingCard(summary: user.ratings")).toBeLessThan(at("NafathBannerLoader(verified: user.nafathVerified)"));
  });

  it("the site: after the phone and the account's pill, before the نفاذ banner, from the hub's own read of the account", () => {
    const at = (s: string) => hub.indexOf(s);
    expect(at("{roleLabel(hub.wasCustomer)}")).toBeGreaterThan(0);
    expect(at("{roleLabel(hub.wasCustomer)}")).toBeLessThan(at("<ProfileRatingCard summary={hub.ratings} />"));
    expect(at("<ProfileRatingCard summary={hub.ratings} />")).toBeLessThan(at("<NafathBanner "));
    expect(hub).toMatch(/async function apiHub\(\)[\s\S]*?ratings: me\.ratings,[\s\S]*?\n}/);
    expect(hub.match(/currentMe\(/g)).toHaveLength(1);
  });
});
