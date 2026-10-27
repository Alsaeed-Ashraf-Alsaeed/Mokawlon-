// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
  // through its queue's own index, and "more than" past them — no Firebase. A queue whose page is not on the new backend
  // yet still says so under its count.
  const onApi = gate.state === "api";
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
  // The queues whose page reads the new backend (W-12b..h add theirs).
  const wired = new Set<string>(["/admin/reports", "/admin/ads", "/admin/listings", "/admin/properties", "/admin/projects", "/admin/verification"]);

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
        <p className="eyebrow mb-3">للمشرفين</p>
        <h1 className="border-b border-line/70 pb-6 text-h2 font-extrabold">
          لوحة الإشراف
        </h1>

        <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {queues.map((q, i) => (
            <li key={q.href}>
              <Link
                href={q.href}
                className="panel lift rise-in block p-7"
                style={{ "--i": i } as React.CSSProperties}
              >
                <span className="block text-4xl font-extrabold tabular-nums text-accent" dir="ltr">
                  {q.count.more ? `${q.count.count}+` : q.count.count}
                </span>
                <span className="mt-2 block font-bold">{q.title}</span>
                <span className="mt-1 block text-sm text-ink-faint">
                  {onApi && !wired.has(q.href)
                    ? "لم تنتقل إلى النظام الجديد بعد"
                    : q.count.count === 0 ? "لا شيء في الانتظار" : "بانتظار المراجعة"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Container>
    </main>
  );
}
