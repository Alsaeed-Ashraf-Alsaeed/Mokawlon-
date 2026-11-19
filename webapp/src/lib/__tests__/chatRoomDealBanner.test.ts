// منصة مقاولون — what the room's deal strip moved, the deal banner reads again at once (the site half of the app's
// DealCubit → DealTasks.refreshShared, chat_room_page.dart; D3's «For N» and N4's refreshDealTasks, joined by the lead;
// phase 2, the owner, 19 Nov 2026).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOM = readFileSync(join(__dirname, "..", "..", "components/chat/ChatRoomApi.tsx"), "utf8");
const BANNER = readFileSync(join(__dirname, "..", "..", "components/deals/DealTasksBanner.tsx"), "utf8");
const MODEL = readFileSync(join(__dirname, "..", "models/chatDeal.ts"), "utf8");

describe("a deal answered in the room leaves the banner at once", () => {
  it("the room hands RoomDeal the banner's refreshDealTasks as its `moved`", () => {
    expect(ROOM).toMatch(/import \{[^}]*\brefreshDealTasks\b[^}]*\} from "@\/components\/deals\/DealTasksBanner";/);
    expect(ROOM).toMatch(/new RoomDeal\(chatDealDoors\(chatId\), setDeal, \{[^}]*\bmoved: refreshDealTasks\b[^}]*\}\)/);
  });

  it("the two ends it joins are still there: the banner's export and the model's call after a step", () => {
    expect(BANNER).toMatch(/export const refreshDealTasks = \(\): void => /);
    expect(MODEL).toMatch(/moved\?: \(\) => void/);
    expect(MODEL).toContain("this.moved();");
  });
});
