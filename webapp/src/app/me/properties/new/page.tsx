// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { getContractor } from "@/lib/data/contractors";
import { getProperty } from "@/lib/data/properties";
import { adminDb } from "@/lib/firebase/admin";
import { MeShell } from "@/components/me/MeShell";
import { PropertyForm } from "@/components/properties/PropertyForm";
import { NafathBanner, NafathPublishBlock } from "@/components/me/NafathNotice";
import { GATE_OFF, badgeFrom, gateFrom } from "@/lib/nafath";

export const dynamic = "force-dynamic";

type Search = Promise<{ edit?: string }>;

/**
 * The composer, and — with `?edit=` — the resubmit/renew flow. The owner's
 * name and photo are snapshotted into the listing at publish time, exactly
 * as the ad composer does; an edit of somebody else's listing is refused
 * here before the rules refuse the write.
 */
export default async function NewPropertyPage({
  searchParams,
}: {
  searchParams: Search;
}) {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fproperties%2Fnew");

  const { edit } = await searchParams;
  const existing = edit ? await getProperty(edit) : null;
  const digits = (s: string) => s.replace(/\D/g, "");
  const editable =
    existing && digits(existing.ownerPhone) === digits(phone) ? existing : null;

  const me = await getContractor(phone);

  // النفاذ: the user document was already read here whenever the author has no
  // contractor profile; now it is read always, because the badge lives on it
  // and this is the one screen whose outcome depends on it. The gate is the
  // second read, and it is confined to this screen and `/me/nafath` — the 99%
  // of sessions that never open the composer pay for neither.
  const [userSnap, gateSnap] = await Promise.all([
    adminDb().collection("users").doc(phone).get(),
    adminDb().doc("config/nafath").get().catch(() => null),
  ]);
  const v = (userSnap.data() ?? {}) as Record<string, unknown>;
  const nafathVerified = badgeFrom(v.nafathVerified);
  const nafathGate = gateSnap?.exists ? gateFrom(gateSnap.data()) : GATE_OFF;

  let name = me?.name ?? "";
  let image = me?.imageUrl ?? "";
  if (!me) {
    name = typeof v.name === "string" ? v.name : "";
    image = typeof v.imageUrl === "string" ? v.imageUrl : "";
  }

  // Refused before the form is drawn, and refused again by `firestore.rules`
  // for anyone who skips the page. This check is courtesy; that one is the
  // enforcement — so it must not be STRICTER than the enforcement.
  //
  // `!editable` is the whole of that. `publisherIdentityOk()` guards
  // `properties` **create** and nothing else, deliberately: whether advertisers
  // who already published must be retired or grandfathered is REGA's call, not
  // ours (`TODO.md` task 75), and create-only means the default is
  // grandfathered. Blocking here on an edit would answer that question by
  // accident, in the strictest direction — and `?edit=` is also the RENEW
  // flow, so it would leave an unverified advertiser unable to renew a licence
  // that had lapsed while still being told the listing is theirs.
  const blocked =
    !editable && nafathGate.requiredForPublishers && !nafathVerified;

  return (
    <MeShell
      title={editable ? "تعديل الإعلان العقاري" : "إضافة عقار"}
      lede="يُراجع كل إعلان قبل نشره، ويشترط النظام رقم ترخيص إعلان من الهيئة العامة للعقار لكل إعلان (عدا إعلانات «مطلوب»)."
    >
      <div>
        {blocked ? (
          <NafathPublishBlock gate={nafathGate} />
        ) : (
        <>
        <NafathBanner verified={nafathVerified} gate={nafathGate} />
        <PropertyForm
          phone={phone}
          ownerName={name}
          ownerImageUrl={image}
          existing={editable ?? undefined}
        />
        </>
        )}
      </div>
    </MeShell>
  );
}
