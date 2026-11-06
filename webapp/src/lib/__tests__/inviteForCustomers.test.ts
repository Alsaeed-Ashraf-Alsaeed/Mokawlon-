// منصة مقاولون — «ادعُ للتقديم على مشروع» is a customer's (PARITY-INVITE): the app offers it to a signed-in customer
// only, never to a contractor and never on one's own profile, and the site now asks the visitor's role first.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isCustomersAnswer } from "@/lib/models/inviteToBid";

const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");
const web = (p: string) => readFileSync(join(__dirname, "..", "..", p), "utf8");

describe("the invitation is offered to customers alone, as the app offers it", () => {
  it("only B1's 200 with role customer is a customer's answer", () => {
    expect(isCustomersAnswer({ ok: true, status: 200, data: { id: "a", role: "customer" } })).toBe(true);
    expect(isCustomersAnswer({ ok: true, status: 200, data: { id: "a", role: "contractor" } })).toBe(false);
    expect(isCustomersAnswer({ ok: true, status: 200, data: { id: "a" } })).toBe(false);
    expect(isCustomersAnswer({ ok: true, status: 200, data: null })).toBe(false);
    expect(isCustomersAnswer({ ok: false, status: 401, error: { code: "token_invalid" } } as never)).toBe(false);
    expect(isCustomersAnswer({ ok: false, status: 0, error: { code: "network" } } as never)).toBe(false);
  });

  it("the app's rule, read from its declaration: canAssess is a signed-in customer on somebody else's profile, and wasCustomer is B1's role", () => {
    const page = repo("mobile-app/lib/ui/pages/each_worker_page.dart");
    expect(page).toMatch(/bool get canAssess \{\s*final UserModel\? me = currentUser;\s*return !isGuestUser && me != null && me\.wasCustomer && !isViewingSelf;/);
    expect(page).toMatch(/if \(canAssess\)\s*IconButton\(\s*tooltip: 'ادعُ للتقديم على مشروع'/);
    expect(repo("mobile-app/lib/data/api/me_api.dart")).toContain("'wasCustomer': m['role'] == 'customer',");
  });

  it("the site's gate draws the sheet's half inside the customer check, asked through the shared /me read", () => {
    const gate = web("components/InviteToBid.tsx");
    expect(gate).toMatch(/<ForCustomers contractorId=\{contractorId\}>\s*<Api /);
    expect(gate).toContain("useEffect(() => askAndReadOnReturn({ accountId: contractorId }, isCustomersAnswer, setCustomer), [contractorId]);");
    expect(gate).toContain("return customer ? <>{children}</> : null;");
    // Hidden until the answer: a contractor never sees it drawn for a request's time.
    expect(gate).toContain("const [customer, setCustomer] = useState(false);");
  });
});
