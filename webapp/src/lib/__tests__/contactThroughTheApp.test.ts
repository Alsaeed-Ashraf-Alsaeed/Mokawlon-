// منصة مقاولون — W-P of the closed-chats plan: a contractor's profile and a sponsored ad's page offer what the app's do,
// «مراسلة» and nothing else (the owner, 10 Nov 2026: contact is through the app only; each_worker_page.dart and
// sponsored_ad_page.dart dropped their tel: and WhatsApp). Held by value: each page is run with its server reads stood in
// and rendered, with a view that CARRIES numbers — the worst case, a server that still sent one — and the HTML must carry
// no number, no call link and no WhatsApp link, on the new backend's build; on the Firebase build, no call or WhatsApp link.
// The chat starters are markers that say whom they open and with what word. And the lead counter that listened around
// those links went with them, as the app's profile tells nobody a contact was opened (the last describe).
import { describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const state = vi.hoisted(() => ({ found: null as unknown, mode: "api" as "api" | "firebase" }));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => state.mode }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/data/adSurfaces", () => ({ loadAdPage: async () => state.found }));
vi.mock("@/lib/data/contractorPage", () => ({ loadContractorPage: async () => state.found, relatedContractors: async () => [] }));
vi.mock("@/components/HiddenFromOwner", () => ({
  HiddenFromOwner: ({ owned, children }: { owned: unknown; children: ReactNode }) =>
    createElement("x-hidden-from-owner", { "data-owned": JSON.stringify(owned) }, children),
}));
vi.mock("@/components/chat/StartChatApi", () => ({
  StartChatApi: (p: { to: unknown; projectSummary?: string; back: string; className?: string; children?: ReactNode }) =>
    createElement("x-start-chat", { "data-to": JSON.stringify(p.to), "data-summary": p.projectSummary ?? "", "data-back": p.back, "data-class": p.className }, p.children),
}));
vi.mock("@/components/chat/StartChatButton", () => ({
  StartChatButton: (p: { className?: string; children?: ReactNode }) => createElement("x-start-chat-firebase", { "data-class": p.className }, p.children),
}));
vi.mock("@/components/ModerationMenu", () => ({ ModerationMenu: () => null }));
vi.mock("@/components/InviteToBid", () => ({ InviteToBid: () => null }));
vi.mock("@/components/SaveToggle", () => ({ SaveToggle: () => null }));
vi.mock("@/components/ReportOrBlock", () => ({ ReportOrBlock: () => null }));
vi.mock("@/components/ReviewForm", () => ({ ReviewForm: () => null }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<object>()),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
  permanentRedirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

// Declared in backend/etl/fixtures/known-numbers.txt. Two, so a WhatsApp number of its own is looked for as well.
const NUMBER = "+966500000000";
const WHATSAPP = "+966500000001";
const DIGITS = [NUMBER, WHATSAPP].map((n) => n.slice(4));
const ID = "01890a5d-ac96-774b-bcce-b302099e0001";

/** An async server component's output, awaited, all the way down; anything else is left to React. */
async function resolved(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map(resolved));
  if (!isValidElement(node)) return node;
  const el = node as ReactElement<{ children?: ReactNode }>;
  if (typeof el.type === "function" && el.type.constructor.name === "AsyncFunction") {
    return resolved(await (el.type as (p: unknown) => Promise<ReactNode>)(el.props));
  }
  if (el.props.children === undefined) return el;
  return { ...el, props: { ...el.props, children: await resolved(el.props.children) } } as ReactElement;
}
async function html(page: () => Promise<ReactNode>): Promise<string> {
  return renderToStaticMarkup(await resolved(await page()) as ReactElement);
}

/** A contractor's page whose view carries both numbers, on the build `mode`. */
async function contractor(mode: "api" | "firebase"): Promise<string> {
  state.mode = mode;
  const { contractorDetailFromCore } = await import("@/lib/models/contractorDetail");
  const view = contractorDetailFromCore({
    id: ID, slug: "moassasat-albinaa-7h3k", matchedBy: "slug", name: "مؤسسة البناء", imageUrl: "", aboutMe: "", cityId: 1,
    regionId: 1, verified: false, nafathVerified: false, joinedAt: "2025-01-02", isAvailable: true,
    ratingCount: 0, ratingAvg: null, avgResponseMinutes: null, hourlyRateMinor: null, hourlyRateText: "",
    trades: [{ tradeId: 7, ordinal: 1, isPrimary: true }], serviceAreas: [{ cityId: 1, isPrimary: true }],
    portfolio: [], portfolioTotal: 0, jobsDoneCount: 0,
  } as never, { trades: ["سباك"], city: "الرياض" });
  // The worst case: a view that names the contractor's numbers, as a server before 10 Nov sent them. On Firebase the page
  // writes by its own key, which is not a contact and is the build's address (`writeKey`), so it is left as the view has it.
  state.found = { kind: "page", similar: [], view: { ...view, phone: NUMBER, whatsapp: WHATSAPP, writeKey: mode === "firebase" ? { phone: "x" } : null } };
  return html(async () => (await import("@/app/contractor/[address]/page")).default({ params: Promise.resolve({ address: "moassasat-albinaa-7h3k" }) } as never));
}

/** A sponsored ad's page whose view carries the advertiser's typed number, on the build `mode`; `keyed`, whether the view
 *  carries the advert's id on the new backend: on the API build always, and on a Firebase sign-in only where its public
 *  pages read the new backend (MOKAWLON_PUBLIC_READS=postgres, which signInMode allows beside a Firebase sign-in). */
async function ad(mode: "api" | "firebase", keyed = mode === "api"): Promise<string> {
  state.mode = mode;
  const { adDetailFromCore } = await import("@/lib/models/adDetail");
  const view = adDetailFromCore({
    id: ID, slug: "khasm-al-azl-7h3k", title: "خصم على العزل", details: "تفاصيل", kind: "offering", cityId: 1, regionId: 1,
    districtId: null, districtRaw: "", price: 500, priceText: "٥٠٠ ريال", postedAt: "2026-09-01T07:00:00.000Z", expiresAt: null,
    coverImage: null, tradeIds: [], locationUrl: "", images: [],
  } as never, { trades: [], place: null });
  state.found = { kind: "page", view: { ...view, contactPhone: NUMBER, advertKey: keyed ? view.advertKey : null } };
  return html(async () => (await import("@/app/ads/[id]/page")).default({ params: Promise.resolve({ id: "khasm-al-azl-7h3k" }) } as never));
}

/** Every way the HTML reaches a person outside the app: a call, WhatsApp by any spelling, a text message, or a number. */
function outside(markup: string): string[] {
  const found: string[] = [];
  for (const m of markup.matchAll(/(?:href|content|data-[a-z-]+)="([^"]*)"/g)) {
    const v = m[1];
    if (/^(tel|sms):/i.test(v) || /wa\.me|whatsapp/i.test(v)) found.push(v);
  }
  for (const d of DIGITS) if (markup.includes(d)) found.push(`the number …${d.slice(-4)}`);
  if (/"telephone"/.test(markup)) found.push("a structured-data telephone");
  return found;
}
/** The chat starters, as the markers name them: whom, about what, back to where, and their word. */
const starters = (markup: string) => [...markup.matchAll(/<x-start-chat data-to="([^"]*)" data-summary="([^"]*)" data-back="([^"]*)" data-class="([^"]*)">([^<]*)<\/x-start-chat>/g)]
  .map(([, to, summary, back, cls, word]) => ({ to: JSON.parse(to.replaceAll("&quot;", '"')), summary, back, cls, word }));

describe("contact through the app only: «مراسلة», and no number in the page", () => {
  it("a contractor's profile on the new backend: «مراسلة» by their account, and no number, call or WhatsApp", async () => {
    const page = await contractor("api");
    expect(outside(page)).toEqual([]);
    expect(starters(page)).toEqual([{ to: { otherUserId: ID }, summary: "", back: "/contractor/moassasat-albinaa-7h3k", cls: "btn btn-primary w-full", word: "مراسلة" }]);
    // Drawn for everybody but the contractor themselves (PRE-2): inside the owner's marker, asked by their account.
    expect(page).toMatch(/<x-hidden-from-owner data-owned="\{&quot;accountId&quot;:&quot;01890a5d-ac96-774b-bcce-b302099e0001&quot;\}"><x-start-chat /);
  });

  it("a sponsored ad's page on the new backend: «مراسلة» by the advert, about its title, and no number, call or WhatsApp", async () => {
    const page = await ad("api");
    expect(outside(page)).toEqual([]);
    expect(starters(page)).toEqual([{ to: { sponsoredAdId: ID }, summary: "خصم على العزل", back: "/ads/khasm-al-azl-7h3k", cls: "btn btn-primary w-full", word: "مراسلة" }]);
    expect(page).toMatch(/<x-hidden-from-owner data-owned="\{&quot;adId&quot;:&quot;01890a5d-ac96-774b-bcce-b302099e0001&quot;\}"><div class="mt-8"><x-start-chat /);
    // The words the page drew before: gone.
    expect(page).not.toContain("واتساب المعلن");
    expect(page).not.toContain(">اتصال<");
  });

  it("the Firebase build draws no call or WhatsApp link either: the profile its own «مراسلة», the ad none", async () => {
    const profile = await contractor("firebase");
    expect(outside(profile).filter((f) => !f.startsWith("the number"))).toEqual([]);
    expect(profile).toContain('<x-start-chat-firebase data-class="btn btn-primary w-full">مراسلة</x-start-chat-firebase>');
    const advert = await ad("firebase");
    expect(outside(advert)).toEqual([]);
    expect(starters(advert)).toEqual([]);
  });

  it("a Firebase sign-in opens no chat by the advert even where the page reads the new backend: J2 needs its session", async () => {
    // The view carries the advert's id (MOKAWLON_PUBLIC_READS=postgres beside MOKAWLON_SIGN_IN=firebase), so only the
    // sign-in decides: no starter, and no number, call or WhatsApp either.
    const advert = await ad("firebase", true);
    expect(advert).not.toContain("<x-start-chat");
    expect(outside(advert)).toEqual([]);
    // CONTROL: the same keyed view on the API build draws its «مراسلة».
    expect(starters(await ad("api", true))).toHaveLength(1);
  });

  it("CONTROL: a call, a WhatsApp and a number are each found, however spelled", () => {
    expect(outside(`<a href="tel:${NUMBER}"></a><a href="https://wa.me/966500000001?text=x"></a><a href="whatsapp://send?phone=1"></a><a href="sms:1"></a>`))
      .toEqual([`tel:${NUMBER}`, "https://wa.me/966500000001?text=x", "whatsapp://send?phone=1", "sms:1", "the number …0000", "the number …0001"]);
    expect(outside(`<script type="application/ld+json">{"telephone":"x"}</script>`)).toEqual(["a structured-data telephone"]);
    expect(outside(`<p>${WHATSAPP.slice(4)}</p>`)).toEqual(["the number …0001"]);
  });
});

describe("nor a lead counter: the profile tells the contractor of no contact opened, as the app's tells none", () => {
  // The counter listened around the profile's call and WhatsApp links and told the contractor one was opened (W-8k: C9,
  // POST /contractors/:id/contacted). The links went with W-P, so it wrapped nothing and no page drew it; it went with
  // its door to C9. A message sent through «مراسلة» tells the contractor itself.
  const SRC = join(__dirname, "..", "..");

  it("the page draws none, and the counter's files stay gone", () => {
    const page = readFileSync(join(SRC, "app/contractor/[address]/page.tsx"), "utf8");
    expect(page).not.toContain("ContactLead");
    expect(page).not.toContain("leadCounter");
    for (const gone of ["components/ContactLead.tsx", "components/ContactLeadLive.tsx", "components/ContactLeadApi.tsx", "lib/api/contacts.ts"]) {
      expect(existsSync(join(SRC, gone)), gone).toBe(false);
    }
    // CONTROL: the paths are read where the site's files are: the «مراسلة» door's own file is found.
    expect(existsSync(join(SRC, "components/chat/StartChatApi.tsx"))).toBe(true);
  });

  it("nor does the app's profile tell one: it calls no tellContacted, and «مراسلة» is its door", () => {
    const app = readFileSync(join(SRC, "..", "..", "mobile-app/lib/ui/pages/each_worker_page.dart"), "utf8");
    expect(app).not.toContain("tellContacted");
    expect(app).toContain("'مراسلة',");
  });
});
