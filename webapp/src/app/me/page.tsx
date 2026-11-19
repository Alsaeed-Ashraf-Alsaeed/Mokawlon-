// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { currentPhone } from "@/lib/auth/server";
import { currentMe } from "@/lib/auth/account";
import { moderatorStanding } from "../../../../backend/core/src/me.ts";
import { signInFrom } from "@/lib/auth/signInMode";
import { isModerator } from "@/lib/auth/moderators";
import { getContractor } from "@/lib/data/contractors";
import { MeShell } from "@/components/me/MeShell";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { NotificationsBell } from "@/components/me/notifications/NotificationsBell";
import { MeNavIcon } from "@/components/me/MeNavIcon";
import {
  HUB_GROUP_ORDER,
  ME_GROUP_LABEL,
  hubSections,
} from "@/components/me/sections";
import { adminDb } from "@/lib/firebase/admin";
import { GATE_OFF, badgeFrom, gateFrom, type NafathGate } from "@/lib/nafath";
import { NafathBanner } from "@/components/me/NafathNotice";
import { OfficialBadge } from "@/components/badges/OfficialBadge";
import { roleLabel } from "@/lib/signupRoles";
import { ProfileRatingCard, type ProfileRatings } from "@/components/ratings/ProfileRatingCard";

/**
 * The signed-in hub.
 *
 * Server-rendered off the session cookie rather than the client SDK, so an
 * unauthenticated visitor never receives the page at all — the redirect happens
 * before any markup is sent, instead of a flash of a private layout followed by
 * a client-side bounce.
 */
export const dynamic = "force-dynamic";

/** What the hub shows, from whichever sign-in this build runs. */
interface Hub {
  phone: string;
  name: string;
  location: string;
  nafathVerified: boolean;
  /** «فال»: a broker's FAL licence verified and current (MeView.falVerified, 0484). A badge, never the number. */
  falVerified: boolean;
  nafathGate: NafathGate;
  moderator: boolean;
  /** Which account this is, as the app's profile header names it (`roleLabel`); null where the build cannot say. */
  wasCustomer: boolean | null;
  /** The account's ratings, from the same read (MeView.ratings); absent where the build has no ratings to show. */
  ratings?: ProfileRatings;
}

async function firebaseHub(): Promise<Hub | null> {
  const phone = await currentPhone();
  if (!phone) return null;

  const me = await getContractor(phone);

  // النفاذ: the badge comes off the account document this page already needed,
  // so the banner, the dot and the prompt cost no extra read. The gate costs
  // one, and only on the two screens whose wording depends on it.
  const [userSnap, gateSnap] = await Promise.all([
    adminDb().collection("users").doc(phone).get(),
    adminDb().doc("config/nafath").get().catch(() => null),
  ]);
  return {
    phone,
    name: me?.name ?? "",
    location: me?.location ?? "",
    nafathVerified: badgeFrom(
      (userSnap.data() as Record<string, unknown> | undefined)?.nafathVerified,
    ),
    nafathGate: gateSnap?.exists ? gateFrom(gateSnap.data()) : GATE_OFF,
    // FAL is checked on the new backend alone (0484): the Firebase document holds no licence.
    falVerified: false,
    // The control is drawn from the list; the rules decide whether it lands.
    // Never the other way round — see moderators.ts.
    moderator: isModerator(phone),
    // The Firebase document carries no account type this page reads; the new backend's does (below).
    wasCustomer: null,
  };
}

/**
 * The same, on the new backend (W-2a): the account, the نفاذ gate and the
 * caller's place on the moderators list in one read as the signed-in visitor
 * (`currentMe`, with core's moderatorStanding), the city its location. The
 * moderators' link is drawn from the list (`app_is_listed_moderator()`, 0346),
 * as the Firebase half's is from MODERATOR_PHONES: a moderator who has not
 * stepped up is shown the way in, and /admin's gate asks them to step up
 * (W-12i). Whether a moderator's decision lands is the database's.
 */
async function apiHub(): Promise<Hub | null> {
  const found = await currentMe((tx) => moderatorStanding(tx));
  if (!found) return null;
  const { me, gate, also: standing } = found;
  return {
    phone: me.phone ?? "",
    name: me.name,
    location: me.city?.name ?? "",
    nafathVerified: me.nafathVerified,
    falVerified: me.falVerified,
    nafathGate: gate,
    moderator: standing === "listed" || standing === "elevated",
    // The account's type, as the app reads it (me_api.dart: `wasCustomer` is `role == 'customer'`).
    wasCustomer: me.role === "customer",
    ratings: me.ratings,
  };
}

export default async function MePage() {
  const hub = signInFrom(process.env) === "api" ? await apiHub() : await firebaseHub();
  if (!hub) redirect("/login?next=%2Fme");
  const { phone, nafathVerified, nafathGate, moderator } = hub;

  return (
    <MeShell
      title="لوحة الحساب"
      // The rail is role-exact too, from this same read: no second read of the account for it.
      wasCustomer={hub.wasCustomer}
      lede={
        hub.name
          ? `${hub.name}${hub.location ? ` — ${hub.location}` : ""}`
          : "كل ما يخص حسابك في مكان واحد."
      }
      action={
        <div className="flex items-center gap-3">
          {/* The bell at the top of «حسابي», as profile_page.dart draws it. */}
          <NotificationsBell look="panel" />
          <Link href="/me/properties/new" className="btn btn-primary">
            أضف عقارك
          </Link>
        </div>
      }
    >
      {/* `dir="ltr"` on the paragraph made the whole block left-aligned inside
          an RTL page, so the number floated away from the heading above it. The
          direction belongs on the digits alone. */}
      {/* The marks the state gave the account, under its name and above its type, as everyone else sees them on its public
          profile (the app's ProfileHeaderCard, e17d9ec3; the owner, 19 Nov 2026: «verification badges should appear in the
          user profile page»): «نفاذ» once verified through النفاذ الوطني, «فال» while a broker's FAL is current. Badges,
          never a number. */}
      {(nafathVerified || hub.falVerified) && (
        <div data-profile-marks="" className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {nafathVerified && <OfficialBadge mark="nafath" />}
          {hub.falVerified && <OfficialBadge mark="fal" />}
        </div>
      )}
      <p className="flex flex-wrap items-center gap-2 text-sm text-ink-faint">
        <span dir="ltr">{phone}</span>
        {/* The app's pill on its profile header (SIGNUP-ROLES' name for the account, 6 Nov). */}
        {hub.wasCustomer !== null && (
          <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent">
            {roleLabel(hub.wasCustomer)}
          </span>
        )}
      </p>

      {/* «التقييمات» under the account's header, as the app's profile draws it (profile_page.dart). */}
      {hub.ratings !== undefined && (
        <div className="mt-6">
          <ProfileRatingCard summary={hub.ratings} />
        </div>
      )}

      <div className="mt-6">
        <NafathBanner verified={nafathVerified} gate={nafathGate} />
      </div>

      <div className="mt-8 space-y-10">
        {/* The app's order: «نشاطي», then «أعلن» (the paid-ad form, out of the header since the app moved it into حسابي),
            then the account. */}
        {HUB_GROUP_ORDER.map((group) => (
          <section key={group}>
            <h2 className="text-sm font-bold text-ink-faint">
              {ME_GROUP_LABEL[group]}
            </h2>
            <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {/* «نشاطي» in the app's order: a contractor's «عروضي» first, a customer's ask and «مشاريعي» first
                  (sections.ts). The role's own row leads wide, on the brand's gradient: it is the row the app put on
                  top of all of them. */}
              {hubSections(group, hub.wasCustomer).map((s, i) => (
                <li
                  key={s.href}
                  className={`in-view ${s.role ? "sm:col-span-2 xl:col-span-1" : ""}`}
                  style={{ animationDelay: `${(i % 6) * 35}ms` }}
                >
                  <Link
                    href={s.href}
                    spinner={false}
                    className={`panel lift group flex h-full gap-4 p-5 ${s.role ? "ring-1 ring-accent/15" : ""}`}
                  >
                    <span
                      className={`grid size-10 shrink-0 place-items-center rounded-xl transition-[background-color,color,transform,scale] duration-medium group-hover:scale-105 ${
                        s.role
                          ? "bg-linear-to-br from-brand-splash to-accent-strong text-white shadow-[0_6px_16px_-8px_rgba(48,101,67,0.7)]"
                          : "bg-accent-soft text-accent group-hover:bg-accent group-hover:text-white"
                      }`}
                    >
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
      {/* The hub read again, quietly, when the page is shown again (the app's ProfilePage is ReadsAgainWhenShown). */}
      <ReadsAgainWhenShown />
    </MeShell>
  );
}
