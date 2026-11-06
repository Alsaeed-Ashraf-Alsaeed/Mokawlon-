// منصة مقاولون — a contractor's verification request sent to the new backend (VERIFY-API), in the app's order and
// words (mobile-app/lib/logic/users_cubit/user_cubit.dart's submit, its API build): the number's shape, then a photo,
// then the photo re-encoded at its full size alone and uploaded as the private `verification_doc` (U1, one PUT, U2),
// then P1 (`PUT /me/verification`) with the digits alone and the upload's id.
//
// P1 runs the server's own number check and answers a bad number with a `rejected` request and its note, not a
// refusal: that is a sent request, and the form shows the note as its error, as the app does.
//
// The steps come in as arguments so each path is tested without a browser; the form passes nothing.
import { apiRequest, type ApiResult } from "@/lib/api/client";
import { apiMessage } from "@/lib/api/messages";
import { uploadVerificationDocument, type DocumentBytes } from "@/lib/api/uploads";
import { fullOnlyPhoto, type FullOnly } from "@/lib/photoLadder";
import { normaliseNumber, numberProblem, type VerificationDocument, type VerificationStatus } from "@/lib/models/verification";

export interface VerificationInput {
  document: VerificationDocument;
  number: string;
  photo: Blob | null;
}

/** What came of it: the request as P1 left it (pending, or rejected with the server's note), or the sentence to show.
 *  `notice`: the account is verified already (P1's 409 `already_verified`, 0359), so the card turns to verified and
 *  says so in place of «تم إرسال طلب التوثيق». */
export type Sent = { ok: true; status: VerificationStatus; note: string; notice?: string } | { ok: false; message: string };

export interface VerificationSteps {
  encode: (photo: Blob) => Promise<FullOnly>;
  upload: (doc: DocumentBytes) => Promise<ApiResult<{ id: string }>>;
  file: (body: { document: VerificationDocument; documentNumber: string; uploadId: string }) => Promise<ApiResult<{ status?: unknown; note?: unknown }>>;
}

const STEPS: VerificationSteps = {
  encode: fullOnlyPhoto,
  upload: (doc) => uploadVerificationDocument(doc),
  file: (body) => apiRequest("PUT", "/me/verification", body),
};

/** The app's own sentences where its table has none: P1 refused to an account with no contractor profile (the cubit's
 *  override of `not_a_contractor`), and a failure that is no API answer at all, while uploading or while sending. */
export const NOT_A_CONTRACTOR = "التوثيق متاح للمقاولين فقط";
export const NO_PHOTO = "برجاء إرفاق صورة الوثيقة";
export const UPLOAD_BROKE = "تعذر رفع صورة الوثيقة، حاول مرة أخرى";
export const SEND_BROKE = "تعذر إرسال الطلب، حاول مرة أخرى";

export async function sendVerification(input: VerificationInput, steps: VerificationSteps = STEPS): Promise<Sent> {
  const problem = numberProblem(input.number, input.document);
  if (problem) return { ok: false, message: problem };
  if (!input.photo) return { ok: false, message: NO_PHOTO };

  let uploadId: string;
  try {
    const encoded = await steps.encode(input.photo);
    if (!encoded.ok) return { ok: false, message: apiMessage({ code: encoded.code }) };
    const up = await steps.upload({ contentType: encoded.contentType, full: encoded.full });
    if (!up.ok) return { ok: false, message: apiMessage(up.error) };
    uploadId = up.data.id;
  } catch {
    return { ok: false, message: UPLOAD_BROKE };
  }

  try {
    const filed = await steps.file({ document: input.document, documentNumber: normaliseNumber(input.number), uploadId });
    if (!filed.ok) {
      // A form loaded while the request stood refused, and the account verified since from another device (rev11's
      // FEATURE REVIEW 23, F-1): the badge stands, so the page takes the state P1 names, as a 404 on a removal is done.
      if (filed.error.code === "conflict" && filed.error.reason === "already_verified") {
        return { ok: true, status: "verified", note: "", notice: apiMessage(filed.error) };
      }
      return { ok: false, message: filed.error.reason === "not_a_contractor" ? NOT_A_CONTRACTOR : apiMessage(filed.error) };
    }
    const status = filed.data.status === "rejected" ? "rejected" : "pending";
    return { ok: true, status, note: typeof filed.data.note === "string" ? filed.data.note : "" };
  } catch {
    return { ok: false, message: SEND_BROKE };
  }
}
