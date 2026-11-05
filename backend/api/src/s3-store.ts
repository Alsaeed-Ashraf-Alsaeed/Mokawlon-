// منصة مقاولون — the object store, for real: S3 (MinIO) behind the seam in `object-store.ts` (59c).
//
// TWO BUCKETS, agreed with the reviewer (mokawlon-c8/b3, 59c design): a PUBLIC bucket that only
// ever holds public images U2 has checked, and a PRIVATE bucket for everything else —
// `incoming/`, `verification/`, `stages/`, `chat/`. One bucket with anonymous read on `public/*`
// would leave one prefix rule as the only thing between a listing photo and a national-id scan;
// a bucket boundary is structural, a prefix rule is one line. The keys the database mints are
// routed here, so nothing else changes:
//
//   * `public/<rest>` lives in the bucket named `public`, under `<rest>` — so a public address's
//     first path segment IS the bucket, and the proxy forwards `/public/*` path-style unchanged;
//   * every other key lives, whole, in the private bucket (STORE_PRIVATE_BUCKET).
//
// WHAT THE SEAM REQUIRES, and where each promise is kept:
//   * the presigned PUT binds Content-Type AND Content-Length as SIGNED headers, so a PUT of
//     another size or another type fails the store's signature check — proven against the real
//     store by `s3-store.store.test.ts`, not assumed from the SDK;
//   * and `If-None-Match: *`, signed too, so the PUT is WRITE-ONCE: an object U2 has checked
//     cannot be replaced, bytes for bytes of the same size and type, in the minutes the URL is
//     still good (measured: a second PUT is 412, a PUT that drops the header is refused);
//   * a PUT is NEVER signed into the public bucket (c8's pin): U1 signs `incoming/…`, and a
//     public image reaches `public/` only by U2's server-side copy, after the check;
//   * `move` copies INSIDE the store and then deletes the source; it resolves when the source is
//     already gone and the destination is there (U2 is retryable), and it THROWS when the copy
//     landed but the delete did not — a half move reported as done would put the source outside
//     the sweep for ever. The copy REPLACES the metadata (59c-1, mokawlon-c8): the checked type
//     and PUBLIC_CACHE_CONTROL, nothing the uploader sent — a store keeps the unsigned headers of
//     a presigned PUT, and a COPY served them from the public address;
//   * `settle` makes the same replacement IN PLACE, for an upload that is never moved (59d): the
//     bytes and the ETag stay, every header the uploader chose goes (measured on MinIO);
//   * `delete` is idempotent; `head` answers null for nothing there;
//   * `publicUrl` exists only for public keys, and its base is https unless a developer says
//     otherwise out loud (STORE_ALLOW_HTTP=1, refused in production by never being set there).
//
// THE CHECKSUM TRAP: since early 2025 the SDK adds a CRC32 checksum to a PutObject by default,
// and a presigned URL then demands a checksum header the client never sends — every upload
// refused. `requestChecksumCalculation: 'WHEN_REQUIRED'` keeps the presigned PUT to exactly the
// headers returned below; the end-to-end test is what shows it.
import {
  CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { ObjectStore, SignedPut, StoredObject } from './object-store.ts';

export const PUBLIC_BUCKET = 'public';
export const PUT_SECONDS = 600;
/**
 * How long whoever fetched a public image may keep it without asking again — set by the SERVER at
 * the move, never inherited from the upload (59c-1). An uploader who chose `immutable,
 * max-age=31536000` put the image beyond a takedown for a year in every browser and cache that
 * had it (built by mokawlon-c8). An hour, because the app promises to review a report and delete
 * what breaks the rules within 24 hours, and a detached photo's object is swept an hour after it
 * is let go; a copy past its hour asks again with its ETag, and an unchanged image answers 304,
 * not the bytes.
 */
export const PUBLIC_CACHE_CONTROL = 'public, max-age=3600';

/** Where a key lives: the public bucket for `public/…`, the private one for everything else. */
export function locate(key: string, privateBucket: string): { bucket: string; objectKey: string } {
  if (key === '' || key.startsWith('/') || key.split('/').includes('..')) {
    throw new Error('an object key is relative and names no parent directory');
  }
  if (key.startsWith(`${PUBLIC_BUCKET}/`)) return { bucket: PUBLIC_BUCKET, objectKey: key.slice(PUBLIC_BUCKET.length + 1) };
  return { bucket: privateBucket, objectKey: key };
}

export interface S3StoreConfig {
  /** The S3 API as THIS PROCESS reaches it — over wg0, in production. */
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  privateBucket: string;
  /**
   * The store as THE INTERNET reaches it — https://files.mokawlon.com, an origin, no trailing
   * slash. Public objects are served under it, and EVERY SIGNED URL IS MADE FOR IT: a URL signed
   * for `endpoint` names an address on wg0 that no phone can reach, and SigV4 signs the host, so
   * it cannot be rewritten after signing. The proxy there forwards a signed request unchanged,
   * and the store checks the signature against the host it was made for.
   */
  publicBase: string;
}

/**
 * The metadata an object is given when the server takes it over — at the move, or in place — and
 * the whole of it: what REPLACE is not given, it drops (59c-1, 59d).
 */
const serverMetadata = (bucket: string, contentType: string) => ({
  MetadataDirective: 'REPLACE' as const,
  ContentType: contentType,
  ...(bucket === PUBLIC_BUCKET ? { CacheControl: PUBLIC_CACHE_CONTROL } : {}),
});
const copySourceOf = (bucket: string, objectKey: string): string => `${bucket}/${objectKey.split('/').map(encodeURIComponent).join('/')}`;

const statusOf = (err: unknown): number | undefined =>
  (err as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata?.httpStatusCode;
const nameOf = (err: unknown): string => String((err as { name?: unknown } | null)?.name ?? '');

const clientFor = (endpoint: string, cfg: S3StoreConfig): S3Client => new S3Client({
  endpoint,
  region: cfg.region,
  forcePathStyle: true,
  credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
});

/** `client` is for a test that needs a store to fail in a way a real one will not on demand. */
export function s3Store(cfg: S3StoreConfig, client: S3Client = clientFor(cfg.endpoint, cfg)): ObjectStore {
  // SIGNS AND NEVER SENDS: presigning is local arithmetic, and the URL it makes names the
  // public origin. Every call this process makes goes through `client`, on the endpoint.
  const signer = clientFor(cfg.publicBase, cfg);
  const where = (key: string) => locate(key, cfg.privateBucket);

  const head = async (key: string): Promise<StoredObject | null> => {
    const { bucket, objectKey } = where(key);
    try {
      const out = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: objectKey }));
      return { bytes: Number(out.ContentLength ?? 0), contentType: String(out.ContentType ?? '') };
    } catch (err) {
      if (statusOf(err) === 404 || nameOf(err) === 'NotFound' || nameOf(err) === 'NoSuchKey') return null;
      throw err;
    }
  };

  return {
    name: 's3',

    async signPut(key: string, contentType: string, bytes: number): Promise<SignedPut> {
      const { bucket, objectKey } = where(key);
      if (bucket === PUBLIC_BUCKET) throw new Error('a PUT is never signed into the public bucket');
      const url = await getSignedUrl(
        signer,
        new PutObjectCommand({ Bucket: bucket, Key: objectKey, ContentType: contentType, ContentLength: bytes, IfNoneMatch: '*' }),
        // THE TYPE MUST BE NAMED: the S3 presigner leaves `content-type` out of a signature unless
        // told (its `prepareRequest` adds it to the unsignable set — read in its source, 3.1139.0).
        // What else the command carries is signed as it stands: the length by `ContentLength`,
        // write-once by `IfNoneMatch`. Naming those two here as well changed nothing (a mutant
        // that dropped one survived), so they are not named — the unit test pins all three by
        // the signature's own list, which is what a store checks.
        { expiresIn: PUT_SECONDS, signableHeaders: new Set(['content-type']) },
      );
      return {
        url,
        headers: { 'content-type': contentType, 'content-length': String(bytes), 'if-none-match': '*' },
        expiresInSeconds: PUT_SECONDS,
      };
    },

    head,

    publicUrl(key: string): string {
      if (!key.startsWith(`${PUBLIC_BUCKET}/`)) throw new Error('only a public key has a public address');
      return `${cfg.publicBase}/${key}`;
    },

    async delete(key: string): Promise<void> {
      const { bucket, objectKey } = where(key);
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: objectKey }));
    },

    async move(from: string, to: string, contentType: string): Promise<void> {
      const src = where(from);
      const dst = where(to);
      try {
        // REPLACE, NEVER COPY: the uploader's headers stop here.
        await client.send(new CopyObjectCommand({
          Bucket: dst.bucket, Key: dst.objectKey, CopySource: copySourceOf(src.bucket, src.objectKey),
          ...serverMetadata(dst.bucket, contentType),
        }));
      } catch (err) {
        // A retry after a move that finished: the source is gone and the destination is there.
        if ((statusOf(err) === 404 || nameOf(err) === 'NoSuchKey') && (await head(to)) !== null && (await head(from)) === null) return;
        throw err;
      }
      // Throws if it fails: the source must not survive a move reported as done.
      await client.send(new DeleteObjectCommand({ Bucket: src.bucket, Key: src.objectKey }));
    },

    async settle(key: string, contentType: string): Promise<void> {
      const { bucket, objectKey } = where(key);
      // A copy onto itself: metadata only, and nothing at the key is a 404 that is thrown.
      await client.send(new CopyObjectCommand({
        Bucket: bucket, Key: objectKey, CopySource: copySourceOf(bucket, objectKey), ...serverMetadata(bucket, contentType),
      }));
    },

    async signGet(key: string, expiresInSeconds: number): Promise<{ url: string; expiresInSeconds: number }> {
      const { bucket, objectKey } = where(key);
      const url = await getSignedUrl(signer, new GetObjectCommand({ Bucket: bucket, Key: objectKey }), { expiresIn: expiresInSeconds });
      return { url, expiresInSeconds };
    },
  };
}

const REQUIRED = ['STORE_ENDPOINT', 'STORE_ACCESS_KEY_ID', 'STORE_SECRET_ACCESS_KEY', 'STORE_PUBLIC_BASE'] as const;

function isOrigin(value: string): boolean {
  if (/[?#]/.test(value)) return false;
  let u: URL;
  try { u = new URL(value); } catch { return false; }
  return (u.protocol === 'https:' || u.protocol === 'http:') && u.username === '' && u.password === '' && u.pathname === '/';
}

/**
 * The store the environment names. NONE of the required variables set: no store, reported once,
 * and U1/U2 answer 503 `not_configured` — the seam's own rule. SOME set: a refusal naming the
 * missing variables, never a value — a half-configured store is a deployment mistake, not a
 * quiet 503. A public base that is not https is refused unless STORE_ALLOW_HTTP=1, which is for a
 * developer's own machine.
 */
export function storeFromEnv(env: Record<string, string | undefined>): { store: ObjectStore | null; reason?: string } {
  const set = REQUIRED.filter((k) => (env[k] ?? '') !== '');
  if (set.length === 0) return { store: null, reason: 'STORE_* is not set: uploads answer 503 not_configured' };
  const missing = REQUIRED.filter((k) => (env[k] ?? '') === '');
  if (missing.length > 0) throw new Error(`the object store is half configured: ${missing.join(', ')} not set`);
  // MALFORMED IS NOT ABSENT: an endpoint that is not a URL builds a client happily and fails on
  // its first call, so the server would start and answer every upload 503 (measured). Refused
  // here instead, by name — a value is never repeated.
  if (!isOrigin(String(env.STORE_ENDPOINT))) throw new Error('STORE_ENDPOINT must be an http(s) origin: a scheme, a host, a port, and nothing after');
  const publicBase = String(env.STORE_PUBLIC_BASE).replace(/\/+$/, '');
  // An origin, because the signature is made over the path a request arrives with: a base with
  // a path of its own would sign one path and be sent another.
  if (!isOrigin(publicBase)) throw new Error('STORE_PUBLIC_BASE must be an origin: a scheme, a host, a port, and nothing after');
  if (!/^https:\/\//.test(publicBase) && env.STORE_ALLOW_HTTP !== '1') {
    throw new Error('STORE_PUBLIC_BASE must be https (STORE_ALLOW_HTTP=1 is for a developer\'s own machine)');
  }
  return {
    store: s3Store({
      endpoint: String(env.STORE_ENDPOINT),
      region: env.STORE_REGION || 'us-east-1',
      accessKeyId: String(env.STORE_ACCESS_KEY_ID),
      secretAccessKey: String(env.STORE_SECRET_ACCESS_KEY),
      privateBucket: env.STORE_PRIVATE_BUCKET || 'private',
      publicBase,
    }),
  };
}
