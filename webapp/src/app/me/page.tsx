// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { currentPhone } from "@/lib/auth/server";
import { isModerator } from "@/lib/auth/moderators";
import { getContractor } from "@/lib/data/contractors";
import { MeShell } from "@/components/me/MeShell";
import { MeNavIcon } from "@/components/me/MeNavIcon";
import {
  ME_GROUP_LABEL,
  ME_GROUP_ORDER,
  ME_SECTIONS,
} from "@/components/me/sections";
import { adminDb } from "@/lib/firebase/admin";
import { asBool } from "@/lib/models/parse";
import { GATE_OFF, gateFrom } from "@/lib/nafath";
import { NafathBanner, NafathPrompt } from "@/components/me/NafathNotice";

/**
 * The signed-in hub.
 *
 * Server-rendered off the session cookie rather than the client SDK, so an
 * unauthenticated visitor never receives the page at all — the redirect happens
 * before any markup is sent, instead of a flash of a private layout followed by
 * a client-side bounce.
 */
export const dynamic = "force-dynamic";

export default async function MePage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme");

  const me = await getContractor(phone);

  // النفاذ: the badge comes off the account document this page already needed,
  // so the banner, the dot and the prompt cost no extra read. The gate costs
  // one, and only on the two screens whose wording depends on it.
  const [userSnap, gateSnap] = await Promise.all([
    adminDb().collection("users").doc(phone).get(),
    adminDb().doc("config/nafath").get().catch(() => null),
  ]);
  const nafathVerified = asBool(
    (userSnap.data() as Record<string, unknown> | undefined)?.nafathVerified,
  );
  const nafathGate = gateSnap?.exists ? gateFrom(gateSnap.data()) : GATE_OFF;

  // The control is drawn from the list; the rules decide whether it lands.
  // Never the other way round — see moderators.ts.
  const moderator = isModerator(phone);

  return (
    <MeShell
      title="لوحة الحساب"
      lede={
        me?.name
          ? `${me.name}${me.location ? ` — ${me.location}` : ""}`
          : "كل ما يخص حسابك في مكان واحد."
      }
      action={
        <Link href="/me/properties/new" className="btn btn-primary">
          أضف عقارك
        </Link>
      }
    >
      {/* `dir="ltr"` on the paragraph made the whole block left-aligned inside
          an RTL page, so the number floated away from the heading above it. The
          direction belongs on the digits alone. */}
      <p className="text-sm text-ink-faint">
        <span dir="ltr">{phone}</span>
      </p>

      <div className="mt-6">
        <NafathBanner verified={nafathVerified} gate={nafathGate} />
      </div>
      <NafathPrompt phone={phone} verified={nafathVerified} gate={nafathGate} />

      <div className="mt-8 space-y-10">
        {ME_GROUP_ORDER.map((group) => (
          <section key={group}>
            <h2 className="text-sm font-bold text-ink-faint">
              {ME_GROUP_LABEL[group]}
            </h2>
            <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {ME_SECTIONS.filter((s) => s.group === group).map((s, i) => (
                <li key={s.href} className="in-view" style={{ animationDelay: `${(i % 6) * 35}ms` }}>
                  <Link
                    href={s.href}
                    spinner={false}
                    className="panel lift group flex h-full gap-4 p-5"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent transition-colors duration-medium group-hover:bg-accent group-hover:text-white">
                      <MeNavIcon icon={s.icon} size={18} />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-bold">{s.title}</span>
                      <span className="mt-1 block text-sm leading-relaxed text-ink-muted">
                        {s.body}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {moderator && (
        <Link
          href="/admin"
          className="panel lift mt-10 flex items-center justify-between gap-4 p-5"
        >
          <span>
            <span className="block font-bold text-accent">لوحة الإشراف</span>
            <span className="mt-1 block text-sm text-ink-muted">
              مراجعة الإعلانات والبلاغات وطلبات التوثيق.
            </span>
          </span>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-accent">
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </Link>
      )}
    </MeShell>
  );
}
