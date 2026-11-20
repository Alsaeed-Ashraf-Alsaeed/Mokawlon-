// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { myProperties } from "@/lib/data/properties";
import { BadCursorError, myProperties as myPropertiesOnTheNewBackend } from "../../../../../backend/core/src/property-write.ts";
import { cardFromProperty } from "@/lib/models/propertyCard";
import { MeShell } from "@/components/me/MeShell";
import { MyPropertyCard } from "@/components/properties/MyPropertyCard";
import { DealFirstTip, MineDealChips } from "@/components/properties/MyPropertiesChrome";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import {
  checksFrom, isLicenceExpired, isLive, isRunEnded, NO_CHECKS, propertyFromJson, type CheckedProperty,
} from "@/lib/models/property";
import {
  editLabelOf, MY_PROPERTY_WORDS as W, mineDealFrom, mineEmptyText, myPropertyCardOf, myPropertyNotices, showsDealHint,
  type MineDeal,
} from "@/lib/models/myProperty";
import type { MyPropertyRow } from "@/components/properties/myPropertyEngine";

export const dynamic = "force-dynamic";

/**
 * «عقاراتي»: this account's listings in every status, each the compact card the owner picked (design C, the app's
 * 696f76e2) with its status, its views and «تعديل» inside it — the rejected ones carry the review note, which is the
 * only thing a moderator writes for the author specifically; the ones the FAL's end hid say so and offer the FAL's check
 * (650525ef, 0484); the lapsed-licence ones carry the renewal warning, because a listing that quietly stopped showing
 * reads as the app having eaten it.
 */
/** One of the owner's ads, from whichever sign-in this build runs: the ad with its checks, where its card links, and its view count. */
interface Mine {
  property: CheckedProperty;
  href: string;
  /** The ad's page's own address (its canonical path), which names its first photo: the card's photo flies to it. */
  morph: string;
  views: number | null;
  /** TAKEDOWN-RO (0384), the new backend's alone: a report's takedown hid it — drawn read-only, with no link and no action. */
  takenDown: boolean;
}

/** How many ads a page draws: G12's largest page. */
const SHOWN = 50;

/** A page of the owner's ads, and the cursor for the next; null after the last, and always on Firebase, which pages none. */
type Listed = { mine: Mine[]; next: string | null };

async function firebaseMine(): Promise<Listed | null> {
  const phone = await currentPhone();
  if (!phone) return null;
  // No check is asked of a Firebase build's ad (0484 is the new backend's).
  return { mine: (await myProperties(phone)).map((p) => {
    const href = cardFromProperty(p).href;
    // Firebase's page is by the document's id on every road in, as the card links (detailFromProperty).
    return { property: { ...p, ...NO_CHECKS }, href, morph: href, views: p.views, takenDown: false };
  }), next: null };
}

/**
 * The same on the new backend (W-2f): the owner's ads in every status, newest first, read as the signed-in visitor
 * (core's myProperties, the API's GET /me/properties), each read into the site's own model as the app's API build reads
 * it (propertyJsonFromMine): no place or rooms come with the owner's list, so the card shows none; the view count comes
 * with it (VIEW-COUNTS, G11's counter), as the Firebase build's did; a price of none is «على السوم» (0); the publisher
 * checks (0484) give `falHidden`. A card the board shows links by the ad's slug, its public address; any
 * other by its id, which the page answers to its owner alone with the ad and why the board does not show it
 * (propertyPage.ts, PILL-SIBLINGS c) — the board also asks `owner_visible`, which the site's model does not hold. The licence's
 * date comes as the day alone (core's to_char, Riyadh's), which is no stamp parseStamp reads, so a lapsed notice would
 * show on every ad: it is read as the start of that day in Riyadh, the instant core's own licence_lapsed turns at (an
 * expiry on or before Riyadh's today), and none as lapsed, as core reads none. Fifty to a page, and the next page by
 * G12's cursor (`?cursor=`, MINE-CURSOR), under the chip chosen (`?deal=`, core's own filter: «المغلقة» a deal done,
 * «المفتوحة» every other one). Null for nobody signed in.
 */
async function apiMine(cursor: string | null, deal: MineDeal | null): Promise<Listed | "again" | null> {
  const found = await asVisitor(async (tx) => {
    try {
      return await myPropertiesOnTheNewBackend(tx, { cursor, limit: SHOWN, deal });
    } catch (error) {
      if (error instanceof BadCursorError) return null;
      throw error;
    }
  });
  if (!found) return null;
  // A cursor that is not the list's, or one past rows since removed, starts again from the first page.
  if (!found.value || (cursor !== null && found.value.items.length === 0)) return "again";
  const mine = found.value.items.map((m) => {
    const property: CheckedProperty = {
      ...propertyFromJson({
        title: m.title, propertyType: m.propertyType, offerType: m.offerType, offerGroup: m.offerGroup, price: m.price ?? 0,
        status: m.status, dealStatus: m.dealStatus, reviewNote: m.reviewNote, isActive: m.isActive,
        adLicenseNumber: m.adLicenseNumber, adLicenseExpiry: m.adLicenseExpiry ? `${m.adLicenseExpiry}T00:00:00+03:00` : "",
        images: m.coverImage ? [m.coverImage] : [],
        date: m.postedAt, expiresAt: m.expiresAt ?? "",
      }, m.id),
      ...checksFrom(m.checks),
    };
    const onTheBoard = m.ownerVisible && isLive(property);
    // Its page names itself by its slug whichever road the card takes there: the board's page (detailFromCore) and the
    // owner's own (ownPropertyDetail) alike.
    return {
      property, href: `/properties/${encodeURIComponent(onTheBoard ? m.slug : m.id)}`, morph: `/properties/${encodeURIComponent(m.slug)}`,
      views: m.views, takenDown: m.takenDown,
    };
  });
  return { mine, next: found.value.nextCursor };
}

/** What the owner's controls are handed of an ad. */
const rowOf = (m: Mine): MyPropertyRow => ({
  id: m.property.id, status: m.property.status, isActive: m.property.isActive, dealStatus: m.property.dealStatus, views: m.views,
  runOver: m.property.status === "approved" && (isLicenceExpired(m.property) || isRunEnded(m.property)),
  falHidden: m.property.falHidden, editLabel: editLabelOf(m.property),
});

/** The page's own address under a chip, for the next page's link and for a bad cursor's way back. */
const listHref = (deal: MineDeal | null, cursor?: string) => {
  const q = [deal ? `deal=${deal}` : "", cursor ? `cursor=${encodeURIComponent(cursor)}` : ""].filter(Boolean).join("&");
  return q ? `/me/properties?${q}` : "/me/properties";
};

export default async function MyPropertiesPage({ searchParams }: { searchParams: Promise<{ cursor?: string | string[]; deal?: string | string[] }> }) {
  const asked = await searchParams;
  const raw = asked.cursor;
  const cursor = typeof raw === "string" && raw !== "" ? raw : null;
  const api = signInFrom(process.env) === "api";
  // The chips are the new backend's filter; a Firebase build lists every ad, as it did.
  const deal = api ? mineDealFrom(asked.deal) : null;
  const listed = api ? await apiMine(cursor, deal) : await firebaseMine();
  if (!listed) redirect("/login?next=%2Fme%2Fproperties");
  if (listed === "again") redirect(listHref(deal));
  const { mine, next } = listed;

  // The chips, once the list has answered, and not over an owner with no ad at all (nothing to filter).
  const chips = api && (deal !== null || mine.length > 0);
  // The first-deal tip (A-1): when there is an ad it is about; the browser says whether it was dismissed before.
  const tip = mine.some((m) => !m.takenDown && showsDealHint(m.property));

  return (
    <MeShell
      title={W.title}
      action={
        <Link href="/me/properties/new" className="btn btn-primary px-5 py-2.5 text-sm max-sm:min-h-11">
          {W.add}
        </Link>
      }
    >
      <ReadsAgainWhenShown />
      {chips && <MineDealChips deal={deal} />}
      {tip && <DealFirstTip />}

      {mine.length === 0 ? (
        <div className="rise-in rounded-panel border border-dashed border-line bg-[radial-gradient(90%_120%_at_50%_0%,var(--color-tint),transparent)] px-6 py-14 text-center">
          <span aria-hidden="true" className="mx-auto grid size-14 place-items-center rounded-2xl bg-accent/10 text-accent">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 21h18" />
              <path d="M5 21V7l7-4 7 4v14" />
              <path d="M9 21v-6h6v6" />
            </svg>
          </span>
          <p className="mt-4 whitespace-pre-line leading-relaxed text-ink-muted">{mineEmptyText(deal)}</p>
          {deal === null && (
            <div className="mt-6">
              <Link href="/me/properties/new" className="btn btn-primary">{W.add}</Link>
            </div>
          )}
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {mine.map((m, i) => (
            <MyPropertyCard
              key={m.property.id}
              index={i}
              view={myPropertyCardOf(m.property, m)}
              // A row a takedown hid is read-only (TAKEDOWN-RO): no notice offers it an edit, no action is drawn.
              notices={m.takenDown ? [] : myPropertyNotices(m.property)}
              row={m.takenDown ? null : rowOf(m)}
            />
          ))}
        </ul>
      )}
      {next ? (
        <div className="mt-6 text-center">
          <Link href={listHref(deal, next)} className="btn btn-quiet px-5 py-2 text-sm max-sm:min-h-11">
            عقارات أقدم
          </Link>
        </div>
      ) : (
        mine.length > 0 && <p className="mt-6 text-center text-xs text-ink-faint">{W.end}</p>
      )}
    </MeShell>
  );
}
