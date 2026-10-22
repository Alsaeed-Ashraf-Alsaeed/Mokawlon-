// منصة مقاولون — who a request is signed in as on the new backend: every answer of accountFrom().
import { describe, it, expect, vi } from "vitest";
import { accountFrom, type AccountRow } from "../auth/apiAccount";
import type { AccessTokenVerifier, Verified } from "../auth/accessToken";

const ACCOUNT = "0b8a4c1e-6f3d-4a2b-9c7e-1d2f3a4b5c6d";
const SESSION = "7e6d5c4b-3a29-4817-a6f5-e4d3c2b1a098";

const verifierSaying = (answer: Verified): AccessTokenVerifier => ({ verify: vi.fn(async () => answer) });
const VERIFIED: Verified = { ok: true, accountId: ACCOUNT, sessionId: SESSION, expiresAt: 1_900_000_000 };
const row = (over: Partial<AccountRow> = {}): AccountRow =>
  ({ id: ACCOUNT, phone: null, name: "حساب للاختبار", role: "customer", ...over });

class SessionEnded extends Error {}
const isEnded = (err: unknown) => err instanceof SessionEnded;

describe("accountFrom", () => {
  it("is null with no cookie, and asks neither the verifier nor the database", async () => {
    const verifier = verifierSaying(VERIFIED);
    const read = vi.fn(async () => row());
    expect(await accountFrom(undefined, verifier, read, isEnded)).toBeNull();
    expect(await accountFrom("", verifier, read, isEnded)).toBeNull();
    expect(verifier.verify).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });

  it("is null for a token that does not verify, expired included, and does not ask the database", async () => {
    for (const code of ["token_invalid", "token_expired"] as const) {
      const read = vi.fn(async () => row());
      expect(await accountFrom("t", verifierSaying({ ok: false, code }), read, isEnded)).toBeNull();
      expect(read).not.toHaveBeenCalled();
    }
  });

  it("asks the database as the token's account and session, and answers the row with the session", async () => {
    const read = vi.fn(async () => row({ role: "contractor", name: "مقاول للاختبار" }));
    const got = await accountFrom("t", verifierSaying(VERIFIED), read, isEnded);
    expect(read).toHaveBeenCalledWith({ accountId: ACCOUNT, sessionId: SESSION });
    expect(got).toEqual({ id: ACCOUNT, phone: null, name: "مقاول للاختبار", role: "contractor", sessionId: SESSION });
  });

  it("keeps only the four fields: nothing else the read returns reaches the page", async () => {
    const read = vi.fn(async () => ({ ...row(), isModerator: true, aboutMe: "x" }) as AccountRow);
    const got = await accountFrom("t", verifierSaying(VERIFIED), read, isEnded);
    expect(Object.keys(got!).sort()).toEqual(["id", "name", "phone", "role", "sessionId"]);
  });

  it("is null when the sign-in has ended", async () => {
    const read = vi.fn(async () => { throw new SessionEnded("session_revoked"); });
    expect(await accountFrom("t", verifierSaying(VERIFIED), read, isEnded)).toBeNull();
  });

  it("is null when the account has no row, or the row is another account's", async () => {
    expect(await accountFrom("t", verifierSaying(VERIFIED), async () => null, isEnded)).toBeNull();
    const other = "11111111-2222-4333-8444-555555555555";
    expect(await accountFrom("t", verifierSaying(VERIFIED), async () => row({ id: other }), isEnded)).toBeNull();
  });

  it("throws any other failure of the read: a database that cannot answer is not 'signed out'", async () => {
    const down = new Error("connect ECONNREFUSED");
    await expect(accountFrom("t", verifierSaying(VERIFIED), async () => { throw down; }, isEnded)).rejects.toBe(down);
  });
});
