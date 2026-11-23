// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A tap on the notice an item sent back to the moderators' queue writes (0507; the app's fixB, 915391f3f, the owner's «5-fix it»,
// 22 Nov 2026) opens that queue, as the digest's tap does: the five `targetType`s of the notice — `projectQueue`, `propertyQueue`,
// `listingQueue`, `adQueue`, `verificationQueue` — each open their admin page for a listed moderator, and nothing for anyone else.
// The notice is read here the way the inbox reads it: a row of core's K1 as the trigger writes it (type `system`, the kind's queue
// as its place, no id, a title of its own), through `viewFromCore`, the one function the inbox's page draws its rows with.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PLACE_QUEUES, viewFromCore } from "@/lib/models/notification";
import { NOTIFICATION_PLACES } from "../../../../backend/core/src/notifications.ts";

const ROOT = join(__dirname, "..", "..", "..", "..");
const SRC = join(__dirname, "..", "..");
const N = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a06";

/** The five, with the queue's page, the title 0507 writes for an item sent back, and the app's page the same tap opens. */
const RETURNED: [place: string, page: string, title: string, appPage: string][] = [
  ["projectQueue", "/admin/projects", "مشروع أُعيد إرساله للمراجعة", "RequestQueueApiPage"],
  ["propertyQueue", "/admin/properties", "عقار أُعيد إرساله للمراجعة", "PropertyQueueApiPage"],
  ["listingQueue", "/admin/listings", "عرض أُعيد إرساله للمراجعة", "ListingQueueApiPage"],
  ["adQueue", "/admin/ads", "إعلان أُعيد إرساله للمراجعة", "AdQueueApiPage"],
  ["verificationQueue", "/admin/verification", "طلب توثيق أُعيد إرساله للمراجعة", "VerificationQueueApiPage"],
];

/** The notice as core's K1 reports the row 0507's trigger inserts: `system`, unread, the queue as its place, no id. */
const notice = (place: string, title: string) => ({
  id: N, title, body: "أُعيد إرسال المشروع \"…\" وهو بانتظار المراجعة في قائمة المشاريع.", type: "system", read: false,
  createdAt: "2026-11-23T09:11:28Z", targetType: place, targetId: null,
});

describe.each(RETURNED)("%s: «… أُعيد إرساله للمراجعة»", (place, page, title, appPage) => {
  it(`a tap by a listed moderator opens ${page}, and the row says it opens something («اضغط للعرض»), with no «رد» on a system notice`, () => {
    expect(viewFromCore(notice(place, title), { moderator: true })).toMatchObject({ href: page, opens: true, reply: false, gone: false, type: "system", read: false, title });
  });

  it("a tap by anyone else opens nothing, and says so (the app's «not available» toast), the row still naming a place", () => {
    expect(viewFromCore(notice(place, title), { moderator: false })).toMatchObject({ href: null, opens: true, gone: false });
    expect(viewFromCore(notice(place, title))).toMatchObject({ href: null, opens: true });
  });

  it("the page is a real one, a server page the moderator's gate guards", () => {
    const file = join(SRC, "app", page, "page.tsx");
    expect(existsSync(file), file).toBe(true);
    expect(readFileSync(file, "utf8")).toContain("adminGate()");
  });

  it(`is a place core's K1 reports (NOTIFICATION_PLACES), and the app's tap opens ${appPage} for it`, () => {
    expect(NOTIFICATION_PLACES).toContain(place);
    const app = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/notifications_page.dart"), "utf8");
    expect(app).toMatch(new RegExp(`case NotificationTarget\\.${place}:\\n\\s*return const ${appPage}\\(\\);`));
    expect(readFileSync(join(ROOT, "mobile-app/lib/data/models/notification_model.dart"), "utf8")).toContain(`static const String ${place} = '${place}';`);
  });

  it("and its title is the one 0507's trigger writes for that queue", () => {
    const sql = readFileSync(join(ROOT, "backend/db/migrations/0507_a_resubmission_tells_each_moderator_on_its_own.sql"), "utf8");
    const block = sql.split("    WHEN '").find((b) => b.includes(`v_opens := '${place}';`));
    expect(block, place).toBeTruthy();
    expect(block).toContain(`v_title := '${title}';`);
  });
});

describe("the site's place map", () => {
  it("opens exactly the seven queues the app's `NotificationTarget.queues` lists, each at its own page, the five above among them", () => {
    const dart = readFileSync(join(ROOT, "mobile-app/lib/data/models/notification_model.dart"), "utf8");
    const set = /static const Set<String> queues = <String>\{([^}]*)\}/.exec(dart)?.[1] ?? "";
    const app = [...set.matchAll(/(\w+Queue),/g)].map((m) => m[1]).sort();
    expect(app).toEqual(["adQueue", "complaintQueue", "listingQueue", "projectQueue", "propertyQueue", "reportQueue", "verificationQueue"]);
    expect(Object.keys(PLACE_QUEUES).sort()).toEqual(app);
    for (const [place, page] of RETURNED) expect(PLACE_QUEUES[place]).toBe(page);
    expect(PLACE_QUEUES.reportQueue).toBe("/admin/reports");
    expect(PLACE_QUEUES.complaintQueue).toBe("/admin/complaints");
  });

  it("a tap on a notice whose queue the map does not know opens nothing (a name from a later server is no page)", () => {
    expect(viewFromCore(notice("someOtherQueue", "x"), { moderator: true })).toMatchObject({ href: null });
    expect(viewFromCore(notice("toString", "x"), { moderator: true })).toMatchObject({ href: null });
  });
});
