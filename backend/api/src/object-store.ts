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
}
