// منصة مقاولون — who is signed in on the new backend, on the server.
import "server-only";

import { headers } from "next/headers";
import { isSessionEnded, withActor } from "../../../../backend/core/src/actor.ts";
import { readMe, type MeView } from "../../../../backend/core/src/me.ts";
import { nafathGate } from "../../../../backend/core/src/nafath.ts";
import type { Queryer } from "../../../../backend/core/src/properties.ts";
import { verifierFrom, type AccessTokenVerifier } from "./accessToken";
import { accessTokenFrom, accountFrom, signedInRead, type SignedInAccount } from "./apiAccount";
import { signInFrom } from "./signInMode";
import { signedInPool } from "@/lib/postgres/reader";

let verifier: Promise<AccessTokenVerifier> | undefined;

/**
 * The account this request is signed in as on the new backend, or null — the `api`
 * sign-in's counterpart of `currentPhone()` (`./server.ts`).
 *
 * Calling it while visitors sign in through Firebase is a programming error, not a
 * fallback, as `publicReader()` is: a page that silently read the other identity would be
 * a cutover nobody could see.
 *
 * Verified and asked on every call, never cached, for `currentPhone()`'s reason: a
 * revoked sign-in must stop working on the next render. The token is checked here (the
 * key is built once per process); the sign-in's liveness is the database's answer, asked
 * by `withActor` in the same transaction that reads the account, as the app role and
 * under row security, as the API reads it.
 */
export async function currentAccount(): Promise<SignedInAccount | null> {
  if (signInFrom(process.env) !== "api") {
    throw new Error("currentAccount() was called while visitors sign in through Firebase — check signInFrom() first");
  }
  // The raw header, read the API's way (`accessTokenFrom`), never through Next's cookie jar.
  const token = accessTokenFrom((await headers()).get("cookie"));
  verifier ??= verifierFrom(process.env);
  const pool = await signedInPool(process.env);
  return accountFrom(
    token,
    await verifier,
    (who) => withActor(pool, { role: "user", ...who }, readMe),
    isSessionEnded,
  );
}

/**
 * The account pages' read on the new backend (W-2a): the whole of the caller's own account as core answers it
 * (`readMe`, B1, the API's GET /me), and the نفاذ gate its banner is worded by, in one transaction as the signed-in
 * visitor, by `currentAccount()`'s rules (`signedInRead`). Null when nobody is signed in, or the sign-in has ended.
 * `also`, when a page passes one, is read in that same transaction after the gate and answered as `also` — the hub's
 * place on the moderators list (W-12m) — so one more fact about the caller costs no second sign-in read.
 */
export async function currentMe<T = never>(
  also?: (tx: Queryer) => Promise<T>,
): Promise<{ me: MeView; gate: { requiredForPublishers: boolean }; also: T | undefined } | null> {
  if (signInFrom(process.env) !== "api") {
    throw new Error("currentMe() was called while visitors sign in through Firebase — check signInFrom() first");
  }
  const token = accessTokenFrom((await headers()).get("cookie"));
  verifier ??= verifierFrom(process.env);
  const pool = await signedInPool(process.env);
  const found = await signedInRead(
    token,
    await verifier,
    (who) => withActor(pool, { role: "user", ...who }, async (tx) => {
      const me = await readMe(tx);
      return me && { id: me.id, me, gate: await nafathGate(tx), also: also && (await also(tx)) };
    }),
    isSessionEnded,
  );
  return found && { me: found.row.me, gate: found.row.gate, also: found.row.also };
}

/**
 * A read of the caller's own records on the new backend (W-2e): `read` runs in one transaction as the signed-in
 * visitor, after core's readMe has answered the account, by `currentAccount()`'s rules (`signedInRead`) — the app role,
 * under row security, as the API's routes read them. Null when nobody is signed in, or the sign-in has ended; the read's
 * own answer, whatever it is, comes back as `value`, and the account the transaction was read as — readMe's id, which
 * the sign-in's rules hold to the token's — as `accountId`, so a page that keeps something per account asks no statement
 * of its own for it.
 */
export async function asVisitor<T>(read: (tx: Queryer) => Promise<T>): Promise<{ value: T; accountId: string } | null> {
  if (signInFrom(process.env) !== "api") {
    throw new Error("asVisitor() was called while visitors sign in through Firebase — check signInFrom() first");
  }
  const token = accessTokenFrom((await headers()).get("cookie"));
  verifier ??= verifierFrom(process.env);
  const pool = await signedInPool(process.env);
  const found = await signedInRead(
    token,
    await verifier,
    (who) => withActor(pool, { role: "user", ...who }, async (tx) => {
      const me = await readMe(tx);
      return me && { id: me.id, value: await read(tx) };
    }),
    isSessionEnded,
  );
  return found && { value: found.row.value, accountId: found.row.id };
}
