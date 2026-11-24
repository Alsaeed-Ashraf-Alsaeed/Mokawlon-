// منصة مقاولون — «المحفوظات» (/me/saved) on the new backend (W-2w): the visitor's four saved lists read in their own
// transaction, each list's cards read with the public reader in one statement, from the view its public page reads,
// and each card drawn as its board draws it.
import { beforeEach, describe, it, expect, vi } from "vitest";
import type { ReactElement } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The page's server reads, stood in, each recording what it was asked; redirect ends the render as Next's does.
const server = vi.hoisted(() => ({
  mode: "api" as "api" | "firebase", asked: [] as string[], visitor: true,
  tx: [] as Array<{ text: string; values?: unknown[] }>,
  pub: [] as Array<{ text: string; values?: unknown[] }>,
  ids: {} as Record<string, string[]>, blocked: [] as string[],
  rows: {} as Record<string, Record<string, unknown>>,
  role: null as string | null,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => server.mode }));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => {
    server.asked.push("asVisitor");
    if (!server.visitor) return null;
    const tx = {
      query: async (text: string, values?: unknown[]) => {
        server.tx.push({ text, values });
        if (text.includes("FROM saved_all")) {
          return { rows: (server.ids[String(values?.[0])] ?? []).map((id) => ({ target_id: id })) };
        }
        // The visitor's own account (core's readMe, B1), when the test names its role.
        if (text.includes("FROM accounts a") && server.role) return { rows: [{ id: "acc-1", role: server.role }] };
        if (text.includes("FROM blocks b")) {
          return { rows: server.blocked.map((id) => ({ blocked_id: id, at: "2026-10-01T09:00:00Z", name: "" })) };
        }
        return { rows: [] };
      },
    };
    return { value: await read(tx) };
  },
}));
// The public reader: answers each id it is asked for that the stand-in database holds, in the order asked, as
// array_position orders them; an id it does not hold is a thing its view does not admit.
vi.mock("@/lib/postgres/reader", () => ({
  publicReader: async () => ({
    query: async (text: string, values?: unknown[]) => {
      server.pub.push({ text, values });
      const ids = (values?.[0] ?? []) as string[];
      return { rows: ids.map((id) => server.rows[id]).filter(Boolean) };
    },
  }),
}));
vi.mock("@/lib/data/placeCatalogue", async (original) => ({ ...(await original<object>()), places: () => PLACES }));
vi.mock("@/lib/data/tradeCatalogue", async (original) => ({ ...(await original<object>()), trades: () => TRADES }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => (server.asked.push("currentPhone"), "+966590008011") }));
vi.mock("@/lib/data/me", () => ({
  mySaved: async () => (server.asked.push("mySaved (Firebase)"),
  { contractors: [], goods: [], requests: [], properties: ["firestore-property-1"] }),
}));
vi.mock("@/lib/data/properties", () => ({
  getProperty: async (id: string) => (server.asked.push(`getProperty ${id}`), null),
}));
vi.mock("@/components/me/MeShell", () => ({
  MeShell: function MeShell(p: { children?: unknown }) { return p.children ?? null; },
  Empty: function Empty() { return null; },
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { server.asked.push(`redirect ${to}`); throw new Error(`NEXT_REDIRECT ${to}`); },
}));

const PLACES = {
  boardPlaceFilter: async () => ({}),
  cardPlaceNames: async (row: { cityId: number | null; districtId: number | null }) =>
    ({ city: row.cityId === 3 ? "الرياض" : null, district: row.districtId === 42 ? "الملقا" : null }),
};
const TRADES = {
  tradeFilter: async () => ({}),
  tradeNames: async (ids: readonly number[]) => ids.map((i) => (i === 1 ? "سباكة" : i === 4 ? "كهرباء" : `trade ${i}`)),
};

/** A uuid-shaped id, eight hex digits first: the kind, then the number (up to 999). */
const id = (kind: number, n: number) => `01a2${kind}${String(n).padStart(3, "0")}-2c3d-7e4f-8a9b-0c1d2e3f4a5b`;
const C = (n: number) => id(1, n), R = (n: number) => id(2, n), P = (n: number) => id(3, n), L = (n: number) => id(4, n);

/** Core's rows as each view answers them, by the board's column lists. */
const contractorRow = (n: number) => ({
  id: C(n), slug: `مقاول-${n}`, name: `مؤسسة ${n}`, image_url: "", about_me: "نعمل في الرياض", city_id: 3, region_id: 1,
  verification_status: "verified", is_available: true, rating_count: 3, rating_avg: "4.7", avg_response_minutes: "45",
  joined_on: "2026-09-01", trades: [1, 4], portfolio_count: "2",
});
const requestRow = (n: number, status = "open") => ({
  id: R(n), slug: `سباك-الرياض-${n}k2m9q`, details: "ترميم حمامين\nمع تغيير المواسير", city_id: 3, region_id: 1,
  district_id: null, project_type_key: null, contract_scope: null, budget_min: "10000", budget_max: "20000",
  is_urgent: false, applications_count: 2, published_at: new Date("2026-10-20T08:00:00Z"), views: 9,
  poster_first_name: "محمد", status, trades: [1], photo_count: "1",
});
const propertyRow = (n: number) => ({
  id: P(n), slug: `فيلا-للبيع-الرياض-${n}p2m8x`, title: "فيلا للبيع", description: "وصف", property_type: "villa",
  offer_type: "sale", offer_group: "sale", advertiser_role: "owner", city_id: 3, region_id: 1, district_id: 42,
  district_raw: null, area: "400.00", price: "2500000.00", price_negotiable: false, deal_status: "available",
  ad_license_number: "7200012345", ad_license_expiry: "2027-01-01", posted_at: new Date("2026-10-01T09:00:00Z"),
  rooms: 5, bedrooms: 4, bathrooms: 3, floors: 2, cover_image: "https://files.example/a.webp",
});
const listingRow = (n: number) => ({
  id: L(n), slug: `مضخة-مياه-${n}x7q2w`, title: "مضخة مياه", description: "جديدة", category_key: "pumps",
  offer_type: "sale", offer_group: "sale", condition: "new", brand: null, model: null, quantity: 1, min_order: 0,
  unit_key: null, unit_raw: null, price: "900", price_text: "", price_unit: null, price_negotiable: false,
  vat_included: true, city_id: 3, region_id: 1, district_id: null, district_raw: null, delivery_scope: null,
  delivery_available: false, deal_status: "available", posted_at: new Date("2026-10-02T09:00:00Z"),
  cover_image: "https://files.example/b.webp",
});

beforeEach(() => {
  server.mode = "api"; server.asked.length = 0; server.visitor = true; server.tx.length = 0; server.pub.length = 0;
  server.ids = {}; server.blocked = []; server.rows = {}; server.role = null;
});

function hold(...rows: Record<string, unknown>[]) { for (const r of rows) server.rows[String(r.id)] = r; }

/** Every element in the page's tree, its sections and cards among them. */
function elements(node: unknown, out: ReactElement[] = []): ReactElement[] {
  if (Array.isArray(node)) { for (const n of node) elements(n, out); return out; }
  if (node && typeof node === "object" && "props" in node) {
    out.push(node as ReactElement);
    elements((node as ReactElement<{ children?: unknown }>).props.children, out);
  }
  return out;
}
const named = (tree: ReactElement[], name: string) =>
  tree.filter((e) => typeof e.type === "function" && (e.type as { name?: string }).name === name);

async function page() {
  const { default: SavedPage } = await import("@/app/me/saved/page");
  return elements(await SavedPage());
}
/** «الطلبات المحفوظة»: the projects, the app's own page (saved_requests_page.dart), apart from «المفضلة». */
async function requestsPage() {
  const { default: SavedRequestsPage } = await import("@/app/me/saved-requests/page");
  return elements(await SavedRequestsPage());
}

describe("the new backend: the visitor's own ids, then one public read per list", () => {
  it("«المفضلة» reads the app's three lists and the block list as the visitor, and no Firebase; the projects are the other page's, and not read here", async () => {
    await page();
    expect(server.asked).toEqual(["asVisitor"]);
    const kinds = server.tx.filter((q) => q.text.includes("FROM saved_all")).map((q) => q.values?.[0]);
    expect(kinds).toEqual(["contractor", "property", "listing"]);
    expect(server.tx.some((q) => q.text.includes("FROM blocks b"))).toBe(true);
  });

  it("nobody signed in goes to the sign-in page, and nothing public is read", async () => {
    server.visitor = false;
    await expect(page()).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fsaved");
    expect(server.pub).toEqual([]);
  });

  it("nothing saved draws the empty state and asks the public reader nothing", async () => {
    const tree = await page();
    expect(named(tree, "EmptyState")).toHaveLength(1);
    expect(server.pub).toEqual([]);
  });

  it("each list is read in one statement, from its public page's view, with the public reader, never in the visitor's transaction", async () => {
    server.ids = { contractor: [C(1)], request: [R(1)], property: [P(1)], listing: [L(1)] };
    hold(contractorRow(1), requestRow(1), propertyRow(1), listingRow(1));
    // The statement's own FROM, on its line before the WHERE by id: the columns' subqueries have FROMs of their own.
    const view = (q: { text: string }) => /FROM ([a-z_]+) [a-z]\n\s+WHERE [a-z]\.id = ANY/.exec(q.text)?.[1];
    await page();
    expect(server.pub.map(view)).toEqual(["contractor_directory", "properties_live", "listings_live"]);
    server.pub.length = 0;
    server.tx.length = 0;
    await requestsPage();
    expect(server.pub.map(view), "the projects' page reads the projects' view alone").toEqual(["request_shown"]);
    for (const v of ["contractor_directory", "properties_live", "listings_live", "request_shown"]) {
      expect(server.tx.some((q) => q.text.includes(v)), `${v} read as the visitor`).toBe(false);
    }
  });

  it("draws each list in the order saved, newest first, and leaves out what its view does not admit — still saved", async () => {
    server.ids = { contractor: [C(2), C(9), C(1)], property: [P(3), P(1)], request: [], listing: [] };
    hold(contractorRow(1), contractorRow(2), propertyRow(1), propertyRow(3)); // C(9): not in the directory
    const tree = await page();
    expect(named(tree, "ContractorCard").map((e) => (e.props as { worker: { name: string } }).worker.name))
      .toEqual(["مؤسسة 2", "مؤسسة 1"]);
    expect(named(tree, "PropertyCard").map((e) => (e.props as { property: { href: string } }).property.href))
      .toEqual([`/properties/${encodeURIComponent(`فيلا-للبيع-الرياض-3p2m8x`)}`, `/properties/${encodeURIComponent(`فيلا-للبيع-الرياض-1p2m8x`)}`]);
    // Nothing unsaves: no statement but the reads.
    expect([...server.tx, ...server.pub].every((q) => /^\s*SELECT/i.test(q.text))).toBe(true);
  });

  it("a contractor the visitor blocked is not asked for and not drawn, as the app skips one", async () => {
    server.ids = { contractor: [C(1), C(2)] };
    server.blocked = [C(2)];
    hold(contractorRow(1), contractorRow(2));
    const tree = await page();
    expect(server.pub[0].values).toEqual([[C(1)]]);
    expect(named(tree, "ContractorCard")).toHaveLength(1);
  });

  it("draws as many cards as the Firebase page did: thirty contractors, twelve of the others, the first saved", async () => {
    const n = (count: number) => Array.from({ length: count }, (_, i) => 100 + i);
    server.ids = {
      contractor: n(35).map(C), property: n(15).map(P), listing: n(15).map(L), request: n(15).map(R),
    };
    hold(...n(35).map(contractorRow), ...n(15).map(propertyRow), ...n(15).map(listingRow),
      ...n(15).map((k) => requestRow(k)));
    const tree = await page();
    expect(["ContractorCard", "PropertyCard", "ListingCard", "RequestCard"].map((c) => named(tree, c).length))
      .toEqual([30, 12, 12, 0]);
    expect(named(tree, "ContractorCard").map((e) => (e.props as { worker: { name: string } }).worker.name))
      .toEqual(n(30).map((k) => `مؤسسة ${k}`));
    // Each list asked for whole, in one statement: the cap is the cards', not the ids'.
    expect(server.pub.map((q) => (q.values?.[0] as string[]).length)).toEqual([35, 15, 15]);
    // The projects' page: twelve of fifteen, in the one statement.
    server.pub.length = 0;
    expect(named(await requestsPage(), "RequestCard")).toHaveLength(12);
    expect(server.pub.map((q) => (q.values?.[0] as string[]).length)).toEqual([15]);
  });

  it("a saved thing no longer shown takes no place: the cap is filled from what its view admits", async () => {
    // Fourteen projects saved, the two newest taken down: twelve are drawn, the third saved to the fourteenth.
    const n = Array.from({ length: 14 }, (_, i) => 101 + i);
    server.ids = { request: n.map(R) };
    hold(...n.slice(2).map((k) => requestRow(k)));
    const tree = await requestsPage();
    expect(named(tree, "RequestCard").map((e) => (e.props as { request: { href: string } }).request.href))
      .toEqual(n.slice(2).map((k) => `/requests/${encodeURIComponent(`سباك-الرياض-${k}k2m9q`)}`));
  });

  it("at most fifty ids of a list are asked for, the first saved: core's bound", async () => {
    server.ids = { contractor: Array.from({ length: 60 }, (_, i) => C(100 + i)) };
    await page();
    expect(server.pub[0].values?.[0]).toEqual(server.ids.contractor.slice(0, 50));
  });

  it("a project is drawn with its own state: a closed or finished one is not shown as open", async () => {
    server.ids = { request: [R(1), R(2)] };
    hold(requestRow(1, "inProgress"), requestRow(2, "completed"));
    const tree = await requestsPage();
    expect(named(tree, "RequestCard").map((e) => (e.props as { request: { status: string } }).request.status))
      .toEqual(["inProgress", "completed"]);
  });
});

describe("each card is the one its board draws", () => {
  const spyDb = (rows: Record<string, unknown>[]) => ({ query: async () => ({ rows }) });

  it("contractors, properties, listings and projects: the saved card equals the board's card for the same row", async () => {
    const { savedCardsFromPostgres } = await import("@/lib/data/mySavedPostgres");
    const { contractorCardsFromPostgres } = await import("@/lib/data/contractorCardsPostgres");
    const { cardsFromPostgres } = await import("@/lib/data/propertyCardsPostgres");
    const { listingCardsFromPostgres } = await import("@/lib/data/listingCardsPostgres");
    const { requestCardsFromPostgres } = await import("@/lib/data/requestCardsPostgres");
    const rows: Record<string, Record<string, unknown>> = {
      [C(1)]: contractorRow(1), [P(1)]: propertyRow(1), [L(1)]: listingRow(1), [R(1)]: requestRow(1, "closed"),
    };
    const byId = { query: async (_t: string, v?: unknown[]) => ({ rows: ((v?.[0] ?? []) as string[]).map((k) => rows[k]) }) };
    const saved = await savedCardsFromPostgres(byId as never, PLACES as never, TRADES as never,
      { contractor: [C(1)], property: [P(1)], listing: [L(1)], request: [R(1)], blocked: [] });

    const board = {
      contractors: (await contractorCardsFromPostgres(spyDb([contractorRow(1)]) as never, PLACES as never, TRADES as never)).cards,
      properties: (await cardsFromPostgres(spyDb([propertyRow(1)]) as never, PLACES as never)).cards,
      listings: (await listingCardsFromPostgres(spyDb([listingRow(1)]) as never, PLACES as never)).cards,
      requests: (await requestCardsFromPostgres(spyDb([requestRow(1, "closed")]) as never, PLACES as never, TRADES as never,
        { status: "closed" })).cards,
    };
    expect(saved).toEqual(board);
    // The control: the cards were built, named and placed, not two empty lists agreeing.
    expect(saved.contractors[0]).toMatchObject({ city: "الرياض", trades: ["سباكة", "كهرباء"] });
    expect(saved.properties[0]).toMatchObject({ city: "الرياض", district: "الملقا" });
    expect(saved.requests[0]).toMatchObject({ status: "closed", title: "سباكة" });
    expect(saved.listings[0].href).toContain("/marketplace/");
  });
});

// W-8h: the visitor's blocked accounts reach the projects' statement — the card names no customer, so the site cannot
// skip one by id as it skips a blocked contractor. And the properties' and listings' (rev11's FR15, RBC-a): a block made
// from an advert's page says «لن يظهر في محفوظاتك», and those cards name no owner either. Core's statements are held by
// backend/api's saved-cards tests.
describe("a saved project, property or listing whose customer or advertiser the visitor blocked", () => {
  it("the visitor's blocked accounts go to the projects', the properties' and the listings' reads, each on its owner", async () => {
    const { savedCardsFromPostgres } = await import("@/lib/data/mySavedPostgres");
    const seen: { sql: string; params: unknown[] }[] = [];
    const db = { query: async (sql: string, params: unknown[] = []) => { seen.push({ sql, params }); return { rows: [] }; } };
    const blocked = ["01890a5d-ac96-774b-bcce-b302099c00aa"];
    await savedCardsFromPostgres(db as never, PLACES as never, TRADES as never,
      { contractor: [C(1)], property: [P(1)], listing: [L(1)], request: [R(1)], blocked });
    for (const [view, clause, id] of [
      [/FROM request_shown b/, /b\.customer_id <> ALL\(\$2::uuid\[\]\)/, R(1)],
      [/FROM properties_live p/, /p\.owner_id <> ALL\(\$2::uuid\[\]\)/, P(1)],
      [/FROM listings_live l/, /l\.owner_id <> ALL\(\$2::uuid\[\]\)/, L(1)],
    ] as const) {
      const read = seen.filter((q) => view.test(q.sql));
      expect(read).toHaveLength(1);
      expect(read[0].sql).toMatch(clause);
      expect(read[0].params).toEqual([[id], blocked]);
    }
    // The control: the contractors are read as before, with the ids alone — a blocked one is skipped by its id.
    const others = seen.filter((q) => !/FROM (request_shown b|properties_live p|listings_live l)/.test(q.sql));
    expect(others).toHaveLength(1);
    expect(others[0].params).toHaveLength(1);
    expect(others[0].sql).not.toMatch(/customer_id|owner_id <> ALL/);
  });
});

describe("a Firebase build reads as before", () => {
  it("the session's number and Firestore's lists, and nothing of the new backend", async () => {
    server.mode = "firebase";
    await page();
    expect(server.asked).toEqual(["currentPhone", "mySaved (Firebase)", "getProperty firestore-property-1"]);
    expect(server.tx).toEqual([]);
    expect(server.pub).toEqual([]);
  });
});

describe("on a phone a list of more than one card is one row that scrolls sideways (worker V12, 19 Nov 2026)", () => {
  it("each section's list: a snap row from two cards, a lone card at the row's width, two columns from sm, never grid-cols-1", async () => {
    server.ids = { contractor: [C(1), C(2), C(3)], property: [P(1)], request: [R(1), R(2)], listing: [L(1), L(2)] };
    hold(contractorRow(1), contractorRow(2), contractorRow(3), propertyRow(1), requestRow(1), requestRow(2), listingRow(1), listingRow(2));
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const drawnRows = (tree: ReactElement[]) => {
      const rows = named(tree, "SavedRow") as ReactElement<{ count: number; wide?: boolean; children?: unknown }>[];
      return {
        rows,
        drawn: rows.map((r) => renderToStaticMarkup(createElement(r.type as never, { ...r.props, children: createElement("li", null, "x") }))),
      };
    };
    // «المفضلة», in the page's order: the contractors, the properties, the market's listings; the cards in each.
    const lists = drawnRows(await page());
    expect(lists.rows.map((r) => [r.props.count, r.props.wide ?? false])).toEqual([[3, true], [1, false], [2, false]]);
    expect(lists.rows.map((r) => elements(r.props.children).map((e) => (e.type as { name?: string }).name)))
      .toEqual([["ContractorCard", "ContractorCard", "ContractorCard"], ["PropertyCard"], ["ListingCard", "ListingCard"]]);
    expect(lists.drawn).toEqual([
      '<ul class="snap-row mt-5 grid gap-6 max-sm:gap-4 sm:grid-cols-2" style="--snap-item:88%"><li>x</li></ul>',
      '<ul class="mt-5 grid gap-6 max-sm:gap-4 sm:grid-cols-2"><li>x</li></ul>',
      '<ul class="snap-row mt-5 grid gap-6 max-sm:gap-4 sm:grid-cols-2"><li>x</li></ul>',
    ]);
    // «الطلبات المحفوظة»: the projects, a wide card each.
    const projects = drawnRows(await requestsPage());
    expect(projects.rows.map((r) => [r.props.count, r.props.wide ?? false])).toEqual([[2, true]]);
    expect(projects.drawn).toEqual(['<ul class="snap-row mt-5 grid gap-6 max-sm:gap-4 sm:grid-cols-2" style="--snap-item:88%"><li>x</li></ul>']);
  });
});

// The app's customer has no «الطلبات المحفوظة» (profile_page.dart: the row is behind seesProjectsBoard; the owner, 12 Nov
// 2026: «projects listing should not appear to the normal user»), so a customer's «المحفوظات» has no «المشاريع» (worker
// V14, 20 Nov 2026).
describe("no project is in «المفضلة», and a customer has no «الطلبات المحفوظة»", () => {
  const sections = (tree: ReactElement[]) => tree.filter((e) => e.type === "h2").map((e) => (e.props as { children: string }).children);
  const kinds = () => server.tx.filter((q) => q.text.includes("FROM saved_all")).map((q) => q.values?.[0]);
  const shell = (tree: ReactElement[]) => named(tree, "MeShell")[0].props as { wasCustomer?: boolean | null };

  it("the app's row is a guest's and a contractor's alone", () => {
    const profile = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/profile_page.dart"), "utf8");
    expect(profile).toMatch(/if \(!seesProjectsBoard\(guest: isGuestUser, user: _user\)\) \{\n\s+return const SizedBox\.shrink\(\);\n\s+\}\n\s+return ProfileTile\(\n\s+title: 'الطلبات المحفوظة',/);
  });

  it("a customer: the projects saved are neither read nor drawn; the other lists are", async () => {
    server.role = "customer";
    server.ids = { contractor: [C(1)], request: [R(1), R(2)], property: [P(1)], listing: [L(1)] };
    hold(contractorRow(1), requestRow(1), requestRow(2), propertyRow(1), listingRow(1));
    const tree = await page();
    expect(kinds()).toEqual(["contractor", "property", "listing"]);
    expect(server.pub.some((q) => q.text.includes("request_shown"))).toBe(false);
    expect(named(tree, "RequestCard")).toHaveLength(0);
    expect(sections(tree)).toEqual(["المقاولون", "العقارات", "إعلانات السوق"]);
  });

  it("a customer who saved only projects finds the page empty", async () => {
    server.role = "customer";
    server.ids = { request: [R(1)] };
    hold(requestRow(1));
    const tree = await page();
    expect(named(tree, "EmptyState")).toHaveLength(1);
    expect(sections(tree)).toEqual([]);
  });

  it("a contractor's «المفضلة» holds no project either: they are «الطلبات المحفوظة», the app's page of their own", async () => {
    server.role = "contractor";
    server.ids = { contractor: [C(1)], request: [R(1), R(2)] };
    hold(contractorRow(1), requestRow(1), requestRow(2));
    const tree = await page();
    expect(kinds()).toEqual(["contractor", "property", "listing"]);
    expect(named(tree, "RequestCard")).toHaveLength(0);
    expect(sections(tree)).toEqual(["المقاولون"]);
  });

  it("the rail is handed the account the page read, so it reads none of its own; a Firebase build's cannot say", async () => {
    server.role = "customer";
    expect(shell(await page()).wasCustomer).toBe(true);
    server.role = "contractor";
    expect(shell(await page()).wasCustomer).toBe(false);
    server.mode = "firebase";
    expect(shell(await page()).wasCustomer).toBeNull();
    // One read of the account, in the page's own transaction.
    server.mode = "api";
    server.tx.length = 0;
    await page();
    expect(server.tx.filter((q) => q.text.includes("FROM accounts a"))).toHaveLength(1);
  });
});

// «المفضلة»: the page the heart on a contractor saves to, in the app's own words (saved_page.dart, saved_contractors_page.dart,
// profile_page.dart), and its rows leaving as their hearts are taken off (`SavedContractorsPage._onSavedChanged`).
describe("«المفضلة»: the app's title, tabs and empty state, and a contractor's row leaves with its heart", () => {
  const dart = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib", p), "utf8");
  const saved = dart("ui/pages/saved_page.dart");
  const contractors = dart("ui/pages/saved_contractors_page.dart");

  it("the words are the Dart's, one by one", async () => {
    const w = await import("@/lib/models/savedList");
    expect(saved).toMatch(/title: Text\(\s+'المفضلة',/);
    expect(dart("ui/pages/profile_page.dart")).toContain("title: 'المفضلة',\n          value: kSavedTileValue,");
    expect(saved).toContain(`const String kSavedTileValue = '${w.SAVED_TILE_VALUE}';`);
    expect(saved).toContain(`const String kSavedContractorsTab = '${w.SAVED_TAB.contractors}';`);
    expect(saved).toContain(`const String kSavedPropertiesTab = '${w.SAVED_TAB.properties}';`);
    expect(saved).toContain(`const String kSavedListingsTab = '${w.SAVED_TAB.listings}';`);
    expect(contractors).toContain(`Text('${w.NO_SAVED_CONTRACTORS}',`);
    expect(contractors).toContain(`'${w.NO_SAVED_CONTRACTORS_HINT}',`);
    expect([w.SAVED_TITLE, w.NO_SAVED_CONTRACTORS]).toEqual(["المفضلة", "لا يوجد مقاولون في المفضلة"]);
  });

  it("the page and the rail's row carry them: the title, the sections' headings, the row's line", async () => {
    const w = await import("@/lib/models/savedList");
    server.ids = { contractor: [C(1)], property: [P(1)], listing: [L(1)] };
    hold(contractorRow(1), propertyRow(1), listingRow(1));
    const tree = await page();
    expect((named(tree, "MeShell")[0].props as { title: string }).title).toBe(w.SAVED_TITLE);
    expect(tree.filter((e) => e.type === "h2").map((e) => (e.props as { children: string }).children))
      .toEqual([w.SAVED_TAB.contractors, w.SAVED_TAB.properties, w.SAVED_TAB.listings]);
    const { ME_SECTIONS } = await import("@/components/me/sections");
    const row = ME_SECTIONS.find((r) => r.href === "/me/saved");
    expect([row?.title, row?.body]).toEqual([w.SAVED_TITLE, w.SAVED_TILE_VALUE]);
    // The old name is nowhere on the page or the rail.
    expect(JSON.stringify([row, (named(tree, "MeShell")[0].props as { title: string }).title])).not.toContain("المحفوظات");
  });

  it("an empty list says the app's contractors' words, with the site's way on to the directory", async () => {
    const w = await import("@/lib/models/savedList");
    const tree = await page();
    const empty = named(tree, "EmptyState")[0].props as { title: string; hint: string; action: ReactElement<{ href: string }> };
    expect([empty.title, empty.hint]).toEqual([w.NO_SAVED_CONTRACTORS, w.NO_SAVED_CONTRACTORS_HINT]);
    expect(empty.action.props.href).toBe("/contractors");
  });

  it("a contractor's card on this page leaves with its heart (`dropWhenUnsaved`), and no other list's does", async () => {
    server.ids = { contractor: [C(1), C(2)], property: [P(1)] };
    hold(contractorRow(1), contractorRow(2), propertyRow(1));
    const tree = await page();
    const cards = named(tree, "ContractorCard").map((e) => (e.props as { dropWhenUnsaved?: boolean }).dropWhenUnsaved);
    expect(cards).toEqual([true, true]);
    expect(named(tree, "PropertyCard").map((e) => "dropWhenUnsaved" in (e.props as object))).toEqual([false]);
    // The app drops the row without re-reading anything: the page's own copy of the list says it (no request of its own per row).
    expect(readFileSync(join(__dirname, "..", "..", "components/contractors/DropWhenUnsaved.tsx"), "utf8"))
      .toContain("if (dropped(ids, id)) return null;");
    expect(contractors).toContain("_contractors = _contractors\n          .where((UserModel c) => SavedContractors.instance.contains(SavedContractors.idOf(c)))");
  });
});

// «الطلبات المحفوظة»: the projects a contractor bookmarked, the app's own page (saved_requests_page.dart) and its own row on «حسابي»
// (round 17, round 16's review of batch H, L4: «the rail's «المفضلة» line omits projects; the project bookmark's toast already names
// that page»). The site drew them as a section of «المفضلة»; the app keeps them apart, so the site does.
describe("«الطلبات المحفوظة»: the app's own page, in its words, for a contractor", () => {
  const dart = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib", p), "utf8");
  const requests = dart("ui/pages/saved_requests_page.dart");
  const kinds = () => server.tx.filter((q) => q.text.includes("FROM saved_all")).map((q) => q.values?.[0]);
  const shell = (tree: ReactElement[]) => named(tree, "MeShell")[0].props as { title: string; wasCustomer?: boolean | null };

  it("the words are the Dart's, one by one: the title, the row's hint, the empty state's title and its two-literal message", async () => {
    const w = await import("@/lib/models/savedList");
    expect(requests).toContain(`appBar: AppTheme.appBar(context, '${w.SAVED_REQUESTS_TITLE}'),`);
    expect(requests).toContain(`title: '${w.NO_SAVED_REQUESTS}',`);
    // The app writes the message as two adjacent literals, the first ending in a space.
    const [first, second] = ["اضغط على علامة الحفظ في أي مشروع لتعود إليه لاحقًا ", "وتقدّم عرضك."];
    expect(requests).toContain(`message: '${first}'\n            '${second}',`);
    expect(w.NO_SAVED_REQUESTS_HINT).toBe(first + second);
    expect(dart("ui/pages/profile_page.dart")).toContain(`'${w.SAVED_REQUESTS_TILE_VALUE}',`);
    expect(w.SAVED_REQUESTS_TITLE).toBe("الطلبات المحفوظة");
    expect(requests).toContain("Icons.bookmark_border");
  });

  it("the toast of the bookmark names this page, and the page exists: the row, at its own address, after «المفضلة»", async () => {
    const { SAVED_SAID } = await import("@/components/requests/CardSaveButton");
    expect(SAVED_SAID.on).toContain("«الطلبات المحفوظة»");
    expect(dart("ui/widgets/request/save_request_button.dart")).toContain("'حُفظ الطلب — تجده في «الطلبات المحفوظة»'");
    const { ME_SECTIONS } = await import("@/components/me/sections");
    const row = ME_SECTIONS.find((r) => r.href === "/me/saved-requests");
    expect([row?.title, row?.group, row?.notForCustomers]).toEqual(["الطلبات المحفوظة", "listings", true]);
  });

  it("nobody signed in goes to the sign-in page; a customer is sent to «المفضلة» and their saved projects are not read", async () => {
    server.visitor = false;
    await expect(requestsPage()).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fsaved-requests");
    expect(server.pub).toEqual([]);
    server.visitor = true;
    server.role = "customer";
    server.ids = { request: [R(1)] };
    hold(requestRow(1));
    await expect(requestsPage()).rejects.toThrow("NEXT_REDIRECT /me/saved");
    expect(kinds(), "no project id of a customer's is read").toEqual([]);
    expect(server.pub).toEqual([]);
  });

  it("a contractor: the projects' ids and the block list as the visitor, then ONE public statement; the page's title, the account handed to the rail", async () => {
    server.role = "contractor";
    server.ids = { request: [R(2), R(1)], contractor: [C(1)] };
    hold(requestRow(1), requestRow(2), contractorRow(1));
    const tree = await requestsPage();
    expect(server.asked).toEqual(["asVisitor"]);
    expect(kinds()).toEqual(["request"]);
    expect(server.tx.some((q) => q.text.includes("FROM blocks b"))).toBe(true);
    expect(server.pub).toHaveLength(1);
    expect(shell(tree)).toMatchObject({ title: "الطلبات المحفوظة", wasCustomer: false });
    expect(named(tree, "RequestCard").map((e) => (e.props as { request: { href: string } }).request.href))
      .toEqual([R(2), R(1)].map((_, i) => `/requests/${encodeURIComponent(`سباك-الرياض-${2 - i}k2m9q`)}`));
    expect(named(tree, "ContractorCard")).toHaveLength(0);
  });

  it("a project whose customer the visitor blocked is left out by the statement, still bookmarked; one the view does not admit is left out too", async () => {
    server.role = "contractor";
    server.ids = { request: [R(1), R(2), R(3)] };
    server.blocked = ["01890a5d-ac96-774b-bcce-b302099c00aa"];
    hold(requestRow(1), requestRow(2)); // R(3): not shown by its page
    const tree = await requestsPage();
    expect(server.pub[0].values).toEqual([[R(1), R(2), R(3)], server.blocked]);
    expect(named(tree, "RequestCard")).toHaveLength(2);
    // Nothing unsaves: no statement but the reads.
    expect([...server.tx, ...server.pub].every((q) => /^\s*SELECT/i.test(q.text))).toBe(true);
  });

  it("nothing bookmarked: the app's empty state, in its words, with the site's way on to the board; asks the public reader nothing", async () => {
    server.role = "contractor";
    const w = await import("@/lib/models/savedList");
    const tree = await requestsPage();
    const empty = named(tree, "EmptyState")[0].props as { title: string; hint: string; action: ReactElement<{ href: string }> };
    expect([empty.title, empty.hint]).toEqual([w.NO_SAVED_REQUESTS, w.NO_SAVED_REQUESTS_HINT]);
    expect(empty.action.props.href).toBe("/requests");
    expect(server.pub).toEqual([]);
  });

  it("each project's row leaves the moment its bookmark is taken off, and the page reads again quietly when it is shown again", async () => {
    server.role = "contractor";
    server.ids = { request: [R(1), R(2)] };
    hold(requestRow(1), requestRow(2));
    const tree = await requestsPage();
    const drops = named(tree, "DropRequestWhenUnsaved").map((e) => (e.props as { id: string }).id);
    expect(drops).toEqual([R(1), R(2)]);
    expect(named(tree, "ReadsAgainWhenShown")).toHaveLength(1);
    // NO guest hand-over here: the owner's ruling of 24 Nov 2026 («the user can't save anything unless they are signed in») means nothing
    // may ADD guest saving, and the guest hand-over is the existing one's to remove, not this page's to run (the review's S3).
    expect(named(tree, "GuestSavedHandover")).toHaveLength(0);
    const pageSource = readFileSync(join(__dirname, "..", "..", "app/me/saved-requests/page.tsx"), "utf8");
    expect(pageSource).not.toContain("GuestSavedHandover");
    expect(pageSource).not.toContain("guestSaved");
    expect(requests).toContain("_requests = _requests\n          .where((AskedService r) => SavedRequests.instance.contains(SavedRequests.idOf(r)))");
    expect(requests).toContain("with ReadsAgainWhenShown<SavedRequestsPage>");
  });

  it("a Firebase build lists the bookmarked projects from Firestore, and reads no other list", async () => {
    server.mode = "firebase";
    server.role = null;
    await requestsPage();
    expect(server.asked).toEqual(["currentPhone", "mySaved (Firebase)"]);
    expect(server.tx).toEqual([]);
    expect(server.pub).toEqual([]);
  });
});

// The last row leaves: the app's empty block (round 3, the review's S4).
describe("«الطلبات المحفوظة»: when the last row leaves the page draws the app's empty block, the very one it draws on load", () => {
  it("the page hands the list the ids of its rows, how many rows it drew, and the empty element it draws when nothing is bookmarked", async () => {
    server.role = "contractor";
    server.ids = { request: [R(1), R(2)] };
    hold(requestRow(1), requestRow(2));
    const list = named(await requestsPage(), "SavedProjectsList")[0].props as {
      ids: string[]; total: number; empty: ReactElement<{ title: string; hint: string; action: ReactElement<{ href: string }> }>;
    };
    expect(list.total).toBe(2);
    expect(list.ids).toHaveLength(2);
    const w = await import("@/lib/models/savedList");
    expect([list.empty.props.title, list.empty.props.hint, list.empty.props.action.props.href]).toEqual([w.NO_SAVED_REQUESTS, w.NO_SAVED_REQUESTS_HINT, "/requests"]);
    // The same block on load, with nothing bookmarked (one block, defined once).
    server.ids = {};
    const onLoad = named(await requestsPage(), "EmptyState")[0].props as { title: string; hint: string };
    expect([onLoad.title, onLoad.hint]).toEqual([list.empty.props.title, list.empty.props.hint]);
  });
});
