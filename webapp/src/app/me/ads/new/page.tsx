// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor, currentMe } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { getContractor } from "@/lib/data/contractors";
import { myAd } from "@/lib/data/ads";
import { adminDb } from "@/lib/firebase/admin";
import { places } from "@/lib/data/placeCatalogue";
import { trades } from "@/lib/data/tradeCatalogue";
import { adFromMine } from "@/lib/data/myAdDetail";
import type { SponsoredAd } from "@/lib/models/sponsoredAd";
import { UUID_PATTERN } from "../../../../../../backend/core/src/ids.ts";
import { readMe } from "../../../../../../backend/core/src/me.ts";
import { myAd_ } from "../../../../../../backend/core/src/ad-write.ts";
import { AdForm } from "@/components/me/AdForm";
import type { AdOwner } from "@/components/me/adFormEngine";
import { MeShell } from "@/components/me/MeShell";

export const dynamic = "force-dynamic";

/** An ad's id as the API takes one (core's UUID_PATTERN, which I4 and GET /me/ads/:id check before their query). */
const AN_ID = new RegExp(UUID_PATTERN);

/** What the composer is drawn with, from whichever sign-in this build runs. */
interface Composer {
  /** Firebase's snapshot of the publisher, written into the ad; none on the new backend. */
  owner: AdOwner | null;
  existing: SponsoredAd | null;
  /** On the new backend, the upload behind each of the edited ad's photos, by its address. */
  existingUploads?: Record<string, string>;
}

async function firebaseComposer(edit: string | undefined): Promise<Composer | null> {
  const phone = await currentPhone();
  if (!phone) return null;

  // `?edit=` turns the composer into the edit form — the same arrangement
  // `/me/properties/new?edit=` and `/me/goods/new?edit=` already use. Loaded
  // scoped to this phone, so the id in the URL cannot reach anybody else's ad.
  const existing = edit ? await myAd(phone, edit) : null;

  // The publisher's name and photo are snapshotted into the ad at publish time
  // rather than joined at read time, exactly as the app does — an ad keeps the
  // identity it was approved with, so editing a profile cannot silently change
  // what a moderator already reviewed.
  const me = await getContractor(phone);
  let name = me?.name ?? "";
  let image = me?.imageUrl ?? "";
  if (!me) {
    const snap = await adminDb().collection("users").doc(phone).get();
    const v = (snap.data() ?? {}) as Record<string, unknown>;
    name = typeof v.name === "string" ? v.name : "";
    image = typeof v.imageUrl === "string" ? v.imageUrl : "";
  }
  return { owner: { phone, name, imageUrl: image }, existing };
}

/**
 * The same on the new backend (W-5b): the account as the signed-in visitor (`currentMe`, W-2a). The API knows the
 * publisher by the sign-in, so nothing is snapshotted, and the visitor's number is not handed to the form: the contact
 * field starts empty on a new ad, as the app's does (AdForm, "The contact number"). With `?edit=`,
 * the ad as its publisher too, in the same transaction (core's myAd_, I9): an ad that is not the visitor's — someone
 * else's, withdrawn, none — reads as none, and the composer opens as a new one, as Firebase's page does. Anything that
 * is not an ad's id (a Firebase-era edit link's twenty characters) names none and asks nothing of the ad.
 */
async function apiComposer(edit: string | undefined): Promise<Composer | null> {
  if (!edit || !AN_ID.test(edit)) {
    if (!(await currentMe())) return null;
    return { owner: null, existing: null };
  }
  const found = await asVisitor(async (tx) => ({ me: await readMe(tx), mine: await myAd_(tx, edit) }));
  if (!found?.value.me) return null;
  const { mine } = found.value;
  if (!mine) return { owner: null, existing: null };
  const [labels, place] = await Promise.all([
    trades().tradeNames(mine.tradeIds),
    places().cardPlaceNames({ cityId: mine.cityId, districtId: null }),
  ]);
  const { ad, uploads } = adFromMine(mine, { place: place.city, trades: labels });
  return { owner: null, existing: ad, existingUploads: uploads };
}

export default async function NewAdPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string | string[] }>;
}) {
  // Taken as one string or not at all: a repeated ?edit= names no one ad.
  const { edit: raw } = await searchParams;
  const edit = typeof raw === "string" ? raw : undefined;
  const composer = signInFrom(process.env) === "api" ? await apiComposer(edit) : await firebaseComposer(edit);
  if (!composer) redirect("/login?next=%2Fme%2Fads%2Fnew");
  const { owner, existing, existingUploads } = composer;

  return (
    <MeShell title={existing ? "تعديل الإعلان الممول" : "إعلان ممول جديد"}>
      <AdForm
        owner={owner}
        existing={existing ?? undefined}
        existingUploads={existingUploads}
      />
    </MeShell>
  );
}
