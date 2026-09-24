// منصة مقاولون — where the bytes go: the object store, as a seam (plan §8, U1/U2).
//
// The store is MinIO on its own box in Riyadh, and that box is not built: `backend/infra`
// has its provisioning and its Caddyfile, and nothing runs them yet. So this is a seam with
// no implementation in the build, exactly like the code sender and the push sender:
//
//   * configured   — the API signs a PUT for a key the DATABASE minted, the client sends
//                    the bytes straight to the store, and U2 asks the store what it
//                    actually received before anything is recorded;
//   * unconfigured — U1 and U2 answer 503 `not_configured`. Never a fake success: an
//                    upload the client believes in and nobody stored is worse than a
//                    refusal it can retry.
//
// WHAT THE API NEVER DOES is take the bytes itself. A file passing through this process is
// a file this process must buffer, scan and forward, on a 2-core box that also serves every
// page; the presigned PUT is what the plan chose instead, and it is why `head` exists: the
// only thing that can tell us what arrived is the store.

// ## WHAT AN IMPLEMENTATION MUST DO, and what goes wrong if it does not (mokawlon-a0, 19a)
//
// Since 0233 a public image is SIGNED into `incoming/<account>/…`, which the store must not
// serve to anybody, and `move`d to `public/images/…` only once U2 has asked the store what it
// received and been told the size and the type that were signed. So an unchecked object is
// not at a public address at any point, and the promise below is not decoration:
//
//   * `signPut` MUST bind the CONTENT TYPE and the CONTENT LENGTH into the signature — an
//     S3 POST policy, or SigV4 with `Content-Type` and `Content-Length` among the signed
//     headers. A URL that signs only the key satisfies this interface and breaks its
//     promise: the client may then PUT 8 MB of anything under the platform's own public
//     prefix, a hundred times a day, and U2 refusing it afterwards removes nothing.
//   * ONLY the `public/` prefix may be served anonymously. `incoming/`, `verification/`,
//     `stages/` and `chat/` are reached by a signed GET or not at all — an `incoming/` object
//     that anybody can fetch puts the exposure back exactly where 0233 removed it.
//   * The public prefix MUST be served with the stored content type and
//     `X-Content-Type-Options: nosniff`, so an object cannot be served as something else.
//   * `move` MUST copy INSIDE the store (S3 CopyObject, then delete the source) and never
//     through this process — a 2-core box that also serves every page does not stream 8 MB to
//     move it. It MUST be safe to call twice: U2 is retryable, so a second call whose source
//     is already gone and whose destination is already there has done its job and resolves.
//     AND IT MUST NOT REPORT SUCCESS WHILE THE SOURCE IS STILL THERE (mokawlon-a0, 19b, low
//     1). A copy that lands and a delete that fails is a HALF move, and reporting it as done
//     completes the row — at which point the source is outside the sweep for ever, because
//     the sweep looks only at rows with no `completed_at`. Throw instead: U2 answers 503, and
//     the retry finds the bytes still where they were signed and moves them again.
//     AND THE COPY MUST CARRY THE SERVER'S METADATA, NOT THE UPLOADER'S (59c-1, mokawlon-c8):
//     the type the caller checked, and the store's own cache policy for a public key. A store
//     keeps headers sent with a presigned PUT that the signature never named, and a copy that
//     inherits them serves the uploader's choices from the public address — measured: an
//     unsigned `Cache-Control: public, max-age=31536000, immutable` went through a COPY move
//     and was served anonymously, which puts an image beyond a moderator's takedown for a year
//     in every browser and cache that fetched it. The move is the one step every public
//     object passes through, so it is where nothing the uploader chose survives.
//   * `settle` MUST do the same for an object that is NEVER moved (59d): a document, a
//     milestone's evidence, a chat picture and a complaint's attachment are completed at the
//     key they were signed for, so the move never reaches them. Replace their metadata IN PLACE
//     with the checked type alone — measured: a verification document's PUT carrying an unsigned
//     `Content-Disposition: attachment; filename="x.html"` was kept, and a signed GET — the
//     moderator's — served it, naming the file the browser saves; `Content-Encoding: gzip` makes
//     the signed length a bound on nothing in a reader's app. It MUST reject when nothing is at
//     the key: a settle that succeeded on nothing would complete an upload nobody made.
//   * `publicUrl` MUST be the address the store actually serves that key at, over https.
//     Assert it at startup where the base is configured — the schema does not pin it,
//     because a deployment variable does not belong in a migration.
//   * `delete` MUST be idempotent: the worker's sweep may run twice over the same key.
//
// Until the store exists, the worker's sweep (0231) removes what it can — the rows — only
// once a store is configured, so that a swept row never leaves an object behind. Since 0233
// it removes BOTH keys of an unfinished public image, because this process can die between
// the move and the completion, and the object would then sit at the public address with a row
// that still names the private one.

export interface SignedPut {
  /** Where the client PUTs the bytes. Short-lived, and for this one key. */
  url: string;
  /** Headers the client must send with the PUT, so the signature matches the object. */
  headers: Record<string, string>;
  /** How long the client has. */
  expiresInSeconds: number;
}

/** What the store says is there, once the client claims to have sent it. */
export interface StoredObject {
  bytes: number;
  contentType: string;
}

export interface ObjectStore {
  readonly name: string;
  /** A PUT for exactly this key, type and size. */
  signPut(key: string, contentType: string, bytes: number): Promise<SignedPut>;
  /** What is actually at this key, or null when nothing is. */
  head(key: string): Promise<StoredObject | null>;
  /** The address a public object is served at, for the keys that have one. */
  publicUrl(key: string): string;
  /** Removes an object. Idempotent: a key that is not there is not an error. */
  delete(key: string): Promise<void>;
  /**
   * Moves an object inside the store, from the private prefix to the public one (0233), with
   * `contentType` — the type the caller checked — and the store's own policy as its metadata,
   * never what the uploader sent (59c-1).
   */
  move(from: string, to: string, contentType: string): Promise<void>;
  /**
   * Replaces an object's metadata where it lies — `contentType`, and nothing the uploader sent —
   * for the uploads that are completed at the key they were signed for (59d). Rejects when
   * nothing is at the key.
   */
  settle(key: string, contentType: string): Promise<void>;
  /**
   * A GET for exactly this key, for a short while (E5: a milestone's evidence, which lives
   * under the private `stages/` prefix and is served only to the two parties). Optional
   * because the seam predates it: a store without it answers 503 `not_configured` on the
   * routes that need one, never a public address for a private object.
   */
  signGet?(key: string, expiresInSeconds: number): Promise<{ url: string; expiresInSeconds: number }>;
}
