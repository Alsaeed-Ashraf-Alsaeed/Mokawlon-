// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { adminDb } from "@/lib/firebase/admin";
import { getGood } from "@/lib/data/goods";
import { GoodForm } from "@/components/me/GoodForm";
import { MeShell } from "@/components/me/MeShell";

export const dynamic = "force-dynamic";

/**
 * The marketplace composer, new and edit.
 *
 * `?edit=<date>` loads one of the caller's own listings — scoped by the phone
 * on the session cookie, never by a value in the URL, so the query string can
 * only ever reach a listing you already own. Unlike a property, editing a
 * listing does not re-enter review: `goods` has no `status` field and no
 * moderation queue, which is the app's behaviour too.
 */
type Params = { searchParams: Promise<{ edit?: string }> };

export default async function NewGoodPage({ searchParams }: Params) {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fgoods%2Fnew");

  const editDate = (await searchParams).edit;
  const existing = editDate ? await getGood(phone, editDate) : null;

  // The seller's display name is snapshotted onto the listing at publish time,
  // as the app's `user` field is — one read here, none per row on the board.
  const snap = await adminDb().collection("users").doc(phone).get();
  const v = (snap.data() ?? {}) as Record<string, unknown>;
  const sellerName = typeof v.name === "string" ? v.name : "";

  return (
    <MeShell
      title={existing ? "تعديل الإعلان" : "إعلان جديد في السوق"}
      lede="اعرض مواد أو معدات على المقاولين الذين يتصفحون سوق المواد في مدينتك."
    >
      <GoodForm phone={phone} sellerName={sellerName} existing={existing} />
    </MeShell>
  );
}
