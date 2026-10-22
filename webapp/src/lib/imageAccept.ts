// منصة مقاولون — the image types a file picker offers. In a module of its own, with no imports, so a form can name
// them without loading what uploads (`./uploadImage`, which brings Firebase's storage SDK with it): the profile
// editor of a build for the new backend draws no picker yet and must not download that SDK for the constant (W-2b).

/** The rules accept `image/*` only, so anything else fails at the bucket. */
export const ACCEPTED = "image/jpeg,image/png,image/webp,image/gif";
