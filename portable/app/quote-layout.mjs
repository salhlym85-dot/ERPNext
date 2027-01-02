// Presentation-only layout for nonfinancial commercial commitments.
// A line row refers to a financial line exactly once, in its original order;
// section/note rows contain only user-authored display text. Equipment
// selections are immutable references to real rental units, never bookings.
const ok=(v,m)=>{if(!v)throw Error(m);};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const string=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&v===v.trim()&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
export function rentalEquipmentSnapshot(row){
 if(!row)return null;const v=JSON.parse(row.input);
 return {id:row.id,number:row.number,name:v.name,serviceItem:v.serviceItem};
}
export function validateQuoteLayout(v,lookup,{permitted=true}={}){
 if(!Object.hasOwn(v,'layout'))return;
 ok(['Quotation','Sales Order'].includes(v.kind)&&Array.isArray(v.layout)&&v.layout.length>0&&v.layout.length<=200,'Invalid quote layout');
 let index=0,chars=0;
 for(const row of v.layout){
  if(row?.kind==='line'){
   const equipment=Object.hasOwn(row,'equipment');
   ok(exact(row,equipment?['kind','index','equipment']:['kind','index'])&&row.index===index&&index<v.lines.length,'Invalid quote layout line sequence');
   if(equipment){const e=row.equipment;ok(permitted&&exact(e,['id','number','name','serviceItem'])&&string(e.id,96)&&string(e.number,96)&&string(e.name,256)&&string(e.serviceItem,96),'Invalid quotation equipment');const actual=lookup(e.id);ok(actual&&Object.keys(actual).every(k=>actual[k]===e[k])&&v.lines[index].item===actual.serviceItem&&!v.lines[index].warehouse,'Quotation equipment source mismatch');}
   index++;
  }else{
   ok(exact(row,['kind','text'])&&['section','note'].includes(row.kind)&&string(row.text,row.kind==='section'?200:1000),'Invalid quote section or note');chars+=row.text.length;
  }
 }
 ok(index===v.lines.length&&chars<=12000,'Invalid quote layout completeness');
}
export function quoteEquipmentLookup(db,a,query,page){
 const terms=String(query).trim().toUpperCase();const where="tenant=? AND (?='' OR instr(UPPER(number||' '||json_extract(input,'$.name')),?)>0)";
 const total=db.rows('SELECT COUNT(*) n FROM r_unit WHERE '+where,a.tenant,terms,terms)[0].n,pages=Math.max(1,Math.ceil(total/50));page=Math.min(page,pages);
 const rows=db.rows("SELECT u.*,i.name serviceName FROM r_unit u JOIN w_item i ON i.tenant=u.tenant AND i.code=json_extract(u.input,'$.serviceItem') AND i.stock=0 WHERE u.tenant=? AND (?='' OR instr(UPPER(u.number||' '||json_extract(u.input,'$.name')),?)>0) ORDER BY u.number,u.id LIMIT 50 OFFSET ?",a.tenant,terms,terms,(page-1)*50).map(r=>({...rentalEquipmentSnapshot(r),code:r.id,serviceName:r.serviceName}));
 return {rows,total,page,pages};
}
