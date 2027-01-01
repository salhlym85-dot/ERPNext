// A batch is a single idempotent review decision, not a new expense or payment.
// Every underlying claim decision uses the existing approved accounting engine.
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const iso=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const canonical=v=>JSON.stringify(Array.isArray(v)?v.map(x=>JSON.parse(canonical(x))):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,JSON.parse(canonical(v[k]))])):v);
const validTime=t=>typeof t==='string'&&Number.isFinite(Date.parse(t))&&new Date(t).toISOString()===t;
function validate(v){ok(exact(v,['requestId','date','kind','payableAccount','reason','claims'])&&key(v.requestId)&&iso(v.date)&&['Approve','Reject'].includes(v.kind)&&(v.kind==='Approve'?key(v.payableAccount):v.payableAccount===null)&&typeof v.reason==='string'&&v.reason.trim()===v.reason&&v.reason.length>0&&v.reason.length<=256&&!/[\u0000-\u001f\u007f]/.test(v.reason)&&Array.isArray(v.claims)&&v.claims.length>0&&v.claims.length<=50&&v.claims.every(key)&&new Set(v.claims).size===v.claims.length,'Invalid claim batch decision');}
function next(db,a){const n=Number(db.rows('SELECT MAX(id) id FROM h_claim_batch WHERE tenant=?',a.tenant)[0].id?.slice(4)??0)+1;ok(Number.isSafeInteger(n)&&n<=99999999,'Claim batch sequence exhausted');return 'BCL-'+String(n).padStart(8,'0');}
const command=(id,v,claim,i)=>({requestId:id+'-'+String(i+1).padStart(3,'0'),claim,date:v.date,kind:v.kind,...(v.kind==='Approve'?{payableAccount:v.payableAccount}:{}),reason:v.reason});
const result=r=>({claim:r.claim,request:r.request,kind:r.kind,journal:r.journal??null});
export function initializeClaimBatches(db){db.transaction(()=>{
 db.run("CREATE TABLE IF NOT EXISTS h_claim_batch(tenant TEXT NOT NULL,id TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL CHECK(json_valid(input)),result TEXT NOT NULL CHECK(json_valid(result)),actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request)) STRICT");
 for(const op of ['UPDATE','DELETE'])db.run("CREATE TRIGGER IF NOT EXISTS h_claim_batch_immutable_"+op.toLowerCase()+" BEFORE "+op+" ON h_claim_batch BEGIN SELECT RAISE(ABORT,'Immutable claim batch history'); END");
 db.run("CREATE TRIGGER IF NOT EXISTS h_claim_batch_evidence BEFORE INSERT ON h_claim_batch WHEN json_array_length(NEW.result)<>json_array_length(NEW.input,'$.claims') OR json_array_length(NEW.result) NOT BETWEEN 1 AND 50 OR json_array_length(NEW.result)<>(SELECT COUNT(DISTINCT json_extract(r.value,'$.claim')) FROM json_each(NEW.result) r) OR EXISTS(SELECT 1 FROM json_each(NEW.result) r WHERE json_extract(r.value,'$.claim')<>json_extract(NEW.input,'$.claims['||r.key||']') OR NOT EXISTS(SELECT 1 FROM h_claim_decision d WHERE d.tenant=NEW.tenant AND d.claim=json_extract(r.value,'$.claim') AND d.request=json_extract(r.value,'$.request') AND d.kind=json_extract(r.value,'$.kind') AND d.journal IS json_extract(r.value,'$.journal') AND d.actor=NEW.actor AND d.created<=NEW.created)) BEGIN SELECT RAISE(ABORT,'Invalid claim batch evidence'); END");
 });}
export function saveClaimBatch(db,a,v,decide){validate(v);ok(a.capabilities?.includes('claim:post')&&typeof decide==='function','Permission denied');return db.transaction(()=>{
 const prior=db.rows('SELECT * FROM h_claim_batch WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(prior){ok(prior.input===canonical(v),'Claim batch request conflict');return {...prior,replayed:true};}
 const id=next(db,a),rows=v.claims.map((claim,i)=>{const r=decide(command(id,v,claim,i));ok(r&&!r.replayed&&r.claim===claim&&r.kind===v.kind,'Invalid batch claim decision');return result(r);});
 const row={tenant:a.tenant,id,request:v.requestId,input:canonical(v),result:canonical(rows),actor:a.login,created:new Date().toISOString()};db.run('INSERT INTO h_claim_batch VALUES(?,?,?,?,?,?,?)',...Object.values(row));return {...row,replayed:false};
 });}
export function restoreClaimBatch(db,a,row){const v=JSON.parse(row.input);validate(v);ok(row.tenant===a.tenant&&row.id===next(db,a)&&row.request===v.requestId&&row.input===canonical(v)&&validTime(row.created),'Invalid claim batch archive row');
 const decisions=v.claims.map((claim,i)=>{const expected=command(row.id,v,claim,i),r=db.rows('SELECT * FROM h_claim_decision WHERE tenant=? AND claim=?',a.tenant,claim)[0];ok(r&&r.actor===row.actor&&r.created<=row.created&&r.input===canonical(expected),'Invalid claim batch archive decision');return result(r);});
 ok(row.result===canonical(decisions),'Invalid claim batch archive parity');db.run('INSERT INTO h_claim_batch VALUES(?,?,?,?,?,?,?)',row.tenant,row.id,row.request,row.input,row.result,row.actor,row.created);}
