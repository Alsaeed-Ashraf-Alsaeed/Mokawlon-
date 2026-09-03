import { AppLink as Link } from "@/components/nav/AppLink";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { isModerator } from "@/lib/auth/moderators";
import { queueCounts, NotAModerator } from "@/lib/data/moderation";
import { NotAllowed } from "@/components/admin/AdminShell";

export const dynamic = "force-dynamic";

/** Never indexed. robots.txt disallows /admin too; this is the second lock. */
export const metadata: Metadata = {
  title: "لوحة الإشراف",
  robots: { index: false, follow: false },
};

export default async function AdminHub() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fadmin");
  if (!isModerator(phone)) return <NotAllowed />;

  let counts = { reports: 0, verifications: 0, ads: 0, properties: 0 };
  let notAllowed = false;
  try {
    counts = await queueCounts(phone);
  } catch (e) {
    if (e instanceof NotAModerator) notAllowed = true;
    else throw e;
  }
  if (notAllowed) return <NotAllowed />;

  const queues = [
    { href: "/admin/reports", title: "البلاغات", count: counts.reports },
    { href: "/admin/verification", title: "طلبات التوثيق", count: counts.verifications },
    { href: "/admin/ads", title: "الإعلانات الممولة", count: counts.ads },
    { href: "/admin/properties", title: "العقارات", count: counts.properties },
  ];

  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">
      <h1 className="text-2xl font-bold">لوحة الإشراف</h1>
      <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {queues.map((q, i) => (
          <li key={q.href}>
            <Link
              href={q.href}
              className="card rise-in block p-5 text-center transition-all duration-fast hover:-translate-y-0.5 hover:shadow-md"
              style={{ "--i": i } as React.CSSProperties}
            >
              <span className="block text-3xl font-bold tabular-nums text-accent">
                {q.count}
              </span>
              <span className="mt-1 block text-sm text-ink-muted">{q.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
