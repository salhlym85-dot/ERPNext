// The register opens at full width; the side preview appears when asked for and
// keeps the reader's last choice while the workspace stays open.
let previewOpen=false;
// Compact commercial register: a selected row is previewed in the side
// without changing the current filters; activating the row opens its record.
export function commercialListWorkspace({E,add,btn,money,operation,open,describe}){
 const wrap=E('div',null,'commercial-register-grid'),list=E('div',null,'commercial-register-table'),side=E('aside',null,'commercial-quick-preview card');side.setAttribute('aria-label','معاينة سريعة');
 const reopen=btn('إظهار المعاينة',()=>{hidden=false;previewOpen=true;sync();});reopen.classList.add('commercial-preview-reopen');let row=null,rows=[],hidden=!previewOpen,printShown=false;
 const sync=()=>{side.hidden=hidden||!row;reopen.hidden=!hidden||!row;wrap.classList.toggle('preview-closed',hidden||!row);if(!hidden&&row)paint();};
 const paint=()=>{
  if(!row)return;const d=describe(row);side.replaceChildren();
  const close=btn('إغلاق المعاينة',()=>{hidden=true;previewOpen=false;printShown=false;sync();});close.classList.add('quiet-button');
  side.append(add(E('div',null,'commercial-quick-head'),E('strong','معاينة سريعة'),close),E('h3',d.id),E('p',d.type,'commercial-quick-type'));
  const fields=E('div',null,'commercial-quick-fields');for(const [k,v] of d.fields)fields.append(add(E('div'),E('small',k),E('strong',v??'—')));side.append(fields);
  if(d.links?.some(([,v])=>!!v)){const group=E('div',null,'commercial-quick-links');group.append(E('strong','المرتبطات'));for(const [name,value] of d.links)if(value)group.append(add(E('div'),E('small',name),E('bdi',value)));side.append(group);}
  const actions=E('div',null,'commercial-quick-actions');actions.append(btn('فتح السجل',()=>open(row.id),true));
  if(operation('print')){actions.append(btn(printShown?'إخفاء المستند':'معاينة المستند',()=>{printShown=!printShown;paint();}));actions.append(btn('طباعة',()=>window.open('/api/print/'+encodeURIComponent(row.id),'_blank','noopener')));}
  side.append(actions);
  if(printShown&&operation('print')){const frame=E('iframe',null,'commercial-list-frame');frame.title='معاينة '+row.id;frame.setAttribute('sandbox','');frame.src='/api/commercial-preview/'+encodeURIComponent(row.id);side.append(frame);}
 };
 const choose=(id,show=false)=>{const selected=rows.find(x=>x.id===id);if(!selected)return;row=selected;hidden=false;previewOpen=true;printShown=show;sync();if(show&&innerWidth<=760)side.scrollIntoView({block:'start',behavior:'smooth'});for(const r of list.querySelectorAll('tbody tr'))r.classList.toggle('quick-selected',r.dataset.recordId===id);};
 const render=(table,items)=>{rows=items;const previous=row?.id;row=rows.find(x=>x.id===previous)??rows[0]??null;printShown=!!(row&&row.id===previous&&printShown);list.replaceChildren(table);const trs=table.querySelectorAll('tbody tr');for(let i=0;i<items.length;i++){const tr=trs[i],item=items[i];if(!tr)continue;tr.dataset.recordId=item.id;tr.classList.toggle('quick-selected',item.id===row?.id);tr.tabIndex=0;tr.setAttribute('aria-label','فتح '+item.id);if(!tr.classList.contains('openable-row'))tr.onclick=e=>{if(!e.target.closest('button,a,input,select,textarea,label,[role=button]'))open(item.id);};tr.onkeydown=e=>{if(e.target===tr&&(e.key==='Enter'||e.key===' ')){e.preventDefault();open(item.id);}};}sync();};
 wrap.append(list,side);return {wrap,list,reopen,render,choose};
}
