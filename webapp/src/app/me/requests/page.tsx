// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { myRequests, type RequestRow } from "@/lib/data/me";
import { requestRowFromMine } from "@/lib/data/myRequestDetail";
import { readMe } from "../../../../../backend/core/src/me.ts";
import { placeCatalogue, placeNamesOf, tradeCatalogue } from "../../../../../backend/core/src/places.ts";
import { myRequests as myOwnRequests } from "../../../../../backend/core/src/request-write.ts";
import { MeShell, Empty } from "@/components/me/MeShell";
import { awaitingReview, requestSlugFor, type AskedServiceStatus } from "@/lib/models/askedService";
import { MyRequestActions } from "@/components/me/MyRequestActions";
import { READINESS_LABEL } from "@/lib/models/completeness";
import { Reveal } from "@/components/motion/Reveal";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<string, string> = {
  pending: "قيد المراجعة",
  open: "مفتوح",
  inProgress: "قيد التنفيذ",
  closed: "مغلق",
  completed: "مكتمل",
  rejected: "مرفوض",
  cancelled: "ملغي",
};

/** The customer's projects, from whichever sign-in this build runs; null for nobody signed in. */
type Listed = { phone: string; rows: RequestRow[] } | null;

async function firebaseRows(): Promise<Listed> {
  const phone = await currentPhone();
  if (!phone) return null;
  return { phone, rows: await myRequests(phone) };
}

/**
 * The same on the new backend (W-2n): one transaction as the signed-in visitor — readMe, core's myRequests (D9, what
 * the API's GET /me/requests answers: the visitor's own projects in every state, the fifty newest), and, when there
 * is one, the catalogues that name their cities and trades — each row read as the app's API build reads its list
 * (requestRowFromMine).
 */
async function apiRows(): Promise<Listed> {
  const found = await asVisitor(async (tx) => {
    const me = await readMe(tx);
    const mine = await myOwnRequests(tx, { limit: 50 });
    if (!me || mine.length === 0) return { me, rows: [] as RequestRow[] };
    const places = await placeCatalogue(tx);
    const labels = new Map((await tradeCatalogue(tx)).map((t) => [t.id, t.label] as const));
    const city = (cityId: number | null) => placeNamesOf(places, { cityId, districtId: null }).city;
    return { me, rows: mine.map((m) => requestRowFromMine(m, city(m.cityId), labels, me.phone ?? "")) };
  });
  if (!found?.value.me) return null;
  return { phone: found.value.me.phone ?? "", rows: found.value.rows };
}

export default async function MyRequestsPage() {
  const onNewBackend = signInFrom(process.env) === "api";
  const listed = onNewBackend ? await apiRows() : await firebaseRows();
  if (!listed) redirect("/login?next=%2Fme%2Frequests");
  const { phone, rows } = listed;
  // A project's own page (its offers) and its plan are still Firebase's on the new backend, the error page there until
  // their batch: the offers are counted there, not linked.
  const ownPages = !onNewBackend;

  return (
    <MeShell
      title="طلباتي"
      action={
        <Link href="/me/requests/new" className="btn btn-primary px-5 py-2.5 text-sm">
          طلب جديد
        </Link>
      }
    >
      {rows.length === 0 ? (
        <Empty
          text="لم تنشر أي مشروع بعد"
          cta={
            <Link href="/me/requests/new" className="btn btn-primary">
              انشر مشروعاً واطلب عروض أسعار
            </Link>
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          {rows.map((r, i) => (
            <li key={r.id}>
              <Reveal index={i % 6}>
                <div className="card flex h-full flex-col p-6">
                  <div className="flex items-start justify-between gap-3">
                    <p className="line-clamp-2 flex-1 text-[15px] font-bold leading-relaxed">
                      {r.serviceDetails || "بدون وصف"}
                    </p>
                    <span
                      className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                        r.status === "rejected"
                          ? "bg-red-50 text-red-800"
                          : r.status === "pending"
                            ? "bg-amber-50 text-amber-800"
                            : r.isOpen
                              ? "bg-accent-soft text-accent"
                              : "bg-black/5 text-ink-faint"
                      }`}
                    >
                      {STATUS_LABEL[r.status] ?? (r.isOpen ? "مفتوح" : "مغلق")}
                    </span>
                  </div>

                  {/* The review verdict, and only on the owner's own list —
                      a project waiting on an admin or turned down by one is on
                      no board, so there is nobody else to tell. */}
                  {awaitingReview(r.status as AskedServiceStatus) && (
                    <p
                      className={`mt-3 rounded-card p-3 text-[13px] leading-relaxed ${
                        r.status === "rejected"
                          ? "bg-red-50 text-red-900"
                          : "bg-amber-50 text-amber-900"
                      }`}
                    >
                      {r.status === "rejected"
                        ? r.reviewNote
                          ? `سبب الرفض: ${r.reviewNote} — عدّل مشروعك وأعد إرساله.`
                          : "تم رفض المشروع. عدّله وأعد إرساله."
                        : "مشروعك قيد المراجعة — يظهر للمقاولين بعد اعتماده، خلال 24 ساعة."}
                    </p>
                  )}

                  {r.isOpen && r.readiness !== "quotable" && (
                    // The owner's own list is the one place the thin buckets
                    // earn their space: this is the person who can fix it, and
                    // the link goes straight to the form that asks.
                    <Link
                      href={`/me/requests/${requestSlugFor(r.id)}/edit?enrich=1`}
                      className="mt-2 inline-block text-sm text-accent underline"
                    >
                      {READINESS_LABEL[r.readiness]} — أكمل التفاصيل لتصلك أسعار
                      بدل «السعر بعد المعاينة»
                    </Link>
                  )}

                  {r.services.length > 0 && (
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {r.services.map((s) => (
                        <li
                          key={s}
                          className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent"
                        >
                          {s}
                        </li>
                      ))}
                    </ul>
                  )}

                  <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink-muted">
                    {r.location && (
                      <div className="flex gap-1">
                        <dt className="sr-only">المدينة</dt>
                        <dd>{r.location}</dd>
                      </div>
                    )}
                    <div className="flex gap-1">
                      <dt>العروض</dt>
                      <dd className="font-semibold tabular-nums text-accent">
                        {r.applicationsCount}
                      </dd>
                    </div>
                    {r.views !== null && (
                      <div className="flex gap-1">
                        <dt>المشاهدات</dt>
                        <dd className="tabular-nums">{r.views}</dd>
                      </div>
                    )}
                  </dl>

                  <div className="mt-auto flex flex-wrap gap-5 border-t border-line/60 pt-4 text-sm">
                    {/* The customer's own view of the project, where the
                        offers actually are. This used to point at the PUBLIC
                        page, which shows a count and then tells the reader to
                        open the app. */}
                    {ownPages ? (
                      <Link
                        href={`/me/requests/${encodeURIComponent(r.id)}`}
                        className="link-rule font-semibold text-accent"
                      >
                        العروض ({r.applicationsCount})
                      </Link>
                    ) : (
                      <span className="font-semibold text-ink-muted">العروض ({r.applicationsCount})</span>
                    )}
                    {r.publicPath && (
                      <Link
                        href={r.publicPath}
                        spinner={false}
                        className="link-rule text-ink-muted"
                      >
                        الصفحة العامة
                      </Link>
                    )}
                    {ownPages && (
                      <Link
                        href={`/me/requests/${encodeURIComponent(r.id)}/plan`}
                        spinner={false}
                        className="link-rule font-semibold text-accent"
                      >
                        خطة الدفعات
                      </Link>
                    )}
                  </div>

                  {/* Edit, close and delete. The app has had all three on a
                      project card since `asked_services_page.dart` shipped
                      them; the site had none. */}
                  <div className="mt-3 border-t border-line/60 pt-3">
                    <MyRequestActions
                      phone={phone}
                      // The project's own id — the document's on Firebase, the row's on the new backend — never its
                      // `date` field, which on the new backend is when it was posted (W-2n).
                      date={r.id}
                      status={r.status as AskedServiceStatus}
                      applicationsCount={r.applicationsCount}
                    />
                  </div>
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
      )}
    </MeShell>
  );
}
