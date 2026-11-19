// منصة مقاولون — the shared photo picker (W-2h): Firebase's upload fetched only when a form that hands the picker none
// sends its first photo, and never in a build for the new backend; an uploader's own sentence shown as it is.
import { afterEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { COMPUTED, filesWhere, names, specifiers, staticReach, staticSpecifiers } from "./codeScan";

// Firebase's uploader, stood in: the factory runs only when the module is first loaded, so `loaded` says whether the
// picker fetched it at all.
const firebase = vi.hoisted(() => ({ loaded: false, sent: [] as unknown[] }));
vi.mock("@/lib/uploadImage", () => {
  firebase.loaded = true;
  return { uploadPublicImage: async (file: unknown) => (firebase.sent.push(file), { url: "https://firebasestorage.googleapis.com/b/p.jpg", path: "p" }) };
});

const SRC = join(__dirname, "..", "..");
const PICKER = join(SRC, "components/ImagePicker.tsx");
const picker = readFileSync(PICKER, "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
/** The picker's on-demand loader (codeScan's walk, W-1g): its import() runs only when a photo is sent. */
const ON_DEMAND: Record<string, string[]> = { "components/ImagePicker.tsx": ["uploadToFirebase"] };

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); firebase.loaded = false; firebase.sent.length = 0; });

describe("the picker brings no Firebase with it", () => {
  it("Firebase's upload is named, and reached only by its loader, declared on demand", () => {
    expect(specifiers(PICKER)).toContain("@/lib/uploadImage");
    expect(staticSpecifiers(PICKER, new Set(ON_DEMAND["components/ImagePicker.tsx"]))).not.toContain("@/lib/uploadImage");
    // CONTROL: undeclared, the loader's import() is followed — the declaration is what leaves it out.
    expect(staticSpecifiers(PICKER)).toContain("@/lib/uploadImage");
    expect(picker).toContain("  upload = uploadToFirebase,\n");
  });

  it("no Firebase package with the picker, in either build; a build for the new backend does not follow the loader at all", () => {
    for (const build of [undefined, "api"] as const) {
      const { packages } = staticReach(SRC, ["components/ImagePicker.tsx"], ON_DEMAND, build);
      expect([...packages.keys()].filter((spec) => isFirebase(spec) || spec === COMPUTED), String(build)).toEqual([]);
    }
    // In a build for the new backend the loader's import() is on Firebase's side of the build's test, so even the
    // declared function adds nothing; in a Firebase build it is what a photo fetches.
    const declared = new Set(ON_DEMAND["components/ImagePicker.tsx"]);
    expect(staticSpecifiers(PICKER, declared, { src: SRC })).not.toContain("@/lib/uploadImage");
    // CONTROL: with nothing declared, the walk reaches Firebase's storage through the loader.
    expect([...staticReach(SRC, ["components/ImagePicker.tsx"]).packages.keys()]).toContain("firebase/storage");
  });

  it("the loader runs when a photo is sent and at no other time: its one reference is the picker's default (round 8's R3)", () => {
    // A declaration excuses the function wherever it is called, so who calls it is pinned: no other file names it, and
    // in the picker its one use is the default parameter, which only `add` calls, once files are picked.
    expect(filesWhere(SRC, (path) => names(path).includes("uploadToFirebase"))).toEqual(["components/ImagePicker.tsx"]);
    const file = ts.createSourceFile(PICKER, picker, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const uses: string[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.isIdentifier(node) && node.text === "uploadToFirebase") {
        const up = node.parent;
        if (!(ts.isFunctionDeclaration(up) && up.name === node)) {
          uses.push(ts.isBindingElement(up) && up.initializer === node ? `${up.name.getText()} = uploadToFirebase` : up.getText().slice(0, 60));
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
    expect(uses).toEqual(["upload = uploadToFirebase"]);
    // And the default is called by `add` alone, on the files picked, one after another (the app's 931ad3dd).
    expect(picker.match(/\bupload\(/g)).toHaveLength(1);
    expect(picker).toContain("        return (await upload(item.file)).url;\n");
    expect(picker).toContain("    await uploadInTurn(picked, send, settle, sending);\n");
  });
});

describe("Firebase's upload, fetched when it is asked for", () => {
  const file = { name: "a.jpg" } as unknown as File;

  it("in a Firebase build, the photo goes through Firebase's uploader, loaded then and not before", async () => {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "");
    const { uploadToFirebase } = await import("@/components/ImagePicker");
    expect(firebase.loaded).toBe(false);
    await expect(uploadToFirebase(file)).resolves.toEqual({ url: "https://firebasestorage.googleapis.com/b/p.jpg", path: "p" });
    expect(firebase.loaded).toBe(true);
    expect(firebase.sent).toEqual([file]);
  });

  it("in a build for the new backend, refused, and Firebase's uploader never loaded", async () => {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "api");
    const { uploadToFirebase } = await import("@/components/ImagePicker");
    await expect(uploadToFirebase(file)).rejects.toThrow("a build for the new backend has no Firebase upload");
    expect(firebase.loaded).toBe(false);
    expect(firebase.sent).toEqual([]);
  });
});

describe("the photos drawn and removed by position (the W-2j review's F1)", () => {
  it("one address twice is two photos: each keyed and removed by its place in the list, never by its address", () => {
    expect(picker).toContain("<li key={`${i}:${url}`} className=\"relative\">");
    expect(picker).toContain("onClick={() => onChange(value.filter((_, j) => j !== i))}");
    expect(picker).not.toContain("value.filter((u) => u !== url)");
    expect(picker).not.toContain("key={url}");
  });
});

describe("a failed upload's line", () => {
  it("the uploader's own sentence when it worded one, by its name as well as its class; anything else the picker's line", async () => {
    const { UploadRefused, UPLOAD_FAILED, uploadFailureLine } = await import("@/lib/uploadRefused");
    expect(UPLOAD_FAILED).toBe("تعذر رفع الصورة، برجاء المحاولة مرة أخرى");
    expect(uploadFailureLine(new UploadRefused("نوع الملف غير مدعوم، اختر صورة"))).toBe("نوع الملف غير مدعوم، اختر صورة");
    // A second copy of the module makes a second class: its refusal is still read, by name.
    expect(uploadFailureLine(Object.assign(new Error("حجم الملف أكبر من المسموح"), { name: "UploadRefused" }))).toBe("حجم الملف أكبر من المسموح");
    expect(uploadFailureLine(new Error("storage/unauthorized"))).toBe(UPLOAD_FAILED);
    expect(uploadFailureLine(new UploadRefused(""))).toBe(UPLOAD_FAILED);
    expect(uploadFailureLine("storage/unauthorized")).toBe(UPLOAD_FAILED);
    expect(uploadFailureLine(undefined)).toBe(UPLOAD_FAILED);
  });

  it("is what the picker shows when its upload fails", () => {
    expect(picker).toMatch(/\} catch \(e\) \{\s+setError\(uploadFailureLine\(e\)\);/);
    expect(picker).not.toContain('setError("تعذر رفع الصورة');
  });
});
