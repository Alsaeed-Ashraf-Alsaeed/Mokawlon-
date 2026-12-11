// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The reasons a report may give, read from the app's Dart (legal issue 20, 11 Dec 2026): `enum ReportReason` for the wire
// values in the order the sheet shows them, and `ReportReasonLabel` for the words. The reference seed writes them into
// `report_reasons` (gen-seeds.mjs), so a reason added to the app reaches the server with `npm run seed:gen`, as a trade does.
//
// Why the seed and not a migration: 0120 wrote the first six by hand, and a seventh (`fakeBusiness`, 0576) is a value added to
// the `report_reason` enum, which cannot be USED in the deploy's one transaction. The seed runs after the migrations commit.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MODEL = fileURLToPath(new URL('../../../mobile-app/lib/data/models/content_report_model.dart', import.meta.url));

/** `[{ reason, label }]`, in the enum's order. Throws rather than return a partial list. */
export function loadReportReasons(src = readFileSync(MODEL, 'utf8')) {
  const where = 'content_report_model.dart';
  const body = /\benum\s+ReportReason\s*\{([^}]*)\}/.exec(src)?.[1];
  if (body === undefined) throw new Error(`${where}: \`enum ReportReason\` was not found`);
  const reasons = body.replace(/\/\/[^\n]*/g, '').split(',').map((v) => v.trim()).filter(Boolean);
  for (const r of reasons) if (!/^[a-z]\w*$/.test(r)) throw new Error(`${where}: «${r}» is not a plain enum value`);

  const ext = /extension\s+ReportReasonLabel\s+on\s+ReportReason\s*\{([\s\S]*?)\n\}/.exec(src)?.[1];
  if (ext === undefined) throw new Error(`${where}: \`extension ReportReasonLabel\` was not found`);
  const labels = new Map();
  for (const m of ext.matchAll(/case\s+ReportReason\.(\w+)\s*:\s*return\s+'((?:[^'\\]|\\.)*)'\s*;/g)) {
    if (labels.has(m[1])) throw new Error(`${where}: ReportReason.${m[1]} has two labels`);
    labels.set(m[1], m[2]);
  }
  for (const r of reasons) if (!labels.has(r)) throw new Error(`${where}: ReportReason.${r} has no label`);
  for (const r of labels.keys()) if (!reasons.includes(r)) throw new Error(`${where}: a label for ReportReason.${r}, which the enum does not declare`);
  // A floor on the extractor (0120 wrote six), and the rule 0120 states: «سبب آخر» is last, so it is not the easy answer.
  if (reasons.length < 6) throw new Error(`${where}: only ${reasons.length} reasons read from \`enum ReportReason\``);
  if (reasons.at(-1) !== 'other') throw new Error(`${where}: \`other\` must be the last reason, not «${reasons.at(-1)}»`);
  return reasons.map((reason) => ({ reason, label: labels.get(reason) }));
}
