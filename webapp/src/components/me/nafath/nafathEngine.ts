// منصة مقاولون — what «توثيق الهوية عبر النفاذ» asks of the sign-in the build runs (W-3d): an address to send the browser
// to, or the refusal's code in NAFATH_MESSAGE's terms (lib/nafath.ts). Firebase's engine asks the nafathStart function,
// loaded by nafathChoice.ts; a build for the new backend verifies through the Nafath sheet instead and loads none. The
// engine decides nothing: every refusal is the server's.

/** A refusal by its code; with `message` where the refusal is not the verification's but the sign-in's own (an ended
 *  one, on the new backend), said in the sign-in's words rather than NAFATH_MESSAGE's. */
export type Started = { ok: true; authorizeUrl: string } | { ok: false; code: string; message?: string };

export interface NafathEngine {
  /** A verification begun for the signed-in account: where to send the browser, or why not. */
  start(): Promise<Started>;
}
