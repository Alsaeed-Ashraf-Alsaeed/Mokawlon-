// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The picture of a person who has none of their own, by who they are here (the app's 242a6c549, the path walk of 22 Nov 2026, item
// 13: «Mikael 2's photo differs between the two phones»). He had no photo at all; his own page drew the contractor's stock picture
// and the customer's offers drew the CUSTOMER's, which read as an older photo of the same man. One picture per role, named here and
// nowhere else: the worker holding plans for a contractor, the man in the white thobe for a customer (remote_image.dart's
// kContractorPictureAsset / kCustomerPictureAsset, the welcome screen's two roles). Every avatar that knows its person's role draws
// through personPhoto, so the same person is the same picture on every page. An avatar whose role is unknown (a rater, a replier,
// an ad's publisher, a chat's other party, a moderator's row) keeps what it draws: the app keeps the person icon or the letter.
//
// The two files are the app's mobile-app/assets/images/const.png (594x700, 227 KB) and owner1.png (512x550, 76 KB), each cut to 320
// wide as WebP (13 KB and 8 KB): the largest avatar the site draws is 144 px, so 320 is its 2x with room for the photo ladder.
import { safeImageUrl } from "@/lib/safe";

/** Who a person is on the site: the two roles of an account. */
export type PersonRole = "contractor" | "customer";

export const CONTRACTOR_PICTURE = "/people/contractor.webp";
export const CUSTOMER_PICTURE = "/people/customer.webp";

/** The role's stock picture (the app's personPictureAsset). */
export function personPicture(role: PersonRole): string {
  return role === "contractor" ? CONTRACTOR_PICTURE : CUSTOMER_PICTURE;
}

/** A person's photo as the site draws it: their own address where the site serves it, else their role's picture. */
export function personPhoto(url: string | null | undefined, role: PersonRole): string {
  return safeImageUrl(url, personPicture(role));
}

/** A profile's `kind` ('contractor', or anything else the server calls a customer) as a role. */
export function roleOfKind(kind: string | null | undefined): PersonRole {
  return kind === "contractor" ? "contractor" : "customer";
}
