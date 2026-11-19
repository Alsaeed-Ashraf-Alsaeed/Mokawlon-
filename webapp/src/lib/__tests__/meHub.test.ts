// منصة مقاولون — the account hub (/me) on the new backend (W-2a): the read it takes, by the sign-in's rules, and the
// page's two branches, one for each sign-in a build can run.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { signedInRead } from "../auth/apiAccount";
import type { AccessTokenVerifier, Verified } from "../auth/accessToken";

const ACCOUNT = "0b8a4c1e-6f3d-4a2b-9c7e-1d2f3a4b5c6d";
const SESSION = "7e6d5c4b-3a29-4817-a6f5-e4d3c2b1a098";
const verifierSaying = (answer: Verified): AccessTokenVerifier => ({ verify: vi.fn(async () => answer) });
const VERIFIED: Verified = { ok: true, accountId: ACCOUNT, sessionId: SESSION, expiresAt: 1_900_000_000 };
class SessionEnded extends Error {}
const isEnded = (err: unknown) => err instanceof SessionEnded;
const webapp = (p: string) => readFileSync(join(__dirname, "..", "..", "..", p), "utf8");

describe("signedInRead: accountFrom's rules, for a read that answers more than four fields", () => {
  it("answers the whole row with the session: the hub needs the city, the badge and the gate", async () => {
    const whole = { id: ACCOUNT, me: { name: "حساب للاختبار", city: { id: 1, name: "جدة" } }, gate: { requiredForPublishers: true } };
    const read = vi.fn(async () => whole);
    expect(await signedInRead("t", verifierSaying(VERIFIED), read, isEnded)).toEqual({ row: whole, sessionId: SESSION });
    expect(read).toHaveBeenCalledWith({ accountId: ACCOUNT, sessionId: SESSION });
  });

  it("is null as accountFrom is: no cookie, a token that does not verify, an ended sign-in, no row, another account's row", async () => {
    const read = vi.fn(async () => ({ id: ACCOUNT }));
    expect(await signedInRead(undefined, verifierSaying(VERIFIED), read, isEnded)).toBeNull();
    expect(await signedInRead("t", verifierSaying({ ok: false, code: "token_expired" }), read, isEnded)).toBeNull();
    expect(read).not.toHaveBeenCalled();
    expect(await signedInRead("t", verifierSaying(VERIFIED), async () => { throw new SessionEnded("session_revoked"); }, isEnded)).toBeNull();
    expect(await signedInRead("t", verifierSaying(VERIFIED), async () => null, isEnded)).toBeNull();
    expect(await signedInRead("t", verifierSaying(VERIFIED), async () => ({ id: "11111111-2222-4333-8444-555555555555" }), isEnded)).toBeNull();
  });

  it("throws any other failure of the read: a database that cannot answer is not 'signed out'", async () => {
    const down = new Error("connect ECONNREFUSED");
    await expect(signedInRead("t", verifierSaying(VERIFIED), async () => { throw down; }, isEnded)).rejects.toBe(down);
  });
});

describe("the hub's read on the new backend (currentMe)", () => {
  const account = webapp("src/lib/auth/account.ts");
  const at = account.indexOf("export async function currentMe<T = never>(");
  const body = account.slice(at, account.indexOf("export async function asVisitor"));

  it("refuses while visitors sign in through Firebase, as currentAccount() does", () => {
    expect(at).toBeGreaterThan(-1);
    expect(body).toContain('if (signInFrom(process.env) !== "api") {');
  });

  it("reads the account (readMe, B1), the gate (nafathGate) and a page's `also` in one transaction as the signed-in visitor, by the sign-in's rules", () => {
    expect(body).toMatch(/signedInRead\(\s+token,\s+await verifier,\s+\(who\) => withActor\(pool, \{ role: "user", \.\.\.who \}, async \(tx\) => \{\s+const me = await readMe\(tx\);\s+return me && \{ id: me\.id, me, gate: await nafathGate\(tx\), also: also && \(await also\(tx\)\) \};/);
    expect(body).toContain("isSessionEnded,");
    expect(body).toContain("return found && { me: found.row.me, gate: found.row.gate, also: found.row.also };");
  });

  it("only the hub adds to it: every other page's read is the account and the gate, as before (W-12m)", () => {
    const callers = ["src/app/me/ads/new/page.tsx", "src/app/me/profile/page.tsx", "src/app/me/requests/new/page.tsx"];
    for (const f of callers) {
      const src = webapp(f);
      expect(src, f).toContain("currentMe()");
      expect(src, f).not.toMatch(/currentMe\([^)]/);
    }
  });

  // The property composer adds ONE thing since phase 2: the count of the visitor's ads waiting for review, which the
  // app's form says first (83ddc56a, the cap of five), bounded by the cap, in the same transaction.
  it("and the property composer the cap's count alone", () => {
    const src = webapp("src/app/me/properties/new/page.tsx");
    expect(src.match(/currentMe\(/g)).toHaveLength(1);
    expect(src).toMatch(/currentMe\(async \(tx\) => \{\s*const \{ rows: \[waiting\] \} = await tx\.query\(PROPERTY_PENDING_CAP_SQL, \[MAX_PENDING_PROPERTIES\]\);\s*return Number\(waiting\?\.n \?\? 0\);\s*\}\);/);
  });
});

describe("the hub (/me)", () => {
  const page = webapp("src/app/me/page.tsx");
  const api = page.slice(page.indexOf("async function apiHub()"), page.indexOf("export default async function MePage()"));
  const firebase = page.slice(page.indexOf("async function firebaseHub()"), page.indexOf("async function apiHub()"));

  it("takes its data from the build's sign-in, and sends a visitor who has none to /login", () => {
    expect(page).toContain('const hub = signInFrom(process.env) === "api" ? await apiHub() : await firebaseHub();');
    expect(page).toContain('if (!hub) redirect("/login?next=%2Fme");');
  });

  it("on the new backend: name, city, phone, badge and gate from currentMe, and the moderators' link from the list in the same read (W-12m)", () => {
    expect(api).toContain("const found = await currentMe((tx) => moderatorStanding(tx));");
    expect(api).toContain("location: me.city?.name ?? \"\",");
    expect(api).not.toContain("moderator: false,");
    expect(api).not.toMatch(/adminDb|currentPhone|getContractor|isModerator\(/);
  });

  it("draws the link for a moderator on the list, stepped up or not — never for the step-up alone (W-12 F0's shape)", () => {
    expect(api).toContain('moderator: standing === "listed" || standing === "elevated",');
    // B1's isModerator is the step-up: read as membership, a moderator not stepped up would lose the way in.
    expect(api).not.toMatch(/me\.isModerator|readMe/);
  });

  it("Firebase's branch reads what the page read before", () => {
    for (const kept of ["await currentPhone()", "await getContractor(phone)", 'adminDb().doc("config/nafath")', "moderator: isModerator(phone),"]) {
      expect(firebase, kept).toContain(kept);
    }
  });
});
