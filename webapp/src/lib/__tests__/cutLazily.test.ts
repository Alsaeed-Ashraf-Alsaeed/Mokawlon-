// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * `cutToCodePoints` cuts without walking a large paste whole (the B1 review's L2, round 18 batch P), and cuts exactly where it always did.
 *
 * It used to segment the WHOLE text into an array of characters and count the whole text's code points before it cut, so a paste of a million
 * letters into a 500-letter box was walked in full on a phone, once, to keep 500. The app's `cutTextToCodePoints` iterates lazily and stops at
 * the first character that does not fit; so does this now. Two things are held: the RESULT is the old function's, for every kind of character a
 * reader can see as one (a letter with marks, an emoji, a joined family, a flag, a CRLF, a lone surrogate), at every limit, with and without
 * `Intl.Segmenter`; and the WORK is bounded by the limit, not by the text: the characters taken from the segmenter, and the code points taken from
 * the text itself, are counted while a text of a million letters is cut at 500.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const RealSegmenter = Intl.Segmenter;
const RealIterator = String.prototype[Symbol.iterator];
const setStringIterator = (fn: unknown) => { (String.prototype as unknown as Record<symbol, unknown>)[Symbol.iterator] = fn; };

const MARKED = "بَّ", FAMILY = "\u{1F468}‍\u{1F469}‍\u{1F467}", EMOJI = "\u{1F600}", FLAG = "\u{1F1F8}\u{1F1E6}";
const PIECES = ["a", "س", EMOJI, MARKED, FAMILY, FLAG, "\r\n", "é", "\uD800", " ", "لا", "7️⃣", "\u{1F44D}\u{1F3FD}"];

const codePoints = (text: string) => Array.from(text).length;
/** The function as it was before this round: the whole text counted, the whole text segmented into an array, then cut. Written out here as the oracle. */
function before(text: string, max: number, segmenter: Intl.Segmenter | null): string {
  if (codePoints(text) <= max) return text;
  let kept = "";
  let points = 0;
  const pieces = segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text);
  for (const piece of pieces) {
    const size = codePoints(piece);
    if (points + size > max) break;
    kept += piece;
    points += size;
  }
  return kept;
}

/** A small deterministic generator (no Math.random): the same texts on every machine. */
function lcg(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}
function texts(): string[] {
  const next = lcg(20261124);
  const out = ["", "abc", MARKED, FAMILY, EMOJI.repeat(5), FLAG.repeat(4), `ب${FAMILY}`];
  for (let n = 0; n < 300; n++) {
    const length = Math.floor(next() * 40);
    out.push(Array.from({ length }, () => PIECES[Math.floor(next() * PIECES.length)]).join(""));
  }
  return out;
}
const LIMITS = [0, 1, 2, 3, 4, 5, 7, 8, 13, 21, 40, 100, 500];

/** The module as a page loads it with `Intl` as given: `Segmenter` swapped for a stand-in, or taken away. */
async function loadWith(segmenter: unknown) {
  vi.resetModules();
  const intl: Record<string, unknown> = {};
  for (const name of Object.getOwnPropertyNames(Intl)) if (name !== "Segmenter") intl[name] = (Intl as unknown as Record<string, unknown>)[name];
  if (segmenter) intl.Segmenter = segmenter;
  vi.stubGlobal("Intl", intl);
  return (await import("@/lib/models/projectMilestones")).cutToCodePoints;
}

/** The real segmenter, counting how many characters are taken out of what it hands back. */
function countingSegmenter() {
  const state = { taken: 0 };
  class Counting {
    inner: Intl.Segmenter;
    constructor(locale?: string | string[], options?: Intl.SegmenterOptions) { this.inner = new RealSegmenter(locale, options); }
    segment(text: string) {
      const real = this.inner.segment(text);
      return {
        [Symbol.iterator]() {
          const it = real[Symbol.iterator]();
          return { next() { const r = it.next(); if (!r.done) state.taken++; return r; }, [Symbol.iterator]() { return this; } };
        },
      };
    }
  }
  return { Counting, state };
}
/** Counts the code points taken out of ONE string by `for…of` / `Array.from` (every other string iterates as it does). */
function watchStringIteration(big: string) {
  const state = { taken: 0 };
  setStringIterator(function (this: string) {
    const it = RealIterator.call(this);
    if (this.length !== big.length || String(this) !== big) return it;
    return { next() { state.taken++; return it.next(); }, [Symbol.iterator]() { return this; } };
  });
  return state;
}

afterEach(() => {
  setStringIterator(RealIterator);
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("the result is the old function's, character for character", () => {
  it("with Intl.Segmenter: 300 texts of every kind of character a reader sees as one, at 13 limits", async () => {
    const cut = await loadWith(RealSegmenter);
    const segmenter = new RealSegmenter(undefined, { granularity: "grapheme" });
    let checked = 0;
    for (const text of texts()) {
      for (const max of LIMITS) {
        expect(cut(text, max), `${JSON.stringify(text)} at ${max}`).toBe(before(text, max, segmenter));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(3900);
  });

  it("without Intl.Segmenter (an older browser): the same texts, cut between code points", async () => {
    const cut = await loadWith(null);
    for (const text of texts()) {
      for (const max of LIMITS) expect(cut(text, max), `${JSON.stringify(text)} at ${max}`).toBe(before(text, max, null));
    }
  });

  it("the cases the app's cutTextToCodePoints is held to: a joined family is kept whole or left out, never cut inside", async () => {
    const cut = await loadWith(RealSegmenter);
    expect(cut("abc", 5)).toBe("abc");
    expect(cut(EMOJI.repeat(3), 2)).toBe(EMOJI.repeat(2));
    expect(cut(`ب${FAMILY}`, 5)).toBe("ب");
    expect(cut(`ب${FAMILY}`, 6)).toBe(`ب${FAMILY}`);
    expect(cut(MARKED.repeat(200), 500)).toBe(MARKED.repeat(166));
  });
});

describe("the work is bounded by the limit, not by the text", () => {
  const BIG = "س".repeat(1_000_000);

  it("with Intl.Segmenter: a paste of a million letters cut at 500 takes 501 characters out of the segmenter and walks no code point of the text itself", async () => {
    const { Counting, state } = countingSegmenter();
    const cut = await loadWith(Counting);
    const watched = watchStringIteration(BIG);
    const kept = cut(BIG, 500);
    setStringIterator(RealIterator);
    expect(kept).toBe("س".repeat(500));
    // 500 that fit and the one that does not: no more.
    expect(state.taken).toBe(501);
    expect(watched.taken).toBe(0);
  });

  it("with Intl.Segmenter: a text under the limit is returned as it is, every character taken once", async () => {
    const { Counting, state } = countingSegmenter();
    const cut = await loadWith(Counting);
    const text = `${MARKED}${EMOJI}${FAMILY}abc`;
    expect(cut(text, 500)).toBe(text);
    expect(state.taken).toBe(6);
  });

  it("without Intl.Segmenter: the same paste takes 501 code points out of the text, not a million", async () => {
    const cut = await loadWith(null);
    const watched = watchStringIteration(BIG);
    const kept = cut(BIG, 500);
    setStringIterator(RealIterator);
    expect(kept).toBe("س".repeat(500));
    expect(watched.taken).toBe(501);
  });

  it("a limit of zero takes one character, and an empty text none", async () => {
    const { Counting, state } = countingSegmenter();
    const cut = await loadWith(Counting);
    expect(cut(BIG, 0)).toBe("");
    expect(state.taken).toBe(1);
    state.taken = 0;
    expect(cut("", 0)).toBe("");
    expect(state.taken).toBe(0);
  });
});
