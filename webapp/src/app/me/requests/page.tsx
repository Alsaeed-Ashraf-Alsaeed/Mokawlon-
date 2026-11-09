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
import { BadCursorError, myRequests as myOwnRequests } from "../../../../../backend/core/src/request-write.ts";
import { MeShell, Empty } from "@/components/me/MeShell";
import { awaitingReview, requestSlugFor, type AskedServiceStatus } from "@/lib/models/askedService";
import { MyRequestActions } from "@/components/me/MyRequestActions";
import { TakenDownCard } from "@/components/me/TakenDownCard";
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

/** How many projects a page draws: D9's largest page. */
const SHOWN = 50;

/** A page of the customer's projects, from whichever sign-in this build runs, and the cursor for the next (null after
 *  the last, and always on Firebase); null for nobody signed in. */
type Listed = { phone: string; rows: RequestRow[]; next: string | null } | null;

async function firebaseRows(): Promise<Listed> {
  const phone = await currentPhone();
  if (!phone) return null;
  return { phone, rows: await myRequests(phone), next: null };
}

/**
 * The same on the new backend (W-2n): one transaction as the signed-in visitor — readMe, core's myRequests (D9, what
 * the API's GET /me/requests answers: the visitor's own projects in every state, fifty to a page and the next page by
 * D9's cursor, `?cursor=`, MINE-CURSOR), and, when there is one, the catalogues that name their cities and trades — each
 * row read as the app's API build reads its list (requestRowFromMine).
 */
async function apiRows(cursor: string | null): Promise<Listed | "again"> {
  const found = await asVisitor(async (tx) => {
    const me = await readMe(tx);
    let mine;
    try {
      mine = await myOwnRequests(tx, { cursor, limit: SHOWN });
    } catch (error) {
      if (error instanceof BadCursorError) return { me, rows: [] as RequestRow[], next: null, again: true };
      throw error;
    }
    // A cursor past projects since removed starts again from the first page, as one that is not D9's does.
    const again = cursor !== null && mine.items.length === 0;
    if (!me || mine.items.length === 0) return { me, rows: [] as RequestRow[], next: null, again };
    const places = await placeCatalogue(tx);
    const labels = new Map((await tradeCatalogue(tx)).map((t) => [t.id, t.label] as const));
    const city = (cityId: number | null) => placeNamesOf(places, { cityId, districtId: null }).city;
    return { me, rows: mine.items.map((m) => requestRowFromMine(m, city(m.cityId), labels, me.phone ?? "")), next: mine.nextCursor, again };
  });
  if (!found?.value.me) return null;
  if (found.value.again) return "again";
  return { phone: found.value.me.phone ?? "", rows: found.value.rows, next: found.value.next };
}

export default async function MyRequestsPage({ searchParams }: { searchParams: Promise<{ cursor?: string | string[] }> }) {
  const raw = (await searchParams).cursor;
  const cursor = typeof raw === "string" && raw !== "" ? raw : null;
  const onNewBackend = signInFrom(process.env) === "api";
  const listed = onNewBackend ? await apiRows(cursor) : await firebaseRows();
  if (!listed) redirect("/login?next=%2Fme%2Frequests");
  if (listed === "again") redirect("/me/requests");
  const { phone, rows, next } = listed;
  // A project's plan: on the new backend only for a project somebody was hired on — in progress, or completed after it
  // (W-2p) — where there is a second party to agree with; Firebase's list has always linked it on every card.
  const planPage = (r: RequestRow) => !onNewBackend || r.status === "inProgress" || r.status === "completed";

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
          {rows.map((r, i) => r.takenDown ? (
            <TakenDownCard key={r.id} title={r.serviceDetails || "بدون وصف"} line={r.location || undefined} index={i} />
          ) : (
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
                      {STATUS_LABEL[r.cancelled ? "cancelled" : r.status] ?? (r.isOpen ? "مفتوح" : "مغلق")}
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
                    <Link
                      href={`/me/requests/${encodeURIComponent(r.id)}`}
                      className="link-rule font-semibold text-accent"
                    >
                      العروض ({r.applicationsCount})
                    </Link>
                    {r.publicPath && (
                      <Link
                        href={r.publicPath}
                        spinner={false}
                        className="link-rule text-ink-muted"
                      >
                        الصفحة العامة
                      </Link>
                    )}
                    {planPage(r) && (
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
                      cancelled={r.cancelled === true}
                      applicationsCount={r.applicationsCount}
                    />
                  </div>
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
      )}
      {next && (
        <div className="mt-6 text-center">
          <Link href={`/me/requests?cursor=${encodeURIComponent(next)}`} className="btn btn-quiet px-5 py-2 text-sm">
            طلبات أقدم
          </Link>
        </div>
      )}
    </MeShell>
  );
}
