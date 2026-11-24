// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// NO GUEST LIST (the owner, 24 Nov 2026, first-hand: «the user can't save anything unless they are signed in»). The app's saved stores and
// ideabook shelf hold nothing, load nothing and write nothing with no account, and a list a guest kept on the device before that rule is
// left where it is, unread: not shown, not handed to the account at sign-in. The site did the same thing in this browser (a guest's projects
// and contractors under the app's own keys, taken by the account at sign-in); that is gone. Held here: the Dart rules the removal follows,
// and that nothing on the site reads, writes, clears or hands over the old keys.
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const SRC = join(__dirname, "..", "..");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const dart = (p: string) => repo(`mobile-app/lib/${p}`);

/** Every source file of the site that is not a test. */
function sources(dir = SRC, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (name === "__tests__" || name === "node_modules") continue;
    if (statSync(path).isDirectory()) sources(path, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

describe("the app: with no account the stores hold nothing, load nothing and write nothing", () => {
  const saved = dart("logic/favourites/saved_contractors.dart");
  const books = dart("logic/ideas/ideabooks_store.dart");

  it("the saved lists refuse a write that is not for the account they were loaded for (an empty one, a guest's, included), read nothing for no owner, and write nothing to the device", () => {
    expect(saved).toContain("bool _mine(String ownerPhone) => ownerPhone.isNotEmpty && ownerPhone == _owner;");
    expect(saved).toContain("if (phone.isEmpty || !_mine(ownerPhone)) return false;");
    expect(saved).toContain("if (phone.isEmpty || !_mine(ownerPhone) || !_saved.add(phone)) return;");
    expect(saved).toContain("if (!_mine(ownerPhone) || !_saved.remove(phone)) return;");
    expect(saved).toContain("    if (owner.isEmpty) {\n      notifyListeners();\n      return;\n    }");
    expect(saved).toContain("    // A guest's list is nothing and stays nothing: not written, under the device's unscoped key or any other.\n    if (_owner.isEmpty) return;");
  });

  it("a list a guest kept on the device is left where it is, unread, and never handed to the account at sign-in", () => {
    expect(saved).toContain("final List<String> stored = _prefs?.getStringList(_key) ?? const <String>[];");
    expect(saved).not.toContain("getStringList(_base)");
    expect(books).toContain("final List<String> raw = _prefs?.getStringList(_key) ?? const <String>[];");
    expect(books).not.toContain("getStringList(_prefsKey)");
    expect(saved).toContain("left where it is, unread: it is not shown, and not handed to the account at");
  });

  it("the shelf of ideabooks refuses a write that is not for the account it was loaded for at every door, and loads and writes nothing for a guest", () => {
    expect(books).toContain("bool _mine(String ownerPhone) => ownerPhone.isNotEmpty && ownerPhone == _owner;");
    expect(books).toContain("if (!_mine(ownerPhone) || isFull) return null;");
    // Each door by its own line AND the line after it (the first line alone repeats across doors, so one door losing it would not show).
    for (const door of [
      "if (!_mine(ownerPhone) || book == null) return;\n    final String next = Ideabook.cleanTitle(title);",
      "if (!_mine(ownerPhone) || index < 0) return;\n    _books.removeAt(index);",
      "if (!_mine(ownerPhone) || book == null) return false;\n    if (book.contains(photo.id)) return true;",
      "if (!_mine(ownerPhone) || book == null) return;\n    final int before = book.items.length;",
      "if (!_mine(ownerPhone) || book == null || item == null) return;\n    final String next = Ideabook.cleanNote(note);",
    ]) {
      expect(books, door).toContain(door);
    }
    expect(books).toContain("    if (owner.isEmpty) {\n      _reindex();\n      notifyListeners();\n      return;\n    }");
    expect(books).toContain("    // A guest's shelf is nothing and stays nothing: not written, under the device's unscoped key or any other.\n    if (_owner.isEmpty) return;");
  });
});

describe("the site: no guest list, no hand-over, and the old keys are left alone", () => {
  it("the guest list and its hand-over are gone", () => {
    expect(existsSync(join(SRC, "lib/guestSaved.ts"))).toBe(false);
    expect(existsSync(join(SRC, "components/me/GuestSavedHandover.tsx"))).toBe(false);
  });

  it("no source reads, writes, clears or hands over a guest's list: the one place the old list name still appears is the SIGNED-IN marks' key, which is never read bare", () => {
    const hits: string[] = [];
    const marksKey = 'export const CONTRACTOR_MARKS_KEY = "savedContractors.api";';
    for (const file of sources()) {
      const rel = relative(SRC, file);
      // The code, not its commentary (a comment may say what the names were).
      let text = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      // The one allowed line: the app's own name for the contractors' list in its API build, under which a SIGNED-IN visitor's kept presses
      // live at `<name>|<account id>|pending` (savedPending.ts). Taken out, nothing of the old names may be left in the file.
      if (rel === "lib/savedPending.ts") {
        expect(text, "the marks' key is declared once, with the app's name").toContain(marksKey);
        text = text.replace(marksKey, "");
      }
      for (const needle of [/saved(Requests|Contractors)\.api/, /guestSaved/, /GuestSavedHandover/, /handGuest/, /readGuestSaved|writeGuestSaved/, /guestProjects|guestContractors/, /GUEST_(SAVED|CONTRACTORS)_KEY/]) {
        if (needle.test(text)) hits.push(`${rel}: ${needle}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("the signed-in marks never name the bare list: every key made from the marks' key names an account and ends in |pending, so a guest's list left in the browser is not a mark", async () => {
    const { CONTRACTOR_MARKS_KEY, forgetAllMarks, holdsMarks, pendingKey, readMarks } = await import("@/lib/savedPending");
    expect(CONTRACTOR_MARKS_KEY).toBe("savedContractors.api");
    expect(pendingKey(CONTRACTOR_MARKS_KEY, "acc-1")).toBe("savedContractors.api|acc-1|pending");
    const A = "0b6f1a52-6c1e-4a57-9a0e-2f3a4b5c6d7e";
    const data = new Map<string, string>([
      // What a guest left on the device before the ruling: the bare list, the projects' list, and an account's «handed over» mark.
      ["savedContractors.api", JSON.stringify([A])],
      ["savedRequests.api", JSON.stringify([A])],
      ["savedContractors.api|acc-1", JSON.stringify([A])],
    ]);
    const store = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
      key: (i: number) => [...data.keys()][i] ?? null,
      get length() {
        return data.size;
      },
    } as Storage;
    const before = JSON.stringify([...data.entries()]);
    expect(holdsMarks(store, CONTRACTOR_MARKS_KEY), "a left-over list is not a press").toBe(false);
    expect(readMarks(store, CONTRACTOR_MARKS_KEY, "acc-1"), "nor is it this account's marks").toEqual({});
    forgetAllMarks([CONTRACTOR_MARKS_KEY], store);
    expect(JSON.stringify([...data.entries()]), "a sign-out leaves the old lists as they were: it forgets presses alone").toBe(before);
  });

  it("«المفضلة» and «الطلبات المحفوظة» hand nothing over and still send a guest to sign in; the lists they draw are the account's own", () => {
    const page = readFileSync(join(SRC, "app/me/saved/page.tsx"), "utf8");
    expect(page).not.toContain("GuestSavedHandover");
    expect(page).not.toMatch(/hand ?over|inherits/i);
    expect(page).toContain('if (!found) redirect("/login?next=%2Fme%2Fsaved");');
    const projects = readFileSync(join(SRC, "app/me/saved-requests/page.tsx"), "utf8");
    expect(projects).not.toMatch(/GuestSavedHandover|handGuest|hand ?over|inherits/i);
    expect(projects).toContain("redirect(");
  });

  it("the account read the hand-over made (`myAccount`, B1) is deleted with it: nothing else read it", () => {
    expect(readFileSync(join(SRC, "lib/api/reviewReplies.ts"), "utf8")).not.toContain("myAccount");
    const users = sources().filter((f) => /\bmyAccount\b/.test(readFileSync(f, "utf8"))).map((f) => relative(SRC, f));
    expect(users).toEqual([]);
  });

  it("the two helpers other code uses live on, in a module of their own", () => {
    const text = readFileSync(join(SRC, "lib/browserStorage.ts"), "utf8");
    expect(text).toContain("export function isApiId(");
    expect(text).toContain("export function browserStorage(");
  });
});
