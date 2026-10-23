// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { currentMe } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { getContractor } from "@/lib/data/contractors";
import { getProperty } from "@/lib/data/properties";
import { adminDb } from "@/lib/firebase/admin";
import type { Property } from "@/lib/models/property";
import { MeShell } from "@/components/me/MeShell";
import { PropertyForm } from "@/components/properties/PropertyForm";
import type { PropertyOwner } from "@/components/properties/propertyEngine";
import { NafathBanner, NafathPublishBlock } from "@/components/me/NafathNotice";
import { GATE_OFF, badgeFrom, gateFrom, type NafathGate } from "@/lib/nafath";

export const dynamic = "force-dynamic";

type Search = Promise<{ edit?: string }>;

/** What the composer is drawn with, from whichever sign-in this build runs. */
interface Composer {
  /** The advertiser's own number, for the contact field. */
  phone: string;
  /** Firebase's snapshot of the advertiser, written into the ad; none on the new backend. */
  owner: PropertyOwner | null;
  existing: Property | null;
  nafathVerified: boolean;
  nafathGate: NafathGate;
}

/**
 * The composer, and — with `?edit=` — the resubmit/renew flow. The owner's
 * name and photo are snapshotted into the listing at publish time, exactly
 * as the ad composer does; an edit of somebody else's listing is refused
 * here before the rules refuse the write.
 */
async function firebaseComposer(edit: string | undefined): Promise<Composer | null> {
  const phone = await currentPhone();
  if (!phone) return null;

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

  let name = me?.name ?? "";
  let image = me?.imageUrl ?? "";
  if (!me) {
    name = typeof v.name === "string" ? v.name : "";
    image = typeof v.imageUrl === "string" ? v.imageUrl : "";
  }

  return {
    phone,
    owner: { phone, name, imageUrl: image },
    existing: editable,
    nafathVerified: badgeFrom(v.nafathVerified),
    nafathGate: gateSnap?.exists ? gateFrom(gateSnap.data()) : GATE_OFF,
  };
}

/**
 * The same on the new backend (W-2i): the account and the نفاذ gate in one read as the signed-in visitor
 * (`currentMe`, W-2a). The API knows the advertiser by the sign-in, so nothing is snapshotted. An edit is the next
 * batch's (W-2j, which reads the ad as its owner first): until then `?edit=` fails by name, as every page here did
 * before it was wired — after the sign-in is checked, so a visitor who has none is still sent to sign in.
 */
async function apiComposer(edit: string | undefined): Promise<Composer | null> {
  const found = await currentMe();
  if (!found) return null;
  if (edit) {
    throw new Error("/me/properties/new?edit= is not wired to the new backend yet (W-2j): the composer edits an ad only in a Firebase build");
  }
  return {
    // An account need not hold a number (readMe's phone may be none): the field's placeholder is then empty.
    phone: found.me.phone ?? "",
    owner: null,
    existing: null,
    nafathVerified: found.me.nafathVerified,
    nafathGate: found.gate,
  };
}

export default async function NewPropertyPage({
  searchParams,
}: {
  searchParams: Search;
}) {
  const { edit } = await searchParams;
  const composer = signInFrom(process.env) === "api" ? await apiComposer(edit) : await firebaseComposer(edit);
  if (!composer) redirect("/login?next=%2Fme%2Fproperties%2Fnew");
  const { phone, owner, existing, nafathVerified, nafathGate } = composer;

  // Refused before the form is drawn, and refused again by `firestore.rules`
  // for anyone who skips the page. This check is courtesy; that one is the
  // enforcement — so it must not be STRICTER than the enforcement.
  //
  // `!existing` is the whole of that. `publisherIdentityOk()` guards
  // `properties` **create** and nothing else, deliberately: whether advertisers
  // who already published must be retired or grandfathered is REGA's call, not
  // ours (`TODO.md` task 75), and create-only means the default is
  // grandfathered. Blocking here on an edit would answer that question by
  // accident, in the strictest direction — and `?edit=` is also the RENEW
  // flow, so it would leave an unverified advertiser unable to renew a licence
  // that had lapsed while still being told the listing is theirs. On the new
  // backend the same rule is 0080's trg_property_nafath, on the insert alone.
  const blocked =
    !existing && nafathGate.requiredForPublishers && !nafathVerified;

  return (
    <MeShell
      title={existing ? "تعديل الإعلان العقاري" : "إضافة عقار"}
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
          owner={owner}
          existing={existing ?? undefined}
        />
        </>
        )}
      </div>
    </MeShell>
  );
}
