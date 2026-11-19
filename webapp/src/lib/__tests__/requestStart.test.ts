// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «اطلب هذا» on the site (the app's 3947bb6e): the doors' words and what they hand over, the copy's four checks, and the
// form that draws the reference gallery only while it holds a photo and copies at a create alone.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ACCOUNT_UNREAD, BOOK_EMPTY, CUSTOMERS_ONLY, INSPIRATION_LABEL, REQUEST_FROM_BOOK, REQUEST_LIKE_THIS, SIGN_IN_TO_POST,
  bookAttachLine, bookTrades, formFromBook, formFromIdea, ideaIdOf, inspirationHint, startFromBook, startFromIdea,
  startRequest,
} from "@/lib/models/requestStart";
import { PHOTO_COPY_MAX_BYTES, PHOTO_NOT_COPIED, copyUnsent, fetchPhotoForCopy, type HeldPhoto } from "@/lib/photoCopy";

const ROOT = join(__dirname, "..", "..", "..", "..");
const app = (p: string) => readFileSync(join(ROOT, "mobile-app", p), "utf8");
const site = (p: string) => readFileSync(join(ROOT, "webapp", "src", p), "utf8");

describe("the doors' words are the app's", () => {
  it("each sentence, word for word, from the Dart that says it", () => {
    const idea = app("lib/ui/pages/idea_photo_page.dart");
    const book = app("lib/ui/pages/ideabook_page.dart");
    const form = app("lib/ui/pages/request_form_page.dart");
    for (const said of [REQUEST_LIKE_THIS, SIGN_IN_TO_POST, CUSTOMERS_ONLY, ACCOUNT_UNREAD, "أعمال ${_photo.contractorName}"]) expect(idea).toContain(said);
    for (const said of [REQUEST_FROM_BOOK, SIGN_IN_TO_POST, CUSTOMERS_ONLY, ACCOUNT_UNREAD, BOOK_EMPTY]) expect(book).toContain(said);
    expect(book).toContain("'سيُرفق أحدث $photos صور من ${book.count} مع طلبك'");
    expect(book).toContain("'ستُرفق $photos صور مع طلبك ليراها المقاولون'");
    expect(form).toContain(`_label('${INSPIRATION_LABEL}',`);
    expect(form).toContain("? 'من دفتر أفكارك'");
    expect(form).toContain(": 'من ${widget.inspirationSource}'");
    expect(inspirationHint(null)).toBe("من دفتر أفكارك");
    expect(inspirationHint("أعمال سالم")).toBe("من أعمال سالم");
    expect(bookAttachLine(6, 9)).toBe("سيُرفق أحدث 6 صور من 9 مع طلبك");
    expect(bookAttachLine(4, 4)).toBe("ستُرفق 4 صور مع طلبك ليراها المقاولون");
  });

  it("an idea hands over its photo, its first three trades and «أعمال <name>»; a nameless one no source", () => {
    expect(app("lib/ui/pages/idea_photo_page.dart")).toContain("initialServices: _photo.trades.take(3).toList(),");
    expect(startFromIdea({ imageUrl: "https://s/a.webp", trades: ["سباك", "كهربائي", "مبلط", "دهان"], contractorName: "سالم" }))
      .toEqual({ details: null, services: ["سباك", "كهربائي", "مبلط"], inspiration: ["https://s/a.webp"], source: "أعمال سالم" });
    expect(startFromIdea({ imageUrl: "https://s/a.webp", trades: [], contractorName: "  " }).source).toBeNull();
  });

  it("a book hands over the saver's notes, its five most represented trades, its six newest photos and its title", () => {
    const item = (imageUrl: string, trades: string[], note = "") => ({ imageUrl, trades, note });
    const items = [
      item("https://s/1", ["مبلط", " دهان "], " أريد هذا اللون "), item("", ["مبلط"]), item("https://s/3", ["نجار", "دهان"]),
      item("https://s/4", ["مبلط", ""], "بلاط كبير"), item("https://s/5", ["سباك"]), item("https://s/6", ["كهربائي"]),
      item("https://s/7", ["حداد"]), item("https://s/8", ["عزل"]),
    ];
    expect(bookTrades(items)).toEqual(["مبلط", "دهان", "نجار", "سباك", "كهربائي", "حداد", "عزل"]);
    expect(startFromBook({ title: "حمامي", items })).toEqual({
      details: "أريد هذا اللون\nبلاط كبير",
      services: ["مبلط", "دهان", "نجار", "سباك", "كهربائي"],
      inspiration: ["https://s/1", "https://s/3", "https://s/4", "https://s/5", "https://s/6", "https://s/7"],
      source: "حمامي",
    });
    expect(startFromBook({ title: "", items: [item("https://s/1", [])] }).details).toBeNull();
  });

  it("each door opens the form by an id, and an idea's id is its page's segment decoded once", () => {
    expect(formFromIdea("a b/c")).toBe("/me/requests/new?idea=a%20b%2Fc");
    expect(formFromBook("0b6f")).toBe("/me/requests/new?ideabook=0b6f");
    expect(ideaIdOf("/ideas/abc%2Fd")).toBe("abc/d");
    expect(ideaIdOf("/contractor/x")).toBeNull();
    expect(ideaIdOf("/ideas/%E0%A4%A")).toBeNull();
  });
});

describe("a tap on a door, as the app decides it", () => {
  async function tap(signedIn: boolean, role: { ok: true; role: unknown } | { ok: false }, api = true) {
    const did: string[] = [];
    await startRequest({
      signedIn, api,
      readRole: async () => (did.push("read"), role),
      askSignIn: () => did.push("ask"),
      busy: (on) => did.push(on ? "busy" : "idle"),
      say: (m, tone) => did.push(`${tone}:${m}`),
      open: () => did.push("open"),
    });
    return did;
  }

  it("a guest is asked to sign in and nothing is read; a customer's tap reads the account once and opens the form", async () => {
    expect(await tap(false, { ok: true, role: "customer" })).toEqual(["ask"]);
    expect(await tap(true, { ok: true, role: "customer" })).toEqual(["busy", "read", "open"]);
  });

  it("an account not a customer's, or one that cannot be read, is told so and stays; a Firebase build reads nothing", async () => {
    expect(await tap(true, { ok: true, role: "contractor" })).toEqual(["busy", "read", "idle", `info:${CUSTOMERS_ONLY}`]);
    expect(await tap(true, { ok: true, role: undefined })).toEqual(["busy", "read", "idle", `info:${CUSTOMERS_ONLY}`]);
    expect(await tap(true, { ok: false })).toEqual(["busy", "read", "idle", `error:${ACCOUNT_UNREAD}`]);
    expect(await tap(true, { ok: false }, false)).toEqual(["busy", "open"]);
  });
});

const answer = (body: BodyInit | null, init: ResponseInit & { headers?: Record<string, string> } = {}) =>
  async () => new Response(body, { status: 200, ...init });

describe("a copy fetches as photo_copy.dart does", () => {
  const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);

  it("an http(s) address with a host, nothing else, refused before a byte", async () => {
    let asked = 0;
    const fetcher = (async () => (asked++, new Response(png))) as typeof fetch;
    for (const url of ["ftp://s/a.png", "data:image/png;base64,AA", "javascript:alert(1)", "file:///a.png", "not a url", ""]) {
      await expect(fetchPhotoForCopy(url, { fetcher }), url).rejects.toThrow(PHOTO_NOT_COPIED);
    }
    expect(asked).toBe(0);
    await expect(fetchPhotoForCopy(" https://s/a.png ", { fetcher })).resolves.toBeInstanceOf(File);
    await expect(fetchPhotoForCopy("http://s/a.png", { fetcher })).resolves.toBeInstanceOf(File);
  });

  it("a 200 only, a body that is there, an image's type or none", async () => {
    const type = (t: string) => ({ headers: { "content-type": t } });
    await expect(fetchPhotoForCopy("https://s/a", { fetcher: answer(png, { status: 404 }) as typeof fetch })).rejects.toThrow(PHOTO_NOT_COPIED);
    await expect(fetchPhotoForCopy("https://s/a", { fetcher: answer(png, { status: 203 }) as typeof fetch })).rejects.toThrow(PHOTO_NOT_COPIED);
    await expect(fetchPhotoForCopy("https://s/a", { fetcher: answer(new Uint8Array(0)) as typeof fetch })).rejects.toThrow(PHOTO_NOT_COPIED);
    await expect(fetchPhotoForCopy("https://s/a", { fetcher: answer(png, type("text/html; charset=utf-8")) as typeof fetch })).rejects.toThrow(PHOTO_NOT_COPIED);
    const none = await fetchPhotoForCopy("https://s/a", { fetcher: answer(png, type("")) as typeof fetch });
    expect([none.name, none.type, none.size]).toEqual(["copy.jpg", "image/jpeg", png.byteLength]);
    const p = await fetchPhotoForCopy("https://s/a", { fetcher: answer(png, type("Image/PNG; q=1")) as typeof fetch });
    expect([p.name, p.type]).toEqual(["copy.png", "image/png"]);
    const w = await fetchPhotoForCopy("https://s/a", { fetcher: answer(png, type("image/webp")) as typeof fetch });
    expect([w.name, w.type]).toEqual(["copy.webp", "image/webp"]);
    const g = await fetchPhotoForCopy("https://s/a", { fetcher: answer(png, type("image/gif")) as typeof fetch });
    expect([g.name, g.type]).toEqual(["copy.jpg", "image/jpeg"]);
  });

  it("at most 25 MB: a larger declared length refused unread, a body running past it cut off", async () => {
    expect(PHOTO_COPY_MAX_BYTES).toBe(25 * 1024 * 1024);
    expect(app("lib/data/api/photo_copy.dart")).toContain("const int kPhotoCopyMaxBytes = 25 * 1024 * 1024;");
    await expect(fetchPhotoForCopy("https://s/a", {
      fetcher: answer(png, { headers: { "content-length": String(PHOTO_COPY_MAX_BYTES + 1) } }) as typeof fetch,
    })).rejects.toThrow(PHOTO_NOT_COPIED);
    const chunk = new Uint8Array(1024 * 1024);
    let pulled = 0;
    const endless = new ReadableStream<Uint8Array>({ pull(c) { pulled++; c.enqueue(chunk); } });
    await expect(fetchPhotoForCopy("https://s/a", { fetcher: answer(endless) as typeof fetch })).rejects.toThrow(PHOTO_NOT_COPIED);
    expect(pulled).toBeLessThanOrEqual(28);
    const exact = new Uint8Array(PHOTO_COPY_MAX_BYTES);
    await expect(fetchPhotoForCopy("https://s/a", { fetcher: answer(exact) as typeof fetch })).resolves.toHaveProperty("size", PHOTO_COPY_MAX_BYTES);
  });

  it("a network failure is a refusal, and no cookie of the site's goes with the fetch", async () => {
    await expect(fetchPhotoForCopy("https://s/a", { fetcher: (async () => { throw new TypeError("cors"); }) as typeof fetch }))
      .rejects.toThrow(PHOTO_NOT_COPIED);
    let init: RequestInit | undefined;
    await fetchPhotoForCopy("https://s/a", { fetcher: (async (_u: string, i?: RequestInit) => ((init = i), new Response(png))) as typeof fetch });
    expect(init).toMatchObject({ mode: "cors", credentials: "omit", cache: "no-store" });
  });
});

describe("the form's _copyUnsent", () => {
  const up = (url: string, uploadId: string | null = null): HeldPhoto => ({ url, uploadId });

  it("each photo held by its address alone replaced by its copy, in order; one already uploaded untouched", async () => {
    const asked: string[] = [];
    const done = await copyUnsent(
      { sitePhotos: [up("s1", "u-1"), up("s2")], inspiration: [up("i1"), up("i2", "u-9")] },
      async (url) => (asked.push(url), up(`${url}-copy`, `c-${url}`)),
    );
    expect(asked).toEqual(["s2", "i1"]);
    expect(done.sitePhotos).toEqual([up("s1", "u-1"), up("s2-copy", "c-s2")]);
    expect(done.inspiration).toEqual([up("i1-copy", "c-i1"), up("i2", "u-9")]);
    expect([...done.uncopied]).toEqual([]);
  });

  it("a copy that fails keeps the photo where it was and names its gallery; the others still go", async () => {
    const done = await copyUnsent(
      { sitePhotos: [up("s1")], inspiration: [up("bad"), up("i2")] },
      async (url) => { if (url === "bad") throw new Error(PHOTO_NOT_COPIED); return up(`${url}-copy`, "c"); },
    );
    expect(done.inspiration).toEqual([up("bad"), up("i2-copy", "c")]);
    expect(done.sitePhotos).toEqual([up("s1-copy", "c")]);
    expect([...done.uncopied]).toEqual(["inspiration"]);
  });
});

describe("the form: the gallery, and the copy at a create", () => {
  const form = site("components/me/RequestForm.tsx");

  it("draws the reference gallery only while it holds a photo, under the app's label and hint, with its wait", () => {
    expect(form).toMatch(/\{inspiration\.length > 0 && \(\s+<Framed said=\{said\("inspiration"\)\} frameRef=\{frameRef\("inspiration"\)\}>/);
    expect(form).toContain("{INSPIRATION_LABEL}</span>");
    expect(form).toContain("hint={inspirationHint(start?.source ?? null)}");
    expect(form).toContain('onUploadingChanged={wait.reporter("inspiration")}');
  });

  it("copies at a create alone, after the confirmations, and clears the last failure at each publish", () => {
    const confirm = form.indexOf("OFFERS_BEFORE_EDIT_TITLE}\\n\\n");
    const copy = form.indexOf("const copied = await copyUnsent(");
    expect(confirm).toBeGreaterThan(0);
    expect(copy).toBeGreaterThan(confirm);
    expect(form.slice(copy - 60, copy)).toContain("if (!existing) {");
    expect(form).toContain("async (url) => engine.upload(await fetchPhotoForCopy(url)),");
    expect(form).toMatch(/setUncopied\(new Set\(\)\);\s+const now = inOrder\(problemsWith\(\{ sitePhotos: images\.map\(held\), inspiration: inspiration\.map\(held\), uncopied: new Set\(\) \}\)\);/);
    expect(form).toContain("details, photos: sitePhotos, inspiration: references,");
  });
});
