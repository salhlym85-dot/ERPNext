import {uiMessage,uiLabel,uiTextNode,setUiText,setUiAttribute,setUiProperty,uiOption,translate,setUiLanguage,switchLanguageNodes,markLanguageText} from './workspace-language.mjs';
// Compact commercial register: a selected row is previewed in the side
// without changing the current filters; activating the row opens its record.
export function commercialListWorkspace({E,add,btn,money,operation,open,describe}){
 const wrap=E('div',null,'commercial-register-grid'),list=E('div',null,'commercial-register-table'),side=E('aside',null,'commercial-quick-preview card');setUiAttribute(side,'aria-label',uiMessage("معاينة سريعة"));
 const reopen=btn(uiMessage("إظهار المعاينة"),()=>{hidden=false;sync();});reopen.classList.add('commercial-preview-reopen');let row=null,rows=[],hidden=false,printShown=false;
 const sync=()=>{side.hidden=hidden||!row;reopen.hidden=!hidden||!row;wrap.classList.toggle('preview-closed',hidden||!row);if(!hidden&&row)paint();};
 const paint=()=>{
  if(!row)return;const d=describe(row);side.replaceChildren();
  const close=btn(uiMessage("إغلاق المعاينة"),()=>{hidden=true;printShown=false;sync();});close.classList.add('quiet-button');
  side.append(add(E('div',null,'commercial-quick-head'),E('strong',uiMessage("معاينة سريعة")),close),E('h3',d.id),E('p',uiLabel(d.type),'commercial-quick-type'));
  const fields=E('div',null,'commercial-quick-fields');for(const [k,v] of d.fields)fields.append(add(E('div'),E('small',uiLabel(k)),E('strong',k==='الحالة'?uiLabel(v??'—'):(v??'—'))));side.append(fields);
  if(d.links?.some(([,v])=>!!v)){const group=E('div',null,'commercial-quick-links');group.append(E('strong',uiMessage("المرتبطات")));for(const [name,value] of d.links)if(value)group.append(add(E('div'),E('small',uiLabel(name)),E('bdi',value)));side.append(group);}
  const actions=E('div',null,'commercial-quick-actions');actions.append(btn(uiMessage("فتح السجل"),()=>open(row.id),true));
  if(operation('print')){actions.append(btn((printShown?uiMessage("إخفاء المستند"):uiMessage("معاينة المستند")),()=>{printShown=!printShown;paint();}));actions.append(btn(uiMessage("طباعة"),()=>window.open('/api/print/'+encodeURIComponent(row.id),'_blank','noopener')));}
  side.append(actions);
  if(printShown&&operation('print')){const frame=E('iframe',null,'commercial-list-frame');setUiProperty(frame,"title",uiMessage("معاينة {0}",row.id));frame.setAttribute('sandbox','');frame.src='/api/commercial-preview/'+encodeURIComponent(row.id);side.append(frame);}
 };
 const choose=(id,show=false)=>{const selected=rows.find(x=>x.id===id);if(!selected)return;row=selected;hidden=false;printShown=show;sync();if(show&&innerWidth<=760)side.scrollIntoView({block:'start',behavior:'smooth'});for(const r of list.querySelectorAll('tbody tr'))r.classList.toggle('quick-selected',r.dataset.recordId===id);};
 const render=(table,items)=>{rows=items;const previous=row?.id;row=rows.find(x=>x.id===previous)??rows[0]??null;printShown=!!(row&&row.id===previous&&printShown);list.replaceChildren(table);const trs=table.querySelectorAll('tbody tr');for(let i=0;i<items.length;i++){const tr=trs[i],item=items[i];if(!tr)continue;tr.dataset.recordId=item.id;tr.classList.toggle('quick-selected',item.id===row?.id);tr.tabIndex=0;setUiAttribute(tr,'aria-label',uiMessage("فتح {0}",item.id));if(!tr.classList.contains('openable-row'))tr.onclick=e=>{if(!e.target.closest('button,a,input,select,textarea,label,[role=button]'))open(item.id);};tr.onkeydown=e=>{if(e.target===tr&&(e.key==='Enter'||e.key===' ')){e.preventDefault();open(item.id);}};}sync();};
 wrap.append(list,side);return {wrap,list,reopen,render,choose};
}
