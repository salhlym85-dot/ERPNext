// Independent platform identity. No tenant account or subscriber cookie can
// authorize it. A high-entropy secret must be set in Cloudflare, never source.
const key=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const rand=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
async function hash(value){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,'0')).join('');}
function equal(a,b){let d=0;for(let i=0;i<64;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
function init(db){db.run('CREATE TABLE IF NOT EXISTS developer_session(hash TEXT PRIMARY KEY,secret_hash TEXT NOT NULL,expires INTEGER NOT NULL) STRICT');db.run('CREATE TABLE IF NOT EXISTS developer_attempt(hour INTEGER PRIMARY KEY,n INTEGER NOT NULL) STRICT');}
const TTL=2*3600000;
export async function developerLogin(db,secret,input,now=Date.now()){
 if(!key(secret))return null;init(db);const supplied=input?.key,secretHash=await hash(secret);const authorized=Object.keys(input??{}).length===1&&key(supplied)&&equal(secretHash,await hash(supplied));
 if(!authorized){const window=Math.floor(now/3600000);db.transaction(()=>{const n=db.rows('SELECT n FROM developer_attempt WHERE hour=?',window)[0]?.n??0;if(n<10)db.run('INSERT INTO developer_attempt VALUES(?,1) ON CONFLICT(hour) DO UPDATE SET n=n+1',window);db.run('DELETE FROM developer_attempt WHERE hour<?',window-1);});return null;}
 // A correct 256-bit secret must not be locked out by anonymous invalid attempts.
 const token=rand(),digest=await hash(token);db.transaction(()=>{db.run('DELETE FROM developer_session WHERE expires<=? OR secret_hash<>?',now,secretHash);const active=db.rows('SELECT hash FROM developer_session ORDER BY expires');if(active.length>=10)db.run('DELETE FROM developer_session WHERE hash=?',active[0].hash);db.run('INSERT INTO developer_session VALUES(?,?,?)',digest,secretHash,now+TTL);});return token;
}
export async function developerSession(db,secret,token,now=Date.now()){
 if(!key(secret)||!key(token))return false;init(db);const r=db.rows('SELECT secret_hash FROM developer_session WHERE hash=? AND expires>?',await hash(token),now)[0];return !!r&&equal(r.secret_hash,await hash(secret));
}
export async function developerLogout(db,token){if(key(token)){init(db);db.run('DELETE FROM developer_session WHERE hash=?',await hash(token));}}
