// منصة مقاولون — the rating box says inside itself why a tap sent nothing, and the line goes once the star or the pledge is given
// (review_widgets.dart's `_hint`, the app's 47b71445: «اختر عدد النجوم أولًا» / «برجاء الموافقة على الإقرار» were snacks painted
// under the sheet). The rule is hintAfter; ReviewFormLive draws it above «أرسل التقييم» and moves it where the app does.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hintAfter, REVIEW_COPY, reviewRefusal } from "@/lib/models/reviewCompose";

const ROOT = join(__dirname, "..", "..", "..", "..");
const DART = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/reviews/review_widgets.dart"), "utf8");
const FORM = readFileSync(join(ROOT, "webapp/src/components/ReviewFormLive.tsx"), "utf8");

describe("the rating box's line above its button (47b71445)", () => {
  it("the app sets it from the send's refusal and clears it on the overall star and on the pledge, nowhere else: in each of its two boxes", () => {
    expect(DART).toContain("setState(() => _hint = why);");
    // The contractor's box («قيّم هذا المقاول») clears it on `_overall` and on the pledge; the customer's («قيّم العميل», 00a3833af) on `_stars`.
    expect(DART).toContain("value: _overall,\n                      onChanged: (double value) => setState(() {\n                        _overall = value;\n                        _hint = null;");
    expect(DART).toContain("value: _stars,\n                      onChanged: (double value) => setState(() {\n                        _stars = value;\n                        _hint = null;");
    expect(DART.match(/onChanged: \(bool value\) => setState\(\(\) \{\n\s+_sworn = value;\n\s+_hint = null;/g)).toHaveLength(2);
    expect(DART.match(/_hint = null;/g)).toHaveLength(4);
    expect(DART).toContain("key: const ValueKey<String>('rating-box-hint')");
    // What stops a send, in the order the box asks: a star, the confirmation, the words within their limit (reviewSendStopper).
    expect(DART).toContain("String? reviewSendStopper({required double stars, required bool sworn, required String body}) => stars < 1\n    ? kReviewNeedsStars\n    : !sworn\n        ? kReviewNeedsPledge\n        : codePointCount(body) > kMaxReviewBodyChars");
  });

  it("a send says its refusal, or clears the line when it may go; the star and the pledge clear it", () => {
    const refused = reviewRefusal(0, false, "", 400);
    expect(refused).toBe(REVIEW_COPY.noStars);
    expect(hintAfter({ kind: "send", refused })).toBe("اختر عدد النجوم أولًا");
    expect(hintAfter({ kind: "send", refused: reviewRefusal(4, false, "", 400) })).toBe("برجاء الموافقة على الإقرار");
    expect(hintAfter({ kind: "send", refused: reviewRefusal(4, true, "", 400) })).toBeNull();
    expect(hintAfter({ kind: "stars" })).toBeNull();
    expect(hintAfter({ kind: "pledge" })).toBeNull();
  });

  it("the form moves the line where the app does: the send, the overall star, the pledge; and draws it above the button", () => {
    expect(FORM).toContain('setHint(hintAfter({ kind: "send", refused }));');
    expect(FORM).toContain('setRate(n);\n                setHint(hintAfter({ kind: "stars" }));');
    expect(FORM).toContain('setSworn(e.target.checked);\n            setHint(hintAfter({ kind: "pledge" }));');
    expect(FORM.match(/setHint\(/g)).toHaveLength(3);
    const line = FORM.indexOf("{hint ?? error}");
    expect(line).toBeGreaterThan(FORM.indexOf("REVIEW_COPY.sworn"));
    expect(line).toBeLessThan(FORM.indexOf('type="submit"'));
  });
});
