// READ-ONLY: runs the exact query listRequests/paginateAskedServices will use.
const fs=require('fs'),path=require('path'),admin=require('firebase-admin');
const raw=fs.readFileSync(path.resolve(__dirname,'..','webapp','.env.local'),'utf8')
  .split('\n').find(l=>l.trim().startsWith('FIREBASE_SERVICE_ACCOUNT'));
admin.initializeApp({credential:admin.credential.cert(JSON.parse(raw.slice(raw.indexOf('=')+1).trim().replace(/^["']|["']$/g,'')))});
const db=admin.firestore();
(async()=>{
  try{
    const s=await db.collectionGroup('askedServices')
      .where('isOpen','==',true).orderBy('date','desc').limit(15).get();
    console.log('INDEXED QUERY OK — rows:', s.size);
    // With a date range too, which is what the "posted within" filter adds.
    const s2=await db.collectionGroup('askedServices')
      .where('isOpen','==',true).where('date','>=','2020-01-01')
      .orderBy('date','desc').limit(15).get();
    console.log('WITH date range OK — rows:', s2.size);
  }catch(e){ console.log('FAILED:', e.code, e.message.slice(0,300)); }
  process.exit(0);
})();
