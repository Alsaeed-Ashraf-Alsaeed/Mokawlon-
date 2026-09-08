// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { getListing } from "@/lib/data/listings";
import { ListingForm } from "@/components/me/ListingForm";
import { MeShell } from "@/components/me/MeShell";

export const dynamic = "force-dynamic";

/**
 * The marketplace composer, new and edit.
 *
 * `?edit=<id>` loads one of the caller's own listings — the ownership check is
 * against the phone on the session cookie, never a value in the URL, so the
 * query string can only ever reach a listing you already own.
 *
 * Unlike the old `goods` form, an edit RE-ENTERS REVIEW. The rules refuse a
 * content edit that does not set `status` back to `pending`, so an approved
 * listing cannot be edited into something nobody reviewed.
 */
type Params = { searchParams: Promise<{ edit?: string }> };

export default async function NewListingPage({ searchParams }: Params) {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fgoods%2Fnew");

  const editId = (await searchParams).edit;
  const found = editId ? await getListing(editId) : null;
  // Scoped by the session, not the URL. A listing that is not the caller's is
  // treated as absent rather than refused, which says nothing about whether it
  // exists.
  const existing = found && found.ownerPhone === phone ? found : undefined;

  return (
    <MeShell
      title={existing ? "تعديل العرض" : "عرض جديد في السوق"}
      lede="اعرض مواد أو معدات على المقاولين الذين يبحثون عنها في مدينتك. يُراجع كل عرض قبل نشره."
    >
      <ListingForm phone={phone} existing={existing} />
    </MeShell>
  );
}
