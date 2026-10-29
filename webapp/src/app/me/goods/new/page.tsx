// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { currentMe } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { getListing } from "@/lib/data/listings";
import type { Listing } from "@/lib/models/listing";
import { ListingForm } from "@/components/me/ListingForm";
import { MeShell } from "@/components/me/MeShell";

export const dynamic = "force-dynamic";

/** What the composer is drawn with, from whichever sign-in this build runs. */
interface Composer {
  /** The seller's own number: the contact field starts with it, as the app's form does in both builds. */
  phone: string;
  existing: Listing | undefined;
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
 * with the signed-in number. The API knows the seller by the sign-in, so nothing is snapshotted. `?edit=` opens the
 * composer as a new listing until W-13b reads the listing as its owner.
 */
async function apiComposer(): Promise<Composer | null> {
  const found = await currentMe();
  if (!found) return null;
  return { phone: found.me.phone ?? "", existing: undefined };
}

/**
 * The marketplace composer, new and edit.
 *
 * Unlike the old `goods` form, an edit RE-ENTERS REVIEW. The rules refuse a
 * content edit that does not set `status` back to `pending`, so an approved
 * listing cannot be edited into something nobody reviewed; on the new backend
 * `trg_listings_publish` does the same.
 */
type Params = { searchParams: Promise<{ edit?: string | string[] }> };

export default async function NewListingPage({ searchParams }: Params) {
  // Taken as one string or not at all: a repeated ?edit= names no one listing.
  const { edit: raw } = await searchParams;
  const edit = typeof raw === "string" ? raw : undefined;
  const composer = signInFrom(process.env) === "api" ? await apiComposer() : await firebaseComposer(edit);
  if (!composer) redirect("/login?next=%2Fme%2Fgoods%2Fnew");
  const { phone, existing } = composer;

  return (
    <MeShell
      title={existing ? "تعديل العرض" : "عرض جديد في السوق"}
      lede="اعرض مواد أو معدات على المقاولين الذين يبحثون عنها في مدينتك. يُراجع كل عرض قبل نشره."
    >
      <ListingForm phone={phone} existing={existing} />
    </MeShell>
  );
}
