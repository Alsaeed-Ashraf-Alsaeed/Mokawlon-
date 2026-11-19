// منصة مقاولون — the composer's preview as the server draws it: the app's words over the board's own card of the draft,
// inert (the app's IgnorePointer), the number with «إعلان موثّق» only when the card carries it, and the first card's entrance
// the only one (each later card cross-fades).
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
vi.mock("@/components/nav/CardLink", async () => {
  const react = await import("react");
  return {
    CardLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) =>
      react.createElement("a", { href, className }, children),
  };
});
vi.mock("next/image", async () => {
  const react = await import("react");
  return { default: ({ src, alt }: { src: string; alt: string }) => react.createElement("img", { src, alt }) };
});
import { PropertyPreview } from "@/components/properties/PropertyPreview";
import { PREVIEW_WORDS, previewCardOf, type PreviewDraft } from "@/components/properties/previewCard";
import { VERIFIED_AD } from "@/lib/models/propertyCard";

const NOW = Date.parse("2026-11-19T09:00:00+03:00");
const draft = (over: Partial<PreviewDraft> = {}): PreviewDraft => ({
  title: "شقة الاختبار", typeKey: "apartment", offer: "sale", city: "الرياض", district: "", price: "900000", area: "",
  images: [], specs: {}, licence: { checked: false, number: "7200012345", expiry: "2027-01-01" }, ...over,
});
const draw = (d: PreviewDraft) =>
  renderToStaticMarkup(createElement(PropertyPreview, { card: previewCardOf(d, NOW), labelClass: "LABEL" }));

describe("the preview, drawn", () => {
  it("the app's title and line, then the board's card of the draft, untouchable", () => {
    const html = draw(draft());
    expect(html).toContain(`<p class="LABEL">${PREVIEW_WORDS.title} <span class="font-normal text-ink-faint">— ${PREVIEW_WORDS.hint}</span></p>`);
    expect(html).toMatch(/<div inert="" class="[^"]*grid/);
    expect(html).toContain("شقة الاختبار");
    expect(html).toContain('href="/properties"');
    expect(html.indexOf(PREVIEW_WORDS.title)).toBeLessThan(html.indexOf("شقة الاختبار"));
  });

  it("«إعلان موثّق · ترخيص …» once checked, not before", () => {
    expect(draw(draft())).not.toContain(VERIFIED_AD);
    expect(draw(draft())).not.toContain("7200012345");
    const checked = draw(draft({ licence: { checked: true, number: "7200012345", expiry: "2027-01-01" } }));
    expect(checked).toContain(VERIFIED_AD);
    expect(checked).toContain("7200012345");
  });

  it("the first card keeps the board's entrance; only a card that replaces it is marked to cross-fade alone", () => {
    const html = draw(draft());
    expect(html).toContain(".mk-preview [data-swap] .rise-in { animation: none; }");
    expect(html).toMatch(/<ul class="list-none" style="opacity:1"><li class="rise-in"/);
    expect(html).not.toMatch(/<ul[^>]*data-swap/);
  });
});
