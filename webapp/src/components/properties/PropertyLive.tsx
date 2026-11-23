// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The advert's page reads again when it is shown again (property_page.dart's ReadsAgainWhenShown and readAgain, 290645dd;
 * root AGENTS.md: «every actions should push a notification and update the relevant page»): the price, the deal, the
 * photos and the ad licence a page drew from the cache follow the advert while it is open. The page is one cached page for
 * every visitor (ISR, `revalidate = 900`), so `router.refresh()` would only serve that render again; this island holds
 * those fields (`PropertyLive`) for the parts of the page that draw them (PropertyLiveParts: the gallery, the deal's chips,
 * the price, the ad licence's row, the licences' chips) and reads them again through the API when the page is shown again
 * (D's useReadsAgainWhenShown: the tab back in view, a back-forward restore, a return inside the site) — the visitor's own
 * read first while signed in (askIfMine, the read HiddenFromOwner asks at that same moment, shared while it is in flight),
 * then the public read, as the app reads an advert handed in whole. A read that answers nothing (gone, hidden, failed)
 * keeps what is drawn; only the latest answer counts. Each part draws the server's own drawing (its children) until a read
 * changes something, then its own, from the same function; what changed rises in.
 *
 * The app also reads again when a push about the advert is heard while it is on screen; a page of the site hears no push
 * (there is no in-page notice signal), so the site reads again on being shown again alone.
 *
 * «محجوز» is not the advert's own publisher's to read (property_page.dart: `reserved && !_isMine`): the island learns that
 * from the same owner read on arrival (shared with HiddenFromOwner's, so it costs nothing), as the contact buttons do.
 * Read cost: nothing on arrival beyond HiddenFromOwner's read; per return, signed in, one owner read (shared) and, unless
 * the advert is theirs, one public read; a guest, one public read.
 */
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { apiRequest } from "@/lib/api/client";
import { askIfMine } from "@/lib/api/ownAdvert";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { withAdLicenceBadge } from "@/lib/models/propertyDetail";
import { liveFromMine, liveFromPublic, sameLive, type PropertyLive } from "@/lib/models/propertyLive";
import {
  drawAdLicence, drawDealChips, drawGallery, drawLicenceBadges, drawOfferRega, drawPrice, type PriceFrame,
} from "./PropertyLiveParts";

/** Which advert the island reads again: its id, and whether only its owner can read it (their own page, off the board). */
export interface LiveTarget {
  id: string;
  ownOnly: boolean;
}

/** One answer: the advert's fields, and whether it is the visitor's own. */
export interface LiveAnswer {
  live: PropertyLive;
  mine: boolean;
}

// Past the browser's HTTP cache: a read again is asked because what was drawn may be old.
const fresh = ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: "no-store" })) as typeof fetch;

/**
 * The advert read again: signed in, the visitor's own read first (GET /me/properties/:id, 404 for anybody else's); then,
 * unless only its owner can read it, the public read (GET /properties/:id). `publicToo` false asks the own read alone (the
 * arrival's). Null: nothing answered, and what is drawn stays.
 */
export async function readLiveAgain(
  t: LiveTarget, signedIn: boolean, { publicToo = true, fetcher = fresh }: { publicToo?: boolean; fetcher?: typeof fetch } = {},
): Promise<LiveAnswer | null> {
  if (signedIn) {
    const own = await askIfMine({ propertyId: t.id });
    const live = own.ok ? liveFromMine(own.data) : null;
    if (live) return { live, mine: true };
  }
  if (t.ownOnly || !publicToo) return null;
  const pub = await apiRequest<unknown>("GET", `/properties/${encodeURIComponent(t.id)}`, undefined, fetcher);
  const live = pub.ok ? liveFromPublic(pub.data) : null;
  return live ? { live, mine: false } : null;
}

interface Shown {
  live: PropertyLive;
  /** As the server drew it. */
  drawn: PropertyLive;
  mine: boolean;
  /** Whether the island draws its own parts: once a read changed what the server drew. */
  own: boolean;
}

const Live = createContext<Shown | null>(null);

function useShown(): Shown {
  const shown = useContext(Live);
  if (!shown) throw new Error("PropertyLive: drawn outside the advert's island");
  return shown;
}

/**
 * The island. `initial` is what the server drew; `target` is null where there is nothing to read (a build for Firebase,
 * a page with no id); `mine` is true on the owner's own page, off the board. Keyed by the advert on the page, so another
 * advert's page never starts from this one's fields; a newer render of the same page is taken as it comes.
 */
export function PropertyLiveIsland({ initial, target, mine = false, children }: {
  initial: PropertyLive;
  target: LiveTarget | null;
  mine?: boolean;
  children: ReactNode;
}) {
  const [shown, setShown] = useState<Shown>({ live: initial, drawn: initial, mine, own: false });
  if (!sameLive(shown.drawn, initial)) setShown({ live: initial, drawn: initial, mine: shown.mine, own: shown.mine !== mine });
  const latest = useRef(0);
  // The sign-in's mark, heard as every gate here hears it; a mark another tab took away is the owner read's own to find
  // (askIfMine sends nothing without it), and the public read answers then.
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);

  const ask = (publicToo: boolean) => {
    if (!target) return;
    const n = ++latest.current;
    void readLiveAgain(target, marked, { publicToo }).then((answer) => {
      if (!answer || n !== latest.current) return;
      setShown((s) => {
        const ownership = mine || answer.mine;
        return { ...s, live: answer.live, mine: ownership, own: s.own || !sameLive(answer.live, s.drawn) || ownership !== mine };
      });
    });
  };

  // On arrival, signed in (and on a sign-in in this tab): the owner's read HiddenFromOwner asks at that moment, for «محجوز»
  // and the owner's own fields.
  // A guest's asks nothing (readLiveAgain sends no own read without the mark, and no public read on arrival).
  useEffect(() => {
    ask(false);
    // On the mark alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marked]);
  useReadsAgainWhenShown(() => ask(true));

  return <Live.Provider value={shown}>{children}</Live.Provider>;
}

/** The gallery: the server's drawing (`children`) until a read changes the advert, then its own, its first photo named by
 *  the same address as the server's (`address`, the page's canonical path), so a card still flies into it. */
export function LiveGallery({ title, address, children }: { title: string; address?: string; children: ReactNode }) {
  const s = useShown();
  return <>{s.own ? drawGallery(s.live.images, title, address) : children}</>;
}

/** «قابل للتفاوض» and «محجوز». */
export function LiveDealChips({ children }: { children: ReactNode }) {
  const s = useShown();
  return <>{s.own ? drawDealChips(s.live, s.mine, s.drawn) : children}</>;
}

/** The price, its unit and what a square metre costs; `frame` is the page's (the unit, the area, what the figure is by), which
 *  no read changes. */
export function LivePrice({ frame, children }: { frame: PriceFrame; children: ReactNode }) {
  const s = useShown();
  return <>{s.own ? drawPrice(s.live, frame, s.drawn) : children}</>;
}

/** REGA's mark and «موثّق من الهيئة العامة للعقار» beside the offer's word, while the ad licence is live. */
export function LiveOfferRega({ children }: { children: ReactNode }) {
  const s = useShown();
  return <>{s.own ? drawOfferRega(s.live) : children}</>;
}

/** «رقم ترخيص الإعلان», with REGA's seal. */
export function LiveAdLicence({ children }: { children: ReactNode }) {
  const s = useShown();
  return <>{s.own ? drawAdLicence(s.live, s.drawn) : children}</>;
}

/** The licences' chips, «إعلان موثّق» following the ad licence; `others` are every chip but that one. */
export function LiveLicenceBadges({ others, children }: { others: { key: string; label: string }[]; children: ReactNode }) {
  const s = useShown();
  return <>{s.own ? drawLicenceBadges(withAdLicenceBadge(s.live.adLicence !== "", others)) : children}</>;
}
