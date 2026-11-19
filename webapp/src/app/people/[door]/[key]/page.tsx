// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import Image from "next/image";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { personThrough } from "@/lib/data/ratingsPages";
import {
  contractorPageOf, memberSince, PROFILE_WORDS, profileChips, profileHref, profileListFrom, profileMarks, profileRatingsHref,
  type ProfileChip,
} from "@/lib/models/publicProfile";
import { RATINGS_OPEN } from "@/lib/models/ratings";
import { STAGGER } from "@/lib/motion";
import { safeImageUrl } from "@/lib/safe";
import { AppLink as Link } from "@/components/nav/AppLink";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { Container } from "@/components/layout/Container";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { OfficialBadge } from "@/components/badges/OfficialBadge";
import { ProfileLists } from "@/components/ratings/ProfileLists";
import { RatingsMotion } from "@/components/ratings/RatingsMotion";
import { RatingsOverallCard } from "@/components/ratings/RatingsOverallCard";

/**
 * A person's public profile, reached THROUGH a thing (S-C1; public_profile_page.dart): `/people/by-<door>/<key>`, the API's own door
 * and key: a rating's rater (`by-review`), a project's owner (`by-request`), an ad's publisher (`by-property`, `by-listing`), a chat's
 * other party (`by-thread`, signed in only). The photo, the name, under it the official marks «نفاذ» and «فال» (OfficialBadge, a6d676a3:
 * badges, never a number), the chips («مقاول» or «صاحب مشروع أو عقار», «حساب موثق»), the city and «عضو منذ …», then the same ratings
 * card as the account's own,
 * with «عرض كل التقييمات» to every rating, read only; under it what the person publishes, in three tabs (S-C2, ProfileLists:
 * «العقارات», «إعلانات السوق», «المشاريع», `?list=`, the first the kind of thing the profile was reached through). No contact of any
 * kind: the server sends none. A contractor is sent to their
 * contractor page (openContractorPageInPlace); a door that names nobody is «هذا الملف غير متاح» (a 404); a signed door asked by a
 * guest sends them to sign in and back.
 *
 * Reads: one query (core's publicProfile, as the visitor when signed in, else the public reader), shared by the metadata and the
 * page; then, streamed under the card, the chosen tab's first page (three core queries, ProfileLists). Per request: who is asking
 * decides what a signed door answers. Not indexed: the same person stands behind many doors.
 */

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ door: string; key: string }>; searchParams?: Promise<{ list?: string | string[] }> };

const personOf = cache((door: string, key: string) => personThrough(door, key));

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { door, key } = await params;
  const who = await personOf(door, key);
  return {
    title: who.kind === "page" ? `${who.profile.name} · ${PROFILE_WORDS.title}` : PROFILE_WORDS.title,
    robots: { index: false, follow: true },
  };
}

function ChipIcon({ chip }: { chip: ProfileChip["key"] }) {
  const d =
    chip === "verified" ? "M9 12l2 2 4-4M12 3l2.4 1.8 3 .2.9 2.9 2.2 2-1 2.8 1 2.8-2.2 2-.9 2.9-3 .2L12 21l-2.4-1.8-3-.2-.9-2.9-2.2-2 1-2.8-1-2.8 2.2-2 .9-2.9 3-.2z"
    : "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 20c0-3 3.1-5 7-5s7 2 7 5";
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      <path d={d} />
    </svg>
  );
}

/** The person's photo, big, in a ring of the brand's light; their initial on the tint where they set none. */
function ProfilePhoto({ url, name }: { url: string; name: string }) {
  return (
    <span className="mk-avatar-in relative block rounded-full bg-gradient-to-br from-accent via-brand-splash to-tint p-1 shadow-lift">
      {url !== "" ? (
        <Image
          src={safeImageUrl(url)}
          alt={name}
          width={112}
          height={112}
          sizes="112px"
          priority
          className="size-24 rounded-full border-4 border-white bg-tint object-cover sm:size-28"
        />
      ) : (
        <span aria-hidden="true" className="flex size-24 items-center justify-center rounded-full border-4 border-white bg-tint text-4xl font-extrabold text-accent sm:size-28">
          {Array.from(name.trim())[0] ?? ""}
        </span>
      )}
    </span>
  );
}

export default async function PublicProfilePage({ params, searchParams }: Params) {
  const { door: segment, key } = await params;
  const chosen = profileListFrom((await searchParams)?.list);
  const who = await personOf(segment, key);
  if (who.kind === "signin") redirect(`/login?next=${encodeURIComponent(profileHref(who.door, key))}`);
  if (who.kind === "missing") notFound();
  const p = who.profile;
  const contractor = contractorPageOf(p);
  if (contractor) redirect(contractor);

  const chips = profileChips(p);
  const marks = profileMarks(p);
  return (
    <main>
      {/* Read again, quietly, when the page is shown again (the app's PublicProfilePage and its lists are ReadsAgainWhenShown):
          the person, their card and the tab shown; what is on screen stays until the answer lands. */}
      <ReadsAgainWhenShown />
      <RatingsMotion />
      <section className="relative isolate overflow-hidden border-b border-line/60 bg-ground">
        <div aria-hidden="true" className="aurora" />
        <div aria-hidden="true" className="grid-lines absolute inset-0 -z-10 opacity-50" />
        <Container className="relative pb-10 pt-8">
          <Breadcrumbs items={[{ label: "الرئيسية", href: "/" }, { label: PROFILE_WORDS.title }]} />
          <div className="mt-6 flex flex-col items-center text-center">
            <ProfilePhoto url={(p.imageUrl ?? "").trim()} name={p.name} />
            <p className="mt-5 text-xs font-bold text-accent">{PROFILE_WORDS.title}</p>
            <h1 className="mt-1 text-balance text-h2 font-extrabold">{p.name}</h1>
            {/* Under the name, above the chips, the official marks (the owner, 19 Nov 2026; public_profile_page.dart's
                publicProfileMarks): «نفاذ» for an account verified through النفاذ الوطني, «فال» for a broker whose FAL is current. */}
            {marks.length > 0 && (
              <ul data-profile-marks className="mt-1.5 flex flex-wrap justify-center gap-x-3 gap-y-1.5">
                {marks.map((m, i) => (
                  <li key={m} data-mark={m} className="mk-chip-pop" style={{ animationDelay: `${160 + i * STAGGER}ms` }}>
                    <OfficialBadge mark={m} />
                  </li>
                ))}
              </ul>
            )}
            <ul data-profile-chips className={`${marks.length > 0 ? "mt-3" : "mt-4"} flex flex-wrap justify-center gap-2`}>
              {chips.map((c, i) => (
                <li
                  key={c.key}
                  data-chip={c.key}
                  className="mk-chip-pop inline-flex items-center gap-1.5 rounded-full border border-accent/20 bg-white/80 px-3 py-1 text-xs font-bold text-accent shadow-soft backdrop-blur"
                  style={{ animationDelay: `${220 + i * STAGGER}ms` }}
                >
                  <ChipIcon chip={c.key} />
                  {c.label}
                </li>
              ))}
            </ul>
            <ul data-profile-facts className="rise-in mt-4 flex flex-wrap justify-center gap-x-5 gap-y-1 text-xs text-ink-muted" style={{ animationDelay: "320ms" }}>
              {p.city && (
                <li className="inline-flex items-center gap-1">
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="text-ink-faint">
                    <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" />
                  </svg>
                  {p.city}
                </li>
              )}
              <li className="inline-flex items-center gap-1">
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="text-ink-faint">
                  <rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4M16 3v4M4 10h16" />
                </svg>
                {memberSince(p.joinedAt)}
              </li>
            </ul>
          </div>
        </Container>
      </section>
      <Container className="pb-[var(--section-y)] pt-8">
        <div className="mx-auto max-w-xl">
          <RatingsOverallCard
            rating={p.ratings.overall}
            footer={
              <Link
                href={profileRatingsHref(who.door, key)}
                data-ratings-open
                className="group flex items-center justify-end gap-1 text-sm font-semibold text-accent"
              >
                {RATINGS_OPEN}
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="transition-transform duration-fast group-hover:-translate-x-1">
                  <path d="M15 18l-6-6 6-6" />
                </svg>
              </Link>
            }
          />
        </div>
        <ProfileLists door={who.door} personKey={key} chosen={chosen} />
      </Container>
    </main>
  );
}
