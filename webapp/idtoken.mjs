import fs from "node:fs"; import path from "node:path";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
const env = Object.fromEntries(fs.readFileSync(path.join(process.argv[2], ".env.local"), "utf8")
  .split("\n").filter(l => l.trim() && !l.trim().startsWith("#"))
  .map(l => { const i = l.indexOf("="); return [l.slice(0,i).trim(), l.slice(i+1).trim().replace(/^["']|["']$/g,"")]; }));
const svc = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
if (typeof svc.private_key === "string") svc.private_key = svc.private_key.replace(/\\n/g, "\n");
initializeApp({ credential: cert(svc) });
const custom = await getAuth().createCustomToken(process.argv[3]);
const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${env.NEXT_PUBLIC_FIREBASE_API_KEY}`,
  { method:"POST", headers:{"content-type":"application/json"}, body: JSON.stringify({ token: custom, returnSecureToken: true }) });
const b = await r.json();
if (!b.idToken) { console.error("EXCHANGE FAILED", JSON.stringify(b).slice(0,300)); process.exit(1); }
console.log(b.idToken);
