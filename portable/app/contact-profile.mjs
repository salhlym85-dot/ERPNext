// Optional master data only. The legacy fiscal/financial snapshot remains
// unchanged. No claim of official VAT or national-address verification.
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const clean=(v,max)=>{ok(typeof v==='string'&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v),'Invalid contact profile field');return v.trim();};
const maxima=Object.freeze({nameAr:120,nameEn:120,contactPerson:100,phone:32,email:254,commercialId:64,street:120,building:32,district:100,postal:20,additional:32,region:100,country:2,notes:500});
export const EMPTY_CONTACT=Object.freeze(Object.fromEntries([...Object.keys(maxima).map(k=>[k,'']),['termsDays',null]]));
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const canonical=v=>JSON.stringify(Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])));
export function contactFields(v){
 ok(exact(v,[...Object.keys(maxima),'termsDays']),'Invalid contact profile');const r={};
 for(const [k,max] of Object.entries(maxima))r[k]=clean(v[k],max);
 ok(!r.email||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email),'Invalid contact email');
 ok(!r.phone||/^[+0-9 ()-]{6,32}$/.test(r.phone)&&/\d{6}/.test(r.phone.replace(/\D/g,'')),'Invalid contact phone');
 ok(!r.country||/^[A-Z]{2}$/.test(r.country),'Invalid contact country code');
 ok(v.termsDays===null||Number.isSafeInteger(v.termsDays)&&v.termsDays>=0&&v.termsDays<=3650,'Invalid payment terms');r.termsDays=v.termsDays;return r;
}
export function initializeContactProfiles(db){db.transaction(()=>{
 db.run("CREATE TABLE IF NOT EXISTS w_party_profile(tenant TEXT NOT NULL,code TEXT NOT NULL,kind TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),base TEXT NOT NULL,fields TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,code,kind,revision),FOREIGN KEY(tenant,code,kind) REFERENCES w_party(tenant,code,kind)) STRICT");
 for(const e of ['UPDATE','DELETE'])db.run("CREATE TRIGGER IF NOT EXISTS w_party_profile_"+e.toLowerCase()+" BEFORE "+e+" ON w_party_profile BEGIN SELECT RAISE(ABORT,'Immutable contact profile history'); END");
 db.run("CREATE TRIGGER IF NOT EXISTS w_party_profile_seq BEFORE INSERT ON w_party_profile WHEN NEW.revision<>COALESCE((SELECT MAX(revision) FROM w_party_profile WHERE tenant=NEW.tenant AND code=NEW.code AND kind=NEW.kind),0)+1 BEGIN SELECT RAISE(ABORT,'Contact profile revision conflict'); END");
});}
export const contactProfile=(db,a,code,kind)=>db.rows('SELECT * FROM w_party_profile WHERE tenant=? AND code=? AND kind=? ORDER BY revision DESC LIMIT 1',a.tenant,code,kind)[0]??null;
export function reviseContactProfile(db,a,base,profile,created){
 ok(exact(profile,['expectedRevision','fields'])&&Number.isSafeInteger(profile.expectedRevision)&&profile.expectedRevision>=0,'Invalid contact profile revision');const fields=contactFields(profile.fields),prior=contactProfile(db,a,base.code,base.kind);
 ok((prior?.revision??0)===profile.expectedRevision,'Contact changed; reload before editing');const atom={name:base.name,vat:base.vat,city:base.city};
 const revision=profile.expectedRevision+1;db.run('INSERT INTO w_party_profile VALUES(?,?,?,?,?,?,?,?)',a.tenant,base.code,base.kind,revision,canonical(atom),canonical(fields),a.login,created);return {revision,changed:true};
}
export function restoreContactProfiles(db,a,rows,parties,auditRows,src){
 const groups=new Map(),events=auditRows.filter(e=>e.action==='party.profile');ok(events.length===rows.length,'Invalid contact profile audit history');
 for(const r of [...rows].sort((a,b)=>a.kind.localeCompare(b.kind)||a.code.localeCompare(b.code)||a.revision-b.revision)){
  const k=r.kind+':'+r.code,p=parties.find(x=>x.code===r.code&&x.kind===r.kind),prev=groups.get(k),b=JSON.parse(r.base),fields=contactFields(JSON.parse(r.fields)),entity=k+':'+r.revision,e=events.find(x=>x.entity===entity);
  ok(r.tenant===src&&p&&key(r.code)&&['Customer','Supplier'].includes(r.kind)&&r.revision===(prev?.revision??0)+1&&exact(b,['name','vat','city'])&&typeof b.name==='string'&&b.name.trim()&&b.name.length<=120&&typeof b.vat==='string'&&(!b.vat||/^3\d{13}3$/.test(b.vat))&&typeof b.city==='string'&&b.city.length<=120&&r.base===canonical(b)&&r.fields===canonical(fields)&&e&&e.actor===r.actor&&(!prev||prev.seq<e.seq)&&Number.isFinite(Date.parse(r.created))&&r.created<=e.created,'Invalid contact profile history');
  const before=auditRows[e.seq-2];ok(before?.action==='party.save'&&before.entity===k&&before.actor===e.actor,'Invalid contact profile update audit');
  db.run('INSERT INTO w_party_profile VALUES(?,?,?,?,?,?,?,?)',a.tenant,r.code,r.kind,r.revision,r.base,r.fields,r.actor,r.created);groups.set(k,{...r,seq:e.seq});
 }
 for(const [k,r] of groups){const p=parties.find(x=>x.code===r.code&&x.kind===r.kind),b=JSON.parse(r.base);ok(b.name===p.name&&b.vat===p.vat&&b.city===p.city&&!auditRows.some(e=>e.seq>r.seq&&e.action==='party.save'&&e.entity===k),'Invalid latest contact profile');}
}
