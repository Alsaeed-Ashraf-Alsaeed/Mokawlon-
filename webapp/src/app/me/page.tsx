import { redirect } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { currentPhone } from "@/lib/auth/server";
import { isModerator } from "@/lib/auth/moderators";
import { getContractor } from "@/lib/data/contractors";
import { Reveal } from "@/components/motion/Reveal";

/**
 * The signed-in hub.
 *
 * Server-rendered off the session cookie rather than the client SDK, so an
 * unauthenticated visitor never receives the page at all — the redirect happens
 * before any markup is sent, instead of a flash of a private layout followed by
 * a client-side bounce.
 */
export const dynamic = "force-dynamic";

const SECTIONS = [
  { href: "/me/profile", title: "ملفي", body: "بياناتك، تخصصاتك، ومدينتك" },
  { href: "/me/requests", title: "طلباتي", body: "المشاريع التي نشرتها والعروض عليها" },
  { href: "/me/offers", title: "عروضي", body: "العروض التي قدّمتها على مشاريع" },
  { href: "/me/chats", title: "المحادثات", body: "رسائلك مع العملاء والمقاولين" },
  { href: "/me/goods", title: "إعلاناتي", body: "ما تعرضه في سوق المواد" },
  { href: "/me/saved", title: "المحفوظات", body: "المقاولون والمشاريع التي حفظتها" },
  { href: "/me/ads", title: "إعلاناتي الممولة", body: "الإعلانات التي نشرتها وحالتها" },
  { href: "/me/properties", title: "عقاراتي", body: "إعلاناتك العقارية وحالة مراجعتها" },
  { href: "/me/ideabooks", title: "دفاتر الأفكار", body: "الصور التي حفظتها لمشروعك" },
  { href: "/me/verification", title: "توثيق الحساب", body: "أرسل وثائقك للحصول على علامة التوثيق" },
  { href: "/me/notifications", title: "الإشعارات", body: "كل ما وصلك" },
  { href: "/me/settings", title: "الإعدادات", body: "الإشعارات وإعدادات عروض الأسعار" },
  { href: "/me/blocked", title: "الحسابات المحظورة", body: "من حظرتهم، وإلغاء الحظر" },
];

export default async function MePage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme");

  const me = await getContractor(phone);

  // The control is drawn from the list; the rules decide whether it lands.
  // Never the other way round — see moderators.ts.
  const moderator = isModerator(phone);

  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">
      <h1 className="text-2xl font-bold">حسابي</h1>
      <p className="mt-1 text-sm text-ink-faint" dir="ltr">
        {phone}
      </p>

      {me && (
        <p className="mt-2 text-ink-muted">
          {me.name}
          {me.location ? ` — ${me.location}` : ""}
        </p>
      )}

      <ul className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {SECTIONS.map((s, i) => (
          <li key={s.href}>
            <Reveal index={i % 6}>
              <Link
                href={s.href}
                className="card block h-full p-4 transition-all duration-fast hover:-translate-y-0.5 hover:shadow-md"
              >
                <span className="block font-semibold">{s.title}</span>
                <span className="mt-1 block text-sm text-ink-muted">{s.body}</span>
              </Link>
            </Reveal>
          </li>
        ))}
      </ul>

      {moderator && (
        <Link
          href="/admin"
          className="card mt-4 block p-4 text-center font-semibold text-accent transition-shadow duration-fast hover:shadow-md"
        >
          لوحة الإشراف
        </Link>
      )}
    </main>
  );
}
