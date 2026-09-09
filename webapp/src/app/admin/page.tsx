// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentSession } from "@/lib/auth/server";
import { isModerator } from "@/lib/auth/moderators";
import { queueCounts, NotAModerator,
  NeedsElevation, type QueueCounts } from "@/lib/data/moderation";
import { NotAllowed, NeedsElevationScreen } from "@/components/admin/AdminShell";
import { Container } from "@/components/layout/Container";

export const dynamic = "force-dynamic";

/** Never indexed. robots.txt disallows /admin too; this is the second lock. */
export const metadata: Metadata = {
  title: "لوحة الإشراف",
  robots: { index: false, follow: false },
};

export default async function AdminHub() {
  const { phone, elevated } = await currentSession();
  if (!phone) redirect("/login?next=%2Fadmin");
  if (!isModerator(phone)) return <NotAllowed />;
  // The second factor. A moderator whose phone number was taken over gets
  // this screen and nothing behind it — see `ElevateForm`.
  if (!elevated) return <NeedsElevationScreen />;

  let counts: QueueCounts = {
    reports: 0,
    verifications: 0,
    ads: 0,
    properties: 0,
    projects: 0,
    complaints: 0,
    listings: 0,
  };
  let notAllowed = false;
  try {
    counts = await queueCounts(phone);
  } catch (e) {
    if (e instanceof NeedsElevation) return <NeedsElevationScreen />;
    if (e instanceof NotAModerator) notAllowed = true;
    else throw e;
  }
  if (notAllowed) return <NotAllowed />;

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
                <span className="block text-4xl font-extrabold tabular-nums text-accent">
                  {q.count}
                </span>
                <span className="mt-2 block font-bold">{q.title}</span>
                <span className="mt-1 block text-sm text-ink-faint">
                  {q.count === 0 ? "لا شيء في الانتظار" : "بانتظار المراجعة"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Container>
    </main>
  );
}
