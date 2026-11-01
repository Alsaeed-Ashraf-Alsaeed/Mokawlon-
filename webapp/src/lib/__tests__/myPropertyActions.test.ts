// منصة مقاولون — the owner's controls under one of their ads on «عقاراتي», as they render (PILL-SIBLINGS, rev11's F1):
// no «إعادة التشغيل» or «إيقاف مؤقت» over an ad whose licence lapsed or whose run is over — switching it on cures
// neither, and on the new backend the worker's sweep switches a lapsed ad off again within the interval — and both
// over every other approved ad. The page's half (which ads are `runOver`) is myPropertyEngines.test.ts's.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/components/nav/AppLink", async () => {
  const react = await import("react");
  return {
    AppLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) =>
      react.createElement("a", { href, className }, children),
  };
});

import { MyPropertyActions } from "@/components/properties/MyPropertyActions";
import type { MyPropertyRow } from "@/components/properties/myPropertyEngine";

const row = (over: Partial<MyPropertyRow> = {}): MyPropertyRow => ({
  id: "p-1", status: "approved", isActive: true, dealStatus: "available", views: null, runOver: false, ...over,
});
const html = (r: MyPropertyRow) => renderToStaticMarkup(createElement(MyPropertyActions, { property: r }));

describe("the pause switch on «عقاراتي»", () => {
  it("over an approved ad in its run: the switch, as the ad stands", () => {
    expect(html(row())).toContain(">إيقاف مؤقت<");
    expect(html(row({ isActive: false }))).toContain(">إعادة التشغيل<");
  });

  it("over one whose licence lapsed or whose run is over: neither word, switched on or off — the edit and the deal stay", () => {
    for (const isActive of [true, false]) {
      const out = html(row({ runOver: true, isActive }));
      expect([out.includes(">إيقاف مؤقت<"), out.includes(">إعادة التشغيل<")], out).toEqual([false, false]);
      expect(out).toContain(">تعديل (يعيد المراجعة)<");
      expect(out).toContain('aria-label="حالة الصفقة"');
    }
  });
});
