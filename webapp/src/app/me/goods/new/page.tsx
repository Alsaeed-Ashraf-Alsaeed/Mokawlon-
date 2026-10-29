// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor, currentMe } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { getListing } from "@/lib/data/listings";
import type { Listing } from "@/lib/models/listing";
import { listingFromMine } from "@/lib/data/myListingDetail";
import { photosOnce } from "@/lib/data/myPropertyDetail";
import { UUID_PATTERN } from "../../../../../../backend/core/src/ids.ts";
import { myListing } from "../../../../../../backend/core/src/listing-write.ts";
import { readMe } from "../../../../../../backend/core/src/me.ts";
import { placeCatalogue, placeNamesOf } from "../../../../../../backend/core/src/places.ts";
import { ListingForm } from "@/components/me/ListingForm";
import { MeShell } from "@/components/me/MeShell";

export const dynamic = "force-dynamic";

/** A listing's id as the API takes one (core's UUID_PATTERN, which H5 and GET /me/listings/:id check before their query). */
const AN_ID = new RegExp(UUID_PATTERN);

/** What the composer is drawn with, from whichever sign-in this build runs. */
interface Composer {
  /** The seller's own number: the contact field starts with it, as the app's form does in both builds. */
  phone: string;
  existing: Listing | undefined;
  /** On the new backend, the upload behind each of the edited listing's photos, by its address. */
  existingUploads?: Record<string, string>;
}

/**
 * Firebase's: `?edit=<id>` loads one of the caller's own listings — the
 * ownership check is against the phone on the session cookie, never a value
 * in the URL, so the query string can only ever reach a listing you already
 * own. A listing that is not the caller's is treated as absent rather than
 * refused, which says nothing about whether it exists.
 */
async function firebaseComposer(edit: string | undefined): Promise<Composer | null> {
  const phone = await currentPhone();
  if (!phone) return null;
  const found = edit ? await getListing(edit) : null;
  return { phone, existing: found && found.ownerPhone === phone ? found : undefined };
}

/**
 * The same on the new backend (W-13a): the account in one read as the signed-in visitor (`currentMe`, W-2a), whose
 * number the contact field starts with — on the seller's own page, to the seller — as the app's API build starts it
 * with the signed-in number. The API knows the seller by the sign-in, so nothing is snapshotted. With `?edit=` (W-13b),
 * the listing as its owner too, in the same transaction (core's myListing, the API's GET /me/listings/:id): a listing
 * that is not the visitor's — someone else's, withdrawn, none — reads as none, and the composer opens as a new one, as
 * Firebase's page does; its place by the catalogue's names, and the upload behind each photo.
 */
async function apiComposer(edit: string | undefined): Promise<Composer | null> {
  // Anything that is not a listing's id — a Firebase-era edit link's twenty characters, a mistyped address — names no
  // listing of the visitor's, and reads as none: bound unchecked, Postgres would refuse it inside the transaction and
  // the page would fail (the W-2j review's F2, on the property composer).
  if (!edit || !AN_ID.test(edit)) {
    const found = await currentMe();
    if (!found) return null;
    return { phone: found.me.phone ?? "", existing: undefined };
  }
  const found = await asVisitor(async (tx) => {
    const me = await readMe(tx);
    const mine = await myListing(tx, edit);
    const place = mine ? placeNamesOf(await placeCatalogue(tx), mine) : null;
    return { me, mine, place };
  });
  if (!found?.value.me) return null;
  const { me, mine, place } = found.value;
  return {
    phone: me.phone ?? "",
    existing: mine && place ? listingFromMine(mine, place) : undefined,
    existingUploads: Object.fromEntries(photosOnce(mine?.photos ?? []).flatMap((p) => (p.uploadId ? [[p.url, p.uploadId]] : []))),
  };
}

/**
 * The marketplace composer, new and edit.
 *
 * Unlike the old `goods` form, an edit RE-ENTERS REVIEW. The rules refuse a
 * content edit that does not set `status` back to `pending`, so an approved
 * listing cannot be edited into something nobody reviewed; on the new backend
 * `trg_listings_publish` does the same for the row, and the gallery's door for
 * its photographs, which are not in the row (0347, W-13c).
 */
type Params = { searchParams: Promise<{ edit?: string | string[] }> };

export default async function NewListingPage({ searchParams }: Params) {
  // Taken as one string or not at all: a repeated ?edit= names no one listing.
  const { edit: raw } = await searchParams;
  const edit = typeof raw === "string" ? raw : undefined;
  const composer = signInFrom(process.env) === "api" ? await apiComposer(edit) : await firebaseComposer(edit);
  if (!composer) redirect("/login?next=%2Fme%2Fgoods%2Fnew");
  const { phone, existing, existingUploads } = composer;

  return (
    <MeShell
      title={existing ? "تعديل العرض" : "عرض جديد في السوق"}
      lede="اعرض مواد أو معدات على المقاولين الذين يبحثون عنها في مدينتك. يُراجع كل عرض قبل نشره."
    >
      <ListingForm phone={phone} existing={existing} existingUploads={existingUploads} />
    </MeShell>
  );
}
