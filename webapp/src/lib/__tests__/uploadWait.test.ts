// منصة مقاولون — a form waits for its photos (the app's 931ad3dd, 10875792): the picker uploads in turn and tells the
// form how many are on their way, the photo always before the count; the form's send reads «جارٍ رفع الصور…» and a tap
// meanwhile sends nothing and says the form's own line, which goes when the last photo lands.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { uploadCounter, uploadInTurn, withLanded } from "@/lib/photoBatch";
import {
  NOTHING_UPLOADING,
  PHOTOS_UPLOADING,
  UPLOAD_WAIT,
  sendLabel,
  sendTapped,
  uploadsCounted,
} from "@/lib/uploadWait";

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (path: string) => readFileSync(join(ROOT, "mobile-app/lib", path), "utf8");
const SRC = join(__dirname, "..", "..");
const site = (path: string) => readFileSync(join(SRC, path), "utf8");

/** A promise answered from outside, so a test decides when each upload lands. */
function later<T>() {
  let answer!: (v: T) => void;
  let refuse!: (e: unknown) => void;
  const promise = new Promise<T>((yes, no) => ((answer = yes), (refuse = no)));
  return { promise, answer, refuse };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("the picker's uploads, in turn (site_photos.dart)", () => {
  it("each photo lands before the count comes down, and the form never hears «0» before the last is in", async () => {
    const heard: string[] = [];
    const counter = uploadCounter((n) => heard.push(`count ${n}`));
    const a = later<string | null>();
    const b = later<string | null>();
    const sends: string[] = [];
    const run = uploadInTurn(
      ["a", "b"],
      (item) => (sends.push(item), item === "a" ? a.promise : b.promise),
      (item, url) => heard.push(`${item} ${url}`),
      counter,
    );
    await tick();
    // One after another: the second is not sent before the first has landed.
    expect(sends).toEqual(["a"]);
    expect(heard).toEqual(["count 2"]);
    a.answer("https://x/a.jpg");
    await tick();
    expect(sends).toEqual(["a", "b"]);
    b.answer("https://x/b.jpg");
    await run;
    expect(heard).toEqual(["count 2", "a https://x/a.jpg", "count 1", "b https://x/b.jpg", "count 0"]);
    expect(counter.left).toBe(0);
  });

  it("a failed photo still brings the count down, and lands nothing", async () => {
    const heard: string[] = [];
    const counter = uploadCounter((n) => heard.push(`count ${n}`));
    await uploadInTurn(
      ["a", "b", "c"],
      async (item) => {
        if (item === "a") return null; // refused: the picker's own send says why
        if (item === "b") throw new Error("network");
        return "https://x/c.jpg";
      },
      (item, url) => heard.push(`${item} ${url}`),
      counter,
    );
    expect(heard).toEqual(["count 3", "a null", "count 2", "b null", "count 1", "c https://x/c.jpg", "count 0"]);
  });

  it("a picker that leaves mid-upload says «0» once, and nothing lands or counts after", async () => {
    const heard: string[] = [];
    const counter = uploadCounter((n) => heard.push(`count ${n}`));
    const a = later<string | null>();
    const run = uploadInTurn(["a", "b"], () => a.promise, (item, url) => heard.push(`${item} ${url}`), counter);
    await tick();
    counter.gone();
    counter.gone();
    a.answer("https://x/a.jpg");
    await run;
    expect(heard).toEqual(["count 2", "count 0"]);
    expect(counter.live).toBe(false);
  });

  it("a picker that leaves with nothing on its way says nothing; a count that does not change is not told again", () => {
    const heard: number[] = [];
    const counter = uploadCounter((n) => heard.push(n));
    counter.set(0);
    counter.gone();
    expect(heard).toEqual([]);
    const again = uploadCounter((n) => heard.push(n));
    again.set(2);
    again.set(2);
    expect(heard).toEqual([2]);
  });

  it("a landed photo joins the end of the list as it stands, never past the ceiling", () => {
    expect(withLanded(["a"], "b", 6)).toEqual(["a", "b"]);
    expect(withLanded(["a", "b"], "c", 2)).toEqual(["a", "b"]);
  });
});

describe("the form's wait", () => {
  it("a tap while a photo is on its way is held and says the line; once none is, the line goes by itself", () => {
    let state = uploadsCounted(NOTHING_UPLOADING, 2);
    expect(sendLabel(state, "أنشر طلبك")).toBe(PHOTOS_UPLOADING);
    const first = sendTapped(state, 2);
    expect(first.held).toBe(true);
    expect(first.state.said).toBe(true);
    // A second tap on a line already said answers again.
    const second = sendTapped(first.state, 1);
    expect(second.held).toBe(true);
    expect(second.state.taps).toBe(first.state.taps + 1);
    state = uploadsCounted(second.state, 1);
    expect(state.said).toBe(true);
    state = uploadsCounted(state, 0);
    expect(state.said).toBe(false);
    expect(sendLabel(state, "أنشر طلبك")).toBe("أنشر طلبك");
  });

  it("a tap with nothing on its way goes through, and takes a line still said with it", () => {
    const through = sendTapped({ uploading: 0, said: true, taps: 3 }, 0);
    expect(through.held).toBe(false);
    expect(through.state.said).toBe(false);
    expect(sendTapped(NOTHING_UPLOADING, 0).held).toBe(false);
  });

  it("the label and each form's line are the Dart's, word for word", () => {
    // The Dart breaks the line since a27b4b633 (the refused edit's resubmit label); the words and their order are the same.
    expect(dart("ui/pages/request_form_page.dart")).toMatch(new RegExp(`\\(_photosUploading\\s*\\?\\s*'${PHOTOS_UPLOADING}'\\s*:`));
    expect(dart("ui/pages/request_form_page.dart")).toContain(`static const String text = '${UPLOAD_WAIT.request}';`);
    expect(dart("ui/pages/listing_form_page.dart")).toContain(`static const String text = '${UPLOAD_WAIT.listing}';`);
    expect(dart("ui/pages/sponsored_ad_form_page.dart")).toContain(`static const String text = '${UPLOAD_WAIT.advert}';`);
    expect(dart("ui/pages/property_form_page.dart")).toContain(`static const String text = '${UPLOAD_WAIT.property}';`);
    expect(dart("ui/widgets/profile/profile_sheets.dart")).toContain(`const String kAddProjectWaitText = '${UPLOAD_WAIT.portfolio}';`);
    for (const page of ["listing_form_page", "sponsored_ad_form_page", "property_form_page"]) {
      expect(dart(`ui/pages/${page}.dart`), page).toContain(`? '${PHOTOS_UPLOADING}'`);
    }
    expect(dart("ui/widgets/profile/profile_sheets.dart")).toContain(`text: uploading > 0 ? '${PHOTOS_UPLOADING}' : 'تاكيد',`);
  });

  it("the picker tells its form, through the counter, and keeps no photo from a picker that is gone", () => {
    const picker = site("components/ImagePicker.tsx");
    expect(picker).toContain("      told.current.onUploadingChanged?.(n);\n");
    expect(picker).toContain("      mine.gone();\n");
    // No removal and no new pick while photos are on their way.
    expect(picker).toContain("  const locked = uploading || disabled;\n");
    expect(picker).toContain("                disabled={locked}\n");
  });
});

describe("the project form waits for its photos (request_form_page.dart, 931ad3dd)", () => {
  const form = site("components/me/RequestForm.tsx");

  it("asks the wait first at the send, before any check, as the Dart's _submit does", () => {
    expect(form).toMatch(/if \(busy \|\| isSent\) return;\n(?:\s*\/\/[^\n]*\n)*\s*if \(wait\.holds\(\)\) return;\n(?:\s*\/\/[^\n]*\n)*\s*setTried\(true\);/);
  });

  it("hears its gallery, reads «جارٍ رفع الصور…» meanwhile and says its own line beside the send", () => {
    expect(form).toContain('onUploadingChanged={wait.reporter("sitePhotos")}');
    expect(form).toContain("phase={sendPhase({ sent: isSent, busy, uploading: wait.uploading > 0 })}");
    expect(form).toContain("<UploadWaitLine said={wait.said} taps={wait.taps}>{UPLOAD_WAIT.request}</UploadWaitLine>");
  });
});


describe("the send's phases", () => {
  it("a sent form stays sent; a save in flight outranks a photo; a photo on its way outranks the label", async () => {
    const { sendPhase } = await import("@/components/me/SendButton");
    expect(sendPhase({ sent: true, busy: true, uploading: true })).toBe("done");
    expect(sendPhase({ sent: false, busy: true, uploading: true })).toBe("busy");
    expect(sendPhase({ sent: false, busy: false, uploading: true })).toBe("uploading");
    expect(sendPhase({ sent: false, busy: false, uploading: false })).toBe("idle");
  });

  it("is never held for a photo on its way — the tap is what says to wait; a save out or in takes no second press", async () => {
    const { sendMorphState } = await import("@/components/me/SendButton");
    const { morphAccepts } = await import("@/components/ui/logic");
    expect(sendMorphState("uploading")).toBe("idle");
    expect(morphAccepts(sendMorphState("uploading"))).toBe(true);
    expect(morphAccepts(sendMorphState("idle"))).toBe(true);
    expect(sendMorphState("busy")).toBe("busy");
    expect(morphAccepts(sendMorphState("busy"))).toBe(false);
    expect(sendMorphState("done")).toBe("done");
    expect(morphAccepts(sendMorphState("done"))).toBe(false);
  });

  it("is the site's one morphing button, its busy words shown beside the spinner, never a `disabled` of its own", () => {
    const button = site("components/me/SendButton.tsx");
    expect(button).toContain('import { MorphButton } from "@/components/ui/MorphButton";');
    expect(button).toMatch(/<MorphButton\n\s*type=\{type\}\n\s*state=\{sendMorphState\(phase\)\}\n\s*busyLabel=\{busyLabel\}\n\s*showBusyLabel\n/);
    expect(button).not.toMatch(/\bdisabled=/);
    expect(button).not.toContain("AnimatePresence");
  });
});

describe("the send's two faces (G16, [date]/edit)", () => {
  it("slide as they fade: their transition names `translate`, which their translate-y-* write in Tailwind v4, not `transform`", () => {
    const button = site("components/me/SendButton.tsx");
    const face = /const face =\s*"([^"]*)";/.exec(button)?.[1].split(/\s+/) ?? [];
    const list = face.find((k) => k.startsWith("transition-["));
    expect(list?.slice("transition-[".length, -1).split(",")).toEqual(expect.arrayContaining(["opacity", "translate"]));
    // CONTROL: the faces move by translate-y (the label up and out, the photos' words up and in).
    expect(button).toContain("${off} -translate-y-2");
    expect(button).toContain("${off} translate-y-2");
  });
});

describe("drawn", () => {
  it("the picker draws its photos and its add button; the send draws each phase's words; the line only when said", async () => {
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { ImagePicker } = await import("@/components/ImagePicker");
    const { SendButton } = await import("@/components/me/SendButton");
    const { UploadWaitLine } = await import("@/components/UploadWaitLine");
    const picker = renderToStaticMarkup(
      createElement(ImagePicker, { value: ["https://x/a.jpg"], onChange: () => {}, max: 6, upload: async () => ({ url: "" }) }),
    );
    expect(picker).toContain('src="https://x/a.jpg"');
    expect(picker).toContain("إضافة صورة");
    expect(picker).not.toContain("data-uploading");
    const send = (phase: "idle" | "uploading" | "busy" | "done") =>
      renderToStaticMarkup(createElement(SendButton, { phase, label: "أنشر طلبك", busyLabel: "جارٍ الحفظ…", doneLabel: "تم الإرسال" }));
    const idle = send("idle");
    expect(idle).toContain("أنشر طلبك");
    expect(idle).toContain('data-state="idle"');
    expect(idle).not.toContain("aria-disabled");
    expect(idle).not.toContain(' disabled=""');
    // The photos' words are said only while a photo is on its way; the name at rest is the label.
    expect(idle).toMatch(/<span class="sr-only" aria-live="polite">أنشر طلبك<\/span>/);
    const uploading = send("uploading");
    expect(uploading).toContain(PHOTOS_UPLOADING);
    expect(uploading).toMatch(new RegExp(`<span class="sr-only" aria-live="polite">${PHOTOS_UPLOADING}</span>`));
    expect(uploading).toContain('data-state="idle"');
    expect(uploading).toContain('data-phase="uploading"');
    expect(uploading).not.toContain("aria-disabled");
    expect(uploading).not.toContain(' disabled=""');
    const busy = send("busy");
    // Shown beside the spinner (`showBusyLabel`), not only read out.
    expect(busy).toMatch(/<span aria-hidden="true" class="[^"]*"><span aria-hidden="true" class="[^"]*animate-spin[^"]*"><\/span>جارٍ الحفظ…<\/span>/);
    expect(busy).toContain('data-state="busy"');
    expect(busy).toContain('aria-disabled="true"');
    const done = send("done");
    expect(done).toContain('data-state="done"');
    expect(done).toContain("تم الإرسال");
    expect(done).toContain('aria-disabled="true"');
    expect(renderToStaticMarkup(createElement(UploadWaitLine, { said: false, taps: 0, children: UPLOAD_WAIT.request }))).toBe("");
    expect(renderToStaticMarkup(createElement(UploadWaitLine, { said: true, taps: 1, children: UPLOAD_WAIT.request }))).toContain(UPLOAD_WAIT.request);
  });
});

describe("the goods form waits for its photos (listing_form_page.dart, 10875792)", () => {
  const form = site("components/me/ListingForm.tsx");

  it("asks the wait first at the send, hears its picker, reads «جارٍ رفع الصور…» and says its own line", () => {
    expect(form).toMatch(/if \(busy \|\| sent\) return;\n(?:\s*\/\/[^\n]*\n)*\s*if \(wait\.holds\(\)\) return;\n\s*const problem = validate\(\);/);
    expect(form).toContain('onUploadingChanged={wait.reporter("photos")}');
    // The shared send: «جارٍ رفع الصور…» while a photo is on its way, the spinner beside «جارٍ الإرسال…», then ✓.
    expect(form).toContain("phase={sendPhase({ sent: sent !== null, busy, uploading: wait.uploading > 0 })}");
    expect(form).toContain('busyLabel="جارٍ الإرسال…"');
    // Its label is the Dart's, word for word, for a new advert and an edit.
    const label = form.match(/label=\{existing \? "([^"]+)" : "([^"]+)"\}/);
    expect(label).not.toBeNull();
    expect(dart("ui/pages/listing_form_page.dart")).toContain(`: (_isEditing ? '${label![1]}' : '${label![2]}'))`);
    expect(form).toContain("<UploadWaitLine said={wait.said} taps={wait.taps}>{UPLOAD_WAIT.listing}</UploadWaitLine>");
  });
});

describe("the sponsored-ad form waits for its photos (sponsored_ad_form_page.dart, 10875792)", () => {
  const form = site("components/me/AdForm.tsx");

  it("tells the wait how many are on their way and when none is, holds the send, and says its own line", () => {
    expect(form).toMatch(/setUploading\(true\);\n\s*uploadingNow\(picked\.length\);/);
    expect(form).toMatch(/setUploading\(false\);\n\s*uploadingNow\(0\);/);
    expect(form).toMatch(/if \(busy \|\| sent\) return;\n(?:\s*\/\/[^\n]*\n)*\s*if \(wait\.holds\(\)\) return;\n\s*void publish\(\);/);
    // Never held for a photo: the tap is what says to wait (the shared send, «جارٍ رفع الصور…» meanwhile).
    expect(form).toContain("phase={sendPhase({ sent: sent !== null, busy, uploading: wait.uploading > 0 })}");
    expect(form).toContain('busyLabel="جارٍ الإرسال…"');
    // Its label is the Dart's, word for word, for a new ad and an edit (the site said «نشر الإعلان»).
    const label = form.match(/label=\{existing \? "([^"]+)" : "([^"]+)"\}/);
    expect(label).not.toBeNull();
    expect(dart("ui/pages/sponsored_ad_form_page.dart")).toContain(`: (_isEditing ? '${label![1]}' : '${label![2]}'),`);
    expect(form).toContain("<UploadWaitLine said={wait.said} taps={wait.taps}>{UPLOAD_WAIT.advert}</UploadWaitLine>");
  });
});

describe("«إضافة مشروع سابق» waits for its pictures (profile_sheets.dart, 10875792)", () => {
  const form = site("components/me/PortfolioEditor.tsx");

  it("asks the wait before anything, so a picture on its way is never answered with «attach a picture»", () => {
    expect(form).toMatch(/async function add\(\) \{\n(?:\s*\/\/[^\n]*\n)*\s*if \(wait\.holds\(\)\) return;\n\s*setNotice\(null\);\n\s*if \(!title\.trim\(\) \|\| !note\.trim\(\) \|\| photos\.length === 0\) \{/);
    expect(form).toMatch(/setPhotoBusy\(true\);\n\s*uploadingNow\(take\.length\);/);
    expect(form).toMatch(/setPhotoBusy\(false\);\n\s*uploadingNow\(0\);/);
    // The shared send, never held for a picture on its way (the press says to wait); ✓ «تم إضافة المشروع» once added.
    expect(form).toMatch(/type="button"\n\s*onClick=\{add\}\n\s*phase=\{sendPhase\(\{ sent: added, busy, uploading: wait\.uploading > 0 \}\)\}\n\s*label=\{PORTFOLIO_COPY\.send\}\n\s*busyLabel="جارٍ الإضافة…"\n\s*doneLabel=\{PORTFOLIO_COPY\.added\}\n/);
    expect(form).toMatch(/setPhotos\(\[\]\);\n\s*setAdded\(true\);/);
    expect(form).toContain("const settle = setTimeout(() => setAdded(false), MORPH_HOLD);");
    expect(form).toContain("<UploadWaitLine said={wait.said} taps={wait.taps}>{UPLOAD_WAIT.portfolio}</UploadWaitLine>");
  });
});

describe("the property form waits for its photos (property_form_page.dart, 10875792)", () => {
  const form = site("components/properties/PropertyForm.tsx");

  it("asks the wait first at the send, before the cap (as _submit), hears its picker, reads «جارٍ رفع الصور…» and says its own line", () => {
    expect(form).toMatch(/if \(busy\) return;\n(?:\s*\/\/[^\n]*\n)*\s*if \(wait\.holds\(\)\) return;\n(?:\s*\/\/[^\n]*\n)*\s*if \(api && !existing && pendingCount >= MAX_PENDING_PROPERTIES\)/);
    expect(form).toContain('onUploadingChanged={wait.reporter("photos")}');
    expect(form).toMatch(/: wait\.label\(existing\s+\? "إعادة الإرسال للمراجعة"\s+: "إرسال للمراجعة"\)\}/);
    expect(form).toContain("<UploadWaitLine said={wait.said} taps={wait.taps}>{UPLOAD_WAIT.property}</UploadWaitLine>");
  });
});
