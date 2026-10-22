// منصة مقاولون — who is signed in on the new backend, on the server.
import "server-only";

import { headers } from "next/headers";
import { isSessionEnded, withActor } from "../../../../backend/core/src/actor.ts";
import { readMe } from "../../../../backend/core/src/me.ts";
import { verifierFrom, type AccessTokenVerifier } from "./accessToken";
import { accessTokenFrom, accountFrom, type SignedInAccount } from "./apiAccount";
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
