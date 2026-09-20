import pg from 'pg';
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
const sql = await new Promise((r) => { let s=''; process.stdin.on('data',(d)=>s+=d); process.stdin.on('end',()=>r(s)); });
try {
  const res = await c.query(sql);
  const last = Array.isArray(res) ? res[res.length-1] : res;
  if (last?.rows?.length) console.log(last.rows.map((r)=>Object.values(r).join(' | ')).join('\n'));
} catch (e) { console.error('SQLFAIL: '+e.message); process.exitCode = 2; }
await c.end();
