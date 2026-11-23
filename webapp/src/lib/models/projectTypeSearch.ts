// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * «ابحث عن الخدمة» on the project form's first step: a customer types what they need («سباك»، «مكيف»، «تركيب شاشة»)
 * and gets the services that do it, from every family at once. Mirrors `searchProjectTypes` in
 * `mobile-app/lib/data/projects/project_type_search.dart` (572830dd, 8f3faa18), rule for rule.
 *
 * Runs over the catalogue in memory: no request, nothing read.
 *
 * Every word typed must appear in the service: its label, its keywords, or the rest (its hint, its trades, and the
 * choices of its first question). Words that name no service («فني»، «معلم»، «أبغى»، «في») are dropped while another
 * word is left. Each word scores by HOW it appears (whole word 0, start of one 1, inside one 2) times three, plus WHERE
 * (label 0, keywords 1, rest 2); a service's score is the sum over the words, lowest first, catalogue order on a tie. A
 * written word is also read without a leading «وال/بال/فال/كال/لل/ال/و», and a typed word of five letters or more
 * without its «ال».
 */
import { normalizeArabic } from "@/lib/moderation/contentFilter";
import { PROJECT_TYPES, type ProjectTypeSpec } from "@/lib/generated/projectSchema";

/** [text] as the search compares it: Arabic letter forms and marks folded, Latin lower-cased, runs of spaces one. */
export const foldForTypeSearch = (text: string): string =>
  normalizeArabic(text).toLowerCase().replace(/\s+/g, " ").trim();

/** Words a customer types around a service that name none (`_fillerWords`). */
export const TYPE_SEARCH_FILLER = [
  "فني", "فنيين", "معلم", "مقاول", "شركة", "مؤسسة", "أبغى", "أبغي", "أبي", "أحتاج", "مطلوب", "أريد", "ابحث",
  "عن", "في", "من", "إلى", "على", "عند", "عندي", "لي",
] as const;

const FILLER = new Set<string>(TYPE_SEARCH_FILLER.map(foldForTypeSearch));

/** What a written word can carry in front of the one a customer types, longest first (`_clitics`). */
export const TYPE_SEARCH_CLITICS = ["وال", "بال", "فال", "كال", "لل", "ال", "و"] as const;

/** Anything that is not a letter or a digit separates words (`_separators`). */
const SEPARATORS = /[^\p{L}\p{N}]+/u;

/** A text the search reads: whole, and as the words in it with each one's clitic-free forms (`_Text`). */
class SearchText {
  readonly whole: string;
  readonly forms: string[] = [];

  constructor(raw: string) {
    this.whole = foldForTypeSearch(raw);
    for (const token of this.whole.split(SEPARATORS)) {
      if (!token) continue;
      this.forms.push(token);
      for (const c of TYPE_SEARCH_CLITICS) {
        if (token.length - c.length >= 2 && token.startsWith(c)) this.forms.push(token.slice(c.length));
      }
    }
  }

  /** How [word] sits here: 0 a whole word, 1 the start of one, 2 inside one; null when it is not here at all. */
  hit(word: string): number | null {
    let best: number | null = null;
    for (const form of this.forms) {
      if (form === word) return 0;
      if (best === null && form.startsWith(word)) best = 1;
    }
    return best ?? (this.whole.includes(word) ? 2 : null);
  }
}

/** The choices of [t]'s first question when it is a choice: what the service covers, in the customer's words. */
function firstChoices(t: ProjectTypeSpec): readonly string[] {
  const first = t.fields[0];
  if (!first) return [];
  return first.kind === "choice" || first.kind === "multiChoice" ? (first.options ?? []) : [];
}

/** One offered service, read once: label, keywords, and the rest (`_Entry`). */
class SearchEntry {
  readonly type: ProjectTypeSpec;
  readonly texts: SearchText[];

  constructor(type: ProjectTypeSpec) {
    this.type = type;
    this.texts = [
      new SearchText(type.label),
      new SearchText(type.keywords.join(" ")),
      new SearchText([type.hint, ...type.trades, ...firstChoices(type)].join(" ")),
    ];
  }

  /** [word]'s score here, lower is better: how it appears first, where second. Null when it is nowhere. */
  score(word: string): number | null {
    let best: number | null = null;
    this.texts.forEach((text, where) => {
      const how = text.hit(word);
      if (how === null) return;
      const s = how * this.texts.length + where;
      if (best === null || s < best) best = s;
    });
    return best;
  }
}

let index: SearchEntry[] | null = null;
/** Built on the first search, not at import: the form's first paint reads nothing it does not draw. */
const entries = (): SearchEntry[] =>
  (index ??= Object.values(PROJECT_TYPES).filter((t) => t.offered).map((t) => new SearchEntry(t)));

/** Every offered service that holds each word of [query], best first; catalogue order within a score. Empty for an
 *  empty query. */
export function searchProjectTypes(query: string): ProjectTypeSpec[] {
  const typed = foldForTypeSearch(query).split(SEPARATORS).filter((w) => w.length > 0);
  const meant = typed.filter((w) => !FILLER.has(w));
  const words = meant.length === 0 ? typed : meant;
  if (words.length === 0) return [];

  const hits: { type: ProjectTypeSpec; score: number; at: number }[] = [];
  entries().forEach((e, at) => {
    let total = 0;
    for (const w of words) {
      let s = e.score(w);
      if (w.length >= 5 && w.startsWith("ال")) {
        const bare = e.score(w.slice(2));
        if (bare !== null && (s === null || bare < s)) s = bare;
      }
      if (s === null) return;
      total += s;
    }
    hits.push({ type: e.type, score: total, at });
  });
  return hits.sort((a, b) => a.score - b.score || a.at - b.at).map((h) => h.type);
}
