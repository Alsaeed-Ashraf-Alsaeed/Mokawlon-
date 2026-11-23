// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// «قيد المراجعة»'s bar, count line, empty and refused states, and the filter sheet's fields, as the site draws them (the owner,
// 10 Nov 2026), each held to the app's page and sheet: its words, its order of fields, what each choice offers, and what
// «تطبيق» refuses.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_MAPBOX_TOKEN = "pk.test-token-not-real";
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }), usePathname: () => "/admin/properties" }));
vi.mock("next/image", async () => {
  const react = await import("react");
  return { default: ({ src, alt }: { src: string; alt: string }) => react.createElement("img", { src, alt }) };
});

import { PropertyQueueApi } from "@/components/admin/PropertyQueueApi";
import { PropertyQueueSheetBody, placeLabelOf } from "@/components/admin/PropertyQueueFilterSheet";
import { OFFER_TYPES, PROPERTY_TYPES } from "@/lib/generated/propertySchema";
import { placeNamesFrom } from "@/lib/api/placeNames";
import { PROPERTY_QUEUE_COPY as COPY, type PropertyRowApi } from "@/lib/models/propertyQueueApi";
import {
  QUEUE_FILTER_COPY as F, applyDraft, draftOf, queueFilter, queueShowing, type QueueDraft,
} from "@/lib/models/propertyQueueFilter";

const ROOT = join(__dirname, "..", "..", "..", "..");
const DART_SHEET = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/moderation/property_queue_filters.dart"), "utf8");
const DART_PAGE = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/property_queue_api_page.dart"), "utf8");
const WEB = (p: string) => readFileSync(join(ROOT, "webapp/src", p), "utf8");

const row = (i: number): PropertyRowApi => ({
  id: `01890a5d-ac96-774b-bcce-b302099d00${String(i).padStart(2, "0")}`, title: `فيلا ${i}`, description: "", photos: [],
  typeLabel: "فيلا", offerLabel: "للبيع", city: "الرياض", district: null, price: "1,800,000", meta: "", advertiser: "مكتب",
  contactPhone: null, pin: null, licence: null, fal: null, falVerified: false, dispute: null, checks: [],
});
const rows = (n: number) => Array.from({ length: n }, (_, i) => row(i));
type Props = Parameters<typeof PropertyQueueApi>[0];
const draw = (props: Props) => renderToStaticMarkup(h(PropertyQueueApi, props));
const text = (html: string) => html.replace(/<[^>]*>/g, "|").replace(/\|+/g, "|");

describe("THE BAR: the search, «تصفية» with its count, the order, and «مسح التصفية» while anything narrows", () => {
  it("opened on the default question: the search in the app's words, «تصفية» with no count, the oldest order, no clear", () => {
    const html = draw({ initial: rows(2), total: 2 });
    expect(html).toContain(`placeholder="${F.searchHint}"`);
    expect(html).toMatch(/data-queue-filters=""[^>]*>[\s\S]*?<span>تصفية<\/span>/);
    expect(html).toContain(`${F.sort}: ${F.sortOldest}`);
    expect(html).not.toContain("data-queue-clear=");
    // The app's own bar, in its order: the box, then the button, then the menu.
    const at = ["data-queue-search=", "data-queue-filters=", "data-queue-sort="].map((s) => html.indexOf(s));
    expect(at.every((i) => i > 0), JSON.stringify(at)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    // The box holds the search's own cap: sixty.
    expect(html).toContain('maxLength="60"');
    expect(DART_SHEET).toContain("maxLength: PropertyQueueFilter.qMax,");
  });

  it("narrowed: the button counts the sheet's narrowings (the search is its own box), the order is named, «مسح التصفية» is there, the box holds the search", () => {
    const html = draw({ initial: rows(3), total: 3, filter: queueFilter({ q: "فيلا", cityId: 7, licence: "lapsed", sort: "newest" }) });
    expect(html).toMatch(/data-queue-filters=""[^>]*>[\s\S]*?<span>تصفية \(2\)<\/span>/);
    expect(html).toContain(`${F.sort}: ${F.sortNewest}`);
    expect(html).toMatch(/data-queue-clear=""[^>]*>مسح التصفية<\/button>/);
    expect(html).toContain('value="فيلا"');
    expect(html).toContain(`aria-label="${F.searchClear}"`);
    // The label the app writes: «تصفية (n)» beside the bare «تصفية».
    expect(DART_SHEET).toContain("label: Text(count > 0 ? '$kPropertyQueueFilters ($count)' : kPropertyQueueFilters,");
    expect(DART_SHEET).toContain("child: Text('$kPropertyQueueSort: ${kPropertyQueueSortLabels[filter.sort]}',");
    expect(DART_SHEET).toContain("if (filter.narrows)\n                TextButton(");
  });

  it("the search is asked when submitted, never on a keystroke, and its «×» clears and asks at once", () => {
    const bar = WEB("components/admin/PropertyQueueFilterBar.tsx");
    expect(bar).toContain("onSearch(text);");
    // Typing only fills the box: the input's own change handler asks nothing.
    expect(bar).toContain("onChange={(e) => onText(e.target.value)}");
    expect(bar.match(/onSearch\(/g)).toHaveLength(2);
    expect(bar).toContain('onText("");\n                onSearch("");');
    // The app's: submitted, or cleared by its icon; typing asks nothing.
    expect(DART_SHEET).toContain("onSubmitted: onSearch,");
    expect(DART_SHEET).toContain("search.clear();\n                          onSearch('');");
    const box = DART_SHEET.slice(DART_SHEET.indexOf("TextField(\n              key: const ValueKey<String>('propertyQueueSearch')"), DART_SHEET.indexOf("SizedBox(height: 6.h)"));
    expect(box.length).toBeGreaterThan(300);
    expect(box).not.toContain("onChanged:");
  });

  it("only «قيد المراجعة» has the bar: the history tabs draw none (G13 refuses a filter there)", () => {
    const page = WEB("app/admin/properties/page.tsx");
    const from = page.indexOf('if (tab !== "pending") {');
    const history = page.slice(from, page.indexOf("\n    }\n", from));
    expect(history).toContain("queueHistoryPostgres(");
    expect(history).not.toContain("PropertyQueueApi");
    expect(history).toContain("<QueueHistory ");
    expect(DART_PAGE).toContain("Expanded(child: _tab == QueueTab.pending ? _pendingBody() : _history()),");
  });
});

describe("THE SHEET is the boards' drawer, in the app's words and without a count", () => {
  it("its title, «مسح الكل» and «تطبيق» are the app's; the boards' own words stay the defaults", () => {
    const sheet = WEB("components/admin/PropertyQueueFilterSheet.tsx");
    expect(sheet).toContain("words={{ title: COPY.sheetTitle, clearAll: COPY.reset, apply: COPY.apply }}");
    expect(sheet).toContain("showCount={false}");
    expect(sheet).toContain("applyDisabled={false}");
    const drawer = WEB("components/boards/FilterDrawer.tsx");
    expect(drawer).toContain("words = { title: BOARD_DRAWER.title, clearAll: BOARD_DRAWER.clearAll, apply: BOARD_DRAWER.showResults },");
    expect(drawer).toContain("showCount = true,");
    expect(drawer).toContain("count={showCount ? applyCount : 0}");
    expect(drawer).toContain("{words.title}");
    expect(drawer).toContain("{words.clearAll}");
    expect(drawer).toContain("{label}");
    // The app's sheet: «تطبيق» is never disabled (a refusal is said, not a button greyed), and carries no count.
    expect(DART_SHEET).toContain("onPressed: _apply,");
    expect(DART_SHEET).toContain("child: Text(kPropertyQueueApply, style: TextStyle(fontSize: 13.r, color: Colors.white)),");
  });
});

describe("THE COUNT LINE and what the list says when it has nothing", () => {
  it("how many of how many; capped past a thousand; a narrowed queue that shows all says how many matched; a plain queue says nothing", () => {
    expect(text(draw({ initial: rows(50), total: 120 }))).toContain(queueShowing(50, 120));
    expect(draw({ initial: rows(50), total: 120 })).toContain("يظهر 50 من 120، ضيّق البحث");
    expect(draw({ initial: rows(50), total: 1000, totalCapped: true })).toContain("يظهر 50 من أكثر من 1000، ضيّق البحث");
    expect(draw({ initial: rows(3), total: 3, filter: queueFilter({ q: "فيلا" }) })).toContain("عدد النتائج: 3");
    expect(draw({ initial: rows(3), total: 3 })).not.toContain("data-queue-count");
    // From a read that counted nothing: only a full page is said to be full, in the app's own sentence.
    expect(draw({ initial: rows(50) })).toContain("يعرض هذا الجدول 50 إعلاناً فقط، وقد يكون هناك المزيد. راجع المعروض لتظهر البقية.");
    expect(draw({ initial: rows(7) })).not.toContain("data-queue-count");
  });

  it("the count sits above the rows", () => {
    const html = draw({ initial: rows(2), total: 9 });
    expect(html.indexOf("data-queue-count")).toBeGreaterThan(html.indexOf("data-queue-bar"));
    expect(html.indexOf("data-queue-count")).toBeLessThan(html.indexOf('<li class="rise-in card p-6"'));
  });

  it("a narrowed queue with nothing in it is not a queue with nothing waiting: «لا توجد إعلانات تطابق التصفية» and «مسح التصفية»; a plain one says the app's empty sentence", () => {
    const narrowed = draw({ initial: [], total: 0, filter: queueFilter({ licence: "lapsed" }) });
    expect(narrowed).toContain("data-queue-no-match");
    expect(narrowed).toContain(F.noMatch);
    expect(narrowed).toContain("data-queue-clear-filters");
    expect(narrowed).not.toContain(COPY.empty);
    const plain = draw({ initial: [], total: 0 });
    expect(plain).toContain("data-queue-empty");
    expect(plain).toContain(COPY.empty);
    expect(plain).not.toContain(F.noMatch);
    // The bar stays through an empty answer, so the question can always be changed.
    expect(narrowed).toContain("data-queue-bar");
    expect(plain).toContain("data-queue-bar");
    expect(DART_PAGE).toContain("const PropertiesEmptyState(icon: Icons.search_off, message: kPropertyQueueNoMatch),");
    expect(DART_PAGE).toContain("Center(child: TextButton(onPressed: _clearFilters, child: const Text(kPropertyQueueClear))),");
  });

  it("a question the server would refuse is said as such, with «مسح التصفية» beside the retry and the bar still there", () => {
    const html = draw({ initial: [], refused: true, filter: queueFilter({ q: "فيلا" }) });
    expect(html).toContain("data-queue-refused");
    expect(html).toContain(F.filterRefused);
    expect(html).toContain("إعادة المحاولة");
    expect(html).toContain("data-queue-clear-filters");
    expect(html).toContain("data-queue-bar");
    // Nothing was read: no rows, no count, no empty queue said.
    expect(html).not.toContain("data-queue-count");
    expect(html).not.toContain(COPY.empty);
    expect(draw({ initial: [], refused: true })).not.toContain("data-queue-clear-filters");
    expect(DART_PAGE).toContain("if (_filter.narrows) TextButton(onPressed: _clearFilters, child: const Text(kPropertyQueueClear)),");
    expect(DART_PAGE).toContain("TextButton(onPressed: _load, child: const Text('إعادة المحاولة')),");
    expect(DART_PAGE).toContain("? kPropertyQueueFilterRefused");
  });
});

describe("THE SHEET's fields, in the app's order, each with the app's choices", () => {
  const names = placeNamesFrom({
    regions: [{ id: 1, name: "منطقة الرياض" }],
    cities: [{ id: 1, name: "منطقة الرياض", regionId: 1, isRegion: true }, { id: 7, name: "الرياض", regionId: 1, isRegion: false }],
    districts: [{ id: 70, name: "النرجس", cityId: 7 }],
  });
  const body = (d: Partial<QueueDraft> = {}) =>
    renderToStaticMarkup(h(PropertyQueueSheetBody, { draft: { ...draftOf(queueFilter()), ...d }, names, onChange() {}, onOpenPlace() {} }));

  it("the headings, in the order of the Dart's `_FilterSheetState.build`", () => {
    const html = body();
    const headings = [F.type, F.offer, F.role, F.place, F.licence, F.disputes, F.photos, F.price, F.area, F.waiting];
    const at = headings.map((t) => html.indexOf(`${t}</h4>`));
    expect(at.every((i) => i > 0), JSON.stringify(at)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    const dart = headings.map((_, i) => ["kPropertyQueueType", "kPropertyQueueOffer", "kPropertyQueueRole", "kPropertyQueuePlace", "kPropertyQueueLicence",
      "kPropertyQueueDisputes", "kPropertyQueuePhotos", "kPropertyQueuePrice", "kPropertyQueueArea", "kPropertyQueueWaiting"][i]).map((n) => DART_SHEET.indexOf(`_heading(${n})`));
    expect(dart.every((i) => i > 0), JSON.stringify(dart)).toBe(true);
    expect([...dart].sort((a, b) => a - b)).toEqual(dart);
  });

  it("the type and the offer: «الكل» and then every type of the catalogue, every offer in the enum's order", () => {
    const html = body();
    const options = (label: string) => {
      const select = html.slice(html.indexOf(`aria-label="${label}"`));
      return [...select.slice(0, select.indexOf("</select>")).matchAll(/<option value="([^"]*)"[^>]*>([^<]*)<\/option>/g)].map((m) => [m[1], m[2]]);
    };
    expect(options(F.type)).toEqual([["", F.all], ...PROPERTY_TYPES.map((t) => [t.key, t.label])]);
    expect(options(F.offer)).toEqual([["", F.all], ...OFFER_TYPES.map((o) => [o.key, o.label])]);
    expect(OFFER_TYPES.map((o) => o.key)).toEqual(
      /enum PropertyOfferType \{([^;]*);/.exec(readFileSync(join(ROOT, "mobile-app/lib/data/properties/property_schema.dart"), "utf8"))![1].split(",").map((s) => s.trim()),
    );
    expect(DART_SHEET).toContain("for (final PropertyTypeSpec t in kPropertyTypes.values) (t.key, t.label),");
    expect(DART_SHEET).toContain("for (final PropertyOfferType o in PropertyOfferType.values) (o.name, o.label),");
    expect(DART_SHEET).toContain("for (final AdvertiserRole r in AdvertiserRole.values) (r.name, r.label),");
  });

  it("the choices: «الكل» then the app's own words, the one in the draft pressed", () => {
    const pills = (html: string, heading: string) => {
      const from = html.indexOf(`${heading}</h4>`);
      const section = html.slice(from, html.indexOf("</section>", from));
      return [...section.matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>[\s\S]*?<span class="block truncate">([^<]*)<\/span>/g)].map((m) => [m[2], m[1]]);
    };
    const html = body({ advertiserRole: "broker", licence: "lapsed", hasDisputes: false, hasPhotos: true });
    expect(pills(html, F.role)).toEqual([[F.all, "false"], ["مالك العقار", "false"], ["وسيط عقاري", "true"], ["مفوّض عن المالك", "false"]]);
    expect(pills(html, F.licence)).toEqual([[F.all, "false"], [F.licenceValid, "false"], [F.licenceLapsed, "true"]]);
    expect(pills(html, F.disputes)).toEqual([[F.all, "false"], [F.disputesYes, "false"], [F.disputesNo, "true"]]);
    expect(pills(html, F.photos)).toEqual([[F.all, "false"], [F.photosYes, "true"], [F.photosNo, "false"]]);
    // Nothing chosen: «الكل» is the one pressed.
    expect(pills(body(), F.licence)[0]).toEqual([F.all, "true"]);
  });

  it("the ranges: price and area from–to, the days waited «لا تقل عن» and «أقل من»", () => {
    const html = body({ priceMin: "100", waitUnder: "30" });
    for (const label of [`${F.price} ${F.from}`, `${F.price} ${F.to}`, `${F.area} ${F.from}`, `${F.area} ${F.to}`, `${F.waiting} ${F.waitingAtLeast}`, `${F.waiting} ${F.waitingUnder}`]) {
      expect(html, label).toContain(`aria-label="${label}"`);
    }
    expect(html).toMatch(/aria-label="السعر \(ريال\) من"[^>]*value="100"/);
    expect(html).toMatch(/aria-label="مدة الانتظار \(يوم\) أقل من"[^>]*value="30"/);
    // The days are whole numbers; a price and an area take a decimal.
    expect(html).toMatch(/inputMode="numeric"[^>]*aria-label="مدة الانتظار \(يوم\) لا تقل عن"/);
    expect(html).toMatch(/inputMode="decimal"[^>]*aria-label="المساحة \(م²\) من"/);
    expect(DART_SHEET).toContain("fromLabel: kPropertyQueueWaitingAtLeast, toLabel: kPropertyQueueWaitingUnder, whole: true),");
  });

  it("the place button: every place, a province by its name, a city, a district first", () => {
    const place = (d: Partial<QueueDraft>) => placeLabelOf({ regionId: null, cityId: null, districtId: null, ...d }, names);
    expect(place({})).toBe(F.placeAny);
    expect(place({ regionId: 1 })).toBe("منطقة الرياض");
    expect(place({ cityId: 7 })).toBe("الرياض");
    expect(place({ cityId: 7, districtId: 70 })).toBe("النرجس — الرياض");
    expect(body({ regionId: 1 })).toContain("منطقة الرياض");
    expect(DART_SHEET).toContain("if (_cityId == null) return kPropertyQueuePlaceAny;");
  });
});

describe("«تطبيق», as the app's `_apply`", () => {
  const current = queueFilter({ q: "فيلا", sort: "newest" });
  const draft = (d: Partial<QueueDraft> = {}): QueueDraft => ({ ...draftOf(queueFilter()), ...d });

  it("an inverted range is said and the sheet stays open; fixed, it applies; a number that is not one is said first", () => {
    expect(applyDraft(current, draft({ licence: "lapsed", priceMin: "٥٠٠", priceMax: "100" }))).toEqual({ ok: false, message: F.priceRange });
    expect(applyDraft(current, draft({ areaMin: "9", areaMax: "1" }))).toEqual({ ok: false, message: F.areaRange });
    expect(applyDraft(current, draft({ waitOver: "10", waitUnder: "10" }))).toEqual({ ok: false, message: F.waitingRange });
    expect(applyDraft(current, draft({ waitOver: "3651" }))).toEqual({ ok: false, message: F.waitingTooLong });
    expect(applyDraft(current, draft({ priceMin: "x", priceMax: "1" }))).toEqual({ ok: false, message: F.numberInvalid });
    expect(applyDraft(current, draft({ waitOver: "3.5" }))).toEqual({ ok: false, message: F.numberInvalid });
    expect(applyDraft(current, draft({ licence: "lapsed", priceMin: "100", priceMax: "٥٠٠" }))).toEqual({
      ok: true, filter: queueFilter({ q: "فيلا", sort: "newest", licence: "lapsed", priceMin: 100, priceMax: 500 }),
    });
  });

  it("what the sheet hands back keeps the search and the order, which live outside it; a search of marks only is the page's to say, not the sheet's", () => {
    const out = applyDraft(queueFilter({ q: "\u0640\u064E", sort: "areaDesc" }), draft({ hasPhotos: false }));
    expect(out).toEqual({ ok: true, filter: queueFilter({ q: "\u0640\u064E", sort: "areaDesc", hasPhotos: false }) });
    for (const line of [
      "final PropertyQueueFilter next = widget.current.narrowedAs(PropertyQueueFilter(",
      "if (problem != null && problem != PropertyQueueFilterProblem.emptyQuery) {",
      "setState(() => _error = kPropertyQueueNumberInvalid);",
      "if (numbers.any((Object? n) => n is _Bad)) {",
    ]) expect(DART_SHEET, line).toContain(line);
  });

  it("«مسح الكل» empties the draft and its refusal; the sheet opens on the filter's own narrowings", () => {
    expect(draftOf(queueFilter({ priceMin: 1500000.5, waitingOverDays: 3, hasPhotos: false, licence: "valid" }))).toEqual(draft({
      priceMin: "1500000.5", waitOver: "3", hasPhotos: false, licence: "valid",
    }));
    expect(draftOf(queueFilter())).toEqual(draft());
    expect(DART_SHEET).toContain("onPressed: () => setState(() => _take(const PropertyQueueFilter())),");
    const sheet = WEB("components/admin/PropertyQueueFilterSheet.tsx");
    expect(sheet).toContain("setDraft(draftOf(DEFAULT_QUEUE_FILTER));\n        setError(null);");
  });

  it("a pick the catalogue does not hold is said and the place is left as it was; one it holds clears the refusal", () => {
    const sheet = WEB("components/admin/PropertyQueueFilterSheet.tsx");
    expect(sheet).toContain("if (ids === null) {\n      setError(COPY.placeUnknown);\n      return;\n    }\n    setError(null);\n    change(ids);");
    expect(DART_SHEET).toContain("_error = kPropertyQueuePlaceUnknown;\n        return;");
    // The refusal is drawn beside the buttons, outside the scrolling fields (the app's walk, phone 2).
    expect(DART_SHEET).toContain("// Outside the scrolling fields, so «تطبيق», which is outside them too, never seems to do");
    expect(sheet).toContain("notice={");
    expect(WEB("components/boards/FilterDrawer.tsx")).toContain("<AnimatePresence initial={false}>{notice}</AnimatePresence>");
  });
});
