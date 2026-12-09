// منصة مقاولون — the version of each legal text this site shows, as app_config.legal names it (0170): `terms-` or
// `privacy-` and the first twelve hex digits of the SHA-256 of the text in `./generated/legal` (TERMS, PRIVACY), the
// words /terms and /privacy publish. A sign-up on the new backend sends both with A3, which records the acceptance by
// them and refuses a version that is not the published one (`legal_changed`).
//
// Written out, not computed: the sign-up's bundle would otherwise carry both texts to name them.
// generatedDrift.test.ts holds each to its text, and the database's test holds the published versions to the same
// texts, so an edit to a text is red until its version here moves, and red there until a migration publishes it.

/** The two texts a sign-up accepts, each by the version shown. */
export type LegalVersions = { readonly terms: string; readonly privacy: string };

export const LEGAL_VERSIONS: LegalVersions = { terms: "terms-4f37db849dfa", privacy: "privacy-f79c4d4cf2c8" };
