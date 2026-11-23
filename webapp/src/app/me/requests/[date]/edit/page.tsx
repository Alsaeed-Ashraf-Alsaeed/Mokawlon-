// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { notFound, redirect } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { adminDb } from "@/lib/firebase/admin";
import { apiMessage } from "@/lib/api/messages";
import { askedServiceFromJson, type AskedServiceModel } from "@/lib/models/askedService";
import { MY_PROJECTS_TITLE, ownerMayEdit } from "@/lib/models/myProject";
import { requestFromMine } from "@/lib/data/myRequestDetail";
import { UUID_PATTERN } from "../../../../../../../backend/core/src/ids.ts";
import { readMe } from "../../../../../../../backend/core/src/me.ts";
import { placeCatalogue, placeNamesOf, tradeCatalogue } from "../../../../../../../backend/core/src/places.ts";
import { myRequestOrTakedownById, replacementOf } from "../../../../../../../backend/core/src/request-write.ts";
import { RequestForm } from "@/components/me/RequestForm";
import type { RequestKept, RequestOwner } from "@/components/me/requestEngine";
import { MeShell } from "@/components/me/MeShell";

export const dynamic = "force-dynamic";

/**
 * «عدّل وأعد الإرسال»: the edit of one of my own projects, which exists ONLY for a project a moderator refused or took down (0511;
 * the owner, 23 Nov 2026, first-hand: «a user can't edit a project unless a moderator took it down … you will creae a fresh new
 * project and delete the only one»). The save makes a NEW pending project and deletes this one (D4, `request_replace`), so the page
 * opens the answered id. For any other project — open, closed by hand, waiting for its first review, hired — it draws no form: it
 * says why, in the app's sentence (`edit_locked`, or `edit_hired` once an offer is accepted), and a link back; the app hides the
 * door and the server refuses the call, so only an old link or a stale page reaches this. A project its customer already REPLACED
 * answers none here, and the page opens its replacement instead (core's `replacementOf`, owner-only). The form opens PREFILLED from
 * the old project, on the moderator's reason (or, for a report's takedown, on its own line). It is the one project form, the same
 * component as `/me/requests/new`: the second step the funnel's thin request used to be edited in, after the send, is gone with the
 * edit of a project that waits, since nobody edits a project once it is sent.
 *
 * Scoped by the session, never by the URL: on Firebase the document is read at
 * `users/{sessionPhone}/askedServices/{date}`, so the path can only ever reach
 * a request the caller already owns. One read. On the new backend (W-2m) the
 * segment is the project's id, read as its owner (core's myRequestOrTakedownById, D10's route: the project, and one a report's
 * takedown hid that still stands): a project that is not the visitor's reads as none, as a missing document does. The offers, plan
 * and accepted pages keep `myRequestById`, which reads no hidden project.
 */
type Params = {
  params: Promise<{ date: string }>;
};

/** The line under the title (0511): the one edit there is makes a new project and sends it to the moderators. */
const EDIT_LEDE = "عدّل وأعد الإرسال؛ يُرسل كمشروع جديد للمراجعة";

/** A project's id as the API takes one (core's UUID_PATTERN, which D4 and D10 check before their query). */
const AN_ID = new RegExp(UUID_PATTERN);

/** The project to edit, from whichever sign-in this build runs; null for nobody signed in, "none" for no such project, `replacedBy` for
 *  an old address whose customer replaced it, and `locked` for a project nobody edits: the sentence that says so. */
type Found = null | "none" | { replacedBy: string } | { locked: string } | {
  phone: string;
  owner: RequestOwner | null;
  existing: AskedServiceModel;
  link: string;
  uploads?: Record<string, string>;
  kept?: RequestKept;
  /** A report's takedown hid it (0511): the form opens on its own reason. */
  takenDown?: boolean;
};

async function firebaseProject(id: string): Promise<Found> {
  const phone = await currentPhone();
  if (!phone) return null;
  const snap = await adminDb().collection("users").doc(phone).collection("askedServices").doc(id).get();
  if (!snap.exists) return "none";
  const data = snap.data() as Record<string, unknown>;
  const existing = askedServiceFromJson(data, { id: snap.id, customerPhone: phone });
  // Nothing on Firebase is refused by a moderator: its projects are open, and nobody edits an open one.
  if (!ownerMayEdit(existing.status, false)) return { locked: apiMessage("edit_locked") };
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
 * would refuse it inside the transaction and the page would fail (the W-2j review's F2). A project the visitor replaced is no
 * project here, and `replacementOf` says where it went (one more key read, on that miss alone).
 */
async function apiProject(id: string): Promise<Found> {
  const found = await asVisitor(async (tx) => {
    const me = await readMe(tx);
    const valid = AN_ID.test(id);
    const mine = valid ? await myRequestOrTakedownById(tx, id) : null;
    if (!mine) return { me, mine: null, to: valid && me ? await replacementOf(tx, id) : null };
    // Not read for a project nobody edits: the page draws its sentence, never a form.
    if (!ownerMayEdit(mine.status, mine.cancelledAt !== null, mine.takenDown)) return { me, mine, locked: true as const };
    const city = placeNamesOf(await placeCatalogue(tx), { cityId: mine.cityId, districtId: null }).city;
    const labels = new Map((await tradeCatalogue(tx)).map((t) => [t.id, t.label] as const));
    return { me, mine, city, labels };
  });
  if (!found?.value.me) return null;
  const { me, mine } = found.value;
  if (!mine) return "to" in found.value && found.value.to ? { replacedBy: found.value.to } : "none";
  if ("locked" in found.value) {
    // `edit_hired` first, as D4 asks it: in progress, completed or cancelled; any other is `edit_locked`.
    const hired = mine.status === "inProgress" || mine.status === "completed" || mine.cancelledAt !== null;
    return { locked: apiMessage(hired ? "edit_hired" : "edit_locked") };
  }
  if (!("labels" in found.value)) return "none";
  const phone = me.phone ?? "";
  const read = requestFromMine(mine, found.value.city, found.value.labels, phone);
  return { phone, owner: null, existing: read.request, link: read.link, uploads: read.uploads, kept: read.kept, takenDown: read.takenDown };
}

export default async function EditRequestPage({ params }: Params) {
  const { date } = await params;
  const id = decodeURIComponent(date);

  const found = signInFrom(process.env) === "api" ? await apiProject(id) : await firebaseProject(id);
  if (!found) {
    redirect(`/login?next=${encodeURIComponent(`/me/requests/${date}/edit`)}`);
  }
  if (found === "none") notFound();
  // The old address of a project its customer replaced: the replacement's own page (a customer's own old link or notice).
  if ("replacedBy" in found) redirect(`/me/requests/${encodeURIComponent(found.replacedBy)}`);
  if ("locked" in found) {
    return (
      <MeShell title="تعديل الطلب">
        <p role="alert" data-edit-locked="" className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
          {found.locked}
        </p>
        <p className="mt-4 text-sm">
          <Link href="/me/requests" spinner={false} className="link-rule font-semibold text-accent">
            → {MY_PROJECTS_TITLE}
          </Link>
        </p>
      </MeShell>
    );
  }
  const { phone, owner, existing, link, uploads, kept, takenDown } = found;

  return (
    <MeShell title="تعديل الطلب" lede={EDIT_LEDE}>
      <RequestForm
        phone={phone}
        owner={owner}
        existing={existing}
        existingLink={link}
        existingUploads={uploads}
        kept={kept}
        takenDown={takenDown}
      />
    </MeShell>
  );
}
