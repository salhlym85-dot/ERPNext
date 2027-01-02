// A commercial register contains only record data, filters and list-level
// tools. Record actions and the document preview belong to the opened
// workbench. Existing document IDs, pagination, permissions and routing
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
