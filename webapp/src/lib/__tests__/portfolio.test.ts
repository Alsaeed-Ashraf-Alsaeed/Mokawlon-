// PORTFOLIO-site (B4/B5; owner, 3 Nov: the portfolio is on the API, and the site owes it). What the site sends for a
// contractor's own past work, held to the routes and to the app's add sheet and list, never to a copy of either.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { SIGN_IN_CONFLICTS, SIGN_IN_MESSAGES, apiMessage } from "@/lib/api/messages";

const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");

// The API, stood in: each request recorded as the browser sends it, each answered from the queue.
const api = vi.hoisted(() => ({ sent: [] as Array<{ method: string; url: string; body: unknown }>, answers: [] as Array<{ status: number; body?: unknown }> }));
beforeEach(() => {
  api.sent.length = 0; api.answers.length = 0;
  vi.stubGlobal("fetch", async (url: string, init: { method: string; body?: string }) => {
    api.sent.push({ method: init.method, url, body: init.body === undefined ? undefined : JSON.parse(init.body) });
    const a = api.answers.shift() ?? { status: 500, body: { error: { code: "internal" } } };
    return new Response(a.status === 204 ? null : JSON.stringify(a.body ?? {}), { status: a.status });
  });
});
afterEach(() => { vi.unstubAllGlobals(); });
const refusal = (status: number, code: string, reason?: string) => ({ status, body: { error: { code, ...(reason ? { reason } : {}) } } });
const ID = "6f1c2b0e-4a7d-4b8e-9c3f-1d2e3f4a5b6c";

describe("B4: one project from its uploaded pictures (addProject; PORTFOLIO-GALLERY, 0365)", () => {
  it("sends every upload id in the order picked, never an address, with the name and the details, and nothing of the contractor", async () => {
    const { addProject } = await import("@/lib/api/portfolio");
    api.answers.push({ status: 200, body: { added: 1 } });
    const done = await addProject({ uploadIds: [ID, "0198a1b2-4a7d-4b8e-9c3f-1d2e3f4a5b6d"], title: "فيلا", note: "تشطيب كامل" });
    expect(done.ok).toBe(true);
    expect(api.sent).toHaveLength(1);
    expect(api.sent[0].method).toBe("POST");
    expect(api.sent[0].url).toMatch(/\/api\/v1\/me\/portfolio$/);
    // ONE call for the project, the cover first: B4 makes one project of them (0365), where each id made its own.
    expect(api.sent[0].body).toEqual({ uploadIds: [ID, "0198a1b2-4a7d-4b8e-9c3f-1d2e3f4a5b6d"], title: "فيلا", note: "تشطيب كامل" });
  });

  it("a refusal reads as the app's sentence for it: the cap, a picture already there, one never finished, a customer", async () => {
    const { addProject } = await import("@/lib/api/portfolio");
    const cases: Array<[ReturnType<typeof refusal>, string]> = [
      [refusal(422, "too_many_projects"), "بلغت الحد الأقصى لعدد المشاريع في أعمالك السابقة"],
      [refusal(409, "conflict", "already_used"), "هذه الصورة مضافة مسبقاً إلى أعمالك"],
      [refusal(409, "conflict", "unknown_photo"), "إحدى الصور لم تكتمل، أعد رفعها"],
      [refusal(409, "conflict", "not_a_contractor"), "هذه الخدمة للمقاولين فقط"],
    ];
    for (const [answer, sentence] of cases) {
      api.answers.push(answer);
      const done = await addProject({ uploadIds: [ID], title: "t", note: "n" });
      expect(done.ok).toBe(false);
      if (!done.ok) expect(apiMessage(done.error)).toBe(sentence);
    }
  });
});

describe("B5: a project taken off (removeProject)", () => {
  it("deletes by the row's id, and a project already gone (404) is what was asked for", async () => {
    const { removeProject } = await import("@/lib/api/portfolio");
    api.answers.push({ status: 204 }, refusal(404, "not_found"), refusal(500, "internal"));
    expect((await removeProject(ID)).ok).toBe(true);
    expect((await removeProject(ID)).ok).toBe(true);
    // CONTROL: any other refusal is one.
    expect((await removeProject(ID)).ok).toBe(false);
    expect(api.sent.map((s) => [s.method, s.url.replace(/^.*\/api\/v1/, "")])).toEqual([
      ["DELETE", `/me/portfolio/${ID}`], ["DELETE", `/me/portfolio/${ID}`], ["DELETE", `/me/portfolio/${ID}`],
    ]);
  });
});

describe("every refusal B4 answers has its sentence, read from the routes rather than from the table", () => {
  it("each fail() in B4's route is a code with a sentence, or a conflict whose reason has one", () => {
    const routes = repo("backend/api/src/me-routes.ts");
    const start = routes.indexOf("app.post('/api/v1/me/portfolio'");
    // B4 ends where B6 begins (GALLERY-EDIT, 0368).
    const end = routes.indexOf("app.put('/api/v1/me/portfolio/:id/photos'");
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const found = [...routes.slice(start, end).matchAll(/fail\(reply, \d+, '([a-z_]+)'(?:, \{ reason: '([a-z_]+)')?/g)]
      .map((m) => ({ code: m[1], reason: m[2] }));
    // CONTROL: the scan read B4's seven: the two caps, the repeat (0367) and the four conflicts.
    expect(found).toHaveLength(7);
    for (const { code, reason } of found) {
      if (code === "conflict") expect(reason !== undefined && Object.hasOwn(SIGN_IN_CONFLICTS, reason), String(reason)).toBe(true);
      else expect(Object.hasOwn(SIGN_IN_MESSAGES, code), code).toBe(true);
    }
  });
});

describe("the page's words and caps are the app's (profile_sheets.dart, profile_sub_pages.dart, site_photos.dart)", () => {
  const sheets = repo("mobile-app/lib/ui/widgets/profile/profile_sheets.dart");
  const page = repo("mobile-app/lib/ui/widgets/profile/profile_sub_pages.dart");
  // The app's add sheet draws this photo row since its gallery, and an upload's failure is its sentence.
  const photoRow = repo("mobile-app/lib/ui/widgets/request/site_photos.dart");

  it("each sentence is in the app's source, word for word", async () => {
    const { PORTFOLIO_COPY } = await import("@/components/me/PortfolioEditor");
    for (const [key, sentence] of Object.entries(PORTFOLIO_COPY)) {
      if (typeof sentence !== "string") continue;
      expect([sheets, page, photoRow].some((src) => src.includes(`'${sentence}'`)), key).toBe(true);
    }
    expect(photoRow).toContain(`'${PORTFOLIO_COPY.imageFailure}'`);
    // The confirm's sentence, with the title where the app interpolates it.
    expect(page).toContain(`'${PORTFOLIO_COPY.confirm("${project.title}")}'`);
    // The send's label, as the Dart spells it — «تاكيد», not «تأكيد» — on the sheet's button.
    expect(PORTFOLIO_COPY.send).toBe("تاكيد");
    expect(sheets).toContain(`text: uploading > 0 ? 'جارٍ رفع الصور…' : '${PORTFOLIO_COPY.send}',`);
    // The sheet's title, as written (no «إضافة»), over the add form.
    expect(sheets).toContain(`title: '${PORTFOLIO_COPY.heading}',`);
    expect(repo("webapp/src/components/me/PortfolioEditor.tsx")).toContain('<h2 className="font-bold">{PORTFOLIO_COPY.heading}</h2>');
  });

  it("the name and the details are capped where the app caps them", async () => {
    const { PROJECT_NOTE_MAX, PROJECT_TITLE_MAX } = await import("@/components/me/PortfolioEditor");
    expect(PROJECT_TITLE_MAX).toBe(Number(/static const int goodName = (\d+);/.exec(sheets)?.[1]));
    expect(PROJECT_NOTE_MAX).toBe(Number(/static const int projectComment = (\d+);/.exec(sheets)?.[1]));
    // And within what B4 takes (its schema: title str(200), note str(2000)).
    const routes = repo("backend/api/src/me-routes.ts");
    const b4 = routes.slice(routes.indexOf("app.post('/api/v1/me/portfolio'"));
    expect(PROJECT_TITLE_MAX).toBeLessThanOrEqual(Number(/title: str\((\d+)\)/.exec(b4)?.[1]));
    expect(PROJECT_NOTE_MAX).toBeLessThanOrEqual(Number(/note: str\((\d+)\)/.exec(b4)?.[1]));
  });
});

describe("every picture picker that uploads on pick clears itself, so the same file picked again is sent again", () => {
  // rev11's FEATURE REVIEW 22, F-2: the browser fires no `change` when the selection is the same file, so a picker
  // whose upload failed sent nothing on the second pick. Read from the whole tree, not a list of the known pickers.
  // The one exception holds its file until the form is sent and shows its name: VerificationForm (Firebase build).
  const HOLDS_UNTIL_SENT = new Set(["components/me/VerificationForm.tsx"]);
  const src = join(__dirname, "..", "..");
  const files = (readdirSync(src, { recursive: true }) as string[])
    .filter((f) => /\.tsx$/.test(f) && !f.includes("__tests__"))
    .map((f) => f.split("\\").join("/"));
  const pickers = files.filter((f) => readFileSync(join(src, f), "utf8").includes('type="file"'));

  it("finds the pickers (control: the eight there are)", () => {
    expect(pickers.length).toBeGreaterThanOrEqual(8);
    expect(pickers).toContain("components/me/PortfolioEditor.tsx");
    expect(pickers).toContain("components/me/ProfileEditor.tsx");
  });

  it("each one's input clears its value after a change, but the one that holds its file", () => {
    for (const f of pickers) {
      const text = readFileSync(join(src, f), "utf8");
      for (const at of [...text.matchAll(/type="file"/g)].map((m) => m.index ?? 0)) {
        const input = text.slice(text.lastIndexOf("<input", at), text.indexOf("/>", at));
        expect(input.includes('e.target.value = ""'), f).toBe(!HOLDS_UNTIL_SENT.has(f));
      }
    }
  });
});

describe("B6: a published project's pictures edited in place (setProjectPhotos; GALLERY-EDIT, 0368)", () => {
  const OTHER = "0198a1b2-4a7d-4b8e-9c3f-1d2e3f4a5b6d";
  it("sends ONE ordered list to the project's photos, an uploaded picture by its upload and the migration's by its address", async () => {
    const { photoToSend, setProjectPhotos } = await import("@/lib/api/portfolio");
    const read = [{ uploadId: OTHER, url: "https://files.mokawlon.com/public/images/b.webp" },
      { uploadId: null, url: "https://firebasestorage.googleapis.com/old.jpg" }];
    api.answers.push({ status: 200, body: { photos: 2 } });
    expect((await setProjectPhotos(ID, read.map(photoToSend))).ok).toBe(true);
    expect(api.sent).toHaveLength(1);
    expect(api.sent[0].method).toBe("PUT");
    expect(api.sent[0].url).toMatch(new RegExp(`/api/v1/me/portfolio/${ID}/photos$`));
    // Never the read entry itself ({uploadId, url}), which the route refuses as ambiguous (photo-schema.ts).
    expect(api.sent[0].body).toEqual({ photos: [{ uploadId: OTHER }, { keep: "https://firebasestorage.googleapis.com/old.jpg" }] });
  });

  it("the cover and the order move as the buttons say, inside the list", async () => {
    const { asCover, moved } = await import("@/components/me/ProjectPhotosEditor");
    expect(asCover(["a", "b", "c"], 2)).toEqual(["c", "a", "b"]);
    expect(asCover(["a", "b", "c"], 0)).toEqual(["a", "b", "c"]);
    expect(moved(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(moved(["a", "b", "c"], 2, 1)).toEqual(["a", "b", "c"]);
  });

  it("each fail() in B6's route is a code with a sentence, or a conflict whose reason has one", () => {
    const routes = repo("backend/api/src/me-routes.ts");
    const start = routes.indexOf("app.put('/api/v1/me/portfolio/:id/photos'");
    const end = routes.indexOf("app.delete('/api/v1/me/portfolio/:id'");
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const found = [...routes.slice(start, end).matchAll(/fail\(reply, \d+, '([a-z_]+)'(?:, \{ reason: '([a-z_]+)')?/g)]
      .map((m) => ({ code: m[1], reason: m[2] }));
    // CONTROL: not found, the cap, the repeat, and the four conflicts.
    expect(found).toHaveLength(7);
    for (const { code, reason } of found) {
      if (code === "conflict") expect(reason !== undefined && Object.hasOwn(SIGN_IN_CONFLICTS, reason), String(reason)).toBe(true);
      else expect(Object.hasOwn(SIGN_IN_MESSAGES, code), code).toBe(true);
    }
  });

  it("and each one is said in words, the two keep refusals included, never the generic sentence", async () => {
    const { GENERIC_MESSAGE } = await import("@/lib/api/messages");
    const routes = repo("backend/api/src/me-routes.ts");
    const b6 = routes.slice(routes.indexOf("app.put('/api/v1/me/portfolio/:id/photos'"), routes.indexOf("app.delete('/api/v1/me/portfolio/:id'"));
    const found = [...b6.matchAll(/fail\(reply, (\d+), '([a-z_]+)'(?:, \{ reason: '([a-z_]+)')?/g)];
    expect(found).toHaveLength(7);
    for (const m of found) {
      const said = apiMessage({ status: Number(m[1]), code: m[2], ...(m[3] ? { reason: m[3] } : {}) } as never);
      expect(said, m[3] ?? m[2]).not.toBe(GENERIC_MESSAGE);
    }
  });
});
