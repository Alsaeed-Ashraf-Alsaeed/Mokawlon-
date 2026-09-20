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
// A public image's key IS the address it is served at, and the client holds a PUT for it
// before `upload_complete` has judged anything. So the promise below is not decoration:
//
//   * `signPut` MUST bind the CONTENT TYPE and the CONTENT LENGTH into the signature — an
//     S3 POST policy, or SigV4 with `Content-Type` and `Content-Length` among the signed
//     headers. A URL that signs only the key satisfies this interface and breaks its
//     promise: the client may then PUT 8 MB of anything under the platform's own public
//     prefix, a hundred times a day, and U2 refusing it afterwards removes nothing.
//   * The public prefix MUST be served with the stored content type and
//     `X-Content-Type-Options: nosniff`, so an object cannot be served as something else.
//   * `publicUrl` MUST be the address the store actually serves that key at, over https.
//     Assert it at startup where the base is configured — the schema does not pin it,
//     because a deployment variable does not belong in a migration.
//   * `delete` MUST be idempotent: the worker's sweep may run twice over the same key.
//
// Until the store exists, the worker's sweep (0231) removes what it can — the rows — only
// once a store is configured, so that a swept row never leaves an object behind.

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
}
