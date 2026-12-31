import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {project} from '../../portable/stock/projection.mjs';
import {inventoryService,setup} from '../../portable/stock/d1.mjs';

const buy=(id,posted,qty,rate,tax=0)=>({kind:'purchase',id,posted,qty,rate,tax});
const sell=(...args)=>({...buy(...args),kind:'sale'});
const pay=(id,posted,ref,cash,bank)=>({id,posted,ref,cash,bank,kind:'payment'});
const refund=(...args)=>({...pay(...args),kind:'refund'});
const back=(id,posted,ref,qty,kind='saleReturn')=>({id,posted,ref,qty,kind});
const undo=(id,posted,ref)=>({id,posted,ref,kind:'reverse'});
const a=buy('A',1,7,5000),b=buy('B',3,5,6000),s=sell('S',4,8,10000,12000);
const late=buy('L',2,1,3000),r=back('R',5,'S',2);
const doc=(p,id)=>p.documents.find(x=>x.id===id);
const balanced=p=>{
  assert.equal(Object.values(p.accounts).reduce((a,b)=>a+b,0),0);
  assert.equal(p.stock.value,p.accounts.inventory??0);
  assert.equal(p.stock.qty,p.stock.layers.reduce((n,l)=>n+l.units,0));
  assert.equal(p.stock.value,p.stock.layers.reduce((n,l)=>n+l.total,0));
};
test('partial split payment and linked credit change receivable once',()=>{
 const p=project([buy('open',1,10,6000),sell('S',2,2,10000,3000),pay('P',3,'S',3000,7000),back('R',4,'S',1)]);
 assert.equal(doc(p,'S').due,1500);
 assert.deepEqual([p.accounts.cash,p.accounts.bank,p.accounts.outputTax,p.accounts.cogs,p.stock.value],[3000,7000,-1500,6000,54000]);
 balanced(p);
});
test('backdated receipt updates both outbound and return valuation, reversal restores both',()=>{
 const seq=[a,b,s,r],old=project(seq),p=project([...seq,late]);
 assert.deepEqual([doc(old,'S').cost,doc(old,'R').cost,old.stock.value],[41000,10250,34250]);
 assert.deepEqual([doc(p,'S').cost,doc(p,'R').cost,p.stock.value],[38000,9500,39500]);
 assert.deepEqual(project([...seq,late,undo('X',6,'L')]),old);
 balanced(p);
});
test('partial returns clear all rounding residuals',()=>{
 for(let n=2;n<=35;n++){
   const seq=[buy('a',1,1,1),buy('b',2,n-1,3),sell('s',3,n,33,7)];
   for(let i=0;i<n;i++)seq.push(back('r'+i,i+4,'s',1));
   const p=project(seq);balanced(p);
   assert.equal(p.stock.value,3*n-2);
   for(const account of ['cogs','receivable','outputTax','sales'])assert.equal(p.accounts[account],0);
 }
});
test('purchase return chooses matching rate or books explicit difference',()=>{
 const x=project([a,b,back('ret',5,'B',1,'purchaseReturn')]);
 assert.equal(x.stock.value,59000);
 const y=project([a,b,s,back('ret',5,'A',1,'purchaseReturn')]);
 assert.equal(y.accounts.purchaseVariance,1000);assert.equal(y.stock.value,18000);balanced(y);
});
test('closed periods and dangling links reject reversals',()=>{
 const close={id:'lock',kind:'close',posted:4};
 assert.throws(()=>project([a,b,s,close,late]),/closed/);
 assert.throws(()=>project([a,b,s,close,undo('u',6,'A')]),/closed/);
 assert.throws(()=>project([a,b,s,r,undo('u',6,'S')]),/missing/);
 assert.throws(()=>project([a,b,s,undo('u',6,'A')]),/insufficient/);
});
test('reject overpayments, duplicate credit, unapproved refunds, unsupported fields and unsafe numbers',()=>{
 for(const list of [[pay('x',5,'S',92001,0)],[r,back('x',6,'S',7)],[pay('x',5,'S',92000,0),refund('y',6,'S',1,0)],[{...r,rate:1}],[buy('z',6,2,Number.MAX_SAFE_INTEGER)]])
   assert.throws(()=>project([a,b,s,...list]));
});
test('sale credit and separate split refund after full payment',()=>{
 const seq=[a,b,s,pay('paid',5,'S',42000,50000),back('ret',6,'S',2)];
 const credit=project(seq);assert.equal(doc(credit,'S').due,-23000);
 assert.equal(credit.accounts.cash,42000);
 const cmd=refund('refund',7,'S',10000,13000);
 const p=project([...seq,cmd]);balanced(p);
 assert.deepEqual([p.accounts.receivable,p.accounts.cash,p.accounts.bank],[0,32000,37000]);
 assert.throws(()=>project([...seq,cmd,refund('twice',8,'S',1,0)]),/exceeds credit/);
 assert.throws(()=>project([...seq,cmd,undo('void',9,'ret')]),/exceeds credit/);
 assert.deepEqual(project([...seq,cmd,undo('void',9,'refund')]),credit);
});
test('supplier reimbursement clears purchase return including original tax',()=>{
 const seq=[buy('stock',1,2,10000,3000),pay('paid',2,'stock',0,23000),back('r',3,'stock',1,'purchaseReturn')];
 assert.equal(project(seq).accounts.payable,11500);
 const p=project([...seq,refund('supplier',4,'stock',0,11500)]);balanced(p);
 assert.deepEqual([p.accounts.bank,p.accounts.inputTax,p.accounts.payable,p.stock.value],[-11500,1500,0,10000]);
});
test('D1 stock and financial history',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'next-books-'));
 let mf,A,B,service;
 const all=['sale','purchase','payment','refund','saleReturn','purchaseReturn','reverse','close','books','audit','quantity'];
 const access=new Map(['alpha','beta'].map(company=>[company,{actor:'manager',company,warehouses:['w'],permissions:all,plan:all}]));
 access.set('pos',{company:'alpha',actor:'employee',warehouses:['w'],permissions:['sale','quantity'],plan:['sale','quantity']});
 const post=(e,user='alpha',key='item')=>service.post(user,'w',key,e);
 const report=(user='alpha',type='books',key='item')=>service.report(user,'w',key,type);
 async function start(){
   mf=new Miniflare({...convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',cf:false,d1Databases:['A','B']}),resourcePersistencePath:dir});
   A=await mf.getD1Database('A');B=await mf.getD1Database('B');
   await setup(A,'alpha');await setup(B,'beta');
   service=inventoryService([['alpha',A],['beta',B]],id=>access.get(id));
 }
 try{
   await start();
   await t.test('fail closed on wrong database and invalid user',async()=>{
     await assert.rejects(setup(A,'beta'),/mismatch/);
     assert.throws(()=>inventoryService([['alpha',A],['beta',A]],id=>access.get(id)),/shared/);
     await assert.rejects(report('none'),/denied/);
     await assert.rejects(service.post('alpha','other','item',a),/denied/);
     await assert.rejects(post({...a,company:'beta'}),/unexpected/);
   });
   await t.test('same document IDs in separate companies and limited POS role',async()=>{
     await post(a);await post(b);await post(buy('A',1,12,4000),'beta');
     await post(s,'pos');
     assert.deepEqual(await report('pos','quantity'),{qty:4});
     await assert.rejects(report('pos'),/denied/);
     await assert.rejects(report('pos','audit'),/denied/);
     await assert.rejects(post(undo('U',6,'S'),'pos'),/denied/);
     assert.equal((await report()).accounts.cogs,41000);
     assert.equal((await report('beta')).stock.qty,12);
   });
   await t.test('unauthorized refund blocked, competing refunds cannot pay twice',async()=>{
     const key='refund-test';
     for(const e of [a,b,s,pay('paid',5,'S',0,92000),back('ret',6,'S',2)])await post(e,'alpha',key);
     await assert.rejects(post(refund('bad',7,'S',0,23000),'pos',key),/access denied/);
     const res=await Promise.allSettled(['rf1','rf2'].map(id=>post(refund(id,7,'S',0,23000),'alpha',key)));
     assert.equal(res.filter(x=>x.status==='fulfilled').length,1);
     assert.match(res.find(x=>x.status==='rejected').reason.message,/exceeds credit/);
     const p=await report('alpha','books',key);balanced(p);
     assert.equal(p.accounts.bank,69000);assert.equal(p.accounts.receivable,0);
   });
   await t.test('plan downgrade blocks new sale without changing old books',async()=>{
     access.get('pos').plan=['quantity'];
     await assert.rejects(post(sell('x',6,1,5000),'pos'),/denied/);
     assert.equal((await report()).accounts.receivable,92000);
   });
   await t.test('audit preserves original entries, reprices both linked documents',async()=>{
     await post(r);await post(late);
     const audit=await report('alpha','audit');
     assert.deepEqual(audit.filter(l=>l.account==='cogs').map(l=>l.amount),[41000,-10250,750,-3000]);
     const books=await report();balanced(books);
     assert.equal(books.accounts.cogs,28500);
     for(const [account,amount] of Object.entries(books.accounts))
       assert.equal(audit.filter(l=>l.account===account).reduce((n,x)=>n+x.amount,0),amount);
   });
   await t.test('fault between event and ledger rolls back both',async()=>{
     await A.exec("CREATE TRIGGER stop_insert BEFORE INSERT ON nx_adjustments BEGIN SELECT RAISE(ABORT,'stop-test'); END;");
     await assert.rejects(post(undo('U',6,'L')),/stop-test/);
     await A.exec('DROP TRIGGER stop_insert');
     assert.equal((await report()).revision,5);
     await post(undo('U',6,'L'));
     assert.equal((await report()).accounts.cogs,30750);
   });
   await t.test('concurrent partial settlements cannot exceed outstanding',async()=>{
     const result=await Promise.allSettled([post(pay('P',7,'S',40000,0)),post(pay('Q',7,'S',0,40000))]);
     assert.equal(result.filter(x=>x.status==='fulfilled').length,1);
     assert.match(result.find(x=>x.status==='rejected').reason.message,/exceeds/);
     assert.equal((await report()).accounts.receivable,29000);
   });
   await t.test('100 retries produce one split payment, restart preserves full ledger',async()=>{
     const cmd=pay('last',8,'S',9000,20000);
     const acks=await Promise.all(Array.from({length:100},()=>post(cmd)));
     assert.ok(acks.every(x=>x.revision===8));
     const before=await report();balanced(before);assert.equal(before.accounts.receivable,0);
     assert.equal((await report('alpha','audit')).filter(l=>l.id==='last').length,3);
     await mf.dispose();await start();
     assert.deepEqual(await report(),before);
     await assert.rejects(post({...cmd,cash:1}),/conflict/);
     assert.equal((await report('beta')).stock.value,48000);
   });
 } finally {await mf?.dispose();await rm(dir,{recursive:true,force:true})}
});

test('integrated ledger vs ERPNext class on receipt, issue and purchase-return prefixes',async t=>{
  const {readFile}=await import('node:fs/promises');
  const cases=JSON.parse(await readFile(new URL('./vectors.json',import.meta.url),'utf8'));
  let count=0;
  for(const {events,expected} of cases){
    const history=[];
    for(const [i,e] of events.entries()){
      // Reference sale returns have independently supplied rates, not derived
      // allocations. Do not mix those semantics in a parity assertion.
      if(e.kind==='saleReturn')break;
      const at=e.posted+1;
      const cmd=e.kind==='receipt'?buy(e.id,at,e.qty,e.rate):
        e.kind==='issue'?sell(e.id,at,e.qty,8000):back(e.id,at,e.ref,e.qty,'purchaseReturn');
      history.push(cmd);
      const p=project(history),ref=expected.rows[i];balanced(p);
      assert.equal(p.stock.qty,ref.qty);
      assert.equal(p.stock.value,ref.value);
      assert.equal(p.ledger.filter(l=>l.id===e.id&&l.account==='inventory').reduce((n,l)=>n+l.amount,0),ref.delta);
      count++;
    }
  }
  assert.ok(count>=300);t.diagnostic('Compared '+count+' transitions (synthetic integer scale)');
});
