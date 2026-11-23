// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * النفاذ الوطني الموحد, on the browser side.
 *
 * The things that live here are together because the app has to agree with each
 * word for word: the Arabic copy and what each server refusal means. When the
 * introduction is asked is the home's (components/me/nafath/NafathPrompt.tsx,
 * lib/nafathMfa.ts), as the app asks it on its home.
 *
 * The Dart half is `mobile-app/lib/data/nafath/nafath_gate.dart`. KEEP THE TWO
 * IN SYNC — `AGENTS.md` requires the same screens, the same validation and the
 * same Arabic on both, and a verification that reads differently depending on
 * which one somebody opened is the failure that rule exists to prevent.
 */

/**
 * Whether publishing and contacting currently require verification: every publish and every contact since 0498 (the
 * server refuses them `403 forbidden {reason: nafath_required}` to an account Nafath has not verified while it is on).
 */
export interface NafathGate {
  /** `/config/nafath.requiredForPublishers`. Absent or false ⇒ nothing is
   *  asked. On since the app's c4013f8db (after-migrate.sql S4). */
  requiredForPublishers: boolean;
}

export const GATE_OFF: NafathGate = { requiredForPublishers: false };

/**
 * Reads the gate from a `/config/nafath` document.
 *
 * PURE, and separated from the fetch on purpose — `app_version_gate.dart` does
 * the same, and for the same reason: every malformed shape is then testable
 * without a network.
 *
 * Every failure path returns "off". A document we cannot read must not be able
 * to stop every publisher on the platform, and off is the state the feature
 * ships in.
 */
export function gateFrom(data: unknown): NafathGate {
  if (!data || typeof data !== "object") return GATE_OFF;
  const raw = (data as Record<string, unknown>).requiredForPublishers;
  return { requiredForPublishers: raw === true };
}

/**
 * Reads the badge off a `users/{phone}` document.
 *
 * `=== true`, NOT `asBool`. The lenient parse is right for a field somebody
 * might type into the Firebase console; this one is the flag that lets an
 * account publish a regulated property advertisement, it is only ever written
 * as a real boolean by `nafathCallback`, and `firestore.rules` reads it as
 * `data.nafathVerified == true`. A client that granted the badge for the
 * STRING `"true"` would show a verified badge on an account the rules refuse —
 * the product claiming the state vouched for somebody it did not.
 *
 * The Dart half does the same, in `UserModel.fromJson`.
 */
export function badgeFrom(raw: unknown): boolean {
  return raw === true;
}

// ------------------------------------------------------------------- copy

/**
 * Nafath is NOT OPEN YET (the app's `kNafathComingSoon`, nafath_gate.dart; the owner, 12 Nov 2026: «not open yet»). While it
 * is true the account's card says so — «قريبًا» and the owner's line — and offers no button, so nobody is sent to a start the
 * server answers with `not_configured`. False since the app's ff096127a opened Nafath; it changes with the app's.
 */
export const NAFATH_COMING_SOON = false;

/** The word on the card while Nafath is not open (`kNafathSoonWord`). */
export const NAFATH_SOON_WORD = "قريبًا";

/** The line under the title while Nafath is not open: the owner's words (`kNafathSoonLine`). */
export const NAFATH_SOON_LINE = "التوثيق عبر النفاذ الوطني سيتوفر قريبًا";

/**
 * Why the Nafath sheet opened over a door that publishes or contacts, said on its national id's step (the app's
 * `kNafathFirstLine`, nafath_guard.dart; the sheet's `why`). The home, «حسابي» and the property form say it themselves.
 */
export const NAFATH_FIRST_LINE =
  "لا يمكن النشر أو التواصل مع أحد على المنصة قبل توثيق هويتك عبر النفاذ الوطني. يكفي التوثيق مرة واحدة، ونكمل بعده من حيث توقفت.";

/**
 * What the banner, the prompt and the publish gate say.
 *
 * Two states, because saying "you must verify to publish" while the gate is off
 * would be the product lying about itself — and the gate is off today and will
 * be until Elm/TCC issue credentials. A third, `soon`, rides on the gate-off words only, as the app's NafathCopy.of: while
 * Nafath is not open the card says so and has no button. A gate that is ON means the server has Nafath working, so its
 * words are never replaced by it.
 */
export function nafathCopy(gate: NafathGate, soon: boolean = NAFATH_COMING_SOON) {
  return gate.requiredForPublishers
    ? {
        title: "التوثيق عبر النفاذ الوطني مطلوب",
        // Every publish and every contact since 0498 (the app's c4013f8db; the owner, 20 Nov 2026: «no one can publish a
        // project or a good or contacting anyone without nafath verficatIon»), no longer property adverts alone.
        body:
          "لا يمكن النشر أو التواصل مع أحد على المنصة قبل توثيق هويتك " +
          "عبر النفاذ الوطني الموحد. وثّق هويتك مرة واحدة لتتمكن من النشر " +
          "والتواصل.",
        cta: "وثّق هويتك عبر النفاذ",
        blocked:
          "لا يمكن النشر أو التواصل قبل توثيق هويتك عبر النفاذ الوطني الموحد.",
        soon: false,
      }
    : soon
      ? {
          title: "وثّق هويتك عبر النفاذ الوطني",
          body: NAFATH_SOON_LINE,
          cta: "وثّق هويتك عبر النفاذ",
          blocked: "",
          soon: true,
        }
      : {
          title: "وثّق هويتك عبر النفاذ الوطني",
          // The app's open words (NafathCopy.of with kNafathComingSoon false, ff096127): Nafath is open on the new
          // backend, through تطبيق نفاذ.
          body:
            "وثّق هويتك مرة واحدة عبر تطبيق نفاذ، لتظهر علامة «موثّق عبر نفاذ» " +
            "على حسابك وتتمكن من نشر الإعلانات العقارية.",
          cta: "وثّق هويتك عبر النفاذ",
          blocked: "",
          soon: false,
        };
}

/**
 * The server's refusal vocabulary, in Arabic.
 *
 * The strings on the left are what `nafathStart` puts in the `HttpsError`
 * message and what `nafathCallback` puts in `?nafath=`. Transcribed rather than
 * imported because the function and the browser do not share a module — the
 * same arrangement `OtpErrorCode` already has in `lib/auth/otp.ts`.
 */
export const NAFATH_MESSAGE: Record<string, string> = {
  // The site's panel draws no sentence for `ok`, on either build: the badge says it (NafathPanel).
  ok: "تم توثيق هويتك عبر النفاذ الوطني بنجاح.",

  // Not configured is the honest state today, and will be until the
  // credentials exist. It must not read like a fault on the user's side.
  not_configured:
    "خدمة التوثيق عبر النفاذ الوطني غير متاحة حالياً. نعمل على استكمال الربط.",
  too_many_attempts: "حاولت كثيراً. انتظر قليلاً ثم أعد المحاولة.",

  // `nafathStart` could not open a transaction — Firestore blinked — or the
  // panel's engine did not load. The one refusal on this list where trying
  // again IS the right advice, so it says so rather than borrowing the "we have
  // not finished the integration" wording.
  start_failed: "تعذر بدء التوثيق. حاول مرة أخرى بعد قليل.",

  // The user pressed «إلغاء» on the consent screen. NOT an error, and showing
  // one for a choice somebody made deliberately reads as the product failing
  // at the moment it obeyed. Rendered as a plain notice, not in red — see
  // `isNafathFailure`.
  cancelled: "أُلغي التوثيق. يمكنك المحاولة متى شئت.",

  unknown_state: "انتهت جلسة التوثيق. ابدأ من جديد.",
  state_used: "تم استخدام هذه الجلسة من قبل. ابدأ من جديد.",
  state_expired: "انتهت مهلة التوثيق. ابدأ من جديد.",
  nonce_mismatch: "تعذر التحقق من جلسة التوثيق. ابدأ من جديد.",
  bad_request: "طلب غير مكتمل.",
  bad_code: "تعذر التحقق من استجابة النفاذ.",

  // The claims came back but carried nothing we could read as رقم الهوية.
  no_identity: "لم نستلم رقم هوية صالحاً من النفاذ الوطني.",

  // One identity, one account — the case the reverse index exists for.
  identity_taken:
    "هذه الهوية موثقة على حساب آخر. لا يمكن توثيق أكثر من حساب بهوية واحدة.",

  error: "تعذر إكمال التوثيق. حاول مرة أخرى.",
};

/**
 * Whether an outcome should be drawn as a failure.
 *
 * `ok` and `cancelled` are the two that must not be: one succeeded and the
 * other is what the user asked for. Everything else went wrong.
 */
export function isNafathFailure(code: string | null | undefined): boolean {
  if (!code) return false;
  return code !== "ok" && code !== "cancelled";
}

export function nafathMessage(code: string | null | undefined): string {
  if (!code) return "";
  return NAFATH_MESSAGE[code] ?? NAFATH_MESSAGE.error;
}

/** The spellings the API takes as turning its mock on: `MOCK_OPT_IN` in backend/api/src/nafath-provider.ts. */
export const API_MOCK_OPT_IN: ReadonlySet<string> = new Set(["1", "true", "yes"]);

/**
 * Whether the stand-in consent screen (`/nafath/mock`) exists: where the server this build starts a verification on
 * runs its mock, by THAT server's own rule, so the screen and the mock exist together. On Firebase, `providerFor`
 * (backend/functions/nafath.js) takes any value of `NAFATH_ALLOW_MOCK` as permission; on the new backend,
 * `providerFromEnv` takes only 1, true or yes, and any other value is off (`0` and `false` included). One reading of the
 * variable on both builds would show the screen where the mock is off, or hide it where the mock is on (the W-3d
 * review's F1).
 */
export function mockConsentAllowed(env: Record<string, string | undefined>, signIn: "firebase" | "api"): boolean {
  if (signIn === "api") return API_MOCK_OPT_IN.has(String(env.NAFATH_ALLOW_MOCK ?? "").trim().toLowerCase());
  return Boolean(env.NAFATH_ALLOW_MOCK);
}

/**
 * Turns a callable's failure into one of {@link NAFATH_MESSAGE}'s codes.
 *
 * The interesting case is `functions/not-found`: the callable is not deployed.
 * That is the same fact as `not_configured` from the user's side, and it is
 * what a device actually showed before the functions went out. It must NOT
 * fall through to «حاول مرة أخرى» — retrying a function that does not exist
 * cannot work, and telling somebody to retry is the product blaming them for
 * our own unfinished state.
 *
 * PURE, so the mapping is testable without a Firebase.
 */
export function startFailureCode(err: {
  message?: string;
  code?: string;
} | null | undefined): string {
  const message = err?.message ?? "";
  if (message && message in NAFATH_MESSAGE) return message;

  const code = err?.code ?? "";
  // `httpsCallable` prefixes the class with the Firebase ERROR CODE namespace,
  // not a directory. A repo reorganisation has rewritten this prefix twice —
  // once in the error codes the test feeds in, once in the sentence describing
  // them — and BOTH WERE CAUGHT BEFORE COMMITTING, so the history holds no trace
  // and `git log -S` will not corroborate this. That is the useful half: the
  // danger window for this file is the working tree, not review.
  //
  // THE REGEX BELOW IS PARTLY SELF-PROTECTING and the danger is not where the
  // previous version of this comment said it was. There are no error-code
  // literals in this file — the comparisons are against BARE codes — so the only
  // corruptible target is the strip itself, and it is written `functions\/`,
  // which a sweep matching a literal `functions/` does not match.
  //
  // A ONE-SIDED CORRUPTION IS ALREADY CAUGHT: `nafath.test.ts` feeds real codes
  // through this function, and three of its four assertions go red if the strip
  // stops matching. `mokawlon-2f` measured that rather than assuming it.
  //
  // What is silent is a BOTH-SIDED one. The test's inputs are themselves
  // path-shaped literals, in a file the same sweep demonstrably edits — so a
  // pass that rewrites this regex AND those fixtures leaves the strip and the
  // input agreeing with each other while production, which receives the real
  // prefix from Firebase, falls through to a generic error. The fixture and the
  // thing it guards move together and the oracle cannot testify. Guarded by
  // building that fixture from a non-path-shaped constant, and by asserting the
  // strip's SHAPE rather than a copy of the data — see the test named for it.
  const bare = code.replace(/^functions\//, "");
  if (bare === "not-found" || bare === "failed-precondition") {
    return "not_configured";
  }
  if (bare === "resource-exhausted") return "too_many_attempts";
  return "error";
}

// ----------------------------------------------------------------- the dot

/**
 * A display-only cookie carrying whether this account holds the badge.
 *
 * The header (`AccountMenu`) draws the red dot, and it is on **every** page
 * including the static ones. It deliberately holds no Firebase — reading the
 * badge from Firestore there would pull the 668 KB SDK into pages that never
 * touch a database, which is the exact regression the `mokawlon_uid` cookie
 * exists to prevent. So the badge travels the same way, under the same terms:
 *
 * **It carries no authority.** Forging it gets you a header without a dot.
 * Every decision that matters — the banner, the introduction, the publish gate — is
 * made from `users/{phone}.nafathVerified` server-side or by `firestore.rules`.
 *
 * Three states, and the third is the one worth naming: absent means *unknown*,
 * not *unverified*. A session minted before this cookie existed must not be
 * accused of being unverified, so absent draws nothing.
 */
export const NAFATH_COOKIE = "mokawlon_nafath";

/** PURE. `"0"` — and only `"0"` — is a dot. */
export function dotFromCookie(raw: string | null | undefined): boolean {
  return raw === "0";
}

/** Reads {@link NAFATH_COOKIE} out of a `document.cookie` string. */
export function nafathCookieValue(jar: string): string | null {
  const m = jar.match(/(?:^|;\s*)mokawlon_nafath=([^;]*)/);
  return m ? decodeURIComponent(m[1]) : null;
}

/**
 * Updates the cookie from the browser, after a verification succeeds.
 *
 * The cookie is written at sign-in, so without this a freshly verified user
 * keeps the dot until their next sign-in — 14 days of the product telling them
 * they have not done the thing they just did.
 */
export function markNafathCookie(verified: boolean): void {
  try {
    const secure = location.protocol === "https:" ? "; secure" : "";
    document.cookie =
      `${NAFATH_COOKIE}=${verified ? "1" : "0"}; path=/; max-age=1209600` +
      `; samesite=lax${secure}`;
  } catch {
    /* the dot is cosmetic; never let it throw into a render */
  }
}
