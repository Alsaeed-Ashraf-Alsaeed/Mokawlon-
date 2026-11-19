// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { adminGate } from "@/lib/auth/adminGate";
import { queueCounts, NotAModerator, NeedsElevation } from "@/lib/data/moderation";
import { queueCountsPostgres } from "@/lib/data/queueCountsPostgres";
import { NotAllowed, NeedsElevationScreen } from "@/components/admin/AdminShell";
import { Container } from "@/components/layout/Container";

export const dynamic = "force-dynamic";

/** Never indexed. robots.txt disallows /admin too; this is the second lock. */
export const metadata: Metadata = {
  title: "لوحة الإشراف",
  robots: { index: false, follow: false },
};

export default async function AdminHub() {
  const gate = await adminGate();
  if (gate.state === "signedOut") redirect("/login?next=%2Fadmin");
  if (gate.state === "notAllowed") return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (gate.state === "needsElevation") return <NeedsElevationScreen />;

  // Each queue's count, by the build's database. On the new backend, core's (W-12a2): at most a hundred read of each,
  // through its queue's own index, and "more than" past them — no Firebase. Every queue's page reads the build's own
  // database since W-12h.
  type Shown = { count: number; more: boolean };
  let counts: Record<"reports" | "verifications" | "ads" | "properties" | "projects" | "complaints" | "listings", Shown>;
  if (gate.state === "api") {
    const found = await queueCountsPostgres();
    if (!found) redirect("/login?next=%2Fadmin");
    counts = found;
  } else {
    let notAllowed = false;
    let firebase: Awaited<ReturnType<typeof queueCounts>> | null = null;
    try {
      firebase = await queueCounts(gate.phone);
    } catch (e) {
      if (e instanceof NeedsElevation) return <NeedsElevationScreen />;
      if (e instanceof NotAModerator) notAllowed = true;
      else throw e;
    }
    if (notAllowed || !firebase) return <NotAllowed />;
    const exact = (count: number): Shown => ({ count, more: false });
    counts = {
      reports: exact(firebase.reports), verifications: exact(firebase.verifications), ads: exact(firebase.ads),
      properties: exact(firebase.properties), projects: exact(firebase.projects), complaints: exact(firebase.complaints),
      listings: exact(firebase.listings),
    };
  }
  const queues = [
    // Complaints lead the hub. Every other queue here is work; this one is
    // work with a published deadline attached — the procedure on /complaints
    // commits to a first response in one business day — and a licence that was
    // refused for its absence.
    { href: "/admin/complaints", title: "الشكاوى", count: counts.complaints },
    { href: "/admin/reports", title: "البلاغات", count: counts.reports },
    { href: "/admin/verification", title: "طلبات التوثيق", count: counts.verifications },
    { href: "/admin/ads", title: "الإعلانات الممولة", count: counts.ads },
    { href: "/admin/properties", title: "العقارات", count: counts.properties },
    // Beside properties because it is the same job: both are user-written
    // content published to strangers, and both now wait for an admin first.
    { href: "/admin/projects", title: "المشاريع", count: counts.projects },
    { href: "/admin/listings", title: "السوق", count: counts.listings },
  ];

  return (
    <main>
      <Container className="pb-[var(--section-y)] pt-8">
        <p className="eyebrow rise-in mb-3">للمشرفين</p>
        <h1 className="rise-in border-b border-line/70 pb-6 text-h2 font-extrabold [--i:1]">
          لوحة الإشراف
        </h1>
        {/* The queues arrive as one wave, and the pointer lifts the card inside each item: a reveal holds its end
            transform, so a lift on the element that arrives would never move. A queue with work in it says so with
            a beating dot beside its line. */}
        <ul className="stagger-in mt-8 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3">
          {queues.map((q) => (
            <li key={q.href}>
              <Link
                href={q.href}
                className="lift group relative isolate block overflow-hidden rounded-[var(--radius-panel)] border border-card-edge bg-card p-5 shadow-[var(--shadow-inset-light),var(--shadow-soft)] sm:p-7"
              >
                <span
                  aria-hidden="true"
                  className="absolute -end-12 -top-12 -z-10 size-44 rounded-full bg-[radial-gradient(closest-side,var(--color-accent-soft),transparent)] opacity-0 transition-opacity duration-medium group-hover:opacity-100"
                />
                <span className="inline-block text-3xl font-extrabold tabular-nums text-accent sm:text-4xl" dir="ltr">
                  {q.count.more ? `${q.count.count}+` : q.count.count}
                </span>
                <span className="mt-2 flex items-center justify-between gap-3 font-bold">
                  {q.title}
                  <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-accent transition-transform duration-fast ease-[var(--ease-emphasized)] group-hover:-translate-x-1">
                    <path d="M15 6l-6 6 6 6" />
                  </svg>
                </span>
                <span className="mt-1 flex items-center gap-2 text-sm text-ink-faint">
                  {q.count.count > 0 && (
                    <span aria-hidden="true" className="relative flex size-2 shrink-0">
                      <span className="absolute inset-0 rounded-full bg-accent opacity-60 motion-safe:animate-ping" />
                      <span className="relative size-2 rounded-full bg-accent" />
                    </span>
                  )}
                  {q.count.count === 0 ? "لا شيء في الانتظار" : "بانتظار المراجعة"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Container>
    </main>
  );
}
