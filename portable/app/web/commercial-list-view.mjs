import {uiMessage,setUiText,setUiAttribute,setUiProperty} from './workspace-language.mjs';
// A commercial register contains only record data, filters and list-level
// tools. Record actions and the document preview belong to the opened
// document. Existing document IDs, pagination, permissions and routing
// are preserved; the row and its ID activate the same record.
export function commercialListWorkspace({E,open}){
 const wrap=E('div',null,'commercial-register-grid'),list=E('div',null,'commercial-register-table');wrap.append(list);
 const render=(table,items)=>{
  list.replaceChildren(table);table.classList.add('mobile-readable','commercial-compact-records');
  const trs=table.querySelectorAll('tbody tr');for(let i=0;i<items.length;i++){
   const tr=trs[i],item=items[i];if(!tr)continue;tr.dataset.recordId=item.id;tr.classList.add('openable-row');
   tr.addEventListener('click',e=>{if(e.target.closest('button,a,input,select,textarea,label,summary,[role=button],[contenteditable]')||window.getSelection()?.toString())return;void open(item.id);});
  }
 };
 return {wrap,render};
}
// One line above the rows: title, search with the filters in force, paging.
// Filters are chosen in a panel that stays closed until it is needed.
export function registerToolbar({E,btn,title,create=null,search,filters,chips,onSearch,onClear,onPage,tools=[]}){
 const bar=E('div',null,'register-bar'),lead=E('div',null,'register-lead'),box=E('div',null,'register-search'),active=E('div',null,'register-chips'),input=E('input',null,'register-input'),toggle=btn(uiMessage('فلاتر'),()=>show(panel.hidden)),panel=E('div',null,'register-filters'),pager=E('div',null,'register-pager'),range=E('span',null,'register-range'),status=E('p','','field-note register-status');
 if(create)lead.append(create);lead.append(E('h1',title));
 input.type='search';input.value=search.value;setUiProperty(input,'placeholder',search.placeholder);setUiAttribute(input,'aria-label',search.placeholder);input.oninput=()=>onSearch(input.value);
 toggle.classList.add('register-filter-toggle');toggle.setAttribute('aria-expanded','false');panel.hidden=true;
 const show=open=>{panel.hidden=!open;toggle.setAttribute('aria-expanded',String(open));};
 const clear=btn(uiMessage('مسح التصفية'),()=>{input.value='';onClear();}),done=btn(uiMessage('إغلاق'),()=>show(false));panel.append(...filters,clear,done);
 box.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){show(false);toggle.focus();}});document.addEventListener('pointerdown',function away(e){if(!bar.isConnected){document.removeEventListener('pointerdown',away);return;}if(!panel.hidden&&!box.contains(e.target))show(false);});
 box.append(active,input,toggle,panel);
 const prev=btn('‹',()=>onPage(-1)),next=btn('›',()=>onPage(1));setUiAttribute(prev,'aria-label',uiMessage('السابق'));setUiAttribute(next,'aria-label',uiMessage('التالي'));pager.append(...tools,range,prev,next);
 bar.append(lead,box,pager);
 function update({page,pages,total,shown}){const first=page<pages?(page-1)*shown+1:total-shown+1;range.textContent=total?first+'-'+(first+shown-1)+' / '+total:'0';prev.disabled=page<=1;next.disabled=page>=pages;
  active.replaceChildren(...chips().map(([label,remove])=>{const chip=E('span',label,'register-chip'),x=E('button','×');x.type='button';setUiAttribute(x,'aria-label',uiMessage('إزالة هذا الفلتر'));x.onclick=remove;chip.append(x);return chip;}));}
 return {bar,status,input,update,say:text=>setUiText(status,text)};
}
