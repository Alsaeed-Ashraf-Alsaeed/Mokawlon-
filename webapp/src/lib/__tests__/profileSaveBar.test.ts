// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// «ملفي»'s save kept in reach on a phone (A-NEXT 27, the lead's yes, 19 Nov 2026): while a change is unsaved the bar holding the
// refusal's line, «تم الحفظ» and the save sticks to the foot of a phone's screen, and goes back into the page once the change is
// saved and its «تم الحفظ» read. The save and its words are the editor's, unchanged. Expectations are written out, not derived.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  fieldsChanged, formUnsaved, ProfileSaveBar, SAVE_BAR_STICKS, saveBarFace, savedShown, saveLifted, type SavedFields,
} from "@/components/me/ProfileSaveBar";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {} }) }));

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");

// Every field a save sends as it stands: typed as the engine's draft without the account, the photo's change and the role, so a
// field the save gains fails to compile here until it is listed, and the loop below then asks that it is compared.
const SAVED: SavedFields = {
  name: "مؤسسة تجربة", location: "الرياض", aboutMe: "مقاولات عامة.", hourlyRate: "150", isAvailable: true,
  services: ["سباك", "كهربائي", "مبلط"], imageUrl: "https://img.invalid/p1.webp",
};
const OTHER: SavedFields = {
  name: "مؤسسة أخرى", location: "جدة", aboutMe: "ترميم.", hourlyRate: "200", isAvailable: false,
  services: ["دهان"], imageUrl: "",
};

describe("what counts as unsaved", () => {
  it("nothing, for the same values in fresh objects (the trades a new array of the same names)", () => {
    expect(fieldsChanged({ ...SAVED, services: [...SAVED.services] }, SAVED)).toBe(false);
  });

  it("each field changed on its own", () => {
    const keys = Object.keys(SAVED) as (keyof SavedFields)[];
    expect(keys).toEqual(["name", "location", "aboutMe", "hourlyRate", "isAvailable", "services", "imageUrl"]);
    for (const key of keys) expect(fieldsChanged({ ...SAVED, [key]: OTHER[key] }, SAVED), key).toBe(true);
  });

  it("the trades: one added, one dropped, and the same ones in another order, which the save sends as chosen", () => {
    expect(fieldsChanged({ ...SAVED, services: [...SAVED.services, "دهان"] }, SAVED)).toBe(true);
    expect(fieldsChanged({ ...SAVED, services: SAVED.services.slice(1) }, SAVED)).toBe(true);
    expect(fieldsChanged({ ...SAVED, services: ["كهربائي", "سباك", "مبلط"] }, SAVED)).toBe(true);
    expect(fieldsChanged({ ...SAVED, services: [] }, { ...SAVED, services: [] })).toBe(false);
  });

  it("a photo picked or removed and not yet sent is unsaved even where the fields are not", () => {
    expect(formUnsaved(SAVED, SAVED, "kept")).toBe(false);
    expect(formUnsaved(SAVED, SAVED, "uploaded")).toBe(true);
    expect(formUnsaved(SAVED, SAVED, "removed")).toBe(true);
    expect(formUnsaved({ ...SAVED, name: "غيره" }, SAVED, "kept")).toBe(true);
  });
});

describe("when the bar rises, and what face it shows", () => {
  it("rises while a change is unsaved, while a save is out, and for the moment after one lands; rests otherwise", () => {
    expect(saveLifted({ unsaved: false, busy: false, holding: false })).toBe(false);
    expect(saveLifted({ unsaved: true, busy: false, holding: false })).toBe(true);
    expect(saveLifted({ unsaved: false, busy: true, holding: false })).toBe(true);
    expect(saveLifted({ unsaved: false, busy: false, holding: true })).toBe(true);
  });

  it("stuck in glass only on a phone, only while lifted and its place is below the screen; sliding off while it leaves", () => {
    const face = (lifted: boolean, below: boolean, wide: boolean, leaving: boolean) => saveBarFace({ lifted, below, wide, leaving });
    expect(face(true, true, false, false)).toBe("up");
    expect(face(true, false, false, false)).toBe("rest"); // its place is on the screen: it lies there
    expect(face(false, true, false, false)).toBe("rest"); // nothing to save: in its place under the form
    expect(face(false, true, false, true)).toBe("away");
    // A wider screen: never stuck, never sliding.
    expect(face(true, true, true, false)).toBe("rest");
    expect(face(false, true, true, true)).toBe("rest");
  });

  it("sticks on a phone only, clear of the foot of the screen and of the phone's own bar", () => {
    expect(SAVE_BAR_STICKS).toBe("max-sm:sticky max-sm:bottom-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.75rem))]");
  });

  it("is drawn sticky only when lifted; at rest it is a plain block in the form, its marker under it taking back the form's gap", () => {
    const draw = (lifted: boolean) => renderToStaticMarkup(createElement(ProfileSaveBar, { lifted, children: createElement("button", { type: "submit" }, "حفظ") }));
    const rest = draw(false);
    const up = draw(true);
    expect(rest).not.toContain("max-sm:sticky");
    expect(up).toContain(`class="relative z-30 ${SAVE_BAR_STICKS} "`);
    for (const html of [rest, up]) {
      expect(html).toContain('data-save-bar="rest"'); // the server draws it in its place: whether it is below is the browser's
      expect(html).toMatch(/<\/div><span aria-hidden="true" class="-mt-5 block h-px"><\/span>$/);
      // The glass: a phone's only, hidden at rest.
      expect(html).toMatch(/class="glass pointer-events-none [^"]* sm:hidden scale-\[0\.985\] opacity-0"/);
    }
  });

  it("moves transform and opacity only, and under reduced motion only fades, for FAST (motion.ts's rule for every spring)", () => {
    const bar = read("components/me/ProfileSaveBar.tsx");
    expect(bar).toContain("const reduce = useReducedMotion();");
    expect(bar).toContain("? animate(el, reduce ? { opacity: 0 } : { y: travel, opacity: 0 }, { duration: seconds(reduce ? FAST : MEDIUM), ease: [...EASE.exit] })");
    expect(bar).toContain(": animate(el, reduce ? { opacity: [0, 1] } : { y: [travel, 0], opacity: [0, 1] }, reduce ? { duration: seconds(FAST) } : SPRING.sheet);");
  });
});

describe("«تم الحفظ» says what is true (A15: in a real browser at 390 the bar rose for a new change still saying it)", () => {
  it("said after a save landed while the form shows what it saved; not before any save; not once a change is made after it", () => {
    expect(savedShown({ saved: true, unsaved: false })).toBe(true);
    expect(savedShown({ saved: false, unsaved: false })).toBe(false);
    expect(savedShown({ saved: true, unsaved: true })).toBe(false);
    expect(savedShown({ saved: false, unsaved: true })).toBe(false);
  });
});

describe("the editor", () => {
  const editor = read("components/me/ProfileEditor.tsx");
  const save = editor.slice(editor.indexOf("async function save()"), editor.indexOf("\n  }\n", editor.indexOf("async function save()")));

  it("compares every field its save sends, as they stand, with what was last saved; and the photo's change", () => {
    const sent = /engine\.save\(\{([^}]*)\}\);/.exec(save)?.[1] ?? "";
    const keys = [...sent.matchAll(/^\s+(\w+)[,:]/gm)].map((m) => m[1]);
    expect(keys).toEqual(["phone", "name", "location", "aboutMe", "hourlyRate", "isAvailable", "services", "imageUrl", "photo", "contractor"]);
    expect(editor).toContain("const draft: SavedFields = { name, location, aboutMe, hourlyRate, isAvailable, services, imageUrl };");
    expect(editor).toContain("const unsaved = formUnsaved(draft, savedDraft, photo.kind);");
    expect(editor).toContain("<ProfileSaveBar lifted={saveLifted({ unsaved, busy, holding })}>");
  });

  it("what a save that lands sent is what it compares with from then on, and the bar holds for MorphButton's ✓; a refusal changes neither", () => {
    const ok = save.slice(save.indexOf("if (result.ok) {"), save.indexOf("} else {", save.indexOf("if (result.ok) {")));
    expect(ok).toMatch(/router\.refresh\(\);\n(\s+\/\/[^\n]*\n)+\s+setSavedDraft\(draft\);\n\s+setHolding\(true\);\n/);
    expect(save.match(/setSavedDraft\(/g)).toHaveLength(1);
    expect(save.match(/setHolding\(/g)).toHaveLength(1);
    expect(editor).toContain("const timer = setTimeout(() => setHolding(false), MORPH_HOLD);");
  });

  it("first drawn at rest, with the refusal's line, «تم الحفظ» and the save in the bar, the save's words and rule as they were", async () => {
    const { ProfileEditor } = await import("@/components/me/ProfileEditor");
    const html = renderToStaticMarkup(createElement(ProfileEditor, {
      initial: { phone: "+9665XXXXXXXX", name: "حساب تجربة", location: "", wasCustomer: false, services: [] },
    }));
    const bar = html.slice(html.indexOf("data-save-bar="));
    expect(bar.startsWith('data-save-bar="rest"')).toBe(true);
    expect(html).not.toContain("max-sm:sticky");
    expect(bar).toMatch(/^[^]*<button type="submit" class="btn btn-primary disabled:opacity-60">[^]*حفظ التغييرات[^]*<\/button><\/div><\/div><span aria-hidden="true" class="-mt-5 block h-px"><\/span><\/form>$/);
    // Each word once, in the editor's own source: the save, its busy words and «تم الحفظ» (each pinned as the app's elsewhere).
    for (const word of ["حفظ التغييرات", 'busyText="جارٍ الحفظ…"', '{savedShown({ saved, unsaved }) && <p className="rise-in text-sm text-accent">تم الحفظ</p>}']) {
      expect(editor.split(word), word).toHaveLength(2);
    }
    const inBar = editor.slice(editor.indexOf("<ProfileSaveBar"), editor.indexOf("</ProfileSaveBar>"));
    expect(inBar).toContain('<p role="alert" className="rise-in text-sm text-red-600">');
    expect(inBar).toContain("disabled={busy || photoBusy}");
  });
});
