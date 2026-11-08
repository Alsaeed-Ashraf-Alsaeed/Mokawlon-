// منصة مقاولون — a public photo to the new backend's store (W-2d, `../api/uploads`): U1 with the sizes, a PUT per size
// straight to the store with the headers the signature fixed and no cookies, U2's address; and each refusal by the
// app's code (mobile-app/lib/data/api/uploads_api.dart).
import { afterEach, describe, it, expect, vi } from "vitest";
import { uploadChatPhoto, uploadPhoto, uploadStageEvidence, uploadVerificationDocument } from "../api/uploads";

const STORE = "https://files.mokawlon.com";
const ID = "0f6c2d6e-1b1a-4c55-9a51-3f7d7f5b9c10";
const SIGNED = {
  id: ID,
  upload: { url: `${STORE}/private/incoming/a?X-Amz-Signature=1`, headers: { "Content-Type": "image/webp", "Content-Length": "4", "X-Amz-Meta-Kind": "public_image" } },
  rungs: { medium: { url: `${STORE}/private/incoming/a_m?X-Amz-Signature=2`, headers: {} }, small: { url: `${STORE}/private/incoming/a_s?X-Amz-Signature=3` } },
};
const PUBLIC = `${STORE}/public/images/t2_${ID}.webp`;
type Answer = [number, unknown] | "throws";
type Call = { call: string; body?: unknown; headers?: Record<string, string>; credentials?: string };
function stub(over: Record<string, Answer> = {}): Call[] {
  const routes: Record<string, Answer> = {
    "POST /api/v1/uploads/sign": [200, SIGNED],
    [`PUT ${SIGNED.upload.url}`]: [200, null], [`PUT ${SIGNED.rungs.medium.url}`]: [200, null], [`PUT ${SIGNED.rungs.small.url}`]: [200, null],
    [`POST /api/v1/uploads/${ID}/complete`]: [200, { done: true, url: PUBLIC }],
    ...over,
  };
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const call = `${init?.method ?? "GET"} ${url}`;
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body ? `${(init.body as Blob).size} bytes` : undefined;
    calls.push({ call, body, headers: init?.headers as Record<string, string>, credentials: init?.credentials });
    const answer = routes[call] ?? [500, null];
    if (answer === "throws") throw new TypeError("Failed to fetch");
    return new Response(answer[1] === null ? null : JSON.stringify(answer[1]), { status: answer[0], headers: { "Content-Type": "application/json" } });
  }));
  return calls;
}
const photo = (rungs = true) => ({
  contentType: "image/webp",
  full: new Blob(["FULL"], { type: "image/webp" }),
  ...(rungs ? { rungs: { medium: new Blob(["MED"], { type: "image/webp" }), small: new Blob(["S"], { type: "image/webp" }) } } : {}),
});
afterEach(() => vi.unstubAllGlobals());

describe("uploadPhoto: U1, a PUT per size, U2", () => {
  it("signs the sizes, sends each to the store with its signed headers and no cookies, and answers U2's id and address", async () => {
    const calls = stub();
    expect(await uploadPhoto(photo())).toEqual({ ok: true, status: 200, data: { id: ID, url: PUBLIC } });
    expect(calls.map((c) => c.call)).toEqual([
      "POST /api/v1/uploads/sign", `PUT ${SIGNED.upload.url}`, `PUT ${SIGNED.rungs.medium.url}`, `PUT ${SIGNED.rungs.small.url}`,
      `POST /api/v1/uploads/${ID}/complete`,
    ]);
    expect(calls[0].body).toEqual({ kind: "public_image", contentType: "image/webp", bytes: 4, rungs: { medium: 3, small: 1 } });
    // The signed headers, by lower-case name, the length left to the browser; the type where the signature named none.
    expect(calls[1]).toMatchObject({ body: "4 bytes", credentials: "omit", headers: { "content-type": "image/webp", "x-amz-meta-kind": "public_image" } });
    expect(calls[1].headers).not.toHaveProperty("content-length");
    expect(calls[2]).toMatchObject({ body: "3 bytes", credentials: "omit", headers: { "content-type": "image/webp" } });
    expect(calls[3]).toMatchObject({ body: "1 bytes", credentials: "omit", headers: { "content-type": "image/webp" } });
    expect(calls[4].credentials).toBe("same-origin");
  });

  it("a photo without its smaller sizes is signed and sent alone", async () => {
    const calls = stub({ "POST /api/v1/uploads/sign": [200, { id: ID, upload: SIGNED.upload }], [`POST /api/v1/uploads/${ID}/complete`]: [200, { done: true, url: `${STORE}/public/images/${ID}.webp` }] });
    expect(await uploadPhoto(photo(false))).toMatchObject({ ok: true, data: { id: ID } });
    expect(calls[0].body).toEqual({ kind: "public_image", contentType: "image/webp", bytes: 4 });
    expect(calls.map((c) => c.call)).toEqual(["POST /api/v1/uploads/sign", `PUT ${SIGNED.upload.url}`, `POST /api/v1/uploads/${ID}/complete`]);
  });

  it("each refusal by the app's code, and nothing after it is sent", async () => {
    const code = async (over: Record<string, Answer>) => {
      const calls = stub(over);
      const r = await uploadPhoto(photo());
      return { code: r.ok ? null : r.error.code, sent: calls.map((c) => c.call.split(" ")[0] + " " + new URL(c.call.split(" ")[1], "http://site").pathname) };
    };
    // U1's and U2's `daily_limit` is the uploads' cap, not the sign-in code's.
    expect(await code({ "POST /api/v1/uploads/sign": [429, { error: { code: "daily_limit" } }] })).toEqual({ code: "upload_daily_limit", sent: ["POST /api/v1/uploads/sign"] });
    expect((await code({ "POST /api/v1/uploads/sign": [413, { error: { code: "upload_too_large" } }] })).code).toBe("upload_too_large");
    expect((await code({ "POST /api/v1/uploads/sign": [503, { error: { code: "store_unavailable" } }] })).code).toBe("store_unavailable");
    expect((await code({ "POST /api/v1/uploads/sign": [200, { upload: SIGNED.upload }] })).code).toBe("upload_failed");
    expect((await code({ "POST /api/v1/uploads/sign": [200, { id: ID, upload: SIGNED.upload }] })).code).toBe("upload_failed");
    expect((await code({ "POST /api/v1/uploads/sign": [200, { ...SIGNED, upload: { url: "not a url" } }] })).code).toBe("upload_failed");
    const refusedPut = await code({ [`PUT ${SIGNED.rungs.medium.url}`]: [403, null] });
    expect(refusedPut.code).toBe("upload_failed");
    expect(refusedPut.sent).not.toContain(`POST /api/v1/uploads/${ID}/complete`);
    expect((await code({ [`PUT ${SIGNED.upload.url}`]: "throws" })).code).toBe("network");
    expect((await code({ [`POST /api/v1/uploads/${ID}/complete`]: [429, { error: { code: "daily_limit" } }] })).code).toBe("upload_daily_limit");
    expect((await code({ [`POST /api/v1/uploads/${ID}/complete`]: [200, { done: false, url: null }] })).code).toBe("upload_failed");
    // Not done is not done, whatever address comes with it.
    expect((await code({ [`POST /api/v1/uploads/${ID}/complete`]: [200, { done: false, url: PUBLIC }] })).code).toBe("upload_failed");
    expect((await code({ [`POST /api/v1/uploads/${ID}/complete`]: [200, { done: true, url: null }] })).code).toBe("upload_failed");
  });
});

describe("uploadVerificationDocument: U1 without sizes, one PUT, U2 with no address (VERIFY-API)", () => {
  const doc = { contentType: "image/webp", full: new Blob(["FULL"], { type: "image/webp" }) };
  const PRIVATE = { id: ID, upload: { url: `${STORE}/private/incoming/v?X-Amz-Signature=4`, headers: { "Content-Type": "image/webp", "X-Amz-Meta-Kind": "verification_doc" } } };
  const routes = { "POST /api/v1/uploads/sign": [200, PRIVATE] as Answer, [`PUT ${PRIVATE.upload.url}`]: [200, null] as Answer,
    [`POST /api/v1/uploads/${ID}/complete`]: [200, { done: true, url: null }] as Answer };

  it("signs the private kind with no sizes, sends the one size with its signed headers and no cookies, and answers the id alone", async () => {
    const calls = stub(routes);
    expect(await uploadVerificationDocument(doc)).toEqual({ ok: true, status: 200, data: { id: ID } });
    expect(calls.map((c) => c.call)).toEqual(["POST /api/v1/uploads/sign", `PUT ${PRIVATE.upload.url}`, `POST /api/v1/uploads/${ID}/complete`]);
    // U1 refuses rungs for this kind (400 `invalid`, field `rungs`): none is sent, not even empty.
    expect(calls[0].body).toEqual({ kind: "verification_doc", contentType: "image/webp", bytes: 4 });
    expect(calls[1]).toMatchObject({ body: "4 bytes", credentials: "omit", headers: { "content-type": "image/webp", "x-amz-meta-kind": "verification_doc" } });
  });

  it("a message's photograph (CHAT-PHOTOS, 0364) goes the same way as the private chat kind: one size, no address", async () => {
    const calls = stub(routes);
    expect(await uploadChatPhoto(doc)).toEqual({ ok: true, status: 200, data: { id: ID } });
    expect(calls.map((c) => c.call)).toEqual(["POST /api/v1/uploads/sign", `PUT ${PRIVATE.upload.url}`, `POST /api/v1/uploads/${ID}/complete`]);
    // U1 refuses sizes for any kind but a public image (0295): none is sent.
    expect(calls[0].body).toEqual({ kind: "chat_image", contentType: "image/webp", bytes: 4 });
    expect(calls[1]).toMatchObject({ body: "4 bytes", credentials: "omit" });
  });

  it("a milestone's evidence (E5; the app's uploadEvidence) goes the same way as the private stage_evidence kind: one size, no address", async () => {
    const calls = stub(routes);
    expect(await uploadStageEvidence(doc)).toEqual({ ok: true, status: 200, data: { id: ID } });
    expect(calls.map((c) => c.call)).toEqual(["POST /api/v1/uploads/sign", `PUT ${PRIVATE.upload.url}`, `POST /api/v1/uploads/${ID}/complete`]);
    expect(calls[0].body).toEqual({ kind: "stage_evidence", contentType: "image/webp", bytes: 4 });
    expect(calls[1]).toMatchObject({ body: "4 bytes", credentials: "omit" });
  });

  it("refuses by the app's codes: U1's or U2's daily cap as the uploads' own, a store's refusal, an unreachable store, a completion not done", async () => {
    stub({ ...routes, "POST /api/v1/uploads/sign": [429, { error: { code: "daily_limit" } }] });
    expect(await uploadVerificationDocument(doc)).toMatchObject({ ok: false, error: { code: "upload_daily_limit" } });
    stub({ ...routes, [`POST /api/v1/uploads/${ID}/complete`]: [429, { error: { code: "daily_limit" } }] });
    expect(await uploadVerificationDocument(doc)).toMatchObject({ ok: false, error: { code: "upload_daily_limit" } });
    stub({ ...routes, [`PUT ${PRIVATE.upload.url}`]: [403, null] });
    expect(await uploadVerificationDocument(doc)).toMatchObject({ ok: false, error: { code: "upload_failed" } });
    stub({ ...routes, [`PUT ${PRIVATE.upload.url}`]: "throws" });
    expect(await uploadVerificationDocument(doc)).toMatchObject({ ok: false, error: { code: "network" } });
    stub({ ...routes, [`POST /api/v1/uploads/${ID}/complete`]: [200, { done: false, url: null }] });
    expect(await uploadVerificationDocument(doc)).toMatchObject({ ok: false, error: { code: "upload_failed" } });
    stub({ ...routes, "POST /api/v1/uploads/sign": [200, { upload: PRIVATE.upload }] });
    expect(await uploadVerificationDocument(doc)).toMatchObject({ ok: false, error: { code: "upload_failed" } });
  });
});
