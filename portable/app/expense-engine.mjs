import {initializeExpenseLifecycle,prepaidSchedule,beginExpenseControl,reserveExpenseIntent,canReverseExpense,validateExpenseReversalDate} from './expense-lifecycle.mjs';
// Direct paid operating expenses using the established journal engine.
// Gross expense only; recoverable VAT/vendor bill belongs to purchase
// invoice workflow. No unsupported tax deduction or fiscal document.
const ok=(v,m)=>{if(!v)throw Error(m);};
const validId=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(s);
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const txt=(v,max)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export const EXPENSE_GROUPS=Object.freeze({Employees:'مصروفات الموظفين',Government:'المصروفات الحكومية',Operating:'المصروفات التشغيلية',Administrative:'المصروفات الإدارية والعمومية'});
const amt=n=>Number.isSafeInteger(n)&&n>0&&n<=1e12;
export function planDirectExpense(v,getAccount){
 ok(exact(v,['requestId','date','payee','reference','memo','account','lines','taxTreatment',...(v?.corrects!==undefined?['corrects']:[]),...(v?.employee!==undefined?['employee']:[]),...(v?.category!==undefined?['category']:[]),...(v?.mode!==undefined?['mode']:[]),...(v?.mode==='Prepaid'?['prepaidAccount','months','startMonth']:[])])&&(v.mode===undefined||['Accrued','Prepaid'].includes(v.mode))&&(v.category===undefined||Object.hasOwn(EXPENSE_GROUPS,v.category))&&(v.employee===undefined||validId(v.employee))&&(v.corrects===undefined||validId(v.corrects))&&validId(v.requestId)&&date(v.date)&&txt(v.payee,120)&&txt(v.reference,120)&&txt(v.memo,120)&&validId(v.account)&&v.taxTreatment==='gross-no-input-vat'&&Array.isArray(v.lines)&&v.lines.length>0&&v.lines.length<=50,'Invalid direct expense');
 ok(('Expense: '+v.payee+' | '+v.reference+' | '+v.memo+(v.employee?' | Employee: '+v.employee:'')+(v.category?' | Category: '+v.category:'')+(v.mode?' | Mode: '+v.mode+(v.mode==='Prepaid'?' '+v.prepaidAccount+' '+v.startMonth+' '+v.months:''):'')).length<=256,'Expense description too long');
 const payment=getAccount(v.account);ok(payment?.active===1&&(v.mode==='Accrued'?payment.root==='Liability'&&payment.control==='ordinary':payment.root==='Asset'&&['cash','bank'].includes(payment.control)),'Invalid expense payment account');if(v.mode==='Prepaid'){const pre=getAccount(v.prepaidAccount);ok(validId(v.prepaidAccount)&&pre?.active===1&&pre.root==='Asset'&&pre.control==='ordinary','Invalid prepaid expense account');}
 let total=0;const seen=new Set(),lines=v.lines.map(l=>{
  ok(exact(l,['account','amountMinor'])&&validId(l.account)&&amt(l.amountMinor)&&!seen.has(l.account),'Invalid expense line');seen.add(l.account);
  const e=getAccount(l.account);ok(e?.active===1&&e.root==='Expense'&&e.control==='ordinary'&&l.account!=='5101','Invalid operating expense account');
  total+=l.amountMinor;ok(amt(total),'Expense amount limit');return {account:l.account,debit:l.amountMinor,credit:0};
 }).sort((a,b)=>a.account<b.account?-1:a.account>b.account?1:0);
 const schedule=v.mode==='Prepaid'?prepaidSchedule(v):null;if(schedule){lines.splice(0,lines.length,{account:v.prepaidAccount,debit:total,credit:0});}lines.push({account:v.account,debit:0,credit:total});
 // Normalized receipt identity prevents trivial repeated receipt entry.
 // An external bill and its separate payment belong to the purchase path.
 const receiptKey=JSON.stringify([v.payee.normalize('NFKC').toLowerCase().replace(/\s+/g,' '),v.reference.normalize('NFKC').toLowerCase().replace(/\s+/g,' ')]);
 return {total,receiptKey:v.corrects?JSON.stringify([...JSON.parse(receiptKey),v.corrects]):receiptKey,lines,...(schedule?{schedule}:{})};
}

import {employeeAt} from './hr-engine.mjs';
import {postGeneralJournal,readJournal} from './accounting-engine.mjs';
const schema=[
 "CREATE TABLE IF NOT EXISTS e_expense(tenant TEXT NOT NULL,id TEXT NOT NULL,request TEXT NOT NULL,receipt_key TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,company_name TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,receipt_key),FOREIGN KEY(tenant,id) REFERENCES g_journal(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS e_reversal(tenant TEXT NOT NULL,id TEXT NOT NULL,original TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,original),FOREIGN KEY(tenant,id) REFERENCES g_journal(tenant,id),FOREIGN KEY(tenant,original) REFERENCES e_expense(tenant,id)) STRICT",
 "CREATE TRIGGER IF NOT EXISTS e_expense_insert BEFORE INSERT ON e_expense WHEN NOT EXISTS(SELECT 1 FROM g_journal j WHERE j.tenant=NEW.tenant AND j.id=NEW.id AND j.sealed=1 AND j.kind='Manual Journal' AND j.request=NEW.request) BEGIN SELECT RAISE(ABORT,'Invalid expense journal'); END",
 "CREATE TRIGGER IF NOT EXISTS e_reversal_insert BEFORE INSERT ON e_reversal WHEN NOT EXISTS(SELECT 1 FROM g_journal j WHERE j.tenant=NEW.tenant AND j.id=NEW.id AND j.sealed=1 AND j.kind='Reversal' AND j.original=NEW.original AND j.request=NEW.request) BEGIN SELECT RAISE(ABORT,'Invalid expense reversal journal'); END",
 ...['e_expense','e_reversal'].flatMap(t=>["CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable expense'); END","CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable expense'); END"])
];
const canonical=v=>JSON.stringify(Array.isArray(v)?v.map(x=>JSON.parse(canonical(x))):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,JSON.parse(canonical(v[k]))])):v);
const correctionGuard="CREATE TRIGGER IF NOT EXISTS e_expense_corrects_guard BEFORE INSERT ON e_expense WHEN json_type(NEW.input,'$.corrects') IS NOT NULL AND NOT EXISTS(SELECT 1 FROM e_expense e JOIN e_reversal r ON r.tenant=e.tenant AND r.original=e.id WHERE e.tenant=NEW.tenant AND e.id=json_extract(NEW.input,'$.corrects') AND json_extract(NEW.receipt_key,'$[0]')=json_extract(e.receipt_key,'$[0]') AND json_extract(NEW.receipt_key,'$[1]')=json_extract(e.receipt_key,'$[1]') AND json_extract(NEW.receipt_key,'$[2]')=e.id AND json_extract(NEW.input,'$.date')>=json_extract(r.input,'$.date')) BEGIN SELECT RAISE(ABORT,'Invalid linked expense correction'); END";
export function initializeExpenses(db){db.transaction(()=>{for(const sql of schema)db.run(sql);db.run(correctionGuard);db.run("CREATE UNIQUE INDEX IF NOT EXISTS e_expense_single_successor ON e_expense(tenant,json_extract(input,'$.corrects')) WHERE json_type(input,'$.corrects')='text'");});initializeExpenseLifecycle(db);}
function auth(a){ok(a&&validId(a.tenant)&&a.capabilities?.includes('expense:post'),'Permission denied');}
const getAccount=(db,a,id)=>db.rows('SELECT * FROM g_account WHERE tenant=? AND code=?',a.tenant,id)[0];
export function expenseJournalCommand(v,p){return {requestId:v.requestId,kind:'Manual Journal',date:v.date,memo:'Expense: '+v.payee+' | '+v.reference+' | '+v.memo+(v.employee?' | Employee: '+v.employee:'')+(v.category?' | Category: '+v.category:'')+(v.mode?' | Mode: '+v.mode+(v.mode==='Prepaid'?' '+v.prepaidAccount+' '+v.startMonth+' '+v.months:''):''),lines:p.lines,original:null};}
export function expenseReversalCommand(v){return {requestId:v.requestId,kind:'Reversal',date:v.date,memo:'Expense reversal: '+v.reason,lines:[],original:v.original};}
export function postDirectExpense(db,a,v){
 auth(a);
 return db.transaction(()=>{
  const p=planDirectExpense(v,id=>getAccount(db,a,id)),input=canonical(v);
  const old=db.rows('SELECT * FROM e_expense WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];
  if(old){ok(old.input===input,'Expense request conflict');return {...old,replayed:true};}
  if(v.employee)ok(employeeAt(db,{...a,capabilities:['hr:read']},v.employee,v.date)?.status==='Active','Unknown or inactive employee cost center');
  if(v.corrects){const source=db.rows('SELECT e.receipt_key,r.input reversal FROM e_expense e JOIN e_reversal r ON r.tenant=e.tenant AND r.original=e.id WHERE e.tenant=? AND e.id=?',a.tenant,v.corrects)[0];ok(source&&JSON.parse(source.receipt_key).slice(0,2).join('\u0000')===JSON.parse(p.receiptKey).slice(0,2).join('\u0000')&&v.date>=JSON.parse(source.reversal).date&&!db.rows("SELECT 1 FROM e_expense WHERE tenant=? AND json_extract(input,'$.corrects')=?",a.tenant,v.corrects).length,'Invalid linked expense correction');}
  ok(!db.rows('SELECT 1 FROM e_expense WHERE tenant=? AND receipt_key=?',a.tenant,p.receiptKey).length,'Duplicate expense receipt');
  if(db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name='h_claim'").length)ok(!db.rows('SELECT 1 FROM h_claim WHERE tenant=? AND receipt_key=?',a.tenant,p.receiptKey).length,'Duplicate expense receipt');
  if(db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name='a_asset'").length)ok(!db.rows('SELECT 1 FROM a_asset WHERE tenant=? AND receipt_key=?',a.tenant,p.receiptKey).length,'Duplicate asset or expense receipt');
  ok(v.date>=a.openFrom&&v.date<=a.openTo,'Posting period is not open');const command=expenseJournalCommand(v,p);if(v.mode){beginExpenseControl(db,a,v);reserveExpenseIntent(db,a,command);}const j=postGeneralJournal({...db,transaction:f=>f()},a,command);ok(!j.replayed,'Expense journal request conflict');
  const company=db.rows('SELECT legal_name FROM w_company WHERE tenant=?',a.tenant)[0]?.legal_name;ok(txt(company,120),'Missing expense company snapshot');
  db.run('INSERT INTO e_expense VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,j.id,v.requestId,p.receiptKey,input,canonical(p),company,a.login,j.created);
  return {...db.rows('SELECT * FROM e_expense WHERE tenant=? AND id=?',a.tenant,j.id)[0],replayed:false};
 });
}
export function reverseDirectExpense(db,a,v){
 auth(a);ok(exact(v,['requestId','original','date','reason'])&&validId(v.requestId)&&validId(v.original)&&date(v.date)&&txt(v.reason,120),'Invalid expense reversal');
 return db.transaction(()=>{
  const input=canonical(v),old=db.rows('SELECT * FROM e_reversal WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];
  if(old){ok(old.input===input,'Expense reverse request conflict');return {...old,replayed:true};}
  const expense=db.rows('SELECT * FROM e_expense WHERE tenant=? AND id=?',a.tenant,v.original)[0];ok(expense,'Unknown direct expense');
  ok(!db.rows('SELECT 1 FROM e_reversal WHERE tenant=? AND original=?',a.tenant,v.original).length,'Expense already reversed');ok(canReverseExpense(db,a,expense),'Reverse active expense lifecycle events first');validateExpenseReversalDate(db,a,expense,v.date);
  ok(v.date>=a.openFrom&&v.date<=a.openTo,'Posting period is not open');const command=expenseReversalCommand(v);if(JSON.parse(expense.input).mode)reserveExpenseIntent(db,a,command);const j=postGeneralJournal({...db,transaction:f=>f()},a,command);ok(!j.replayed,'Expense reversal journal conflict');
  db.run('INSERT INTO e_reversal VALUES(?,?,?,?,?,?,?)',a.tenant,j.id,v.original,v.requestId,input,a.login,j.created);
  return {...db.rows('SELECT * FROM e_reversal WHERE tenant=? AND id=?',a.tenant,j.id)[0],replayed:false};
 });
}
export function expenseState(db,a){
 auth(a);
 return db.rows('SELECT * FROM e_expense WHERE tenant=? ORDER BY id DESC',a.tenant).map(r=>({...r,details:JSON.parse(r.input),calculation:JSON.parse(r.result),journal:readJournal(db,a,r.id),reversal:db.rows('SELECT * FROM e_reversal WHERE tenant=? AND original=?',a.tenant,r.id)[0]??null}));
}
// Restore verifies metadata from the already reconstructed immutable journal.
export function verifyExpenseArchive(db,a,row,event,original=null){
 auth(a);const v=JSON.parse(row.input);ok(canonical(v)===row.input&&event.actor===row.actor&&event.entity===row.id,'Invalid archived expense metadata');
 const j=readJournal(db,a,row.id);ok(j&&j.created===row.created&&j.actor===row.actor&&j.request===row.request,'Invalid archived expense journal');
 if(original){
  ok(canReverseExpense(db,a,original),'Invalid archived expense reversal with active events');validateExpenseReversalDate(db,a,original,v.date);if(JSON.parse(original.input).mode)reserveExpenseIntent(db,a,expenseReversalCommand(v));
  ok(exact(v,['requestId','original','date','reason'])&&validId(v.requestId)&&validId(v.original)&&date(v.date)&&txt(v.reason,120)&&v.original===original.id&&row.original===original.id&&canonical(expenseReversalCommand(v))===j.payload,'Invalid expense reversal parity');
 }else{
  const p=planDirectExpense(v,id=>getAccount(db,a,id));if(v.mode){beginExpenseControl(db,a,v,{restoring:true});reserveExpenseIntent(db,a,expenseJournalCommand(v,p));}ok(txt(row.company_name,120)&&p.receiptKey===row.receipt_key&&canonical(p)===row.result&&canonical(expenseJournalCommand(v,p))===j.payload,'Invalid expense parity');
 }
}
