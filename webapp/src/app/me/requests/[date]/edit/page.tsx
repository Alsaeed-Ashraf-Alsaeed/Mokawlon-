// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { notFound, redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { adminDb } from "@/lib/firebase/admin";
import { askedServiceFromJson, type AskedServiceModel } from "@/lib/models/askedService";
import { requestFromMine } from "@/lib/data/myRequestDetail";
import { UUID_PATTERN } from "../../../../../../../backend/core/src/ids.ts";
import { readMe } from "../../../../../../../backend/core/src/me.ts";
import { placeCatalogue, placeNamesOf, tradeCatalogue } from "../../../../../../../backend/core/src/places.ts";
import { myRequestById } from "../../../../../../../backend/core/src/request-write.ts";
import { RequestForm } from "@/components/me/RequestForm";
import type { RequestKept, RequestOwner } from "@/components/me/requestEngine";
import { MeShell } from "@/components/me/MeShell";

export const dynamic = "force-dynamic";

/**
 * Editing one of my own requests — the first write path `/me/requests/*` has
 * ever had.
 *
 * `?enrich=1` is the follow-on from the public funnel: the same form, one line
 * of explanation above it, and no second component. A separate "enrich" form
 * would be a second write path for one document, and two write paths are how
 * the phone and the browser come to disagree about what they store.
 *
 * Scoped by the session, never by the URL: on Firebase the document is read at
 * `users/{sessionPhone}/askedServices/{date}`, so the path can only ever reach
 * a request the caller already owns. One read. On the new backend (W-2m) the
 * segment is the project's id, read as its owner (core's myRequestById, D10):
 * a project that is not the visitor's reads as none, as a missing document does.
 */
type Params = {
  params: Promise<{ date: string }>;
  searchParams: Promise<{ enrich?: string }>;
};

/** A project's id as the API takes one (core's UUID_PATTERN, which D4 and D10 check before their query). */
const AN_ID = new RegExp(UUID_PATTERN);

/** The project to edit, from whichever sign-in this build runs; null for nobody signed in, "none" for no such project. */
type Found = null | "none" | {
  phone: string;
  owner: RequestOwner | null;
  existing: AskedServiceModel;
  link: string;
  uploads?: Record<string, string>;
  kept?: RequestKept;
};

async function firebaseProject(id: string): Promise<Found> {
  const phone = await currentPhone();
  if (!phone) return null;
  const snap = await adminDb().collection("users").doc(phone).collection("askedServices").doc(id).get();
  if (!snap.exists) return "none";
  const data = snap.data() as Record<string, unknown>;
  const existing = askedServiceFromJson(data, { id: snap.id, customerPhone: phone });
  return {
    phone,
    owner: { phone, name: existing.customerName, imageUrl: existing.customerImageUrl },
    existing,
    // As stored: the model's link is only what its render will show (W-2m).
    link: typeof data.locationUrl === "string" ? data.locationUrl : "",
  };
}

/**
 * The same on the new backend (W-2m): the project as its owner, in one transaction as the signed-in visitor, with the
 * catalogues that name its city and its trades, read as the app's API build reads it for its edit
 * (requestFromMine). Anything that is not a project's id names no project of the visitor's — bound unchecked, Postgres
 * would refuse it inside the transaction and the page would fail (the W-2j review's F2).
 */
async function apiProject(id: string): Promise<Found> {
  const found = await asVisitor(async (tx) => {
    const me = await readMe(tx);
    const mine = AN_ID.test(id) ? await myRequestById(tx, id) : null;
    if (!mine) return { me, mine: null };
    const city = placeNamesOf(await placeCatalogue(tx), { cityId: mine.cityId, districtId: null }).city;
    const labels = new Map((await tradeCatalogue(tx)).map((t) => [t.id, t.label] as const));
    return { me, mine, city, labels };
  });
  if (!found?.value.me) return null;
  const { me, mine } = found.value;
  if (!mine || !("labels" in found.value)) return "none";
  const phone = me.phone ?? "";
  const read = requestFromMine(mine, found.value.city, found.value.labels, phone);
  return { phone, owner: null, existing: read.request, link: read.link, uploads: read.uploads, kept: read.kept };
}

export default async function EditRequestPage({ params, searchParams }: Params) {
  const { date } = await params;
  const id = decodeURIComponent(date);

  const found = signInFrom(process.env) === "api" ? await apiProject(id) : await firebaseProject(id);
  if (!found) {
    redirect(`/login?next=${encodeURIComponent(`/me/requests/${date}/edit`)}`);
  }
  if (found === "none") notFound();
  const { phone, owner, existing, link, uploads, kept } = found;

  const enrich = (await searchParams).enrich === "1";
  // The public funnel's request is open on Firebase, and waits for a moderator on the new backend: the lede says which.
  // Any other state — turned down, closed, done — is one a saved brief link can still reach, and is told neither (the
  // W-2m review's N1).
  const enrichLede = existing.status === "pending"
    ? "أُرسل طلبك للمراجعة ويظهر للمقاولين بعد اعتماده. هذه الأسئلة هي ما يحتاجونه ليعطوك سعراً بدل تقدير."
    : existing.status === "open"
      ? "نُشر طلبك بالفعل والمقاولون يرونه. هذه الأسئلة هي ما يحتاجونه ليعطوك سعراً بدل تقدير."
      : "هذه الأسئلة هي ما يحتاجه المقاولون ليعطوك سعراً بدل تقدير.";

  return (
    <MeShell
      title={enrich ? "أكمل تفاصيل مشروعك" : "تعديل الطلب"}
      lede={
        enrich
          ? enrichLede
          : "تعديل أي جزء من الطلب. المقاولون الذين قدّموا عروضاً سيُبلَّغون بالتغيير."
      }
    >
      <RequestForm
        phone={phone}
        owner={owner}
        existing={existing}
        existingLink={link}
        existingUploads={uploads}
        kept={kept}
        enrich={enrich}
      />
    </MeShell>
  );
}
