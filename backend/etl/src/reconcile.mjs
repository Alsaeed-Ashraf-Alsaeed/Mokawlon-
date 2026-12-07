// منصة مقاولون — what the real data needs that the schema has not got.
//
// One direction only. The owner's rule: a column Postgres has and Firestore
// does not is KEPT — the schema was built wide on purpose, "add every column
// that may be needed". So this never proposes a removal. It answers exactly
// one question: is there anything in the real data with nowhere to land?
//
// Matching is by name after camelCase → snake_case, which is a heuristic and
// says so: an unmatched field is a CANDIDATE for review, not a defect. The
// point is to make the list short enough to read every line of.
import { readFileSync } from 'node:fs';
const prof = JSON.parse(readFileSync(new URL('../out/firestore-profile.json', import.meta.url)));
const { tables } = JSON.parse(readFileSync(new URL('../out/schema-columns.json', import.meta.url)));

const snake = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase();

// Where each Firestore collection lands. Several map to more than one table
// because an array on a document becomes rows: `users.comments` is
// `contractor_comments_legacy`, `users.projects` is `contractor_portfolio`.
const MAP = {
  users: ['accounts', 'contractor_profiles', 'contractor_trades', 'contractor_service_areas',
          'contractor_portfolio', 'contractor_jobs_done', 'contractor_criteria_avg',
          'contractor_comments_legacy', 'contractor_legacy_assessments', 'account_identity'],
  listings: ['listings', 'listing_images'],
  '*/goods': ['listings', 'listing_images'],
  properties: ['properties', 'property_images'],
  sponsoredAds: ['sponsored_ads', 'sponsored_ad_images', 'sponsored_ad_trades'],
  '*/askedServices': ['requests', 'request_trades', 'request_photos'],
  '*/applications': ['applications', 'negotiation_rounds', 'proposed_stages'],
  '*/reviews': ['reviews', 'review_criteria_scores'],
  '*/hires': ['engagements', 'engagement_parties'],
  chats: ['conversations'],
  '*/messages': ['messages'],
  '*/notifications': ['notifications'],
  '*/fcmTokens': ['push_tokens'],
  '*/blocked': ['blocks'],
  '*/saved': ['saved_contractors'],
  '*/savedGoods': ['saved_listings'],
  '*/savedProperties': ['saved_properties'],
  '*/savedRequests': ['saved_requests'],
  '*/ideabooks': ['ideabooks', 'ideabook_items'],
  complaints: ['complaints', 'complaint_timeline', 'complaint_evidence'],
  complaintCounters: ['complaint_counters'],
  reports: ['reports'],
  verificationRequests: ['verification_requests', 'verification_documents'],
  config: ['app_config', 'app_version'],
  otp_requests: ['otp_requests'],
  otp_ip_limits: ['rate_limits'], otp_verify_ip_limits: ['rate_limits'],
  complaint_ip_limits: ['rate_limits'], complaint_track_ip_limits: ['rate_limits'],
  actor_push_quota: ['push_quota'],
  serverConfig: ['moderators', 'app_config'],
};

// Exported, and loaded nowhere: a feature the owner retired. Its tables keep every row (the owner, 17 Sep 2026:
// delete = mark only) and no loader writes them, so a document here has nowhere to land. Named apart, rather
// than mapped to tables nothing loads into, which would report it as landing.
const RETIRED = {
  '*/plan': 'the payment plan (the owner, 27 Nov 2026: «the payemnt plan remove it»); its loader went in pathwalk D5a',
};

let unmapped = [], retired = [], unmatched = 0;
for (const [col, data] of Object.entries(prof)) {
  if (col === '__meta') continue;
  if (!data.docs) continue;                      // nothing to land, nothing to check
  if (RETIRED[col]) { retired.push(`${col} (${data.docs} docs): ${RETIRED[col]}`); continue; }
  const targets = MAP[col];
  if (!targets) { unmapped.push(`${col} (${data.docs} docs)`); continue; }
  const columns = new Set(targets.flatMap((t) => Object.keys(tables[t] ?? {})));
  const missingTables = targets.filter((t) => !tables[t]);
  const misses = [];
  for (const [field, f] of Object.entries(data.fields)) {
    const leaf = field.split(/[.\[]/).filter(Boolean).pop().replace(/\]/g, '');
    const cands = [snake(field.replace(/\[\]/g, '_')), snake(leaf), snake(field.split('.')[0])];
    if (!cands.some((c) => columns.has(c))) {
      misses.push({ field, kinds: Object.keys(f.kinds).join('/'), present: f.present,
                    pct: (100 - f.absentInPct).toFixed(0) + '%' });
    }
  }
  if (misses.length || missingTables.length) {
    console.log(`\n## ${col}  (${data.docs} docs) → ${targets.join(', ')}`);
    if (missingTables.length) console.log(`   !! no such table: ${missingTables.join(', ')}`);
    for (const m of misses.sort((a, b) => b.present - a.present)) {
      console.log(`   ${m.field.padEnd(34)} ${m.kinds.padEnd(24)} in ${m.pct.padStart(4)} of docs`);
      unmatched++;
    }
  }
}
console.log(`\n${unmatched} field paths with no obvious column.`);
if (unmapped.length) console.log(`Collections with no target table declared: ${unmapped.join(', ')}`);
if (retired.length) console.log(`Exported and loaded nowhere, a retired feature: ${retired.join('; ')}`);
