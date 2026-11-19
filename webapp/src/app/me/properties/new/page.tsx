// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor, currentMe } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { getContractor } from "@/lib/data/contractors";
import { getProperty } from "@/lib/data/properties";
import { adminDb } from "@/lib/firebase/admin";
import { NO_CHECKS, type CheckedProperty } from "@/lib/models/property";
import { photosOnce, propertyFromMine } from "@/lib/data/myPropertyDetail";
import { UUID_PATTERN } from "../../../../../../backend/core/src/ids.ts";
import { readMe } from "../../../../../../backend/core/src/me.ts";
import { nafathGate } from "../../../../../../backend/core/src/nafath.ts";
import { placeCatalogue, placeNamesOf } from "../../../../../../backend/core/src/places.ts";
import { myProperties, myProperty } from "../../../../../../backend/core/src/property-write.ts";
import { MeShell } from "@/components/me/MeShell";
import { PropertyForm } from "@/components/properties/PropertyForm";
import { waitingCount } from "@/components/properties/propertyCap";
import type { PropertyOwner } from "@/components/properties/propertyEngine";
import { NafathBanner, NafathPublishBlock } from "@/components/me/NafathNotice";
import { GATE_OFF, badgeFrom, gateFrom, type NafathGate } from "@/lib/nafath";

export const dynamic = "force-dynamic";

type Search = Promise<{ edit?: string | string[] }>;

/** An ad's id as the API takes one (core's UUID_PATTERN, which G8 and GET /me/properties/:id check before their query). */
const AN_ID = new RegExp(UUID_PATTERN);

/** «عقاراتي»'s first page, the owner's newest fifty (G12's largest page): the ads the cap's count is taken over. */
const MINE_PAGE = 50;

/** What the composer is drawn with, from whichever sign-in this build runs. */
interface Composer {
  /**
   * Firebase's: the advertiser's own number, the contact field's placeholder there. Empty on the new backend, whose
   * form shows no number of the visitor's (W-5d), so none crosses into the client component.
   */
  phone: string;
  /** Firebase's snapshot of the advertiser, written into the ad; none on the new backend. */
  owner: PropertyOwner | null;
  /** The ad an edit opens with, and what the publisher checks say of it (0484; none asked on Firebase). */
  existing: CheckedProperty | null;
  /** On the new backend, the upload behind each of the edited ad's photos, by its address. */
  existingUploads?: Record<string, string>;
  /** A new ad, on the new backend: the visitor's ads waiting for review, so the form says the cap first (83ddc56a). */
  pendingCount?: number;
  /** Whose draft a new ad's form keeps: the phone on Firebase's build (as the app keys it), the account's id on the new backend. */
  draftKey?: string;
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
    // No check is asked of a Firebase build's ad (0484 is the new backend's).
    existing: editable && { ...editable, ...NO_CHECKS },
    draftKey: phone,
    nafathVerified: badgeFrom(v.nafathVerified),
    nafathGate: gateSnap?.exists ? gateFrom(gateSnap.data()) : GATE_OFF,
  };
}

/**
 * The same on the new backend (W-2i): the account, the نفاذ gate and, for a new ad, the count of the visitor's ads
 * waiting for review (the cap, said first), in one read as the signed-in visitor (`currentMe`, W-2a). The API knows the advertiser by the sign-in, so nothing is snapshotted. With `?edit=` (W-2j),
 * the ad as its owner too, in the same transaction: an ad that is not the visitor's — someone else's, withdrawn, none
 * — reads as none, and the composer opens as a new one, as Firebase's page does.
 */
async function apiComposer(edit: string | undefined): Promise<Composer | null> {
  // Anything that is not an ad's id — a Firebase-era edit link's twenty characters, a mistyped address — names no ad of
  // the visitor's, and reads as none, as an ad that is another's does: the composer opens as a new one. Bound unchecked,
  // Postgres would refuse it inside the transaction and the page would fail (the W-2j review's F2).
  if (!edit || !AN_ID.test(edit)) {
    // The cap's count as the app's form counts it (PropertiesCubit.myPendingCount, «by whatever [mine] holds»): the ads
    // waiting for review among the visitor's own, «عقاراتي»'s first page (core's myProperties, the API's
    // GET /me/properties), read beside the account's in the visitor's one transaction. The server counts again at the
    // send (core's createProperty) and refuses past the cap.
    const found = await currentMe(async (tx) => waitingCount((await myProperties(tx, { limit: MINE_PAGE })).items));
    if (!found) return null;
    return {
      // No number of the visitor's: the new backend's form shows none, and a prop of a client component is in the page.
      phone: "",
      owner: null,
      existing: null,
      nafathVerified: found.me.nafathVerified,
      nafathGate: found.gate,
      pendingCount: found.also,
      // The account's id, never its number: the HTML of this form carries no number of the visitor's (W-5d).
      draftKey: found.me.id,
    };
  }
  const found = await asVisitor(async (tx) => {
    const me = await readMe(tx);
    const gate = await nafathGate(tx);
    const mine = await myProperty(tx, edit);
    const place = mine ? placeNamesOf(await placeCatalogue(tx), mine) : null;
    return { me, gate, mine, place };
  });
  if (!found?.value.me) return null;
  const { me, gate, mine, place } = found.value;
  return {
    phone: "",
    owner: null,
    // Its ownerPhone empty as well: nothing on the new backend's form reads it.
    existing: mine && place ? propertyFromMine(mine, place, "") : null,
    existingUploads: Object.fromEntries(photosOnce(mine?.photos ?? []).flatMap((p) => (p.uploadId ? [[p.url, p.uploadId]] : []))),
    nafathVerified: me.nafathVerified,
    nafathGate: gate,
  };
}

export default async function NewPropertyPage({
  searchParams,
}: {
  searchParams: Search;
}) {
  // Taken as one string or not at all: a repeated ?edit= names no one ad.
  const { edit: raw } = await searchParams;
  const edit = typeof raw === "string" ? raw : undefined;
  const composer = signInFrom(process.env) === "api" ? await apiComposer(edit) : await firebaseComposer(edit);
  if (!composer) redirect("/login?next=%2Fme%2Fproperties%2Fnew");
  const { phone, owner, existing, existingUploads, nafathVerified, nafathGate, pendingCount, draftKey } = composer;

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
  const api = signInFrom(process.env) === "api";
  // On the new backend the form itself asks for Nafath at its last step and opens the Nafath sheet (ff096127; the
  // owner, 18 Nov 2026): no block before the form, no banner over it. A Firebase build keeps both.
  const blocked =
    !api && !existing && nafathGate.requiredForPublishers && !nafathVerified;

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
        {!api && <NafathBanner verified={nafathVerified} gate={nafathGate} />}
        <PropertyForm
          phone={phone}
          owner={owner}
          existing={existing ?? undefined}
          existingUploads={existingUploads}
          pendingCount={pendingCount}
          draftKey={draftKey}
          {...(api ? { nafathVerified, nafathGate } : {})}
        />
        </>
        )}
      </div>
    </MeShell>
  );
}
