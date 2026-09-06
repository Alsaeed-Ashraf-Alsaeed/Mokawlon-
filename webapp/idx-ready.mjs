import fs from "node:fs"; import path from "node:path";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const env = Object.fromEntries(fs.readFileSync(path.join(process.argv[2], ".env.local"), "utf8").split("\n")
  .filter(l => l.trim() && !l.trim().startsWith("#")).map(l => { const i=l.indexOf("="); return [l.slice(0,i).trim(), l.slice(i+1).trim().replace(/^["']|["']$/g,"")]; }));
const svc = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT); if (typeof svc.private_key==="string") svc.private_key = svc.private_key.replace(/\\n/g,"\n");
initializeApp({ credential: cert(svc) });
const c = getFirestore().collection("properties");
const shapes = {
  "base+price":      c.where("status","==","approved").where("offerGroup","==","sale").where("price",">=",1).orderBy("price"),
  "+placeTags":      c.where("status","==","approved").where("offerGroup","==","sale").where("placeTags","array-contains","الرياض").where("price",">=",1).orderBy("price"),
  "+type":           c.where("status","==","approved").where("offerGroup","==","sale").where("propertyType","==","villa").where("price",">=",1).orderBy("price"),
  "+placeTags+type": c.where("status","==","approved").where("offerGroup","==","sale").where("placeTags","array-contains","الرياض").where("propertyType","==","villa").where("price",">=",1).orderBy("price"),
};
for (const [k, q] of Object.entries(shapes)) {
  const r = await q.limit(1).get().then(s => `ready (${s.size} docs)`).catch(e => e.message.includes("building") ? "BUILDING" : "ERR " + e.message.slice(0,60));
  console.log(k.padEnd(18), r);
}
