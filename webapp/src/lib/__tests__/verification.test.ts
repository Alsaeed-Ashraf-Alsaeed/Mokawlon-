// منصة مقاولون — a contractor's verification request (VERIFY-API, `../models/verification`): every label, placeholder,
// state and sentence, and the number's three rules, read from the app's Dart that defines them
// (mobile-app/lib/data/models/verification.dart), never restated; the documents P1 takes, read from its route; and the
// rules' behaviour at each edge.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  COPY, CR_LENGTH, DOCUMENTS, DOCUMENT_HINT, DOCUMENT_LABEL, MAX_FREELANCE_LENGTH, MIN_FREELANCE_LENGTH, STATUS_LABEL,
  STATUS_TEXT, canSubmit, normaliseNumber, numberProblem, statusFrom, statusHeading, type VerificationStatus,
} from "../models/verification";

const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");
const dart = repo("mobile-app/lib/data/models/verification.dart");

/** The text of `enum <name> { … }`, to its closing brace at the start of a line. */
function enumBlock(name: string): string {
  const i = dart.indexOf(`enum ${name} {`);
  expect(i, name).toBeGreaterThan(-1);
  const rest = dart.slice(i);
  return rest.slice(0, rest.indexOf("\n}\n"));
}
/** The `case <Enum>.<value>: return '<text>';` pairs of one getter in that block. */
function getterCases(block: string, getter: string, Enum: string): Record<string, string> {
  const i = block.indexOf(`String get ${getter} {`);
  expect(i, `${Enum}.${getter}`).toBeGreaterThan(-1);
  const rest = block.slice(i);
  const body = rest.slice(0, rest.indexOf("\n  }\n"));
  return Object.fromEntries([...body.matchAll(new RegExp(`case ${Enum}\\.(\\w+):\\s*return '([^']*)';`, "g"))].map((m) => [m[1], m[2]]));
}
const intConst = (name: string) => Number(new RegExp(`static const int ${name} = (\\d+);`).exec(dart)?.[1]);

describe("the app's words and rules, read from its Dart", () => {
  it("the two documents, in the app's order, with its labels and placeholders, and they are P1's own", () => {
    const block = enumBlock("VerificationDocument");
    const values = [...block.matchAll(/^ {2}(\w+)[,;]$/gm)].map((m) => m[1]);
    expect(DOCUMENTS).toEqual(values);
    expect(DOCUMENT_LABEL).toEqual(getterCases(block, "label", "VerificationDocument"));
    expect(DOCUMENT_HINT).toEqual(getterCases(block, "hint", "VerificationDocument"));
    expect(repo("backend/api/src/verification-routes.ts")).toContain(
      `document: { type: 'string', enum: [${DOCUMENTS.map((d) => `'${d}'`).join(", ")}] }`);
  });

  it("the four states and their labels; a request may be sent from exactly the states the app's canSubmit names", () => {
    const block = enumBlock("VerificationStatus");
    const labels = getterCases(block, "label", "VerificationStatus");
    expect(STATUS_LABEL).toEqual(labels);
    const body = /bool get canSubmit =>\s*([^;]*);/.exec(block)?.[1] ?? "";
    const open = [...body.matchAll(/VerificationStatus\.(\w+)/g)].map((m) => m[1]).sort();
    expect(open).toEqual(["rejected", "unverified"]);
    expect((Object.keys(labels) as VerificationStatus[]).filter(canSubmit).sort()).toEqual(open);
  });

  it("the number's lengths and its three sentences are VerificationRules' own", () => {
    expect([CR_LENGTH, MIN_FREELANCE_LENGTH, MAX_FREELANCE_LENGTH]).toEqual(
      [intConst("crLength"), intConst("minFreelanceLength"), intConst("maxFreelanceLength")]);
    const i = dart.indexOf("static String? describeProblem(");
    expect(i).toBeGreaterThan(-1);
    const body = dart.slice(i, dart.indexOf("static bool isWellFormed", i));
    const sentences = [...body.matchAll(/return '([^']*)';/g)].map((m) => m[1].replace("$crLength", String(CR_LENGTH)));
    expect(sentences).toHaveLength(3);
    expect([
      numberProblem("", "commercialRegistration"),
      numberProblem("123", "commercialRegistration"),
      numberProblem("12345", "freelanceCertificate"),
    ]).toEqual(sentences);
  });
});

describe("numberProblem, at each edge", () => {
  it("a commercial registration is exactly ten digits, pasted with spaces and dashes or typed in Arabic-Indic", () => {
    expect(numberProblem("1010101010", "commercialRegistration")).toBeNull();
    expect(numberProblem(" 1010-101-010 ", "commercialRegistration")).toBeNull();
    expect(numberProblem("١٠١٠١٠١٠١٠", "commercialRegistration")).toBeNull();
    expect(numberProblem("101010101", "commercialRegistration")).toBe(`رقم السجل التجاري يتكون من ${CR_LENGTH} أرقام`);
    expect(numberProblem("10101010101", "commercialRegistration")).toBe(`رقم السجل التجاري يتكون من ${CR_LENGTH} أرقام`);
  });

  it("a freelance certificate is six to twenty digits", () => {
    expect(numberProblem("123456", "freelanceCertificate")).toBeNull();
    expect(numberProblem("1".repeat(20), "freelanceCertificate")).toBeNull();
    expect(numberProblem("12345", "freelanceCertificate")).toBe("رقم الوثيقة غير صحيح");
    expect(numberProblem("1".repeat(21), "freelanceCertificate")).toBe("رقم الوثيقة غير صحيح");
  });

  it("nothing but non-digits is no number at all, for either document", () => {
    for (const d of DOCUMENTS) expect(numberProblem(" - ", d)).toBe("أدخل رقم الوثيقة");
    expect(normaliseNumber("CR ١٠-20 x")).toBe("1020");
  });
});

describe("the page's, the form's and the status card's words are the app's (VA-2)", () => {
  // Adjacent literals joined, as Dart joins them: a sentence split over two lines is one string.
  const joined = (p: string) => repo(p).replace(/'\s*\n\s*'/g, "");
  const page = joined("mobile-app/lib/ui/pages/verification_page.dart");
  const card = joined("mobile-app/lib/ui/widgets/request/verified_badge.dart");

  it("every sentence of the form and the card is a literal in the app's page or card", () => {
    for (const [key, sentence] of Object.entries(COPY)) expect(`${page}${card}`, key).toContain(`'${sentence}'`);
    // CONTROL: the join found the split sentences, not just the one-line ones.
    expect(COPY.intro.length).toBeGreaterThan(60);
  });

  it("each state's line is the one the card's own case returns for it, and its heading is the card's", () => {
    const cases = Object.fromEntries([...card.matchAll(/case VerificationStatus\.(\w+):\s*return '([^']*)';/g)].map((m) => [m[1], m[2]]));
    expect(STATUS_TEXT).toEqual(cases);
    expect(card).toContain("'توثيق الحساب: ${status.label}'");
    expect(statusHeading("rejected")).toBe(`توثيق الحساب: ${STATUS_LABEL.rejected}`);
  });

  it("B1's status is read as the app reads it: anything unknown is no request", () => {
    expect(["pending", "verified", "rejected", "unverified", "", null, "approved"].map(statusFrom))
      .toEqual(["pending", "verified", "rejected", "unverified", "unverified", "unverified", "unverified"]);
  });
});
