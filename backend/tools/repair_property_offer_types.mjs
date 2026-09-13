/**
 * Repairs `properties` documents whose `offerType` does not roll up to their
 * stored `offerGroup`.
 *
 * The seeded test listings were written with `offerType: "rent"`, which is not
 * a member of the offer catalogue — the rent types are yearlyRent/monthlyRent/
 * dailyRent/investment/keyMoney. Both clients then parsed it as `sale`, so a
 * listing the للإيجار filter had correctly selected rendered a للبيع chip.
 *
 * Run from the repo root, after `npm i` in tools/:
 *   node backend/tools/repair_property_offer_types.mjs          # dry run
 *   node backend/tools/repair_property_offer_types.mjs --apply
 */
import fs from "node:fs";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const env = Object.fromEntries(fs.readFileSync(new URL("../../webapp/.env.local", import.meta.url),"utf8")
  .split("\n").filter(l=>l.trim()&&!l.startsWith("#")).map(l=>{const i=l.indexOf("=");return [l.slice(0,i).trim(),l.slice(i+1).trim().replace(/^["']|["']$/g,"")];}));
const svc = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT); svc.private_key = svc.private_key.replace(/\\n/g,"\n");
initializeApp({ credential: cert(svc) });
const db = getFirestore();

// Every offer type this build knows, and the group each rolls up to. Kept in
// step with property_schema.dart / propertySchema.ts.
const GROUP_OF = {
  sale: "sale", offPlanSale: "sale", auction: "sale",
  yearlyRent: "rent", monthlyRent: "rent", dailyRent: "rent",
  investment: "rent", keyMoney: "rent",
  wantedBuy: "wanted", wantedRent: "wanted",
  partnership: "other",
};
// What an unusable type becomes, per stored group.
const REPAIR = { sale: "sale", rent: "yearlyRent", wanted: "wantedBuy", other: "partnership" };

const snap = await db.collection("properties").get();
const writes = [];
for (const d of snap.docs) {
  const p = d.data();
  const group = p.offerGroup;
  const type = p.offerType;
  const rolled = GROUP_OF[type];
  if (rolled && rolled === group) continue;           // consistent already
  const fixed = REPAIR[group] ?? "sale";
  writes.push({ id: d.id, title: p.title, from: `${group}/${type}`, to: `${group}/${fixed}`, fixed });
}
if (!writes.length) { console.log("nothing to repair"); process.exit(0); }
for (const w of writes) console.log(`${w.from.padEnd(18)} -> ${w.to.padEnd(20)} ${w.title}`);
if (process.argv[2] !== "--apply") { console.log("\n(dry run — pass --apply)"); process.exit(0); }
const batch = db.batch();
for (const w of writes) batch.update(db.collection("properties").doc(w.id), { offerType: w.fixed });
await batch.commit();
console.log(`\nrepaired ${writes.length}`);
