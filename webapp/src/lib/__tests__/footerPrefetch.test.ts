// منصة مقاولون — the footer's complaints links are not prefetched in a build for the new backend (W-2r): the complaints
// pages are still Firebase's, and prefetching one brought the build's Firestore chunk onto every page whose footer came
// into view (the W-2o review's O1). A Firebase build prefetches them as before.
import { afterEach, describe, it, expect, vi } from "vitest";

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, type: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (el.type === type) out.push(el);
  all(el.props.children, type, out);
  return out;
}

async function footer(built: string | undefined) {
  vi.resetModules();
  vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
  const { SiteFooter, footerPrefetch } = await import("@/components/SiteFooter");
  const { AppLink } = await import("@/components/nav/AppLink");
  const links = all(SiteFooter(), AppLink).map((e) => ({ href: String(e.props.href), prefetch: e.props.prefetch }));
  return { links, footerPrefetch };
}

describe("the footer's prefetch", () => {
  it("in a build for the new backend: no complaints page prefetched, every other link as before", async () => {
    const { links, footerPrefetch } = await footer("api");
    const complaints = links.filter((l) => l.href === "/complaints" || l.href.startsWith("/complaints/"));
    // CONTROL: the footer does link the complaints pages — the sitemap's three and the legal strip's one.
    expect(complaints.map((l) => l.href).sort()).toEqual(["/complaints", "/complaints", "/complaints/policy", "/complaints/track"]);
    expect(complaints.map((l) => l.prefetch)).toEqual([false, false, false, false]);
    expect(links.filter((l) => !complaints.includes(l)).map((l) => l.prefetch).filter((p) => p !== undefined)).toEqual([]);
    expect(footerPrefetch("/complaintsx")).toBeUndefined();
    expect(footerPrefetch("/join")).toBeUndefined();
  });

  it("in a Firebase build: every link prefetched as before", async () => {
    for (const built of ["", undefined]) {
      const { links } = await footer(built);
      expect(links.length, String(built)).toBeGreaterThan(10);
      expect(links.map((l) => l.prefetch).filter((p) => p !== undefined), String(built)).toEqual([]);
    }
  });
});
