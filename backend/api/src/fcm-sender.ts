// منصة مقاولون — the FCM v1 sender: how a notification reaches a phone whose app is closed
// (owner, 10 Nov: "when the app is closed the notifications should work like normal ones").
//
// push-sender.ts is the seam and had only the development sender behind it, so the worker claimed no
// event in production: the inbox row was written and nothing left the server. This is the real sender,
// and it is the old `pushToUser` (backend/functions/index.js) call for call where the payload's shape is
// concerned — a `notification` block (so Android and iOS draw the tray entry themselves with the app
// dead, the app's `firebaseMessagingBackgroundHandler` does nothing on purpose), the channel
// `mokawlon_default` the app creates in MainActivity.kt, high priority, a default sound, and NO badge
// (the app clears it on foreground; a hard-coded 1 once stuck on every icon for good). Its data is what
// the app reads: targetType, targetId, the notice's type (the type was missing until 0416, so every
// push read as `system` in the app) and the notice's id, `notificationId` (the owner, 14 Nov 2026: the
// app marks that notice read when the push is tapped and opens its place; Firebase's pushes carried the
// same key, which nothing read until now). A chat message writes no notice and carries no id. Not a
// chat sender's phone and name, which the app reads from the conversation instead (push_service.dart).
//
// What is new, and why:
//   * The legacy path used firebase-admin. This one speaks HTTPS directly — an OAuth2 JWT-bearer token
//     minted with node:crypto from the service account, then `POST /v1/projects/{id}/messages:send` —
//     because the API has no firebase-admin and a dependency for two requests is more than it earns.
//   * One request per device (v1 has no multicast), at most TEN at a time, each with a timeout.
//   * The verdict per token decides its fate (the worker acts on it):
//       - UNREGISTERED / NOT_FOUND, SENDER_ID_MISMATCH, and an INVALID_ARGUMENT whose own words name the
//         registration token → DEAD, retired by the worker (the app was uninstalled or the token replaced);
//       - any OTHER INVALID_ARGUMENT is NOT dead: it is as likely this file's payload as the device's
//         token, and treating it as the token's would let one payload bug bury every device on the
//         platform in a single round — a push nobody can recover without re-registering;
//       - 401 mints a new access token once and tries again; 403 PERMISSION_DENIED, 429, 5xx, a timeout
//         and a network failure are the gateway's or the configuration's weather: NOT dead, tried again.
//   * `why` is this file's own word for the verdict (a status or an error code), never FCM's body, a
//     token or a key: its readers are the worker's report and `push_tokens.dead_reason` (<= 60 chars).
//
// The service account is read from a FILE the operator names (FCM_SERVICE_ACCOUNT_FILE), never from the
// repository and never from an environment value that a process listing would show. Tests run against a
// stand-in gateway on 127.0.0.1 with a key generated in the test, never googleapis.com.
import { createPrivateKey, createSign, type KeyObject } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { PushMessage, PushResult, PushSender, PushTarget } from './push-sender.ts';

export const FCM_DEFAULT_URL = 'https://fcm.googleapis.com';
export const FCM_DEFAULT_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
/** The channel the app creates (MainActivity.kt) and names in AndroidManifest.xml. */
export const ANDROID_CHANNEL_ID = 'mokawlon_default';
/** The worker drops a notice older than 24 hours unsent (worker.ts); a device that was off should not buzz later than that. */
export const PUSH_TTL_SECONDS = 24 * 3600;
const PARALLEL = 10;

export interface ServiceAccount { clientEmail: string; privateKey: KeyObject; projectId: string }

export class FcmError extends Error {
  override name = 'FcmError';
}

/**
 * Reads the service account file. The error says what is wrong with the FILE, never what is in it.
 */
export function readServiceAccount(path: string): ServiceAccount {
  let raw: string;
  try { raw = readFileSync(path, 'utf8'); } catch { throw new FcmError('the service account file cannot be read'); }
  let json: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    json = parsed as Record<string, unknown>;
  } catch { throw new FcmError('the service account file is not a JSON object'); }
  const clientEmail = json.client_email, projectId = json.project_id, pem = json.private_key;
  if (typeof clientEmail !== 'string' || !clientEmail) throw new FcmError('the service account file has no client_email');
  if (typeof projectId !== 'string' || !/^[a-z][a-z0-9-]{4,61}[a-z0-9]$/.test(projectId)) throw new FcmError('the service account file has no usable project_id');
  if (typeof pem !== 'string') throw new FcmError('the service account file has no private_key');
  let privateKey: KeyObject;
  try { privateKey = createPrivateKey(pem); } catch { throw new FcmError('the service account private_key is not a private key'); }
  if (privateKey.asymmetricKeyType !== 'rsa') throw new FcmError('the service account private_key is not an RSA key');
  return { clientEmail, privateKey, projectId };
}

export interface FcmOptions {
  account: ServiceAccount;
  /** FCM's base URL; a stand-in's in tests. */
  url?: string;
  /** The OAuth2 token endpoint; a stand-in's in tests. */
  tokenUrl?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
  now?: () => number;
  /** The operator's console. The same reason is said once a minute, not once per device. */
  report?: (line: string) => void;
}

const b64url = (b: Buffer | string): string => Buffer.from(b).toString('base64url');

export function fcmSender(o: FcmOptions): PushSender {
  const doFetch = o.fetch ?? fetch;
  const now = o.now ?? Date.now;
  const timeout = o.timeoutMs ?? 10_000;
  const base = (o.url ?? FCM_DEFAULT_URL).replace(/\/+$/, '');
  const tokenUrl = o.tokenUrl ?? FCM_DEFAULT_TOKEN_URL;

  let cached: { value: string; until: number } | null = null;
  let minting: Promise<string> | null = null;
  const said = new Map<string, number>();
  const say = (line: string) => {
    const t = now();
    if ((said.get(line) ?? 0) > t - 60_000) return;
    said.set(line, t);
    if (said.size > 50) said.clear();
    o.report?.(line);
  };

  /** One access token at a time: a round of twenty devices must not mint twenty. */
  function googleToken(force = false): Promise<string> {
    if (!force && cached && cached.until > now()) return Promise.resolve(cached.value);
    if (minting) return minting;
    minting = mint().finally(() => { minting = null; });
    return minting;
  }
  async function mint(): Promise<string> {
    const iat = Math.floor(now() / 1000);
    const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claims = b64url(JSON.stringify({ iss: o.account.clientEmail, scope: SCOPE, aud: tokenUrl, iat, exp: iat + 3600 }));
    const signature = createSign('RSA-SHA256').update(`${head}.${claims}`).sign(o.account.privateKey);
    let res: Response;
    try {
      res = await doFetch(tokenUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claims}.${b64url(signature)}` }),
        signal: AbortSignal.timeout(timeout),
        redirect: 'error',
      });
    } catch (err) {
      throw new FcmError(isTimeout(err) ? 'the token endpoint did not answer in time' : 'the token endpoint could not be reached');
    }
    const text = await res.text().catch(() => '');
    if (!res.ok) throw new FcmError(`the token endpoint answered HTTP ${res.status}`);
    let value = '', expiresIn = 0;
    try {
      const p = JSON.parse(text) as { access_token?: unknown; expires_in?: unknown };
      if (typeof p.access_token === 'string') value = p.access_token;
      if (typeof p.expires_in === 'number') expiresIn = p.expires_in;
    } catch { /* handled below */ }
    if (!value) throw new FcmError('the token endpoint gave no access token');
    // Renewed five minutes early, and never held past an hour whatever the endpoint says.
    cached = { value, until: now() + Math.max(60, Math.min(expiresIn || 3600, 3600) - 300) * 1000 };
    return value;
  }

  async function deliver(target: PushTarget, message: PushMessage, retryAuth = true): Promise<PushResult> {
    const token = target.token;
    let access: string;
    try { access = await googleToken(); } catch (err) {
      const why = err instanceof FcmError ? err.message : 'the access token could not be minted';
      say(`fcm: push not sent: ${why}`);
      return { token, ok: false, dead: false, why: 'auth: ' + why.slice(0, 50) };
    }
    let res: Response;
    try {
      res = await doFetch(`${base}/v1/projects/${o.account.projectId}/messages:send`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${access}` },
        body: JSON.stringify({ message: fcmMessage(token, target.platform, message, now()) }),
        signal: AbortSignal.timeout(timeout),
        redirect: 'error',
      });
    } catch (err) {
      return { token, ok: false, dead: false, why: isTimeout(err) ? 'timeout' : 'unreachable' };
    }
    if (res.ok) { await res.text().catch(() => ''); return { token, ok: true }; }
    const verdict = await readVerdict(res);
    if (res.status === 401 && retryAuth) {
      cached = null;
      await googleToken(true).catch(() => undefined);
      return deliver(target, message, false);
    }
    return judge(token, res.status, verdict);
  }

  function judge(token: string, status: number, v: Verdict): PushResult {
    const code = v.code;
    if (status === 404 || code === 'UNREGISTERED') return { token, ok: false, dead: true, why: 'UNREGISTERED' };
    if (code === 'SENDER_ID_MISMATCH') return { token, ok: false, dead: true, why: 'SENDER_ID_MISMATCH' };
    if (status === 400 && v.names_token) return { token, ok: false, dead: true, why: 'INVALID_TOKEN' };
    const why = `HTTP ${status}${code ? ' ' + code : ''}`.slice(0, 60);
    // A refusal that is not a device's — the payload, the permission, the quota — is the operator's to read.
    if (status === 400 || status === 401 || status === 403) say(`fcm: a push was refused (${why}); the device is kept`);
    return { token, ok: false, dead: false, why };
  }

  return {
    name: 'fcm',
    async send(targets: readonly PushTarget[], message: PushMessage): Promise<PushResult[]> {
      const out: PushResult[] = new Array(targets.length);
      let next = 0;
      const lanes = Array.from({ length: Math.min(PARALLEL, targets.length) }, async () => {
        for (;;) {
          const i = next++;
          if (i >= targets.length) return;
          out[i] = await deliver(targets[i]!, message);
        }
      });
      await Promise.all(lanes);
      return out;
    },
  };
}

interface Verdict { code: string; names_token: boolean }

/** FCM's error body, reduced to the two facts the verdict needs. The body itself is never kept or said. */
async function readVerdict(res: Response): Promise<Verdict> {
  const text = await res.text().catch(() => '');
  try {
    const e = (JSON.parse(text) as { error?: { status?: unknown; message?: unknown; details?: unknown } }).error;
    if (!e) return { code: '', names_token: false };
    const details = Array.isArray(e.details) ? e.details : [];
    const fromDetail = details.map((d) => (d && typeof d === 'object' ? (d as { errorCode?: unknown }).errorCode : undefined)).find((c) => typeof c === 'string');
    const code = typeof fromDetail === 'string' ? fromDetail : typeof e.status === 'string' ? e.status : '';
    return { code: code.replace(/[^A-Z_]/g, '').slice(0, 40), names_token: typeof e.message === 'string' && /registration token/i.test(e.message) };
  } catch { return { code: '', names_token: false }; }
}

function isTimeout(err: unknown): boolean {
  return (err as { name?: string } | null)?.name === 'TimeoutError';
}

/** The v1 message for one device. `data` values must be strings, and nothing is sent that the app does not read. */
export function fcmMessage(token: string, platform: string, m: PushMessage, nowMs: number): Record<string, unknown> {
  const data: Record<string, string> = {};
  if (m.targetType) data.targetType = m.targetType;
  if (m.targetId) data.targetId = m.targetId;
  // The notice's type (0416): the app's mute and its deal-strip refresh read it on a push that arrives while it is open.
  if (m.type) data.type = m.type;
  // The notice's id: a tap marks that notice read (14 Nov 2026). None for a chat message, which has no notice.
  if (m.notificationId) data.notificationId = m.notificationId;
  // The offer a notice about an offer is about (0537): a tap opens the offers list at it. Absent, never '' or null, for a notice
  // that names none and for a chat message.
  if (m.applicationId) data.applicationId = m.applicationId;
  const message: Record<string, unknown> = {
    token,
    notification: { title: m.title, body: m.body },
    data,
  };
  if (platform === 'ios') {
    message.apns = {
      headers: {
        'apns-priority': '10',
        'apns-push-type': 'alert',
        'apns-expiration': String(Math.floor(nowMs / 1000) + PUSH_TTL_SECONDS),
      },
      // Deliberately no `badge` (see the header).
      payload: { aps: { sound: 'default' } },
    };
  } else {
    message.android = {
      priority: 'HIGH',
      ttl: `${PUSH_TTL_SECONDS}s`,
      notification: { channel_id: ANDROID_CHANNEL_ID, sound: 'default' },
    };
  }
  return message;
}
