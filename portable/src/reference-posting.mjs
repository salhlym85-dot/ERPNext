import {planPaymentReversal,REVERSIBLE_PAYMENTS} from './payment-reversal-plan.mjs';
import {planPurchaseStockCost} from "./purchase-origin-store.mjs";
import {allocateReceiptCost,purchaseCostCalculation,purchaseCreditCosts} from "./purchase-receipt-cost.mjs";
import {allocatedBillingCalculation,remainingConsideration} from './allocated-consideration.mjs';
import {planPriceAdjustment} from './price-adjustment-note.mjs';
import {openNet,returnShare,withTaxShare} from './exact-remainder.mjs';
import {planPaymentAllocation,planCreditAllocation,planCreditRefund} from './payment-allocation-engine.mjs';
import {planPhysicalReturn} from './physical-return-engine.mjs';
import {planFulfillmentCredit} from './fulfillment-credit-engine.mjs';
import {stepFifoExact,fifoExactTotals,cumulativeMinor} from "./fifo-exact.mjs";
import {calculateReferenceInvoice,calculateReferenceReturn} from './exact-invoice-calculation.mjs';
import {calculatePOSInclusiveReturn} from './pos-inclusive-return.mjs';
// Bounded transactional Phase 4 differential proof, synthetic only. A trusted
// authority supplies tenant, permission, account map, approved tax policy,
// item classification and open fiscal period. No HTTP production route.
const OK=(v,msg)=>{if(!v)throw new Error(msg);};
const ID=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/;
function id(s){OK(typeof s==="string"&&ID.test(s),"Invalid ID");return s;}
function cents(n){OK(Number.isSafeInteger(n)&&n>=0&&n<=1e12,"Invalid exact amount");return n;}
function add(a,b){return cents(a+b);}
function iso(s){OK(typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s,"Invalid date");return s;}
const schemas=[
 "CREATE TABLE IF NOT EXISTS p_doc(tenant TEXT NOT NULL,id TEXT NOT NULL,kind TEXT NOT NULL,date TEXT NOT NULL,payload TEXT NOT NULL,result TEXT NOT NULL,sealed INTEGER NOT NULL CHECK(sealed IN(0,1)),PRIMARY KEY(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS p_gl(tenant TEXT NOT NULL,id TEXT NOT NULL,idx INTEGER NOT NULL,account TEXT NOT NULL,debit INTEGER NOT NULL CHECK(debit>=0),credit INTEGER NOT NULL CHECK(credit>=0),CHECK((debit>0 AND credit=0) OR (credit>0 AND debit=0)),PRIMARY KEY(tenant,id,idx),FOREIGN KEY(tenant,id) REFERENCES p_doc(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS p_ple(tenant TEXT NOT NULL,id TEXT NOT NULL,invoice TEXT NOT NULL,account TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount<>0),PRIMARY KEY(tenant,id,invoice),FOREIGN KEY(tenant,id) REFERENCES p_doc(tenant,id),FOREIGN KEY(tenant,invoice) REFERENCES p_doc(tenant,id)) STRICT",
 "CREATE INDEX IF NOT EXISTS p_ple_invoice ON p_ple(tenant,invoice)",
 "CREATE TABLE IF NOT EXISTS p_stock(tenant TEXT NOT NULL,id TEXT NOT NULL,item TEXT NOT NULL,warehouse TEXT NOT NULL,seq INTEGER NOT NULL,date TEXT NOT NULL,quantity INTEGER NOT NULL CHECK(quantity<>0),balance_qty INTEGER NOT NULL CHECK(balance_qty>=0),value_diff INTEGER NOT NULL,balance_value INTEGER NOT NULL CHECK(balance_value>=0),rate INTEGER NOT NULL CHECK(rate>0),PRIMARY KEY(tenant,id,item,warehouse),UNIQUE(tenant,item,warehouse,seq),FOREIGN KEY(tenant,id) REFERENCES p_doc(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS p_return(tenant TEXT NOT NULL,id TEXT NOT NULL,original TEXT NOT NULL,qty INTEGER NOT NULL CHECK(qty>0),total INTEGER NOT NULL CHECK(total>0),PRIMARY KEY(tenant,id),FOREIGN KEY(tenant,id) REFERENCES p_doc(tenant,id),FOREIGN KEY(tenant,original) REFERENCES p_doc(tenant,id)) STRICT",
 "CREATE INDEX IF NOT EXISTS p_return_original ON p_return(tenant,original)",
 "CREATE TABLE IF NOT EXISTS p_fifo(tenant TEXT NOT NULL,id TEXT NOT NULL,item TEXT NOT NULL,warehouse TEXT NOT NULL,queue TEXT NOT NULL,balance_qty INTEGER NOT NULL CHECK(balance_qty>=0),balance_value INTEGER NOT NULL CHECK(balance_value>=0),PRIMARY KEY(tenant,id,item,warehouse),FOREIGN KEY(tenant,id) REFERENCES p_doc(tenant,id)) STRICT",
 "CREATE TRIGGER IF NOT EXISTS p_doc_insert BEFORE INSERT ON p_doc WHEN NEW.sealed<>0 OR EXISTS(SELECT 1 FROM p_doc WHERE tenant=NEW.tenant AND id=NEW.id) BEGIN SELECT RAISE(ABORT,'Document exists or sealed'); END",
 "CREATE TRIGGER IF NOT EXISTS p_doc_seal BEFORE UPDATE ON p_doc WHEN OLD.sealed<>0 OR NEW.sealed<>1 OR NEW.tenant<>OLD.tenant OR NEW.id<>OLD.id OR NEW.kind<>OLD.kind OR NEW.date<>OLD.date OR NEW.payload<>OLD.payload OR NEW.result<>OLD.result OR (SELECT COUNT(*) FROM p_gl WHERE tenant=OLD.tenant AND id=OLD.id)<2 OR (SELECT COALESCE(SUM(debit-credit),0) FROM p_gl WHERE tenant=OLD.tenant AND id=OLD.id)<>0 OR (SELECT COUNT(*) FROM p_ple WHERE tenant=OLD.tenant AND id=OLD.id)<>1 OR (SELECT COUNT(*) FROM p_stock WHERE tenant=OLD.tenant AND id=OLD.id)<>CASE WHEN json_type(OLD.result,'$.stock')='object' THEN 1 ELSE 0 END OR (SELECT COUNT(*) FROM p_return WHERE tenant=OLD.tenant AND id=OLD.id)<>CASE WHEN OLD.kind IN ('Sales Return','Purchase Return') THEN 1 ELSE 0 END OR (SELECT COUNT(*) FROM p_fifo WHERE tenant=OLD.tenant AND id=OLD.id)<>CASE WHEN json_type(OLD.result,'$.stock.fifo')='object' THEN 1 ELSE 0 END BEGIN SELECT RAISE(ABORT,'Invalid journal seal'); END",
 "CREATE TRIGGER IF NOT EXISTS p_doc_del BEFORE DELETE ON p_doc BEGIN SELECT RAISE(ABORT,'Immutable document'); END",
 ...["p_gl","p_ple","p_stock","p_return","p_fifo"].flatMap(t=>[
  "CREATE TRIGGER IF NOT EXISTS "+t+"_insert BEFORE INSERT ON "+t+" WHEN COALESCE((SELECT sealed FROM p_doc WHERE tenant=NEW.tenant AND id=NEW.id),-1)<>0 BEGIN SELECT RAISE(ABORT,'Frozen document'); END",
  "CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable ledger'); END",
  "CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable ledger'); END"
 ])
];
// The early pilot used CREATE TRIGGER IF NOT EXISTS, which cannot upgrade an
// already installed seal. Version this additive migration and replace the old
// trigger transactionally. No existing financial row is rewritten or invented.
const postingVersion=11;
const sealV1=schemas.find(s=>s.startsWith('CREATE TRIGGER IF NOT EXISTS p_doc_seal '));
function validateLegacyPosting(db){
 const bad=db.rows(`SELECT d.tenant,d.id FROM p_doc d WHERE d.sealed<>1 OR json_valid(d.result)=0
  OR (SELECT COUNT(*) FROM p_gl g WHERE g.tenant=d.tenant AND g.id=d.id)<>json_array_length(d.result,'$.gl')
  OR COALESCE(json_array_length(d.result,'$.gl'),0)<2
  OR (SELECT COALESCE(SUM(debit-credit),0) FROM p_gl g WHERE g.tenant=d.tenant AND g.id=d.id)<>0
  OR EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=d.tenant AND g.id=d.id AND NOT EXISTS(
    SELECT 1 FROM json_each(d.result,'$.gl') j WHERE CAST(j.key AS INTEGER)=g.idx AND
    json_extract(j.value,'$.account')=g.account AND json_extract(j.value,'$.debit')=g.debit AND json_extract(j.value,'$.credit')=g.credit))
  OR (SELECT COUNT(*) FROM p_ple p WHERE p.tenant=d.tenant AND p.id=d.id)<>1
  OR NOT EXISTS(SELECT 1 FROM p_ple p WHERE p.tenant=d.tenant AND p.id=d.id AND p.invoice=json_extract(d.result,'$.ple.invoice') AND p.account=json_extract(d.result,'$.ple.account') AND p.amount=json_extract(d.result,'$.ple.amountMinor'))
  OR (SELECT COUNT(*) FROM p_stock s WHERE s.tenant=d.tenant AND s.id=d.id)<>CASE WHEN json_type(d.result,'$.stock')='object' THEN 1 ELSE 0 END
  OR EXISTS(SELECT 1 FROM p_stock s WHERE s.tenant=d.tenant AND s.id=d.id AND NOT(s.item IS json_extract(d.result,'$.stock.item') AND s.warehouse IS json_extract(d.result,'$.stock.warehouse') AND s.seq IS json_extract(d.result,'$.stock.seq') AND s.date IS d.date AND s.quantity IS json_extract(d.result,'$.stock.quantity') AND s.balance_qty IS json_extract(d.result,'$.stock.balanceQty') AND s.balance_value IS json_extract(d.result,'$.stock.balanceValueMinor') AND s.value_diff IS json_extract(d.result,'$.stock.valueDiffMinor') AND s.rate IS json_extract(d.result,'$.stock.rateMinor')))
  OR (SELECT COUNT(*) FROM p_return r WHERE r.tenant=d.tenant AND r.id=d.id)<>CASE WHEN d.kind IN ('Sales Return','Purchase Return') THEN 1 ELSE 0 END
  OR EXISTS(SELECT 1 FROM p_return r WHERE r.tenant=d.tenant AND r.id=d.id AND NOT(r.original IS json_extract(d.result,'$.returnLink.original') AND r.qty IS json_extract(d.result,'$.returnLink.quantity') AND r.total IS json_extract(d.result,'$.returnLink.absoluteTotalMinor')))
  OR (SELECT COUNT(*) FROM p_fifo f WHERE f.tenant=d.tenant AND f.id=d.id)<>CASE WHEN json_type(d.result,'$.stock.fifo')='object' THEN 1 ELSE 0 END
  OR EXISTS(SELECT 1 FROM p_fifo f WHERE f.tenant=d.tenant AND f.id=d.id AND NOT(f.item IS json_extract(d.result,'$.stock.item') AND f.warehouse IS json_extract(d.result,'$.stock.warehouse') AND f.balance_qty IS json_extract(d.result,'$.stock.balanceQty') AND f.balance_value IS json_extract(d.result,'$.stock.balanceValueMinor') AND json(f.queue) IS json(json_extract(d.result,'$.stock.fifo.layers')))) LIMIT 1`);
 OK(bad.length===0,'Existing posting snapshot failed migration integrity check');
 for(const table of ['p_gl','p_ple','p_stock','p_return','p_fifo']){
  OK(db.rows(`SELECT 1 FROM ${table} c LEFT JOIN p_doc d ON d.tenant=c.tenant AND d.id=c.id WHERE d.id IS NULL LIMIT 1`).length===0,'Orphan posting row');
 }
 for(const [table,link] of [['p_ple','invoice'],['p_return','original']]){
  OK(db.rows(`SELECT 1 FROM ${table} c LEFT JOIN p_doc d ON d.tenant=c.tenant AND d.id=c.${link} WHERE d.id IS NULL LIMIT 1`).length===0,'Orphan posting reference');
 }
}
// v2 stock is keyed by the immutable original invoice row rather than item/
// warehouse alone. Repeated items at the same warehouse retain each native
// SLE and each queue. Historical one-row snapshots map to row index zero.
const stockColumns='tenant,id,item,warehouse,seq,date,quantity,balance_qty,value_diff,balance_value,rate';
const fifoColumns='tenant,id,item,warehouse,queue,balance_qty,balance_value';
const stockV2="CREATE TABLE p_stock_v2(tenant TEXT NOT NULL,id TEXT NOT NULL,item TEXT NOT NULL,warehouse TEXT NOT NULL,seq INTEGER NOT NULL,date TEXT NOT NULL,quantity INTEGER NOT NULL CHECK(quantity<>0),balance_qty INTEGER NOT NULL CHECK(balance_qty>=0),value_diff INTEGER NOT NULL,balance_value INTEGER NOT NULL CHECK(balance_value>=0),rate INTEGER NOT NULL CHECK(rate>0),line_idx INTEGER NOT NULL CHECK(line_idx BETWEEN 0 AND 499),PRIMARY KEY(tenant,id,line_idx),UNIQUE(tenant,item,warehouse,seq),FOREIGN KEY(tenant,id) REFERENCES p_doc(tenant,id)) STRICT";
const fifoV2="CREATE TABLE p_fifo_v2(tenant TEXT NOT NULL,id TEXT NOT NULL,item TEXT NOT NULL,warehouse TEXT NOT NULL,queue TEXT NOT NULL,balance_qty INTEGER NOT NULL CHECK(balance_qty>=0),balance_value INTEGER NOT NULL CHECK(balance_value>=0),line_idx INTEGER NOT NULL CHECK(line_idx BETWEEN 0 AND 499),PRIMARY KEY(tenant,id,line_idx),FOREIGN KEY(tenant,id,line_idx) REFERENCES p_stock_v2(tenant,id,line_idx)) STRICT";
const stocksSQL="CASE WHEN json_type(OLD.result,'$.stocks')='array' THEN json_extract(OLD.result,'$.stocks') WHEN json_type(OLD.result,'$.stock')='object' THEN json_array(json_extract(OLD.result,'$.stock')) ELSE json_array() END";
const sealV2=`CREATE TRIGGER p_doc_seal BEFORE UPDATE ON p_doc WHEN
 OLD.sealed<>0 OR NEW.sealed<>1 OR NEW.tenant<>OLD.tenant OR NEW.id<>OLD.id OR NEW.kind<>OLD.kind OR NEW.date<>OLD.date OR NEW.payload<>OLD.payload OR NEW.result<>OLD.result
 OR json_valid(OLD.result)=0 OR COALESCE(json_array_length(OLD.result,'$.gl'),0)<2
 OR (SELECT COUNT(*) FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id)<>json_array_length(OLD.result,'$.gl')
 OR (SELECT COALESCE(SUM(debit-credit),0) FROM p_gl WHERE tenant=OLD.tenant AND id=OLD.id)<>0
 OR EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND NOT EXISTS(SELECT 1 FROM json_each(OLD.result,'$.gl') j WHERE CAST(j.key AS INTEGER)=g.idx AND json_extract(j.value,'$.account') IS g.account AND json_extract(j.value,'$.debit') IS g.debit AND json_extract(j.value,'$.credit') IS g.credit))
 OR (SELECT COUNT(*) FROM p_ple WHERE tenant=OLD.tenant AND id=OLD.id)<>1
 OR NOT EXISTS(SELECT 1 FROM p_ple p WHERE p.tenant=OLD.tenant AND p.id=OLD.id AND p.invoice IS json_extract(OLD.result,'$.ple.invoice') AND p.account IS json_extract(OLD.result,'$.ple.account') AND p.amount IS json_extract(OLD.result,'$.ple.amountMinor'))
 OR (SELECT COUNT(*) FROM p_return WHERE tenant=OLD.tenant AND id=OLD.id)<>CASE WHEN OLD.kind IN ('Sales Return','Purchase Return') THEN 1 ELSE 0 END
 OR EXISTS(SELECT 1 FROM p_return r WHERE r.tenant=OLD.tenant AND r.id=OLD.id AND NOT(r.original IS json_extract(OLD.result,'$.returnLink.original') AND r.qty IS json_extract(OLD.result,'$.returnLink.quantity') AND r.total IS json_extract(OLD.result,'$.returnLink.absoluteTotalMinor')))
 OR (json_type(OLD.result,'$.stocks')='array' AND json_type(OLD.result,'$.stock')='object')
 OR (SELECT COUNT(*) FROM p_stock WHERE tenant=OLD.tenant AND id=OLD.id)<>json_array_length(${stocksSQL})
 OR EXISTS(SELECT 1 FROM p_stock s WHERE s.tenant=OLD.tenant AND s.id=OLD.id AND NOT EXISTS(SELECT 1 FROM json_each(${stocksSQL}) j WHERE
   s.line_idx IS COALESCE(json_extract(j.value,'$.lineIndex'),0) AND s.item IS json_extract(j.value,'$.item') AND s.warehouse IS json_extract(j.value,'$.warehouse') AND s.seq IS json_extract(j.value,'$.seq') AND s.date IS OLD.date AND s.quantity IS json_extract(j.value,'$.quantity') AND s.balance_qty IS json_extract(j.value,'$.balanceQty') AND s.balance_value IS json_extract(j.value,'$.balanceValueMinor') AND s.value_diff IS json_extract(j.value,'$.valueDiffMinor') AND s.rate IS json_extract(j.value,'$.rateMinor')))
 OR (SELECT COUNT(*) FROM p_fifo WHERE tenant=OLD.tenant AND id=OLD.id)<>(SELECT COUNT(*) FROM json_each(${stocksSQL}) j WHERE json_type(j.value,'$.fifo')='object')
 OR EXISTS(SELECT 1 FROM p_fifo f WHERE f.tenant=OLD.tenant AND f.id=OLD.id AND NOT EXISTS(SELECT 1 FROM json_each(${stocksSQL}) j WHERE
   f.line_idx IS COALESCE(json_extract(j.value,'$.lineIndex'),0) AND f.item IS json_extract(j.value,'$.item') AND f.warehouse IS json_extract(j.value,'$.warehouse') AND f.balance_qty IS json_extract(j.value,'$.balanceQty') AND f.balance_value IS json_extract(j.value,'$.balanceValueMinor') AND json(f.queue) IS json(json_extract(j.value,'$.fifo.layers'))))
 BEGIN SELECT RAISE(ABORT,'Invalid journal seal'); END`;
// v3 retains the original note header and legacy quantity exactly. New
// multi-line notes have a null header quantity and exact micro-unit caps
// per original invoice row. Monetary totals remain in integer halalas.
const returnColumns='tenant,id,original,qty,total';
const returnV3="CREATE TABLE p_return_v3(tenant TEXT NOT NULL,id TEXT NOT NULL,original TEXT NOT NULL,qty INTEGER CHECK(qty IS NULL OR qty>0),total INTEGER NOT NULL CHECK(total>0),PRIMARY KEY(tenant,id),FOREIGN KEY(tenant,id) REFERENCES p_doc(tenant,id),FOREIGN KEY(tenant,original) REFERENCES p_doc(tenant,id)) STRICT";
const returnLineV3="CREATE TABLE p_return_line(tenant TEXT NOT NULL,id TEXT NOT NULL,line_idx INTEGER NOT NULL CHECK(line_idx BETWEEN 0 AND 499),qty_micros INTEGER NOT NULL CHECK(qty_micros BETWEEN 1 AND 1000000000000000),PRIMARY KEY(tenant,id,line_idx),FOREIGN KEY(tenant,id) REFERENCES p_return(tenant,id)) STRICT";
const oldReturnSeal=" OR EXISTS(SELECT 1 FROM p_return r WHERE r.tenant=OLD.tenant AND r.id=OLD.id AND NOT(r.original IS json_extract(OLD.result,'$.returnLink.original') AND r.qty IS json_extract(OLD.result,'$.returnLink.quantity') AND r.total IS json_extract(OLD.result,'$.returnLink.absoluteTotalMinor')))";
const returnLineSeal=` OR EXISTS(SELECT 1 FROM p_return r WHERE r.tenant=OLD.tenant AND r.id=OLD.id AND NOT(r.original IS json_extract(OLD.result,'$.returnLink.original') AND r.qty IS json_extract(OLD.result,'$.returnLink.quantity') AND r.total IS json_extract(OLD.result,'$.returnLink.absoluteTotalMinor')))
 OR EXISTS(SELECT 1 FROM p_return r WHERE r.tenant=OLD.tenant AND r.id=OLD.id AND ((r.qty IS NULL AND COALESCE(json_array_length(OLD.result,'$.returnLink.lines'),0)<1) OR (r.qty IS NOT NULL AND json_type(OLD.result,'$.returnLink.lines') IS NOT NULL)))
 OR (SELECT COUNT(*) FROM p_return_line l WHERE l.tenant=OLD.tenant AND l.id=OLD.id)<>COALESCE(json_array_length(OLD.result,'$.returnLink.lines'),0)
 OR EXISTS(SELECT 1 FROM p_return_line l WHERE l.tenant=OLD.tenant AND l.id=OLD.id AND NOT EXISTS(SELECT 1 FROM json_each(OLD.result,'$.returnLink.lines') j WHERE l.line_idx IS json_extract(j.value,'$.originalLineIndex') AND l.qty_micros IS json_extract(j.value,'$.quantityMicros')))`;
const sealV3=sealV2.replace(oldReturnSeal,returnLineSeal);
OK(sealV3!==sealV2,'Return seal construction mismatch');
// A physical stock entry posts balanced inventory + difference-account
// amounts but is not a receivable/payable document. No fabricated PLE.
const oldPleSeal=` OR (SELECT COUNT(*) FROM p_ple WHERE tenant=OLD.tenant AND id=OLD.id)<>1
 OR NOT EXISTS(SELECT 1 FROM p_ple p WHERE p.tenant=OLD.tenant AND p.id=OLD.id AND p.invoice IS json_extract(OLD.result,'$.ple.invoice') AND p.account IS json_extract(OLD.result,'$.ple.account') AND p.amount IS json_extract(OLD.result,'$.ple.amountMinor'))`;
const stockPleSeal=` OR (SELECT COUNT(*) FROM p_ple WHERE tenant=OLD.tenant AND id=OLD.id)<>CASE WHEN OLD.kind='Stock Entry' THEN 0 ELSE 1 END
 OR (OLD.kind<>'Stock Entry' AND NOT EXISTS(SELECT 1 FROM p_ple p WHERE p.tenant=OLD.tenant AND p.id=OLD.id AND p.invoice IS json_extract(OLD.result,'$.ple.invoice') AND p.account IS json_extract(OLD.result,'$.ple.account') AND p.amount IS json_extract(OLD.result,'$.ple.amountMinor')))
 OR (OLD.kind='Stock Entry' AND (json_type(OLD.result,'$.ple') IS NOT NULL OR json_extract(OLD.result,'$.kind') IS NOT 'Stock Entry' OR COALESCE(json_array_length(OLD.result,'$.stocks'),0)<1
 OR json_extract(OLD.payload,'$.command.purpose') IS NOT json_extract(OLD.result,'$.purpose')
 OR json_extract(OLD.result,'$.purpose') NOT IN ('Material Receipt','Material Issue')
 OR json_array_length(OLD.payload,'$.command.lines') IS NOT json_array_length(OLD.result,'$.stocks')
 OR json_array_length(OLD.result,'$.gl') IS NOT 2\n OR json_extract(OLD.payload,'$.policy.inventory') IS json_extract(OLD.payload,'$.policy.difference')
 OR COALESCE(json_extract(OLD.result,'$.valueMinor'),0)<=0
 OR (SELECT COALESCE(SUM(ABS(value_diff)),0) FROM p_stock WHERE tenant=OLD.tenant AND id=OLD.id) IS NOT json_extract(OLD.result,'$.valueMinor')
 OR EXISTS(SELECT 1 FROM p_stock s WHERE s.tenant=OLD.tenant AND s.id=OLD.id AND (s.item IS NOT json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].item') OR s.warehouse IS NOT json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].warehouse') OR ABS(s.quantity) IS NOT CAST(json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].quantity') AS INTEGER) OR (json_extract(OLD.result,'$.purpose')='Material Receipt' AND (s.quantity<=0 OR s.value_diff IS NOT s.quantity*json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].rateMinor'))) OR (json_extract(OLD.result,'$.purpose')='Material Issue' AND (s.quantity>=0 OR s.value_diff>=0)) ))
 OR NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,'$.policy.inventory') AND (CASE WHEN json_extract(OLD.result,'$.purpose')='Material Receipt' THEN g.debit-g.credit ELSE g.credit-g.debit END)=json_extract(OLD.result,'$.valueMinor'))
 OR NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,'$.policy.difference') AND (CASE WHEN json_extract(OLD.result,'$.purpose')='Material Receipt' THEN g.credit-g.debit ELSE g.debit-g.credit END)=json_extract(OLD.result,'$.valueMinor'))
 ))`;
const sealV4=sealV3.replace(oldPleSeal,stockPleSeal);
OK(sealV4!==sealV3,'Stock seal construction mismatch');
const transferCondition="OLD.kind='Stock Entry' AND json_extract(OLD.result,'$.purpose')='Material Transfer'";
const transferSeal=` OR (${transferCondition} AND (
 json_extract(OLD.payload,'$.command.purpose') IS NOT 'Material Transfer'
 OR json_extract(OLD.result,'$.kind') IS NOT 'Stock Entry'
 OR json_type(OLD.result,'$.ple') IS NOT NULL
 OR json_array_length(OLD.result,'$.gl') IS NOT 0
 OR json_array_length(OLD.payload,'$.command.lines') NOT BETWEEN 1 AND 100
 OR json_array_length(OLD.result,'$.stocks') IS NOT 2*json_array_length(OLD.payload,'$.command.lines')
 OR (SELECT COUNT(*) FROM p_fifo WHERE tenant=OLD.tenant AND id=OLD.id) IS NOT json_array_length(OLD.result,'$.stocks')
 OR COALESCE(json_extract(OLD.result,'$.valueMinor'),0)<=0
 OR (SELECT COALESCE(SUM(value_diff),0) FROM p_stock WHERE tenant=OLD.tenant AND id=OLD.id AND quantity>0) IS NOT json_extract(OLD.result,'$.valueMinor')
 OR EXISTS(SELECT 1 FROM p_stock s LEFT JOIN p_stock t ON t.tenant=s.tenant AND t.id=s.id AND t.line_idx=CASE WHEN s.line_idx%2=0 THEN s.line_idx+1 ELSE s.line_idx-1 END WHERE s.tenant=OLD.tenant AND s.id=OLD.id AND (
  s.line_idx>=2*json_array_length(OLD.payload,'$.command.lines') OR t.line_idx IS NULL
  OR s.item IS NOT t.item OR s.warehouse=t.warehouse OR s.quantity+t.quantity<>0 OR s.value_diff+t.value_diff<>0
  OR s.item IS NOT json_extract(OLD.payload,'$.command.lines['||(s.line_idx/2)||'].item')
  OR ABS(s.quantity) IS NOT CAST(json_extract(OLD.payload,'$.command.lines['||(s.line_idx/2)||'].quantity') AS INTEGER)
  OR (s.line_idx%2=0 AND (s.quantity>=0 OR s.value_diff>=0 OR s.warehouse IS NOT json_extract(OLD.payload,'$.command.lines['||(s.line_idx/2)||'].fromWarehouse') OR (-s.value_diff)%(-s.quantity)<>0))
  OR (s.line_idx%2=1 AND (s.quantity<=0 OR s.value_diff<=0 OR s.warehouse IS NOT json_extract(OLD.payload,'$.command.lines['||(s.line_idx/2)||'].toWarehouse')))
 ))))`;
const sealV5=sealV4.replace("COALESCE(json_array_length(OLD.result,'$.gl'),0)<2",`COALESCE(json_array_length(OLD.result,'$.gl'),0)<CASE WHEN ${transferCondition} THEN 0 ELSE 2 END`).replace("OR (OLD.kind='Stock Entry' AND (json_type", "OR (OLD.kind='Stock Entry' AND json_extract(OLD.result,'$.purpose') IS NOT 'Material Transfer' AND (json_type").replace(" BEGIN SELECT RAISE(ABORT,'Invalid journal seal'); END",transferSeal+" BEGIN SELECT RAISE(ABORT,'Invalid journal seal'); END");
OK(sealV5!==sealV4,'Transfer seal construction mismatch');
// Delivery and receipt post only the physical inventory obligation. PLE is
// exclusively financial. Keep the v5 seal byte-exact for historical migration.
const physicalKind="OLD.kind IN ('Delivery Note','Purchase Receipt')";
const physicalSeal=` OR (${physicalKind} AND (
 json_extract(OLD.result,'$.kind') IS NOT OLD.kind
 OR json_extract(OLD.payload,'$.command.kind') IS NOT OLD.kind
 OR json_extract(OLD.payload,'$.command.order') IS NOT json_extract(OLD.result,'$.order')
 OR json_type(OLD.result,'$.ple') IS NOT NULL
 OR json_array_length(OLD.result,'$.gl') IS NOT 2\n OR COALESCE(json_array_length(OLD.payload,'$.command.lines'),0) NOT BETWEEN 1 AND 100
 OR json_array_length(OLD.result,'$.stocks') IS NOT json_array_length(OLD.payload,'$.command.lines')
 OR (SELECT COUNT(*) FROM p_fifo WHERE tenant=OLD.tenant AND id=OLD.id) IS NOT json_array_length(OLD.result,'$.stocks')
 OR json_extract(OLD.payload,'$.policy.inventory') IS json_extract(OLD.payload,'$.policy.counterAccount')
 OR COALESCE(json_extract(OLD.result,'$.valueMinor'),0)<=0
 OR (SELECT COALESCE(SUM(ABS(value_diff)),0) FROM p_stock WHERE tenant=OLD.tenant AND id=OLD.id) IS NOT json_extract(OLD.result,'$.valueMinor')
 OR EXISTS(SELECT 1 FROM p_stock s WHERE s.tenant=OLD.tenant AND s.id=OLD.id AND (
  s.item IS NOT json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].item')
  OR s.warehouse IS NOT json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].warehouse')
  OR ABS(s.quantity) IS NOT CAST(json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].quantity') AS INTEGER)
  OR (OLD.kind='Delivery Note' AND (s.quantity>=0 OR s.value_diff>=0))
  OR (OLD.kind='Purchase Receipt' AND (s.quantity<=0 OR s.value_diff IS NOT s.quantity*json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].rateMinor')))))
 OR NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,'$.policy.inventory') AND (CASE WHEN OLD.kind='Purchase Receipt' THEN g.debit-g.credit ELSE g.credit-g.debit END)=json_extract(OLD.result,'$.valueMinor'))
 OR NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,'$.policy.counterAccount') AND (CASE WHEN OLD.kind='Purchase Receipt' THEN g.credit-g.debit ELSE g.debit-g.credit END)=json_extract(OLD.result,'$.valueMinor'))
 ))`;
const billedSeal=` OR (json_type(OLD.payload,'$.command.billingOrder') IS NOT NULL AND (
 OLD.kind NOT IN ('Sales Invoice','Purchase Invoice')
 OR json_extract(OLD.result,'$.billingOrder') IS NOT json_extract(OLD.payload,'$.command.billingOrder')
 OR json_array_length(${stocksSQL})<>0
 OR json_array_length(OLD.payload,'$.command.lines') IS NOT json_array_length(OLD.payload,'$.command.allocations')
 OR json_extract(OLD.payload,'$.command.included') IS NOT 0
 OR json_extract(OLD.payload,'$.command.discount') IS NOT '0'
 OR json_extract(OLD.result,'$.ple.invoice') IS NOT OLD.id
 OR json_extract(OLD.result,'$.ple.amountMinor') IS NOT json_extract(OLD.result,'$.calculation.totalMinor')
 OR json_array_length(OLD.result,'$.gl') IS NOT CASE WHEN json_extract(OLD.result,'$.calculation.taxMinor')>0 THEN 3 ELSE 2 END
 OR NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,'$.policy.counterAccount') AND (CASE WHEN OLD.kind='Purchase Invoice' THEN g.debit-g.credit ELSE g.credit-g.debit END)=json_extract(OLD.result,'$.calculation.netMinor'))
 OR NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.result,'$.ple.account') AND (CASE WHEN OLD.kind='Purchase Invoice' THEN g.credit-g.debit ELSE g.debit-g.credit END)=json_extract(OLD.result,'$.calculation.totalMinor'))
 OR (json_extract(OLD.result,'$.calculation.taxMinor')>0 AND NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,CASE WHEN OLD.kind='Purchase Invoice' THEN '$.policy.accounts.inputTax' ELSE '$.policy.accounts.outputTax' END) AND (CASE WHEN OLD.kind='Purchase Invoice' THEN g.debit-g.credit ELSE g.credit-g.debit END)=json_extract(OLD.result,'$.calculation.taxMinor')))
 ))`;
const sealV6=sealV5.replace("WHEN OLD.kind='Stock Entry' THEN 0 ELSE 1 END","WHEN OLD.kind IN ('Stock Entry','Delivery Note','Purchase Receipt') THEN 0 ELSE 1 END").replace("OR (OLD.kind<>'Stock Entry' AND NOT EXISTS","OR (OLD.kind NOT IN ('Stock Entry','Delivery Note','Purchase Receipt') AND NOT EXISTS").replace(" BEGIN SELECT RAISE(ABORT,'Invalid journal seal'); END",physicalSeal+billedSeal+" BEGIN SELECT RAISE(ABORT,'Invalid journal seal'); END");
OK(sealV6!==sealV5,'Physical fulfillment seal construction mismatch');
const creditSeal=` OR (json_type(OLD.payload,'$.creditMode') IS NOT NULL AND (
 json_extract(OLD.payload,'$.creditMode') IS NOT 'financial-cancel'
 OR OLD.kind NOT IN ('Sales Return','Purchase Return')
 OR json_extract(OLD.result,'$.creditMode') IS NOT 'financial-cancel'
 OR json_array_length(${stocksSQL})<>0
 OR json_extract(OLD.result,'$.original') IS NOT json_extract(OLD.payload,'$.original')
 OR json_extract(OLD.result,'$.creditOrder') IS NOT json_extract(OLD.payload,'$.creditOrder')
 OR json_array_length(OLD.payload,'$.creditAllocations') IS NOT json_array_length(OLD.result,'$.returnLink.lines')
 OR json_extract(OLD.result,'$.ple.invoice') IS NOT OLD.id
 OR json_extract(OLD.result,'$.ple.amountMinor') IS NOT json_extract(OLD.result,'$.calculation.totalMinor')
 OR json_extract(OLD.result,'$.calculation.totalMinor')>=0
 OR json_array_length(OLD.result,'$.gl') IS NOT CASE WHEN json_extract(OLD.result,'$.calculation.taxMinor')<0 THEN 3 ELSE 2 END
 OR NOT EXISTS(SELECT 1 FROM p_doc o WHERE o.tenant=OLD.tenant AND o.id=json_extract(OLD.payload,'$.original') AND o.sealed=1 AND json_extract(o.payload,'$.command.billingOrder')=json_extract(OLD.payload,'$.creditOrder') AND ((OLD.kind='Sales Return' AND o.kind='Sales Invoice') OR (OLD.kind='Purchase Return' AND o.kind='Purchase Invoice')))
 OR NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,'$.policy.counterAccount') AND (CASE WHEN OLD.kind='Purchase Return' THEN g.debit-g.credit ELSE g.credit-g.debit END)=json_extract(OLD.result,'$.calculation.netMinor'))
 OR NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.result,'$.ple.account') AND (CASE WHEN OLD.kind='Purchase Return' THEN g.credit-g.debit ELSE g.debit-g.credit END)=json_extract(OLD.result,'$.calculation.totalMinor'))
 OR (json_extract(OLD.result,'$.calculation.taxMinor')<0 AND NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,CASE WHEN OLD.kind='Purchase Return' THEN '$.policy.accounts.inputTax' ELSE '$.policy.accounts.outputTax' END) AND (CASE WHEN OLD.kind='Purchase Return' THEN g.debit-g.credit ELSE g.credit-g.debit END)=json_extract(OLD.result,'$.calculation.taxMinor')))
 ))`;
const sealV7=sealV6.replace(" BEGIN SELECT RAISE(ABORT,'Invalid journal seal'); END",creditSeal+" BEGIN SELECT RAISE(ABORT,'Invalid journal seal'); END");
OK(sealV7!==sealV6,'Fulfillment credit seal construction mismatch');
const physicalReturnKind="OLD.kind IN ('Delivery Return','Purchase Receipt Return')";
const physicalReturnSeal=` OR (${physicalReturnKind} AND (
 json_extract(OLD.result,'$.kind') IS NOT OLD.kind OR json_extract(OLD.payload,'$.command.kind') IS NOT OLD.kind
 OR json_extract(OLD.result,'$.original') IS NOT json_extract(OLD.payload,'$.command.returnAgainst')
 OR json_extract(OLD.result,'$.order') IS NOT json_extract(OLD.payload,'$.command.order')
 OR json_type(OLD.result,'$.ple') IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM p_doc d WHERE d.tenant=OLD.tenant AND d.id=json_extract(OLD.payload,'$.command.returnAgainst') AND d.sealed=1 AND d.date<=OLD.date AND json_extract(d.payload,'$.command.order')=json_extract(OLD.payload,'$.command.order') AND ((OLD.kind='Delivery Return' AND d.kind='Delivery Note') OR (OLD.kind='Purchase Receipt Return' AND d.kind='Purchase Receipt')))
 OR COALESCE(json_array_length(OLD.payload,'$.command.lines'),0) NOT BETWEEN 1 AND 100
 OR json_array_length(OLD.result,'$.stocks') IS NOT json_array_length(OLD.payload,'$.command.lines')
 OR (SELECT COUNT(*) FROM p_fifo WHERE tenant=OLD.tenant AND id=OLD.id) IS NOT json_array_length(OLD.result,'$.stocks')
 OR json_array_length(OLD.result,'$.returnLines') IS NOT json_array_length(OLD.payload,'$.command.lines')
 OR COALESCE(json_extract(OLD.result,'$.valueMinor'),0)<=0 OR COALESCE(json_extract(OLD.result,'$.originalValueMinor'),0)<=0
 OR (SELECT COALESCE(SUM(ABS(value_diff)),0) FROM p_stock WHERE tenant=OLD.tenant AND id=OLD.id) IS NOT json_extract(OLD.result,'$.valueMinor')
 OR (SELECT COALESCE(SUM(CAST(json_extract(l.value,'$.quantity') AS INTEGER)*json_extract(l.value,'$.rateMinor')),0) FROM json_each(OLD.payload,'$.command.lines') l) IS NOT json_extract(OLD.result,'$.originalValueMinor')
 OR json_extract(OLD.result,'$.varianceMinor') IS NOT json_extract(OLD.result,'$.valueMinor')-json_extract(OLD.result,'$.originalValueMinor')
 OR json_array_length(OLD.result,'$.gl') IS NOT CASE WHEN json_extract(OLD.result,'$.varianceMinor')<>0 THEN 3 ELSE 2 END
 OR (OLD.kind='Delivery Return' AND json_extract(OLD.result,'$.varianceMinor')<>0)
 OR EXISTS(SELECT 1 FROM p_stock s WHERE s.tenant=OLD.tenant AND s.id=OLD.id AND (
  s.item IS NOT json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].item')
  OR s.warehouse IS NOT json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].warehouse')
  OR ABS(s.quantity) IS NOT CAST(json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].quantity') AS INTEGER)
  OR (OLD.kind='Delivery Return' AND (s.quantity<=0 OR s.value_diff IS NOT s.quantity*json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].rateMinor')))
  OR (OLD.kind='Purchase Receipt Return' AND (s.quantity>=0 OR s.value_diff>=0))))
 OR EXISTS(SELECT 1 FROM p_stock s WHERE s.tenant=OLD.tenant AND s.id=OLD.id AND NOT EXISTS(
  SELECT 1 FROM p_stock orig JOIN p_doc src ON src.tenant=orig.tenant AND src.id=orig.id
  WHERE orig.tenant=OLD.tenant AND orig.id=json_extract(OLD.payload,'$.command.returnAgainst')
  AND orig.line_idx=json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].sourceIndex')
  AND orig.item=s.item AND orig.warehouse=s.warehouse AND ABS(orig.quantity)>=ABS(s.quantity)
  AND ABS(orig.value_diff)=ABS(orig.quantity)*json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].rateMinor')
  AND json_extract(src.payload,'$.command.lines['||orig.line_idx||'].lineIndex')=json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].lineIndex')
 ))
 OR EXISTS(SELECT 1 FROM p_stock s WHERE s.tenant=OLD.tenant AND s.id=OLD.id AND (
  json_extract(OLD.result,'$.returnLines['||s.line_idx||'].lineIndex') IS NOT json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].lineIndex')
  OR json_extract(OLD.result,'$.returnLines['||s.line_idx||'].sourceIndex') IS NOT json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].sourceIndex')
  OR json_extract(OLD.result,'$.returnLines['||s.line_idx||'].quantity') IS NOT ABS(s.quantity)
  OR json_extract(OLD.result,'$.returnLines['||s.line_idx||'].rateMinor') IS NOT json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].rateMinor')
  OR json_extract(OLD.result,'$.returnLines['||s.line_idx||'].item') IS NOT s.item
  OR json_extract(OLD.result,'$.returnLines['||s.line_idx||'].warehouse') IS NOT s.warehouse
  OR json_extract(OLD.result,'$.returnLines['||s.line_idx||'].actualValueMinor') IS NOT ABS(s.value_diff)
  OR json_extract(OLD.result,'$.returnLines['||s.line_idx||'].originalValueMinor') IS NOT ABS(s.quantity)*json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].rateMinor')
 ))
 OR NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,'$.policy.inventory') AND (CASE WHEN OLD.kind='Delivery Return' THEN g.debit-g.credit ELSE g.credit-g.debit END)=json_extract(OLD.result,'$.valueMinor'))
 OR NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,'$.policy.counterAccount') AND (CASE WHEN OLD.kind='Delivery Return' THEN g.credit-g.debit ELSE g.debit-g.credit END)=json_extract(OLD.result,'$.originalValueMinor'))
 OR (json_extract(OLD.result,'$.varianceMinor')<>0 AND NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,'$.policy.varianceAccount') AND g.debit-g.credit=json_extract(OLD.result,'$.varianceMinor')))
 ))`;
const sealV8=sealV7.replaceAll("('Stock Entry','Delivery Note','Purchase Receipt')","('Stock Entry','Delivery Note','Purchase Receipt','Delivery Return','Purchase Receipt Return')").replace(" BEGIN SELECT RAISE(ABORT,'Invalid journal seal'); END",physicalReturnSeal+" BEGIN SELECT RAISE(ABORT,'Invalid journal seal'); END");
OK(sealV8!==sealV7,'Physical return seal construction mismatch');
const allocationKind="OLD.kind IN ('Allocated Payment','Credit Allocation')";
const allocationSeal=` OR (${allocationKind} AND (
 json_extract(OLD.result,'$.kind') IS NOT OLD.kind OR json_extract(OLD.payload,'$.command.kind') IS NOT OLD.kind
 OR json_extract(OLD.payload,'$.command.direction') NOT IN ('Receive','Pay')
 OR json_extract(OLD.result,'$.direction') IS NOT json_extract(OLD.payload,'$.command.direction')
 OR json_extract(OLD.result,'$.party') IS NOT json_extract(OLD.payload,'$.command.party')
 OR json_type(OLD.result,'$.ple') IS NOT NULL
 OR json_array_length(${stocksSQL})<>0
 OR COALESCE(json_array_length(OLD.payload,'$.command.allocations'),0) NOT BETWEEN 1 AND 100
 OR json_array_length(OLD.result,'$.pleRows') IS NOT json_array_length(OLD.payload,'$.command.allocations')+CASE WHEN OLD.kind='Credit Allocation' THEN 1 ELSE 0 END
 OR COALESCE(json_extract(OLD.result,'$.amountMinor'),0)<=0
 OR (SELECT COALESCE(SUM(json_extract(a.value,'$.amountMinor')),0) FROM json_each(OLD.payload,'$.command.allocations') a) IS NOT json_extract(OLD.result,'$.amountMinor')
 OR EXISTS(SELECT 1 FROM p_ple p WHERE p.tenant=OLD.tenant AND p.id=OLD.id AND (
  p.account IS NOT json_extract(OLD.payload,'$.policy.partyAccount') OR NOT EXISTS(SELECT 1 FROM json_each(OLD.result,'$.pleRows') j WHERE p.invoice IS json_extract(j.value,'$.invoice') AND p.account IS json_extract(j.value,'$.account') AND p.amount IS json_extract(j.value,'$.amountMinor'))
  OR (p.amount<0 AND NOT EXISTS(SELECT 1 FROM json_each(OLD.payload,'$.command.allocations') a JOIN p_doc d ON d.tenant=OLD.tenant AND d.id=json_extract(a.value,'$.invoice') WHERE d.id=p.invoice AND d.sealed=1 AND d.date<=OLD.date AND ((json_extract(OLD.payload,'$.command.direction')='Receive' AND d.kind='Sales Invoice') OR (json_extract(OLD.payload,'$.command.direction')='Pay' AND d.kind='Purchase Invoice')) AND p.amount=-json_extract(a.value,'$.amountMinor')))
  OR (p.amount>0 AND (OLD.kind<>'Credit Allocation' OR p.invoice IS NOT json_extract(OLD.payload,'$.command.credit') OR p.amount IS NOT json_extract(OLD.result,'$.amountMinor') OR NOT EXISTS(SELECT 1 FROM p_doc c WHERE c.tenant=OLD.tenant AND c.id=p.invoice AND c.sealed=1 AND c.date<=OLD.date AND ((json_extract(OLD.payload,'$.command.direction')='Receive' AND c.kind='Sales Return') OR (json_extract(OLD.payload,'$.command.direction')='Pay' AND c.kind='Purchase Return')))))
 ))
 OR (OLD.kind='Allocated Payment' AND (
  json_array_length(OLD.result,'$.gl') IS NOT 2
  OR json_extract(OLD.payload,'$.command.amountMinor') IS NOT json_extract(OLD.result,'$.amountMinor')
  OR json_extract(OLD.payload,'$.policy.paymentAccount') IS json_extract(OLD.payload,'$.policy.partyAccount')
  OR (SELECT COALESCE(SUM(amount),0) FROM p_ple WHERE tenant=OLD.tenant AND id=OLD.id) IS NOT -json_extract(OLD.result,'$.amountMinor')
  OR NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,'$.policy.partyAccount') AND (CASE WHEN json_extract(OLD.payload,'$.command.direction')='Receive' THEN g.credit-g.debit ELSE g.debit-g.credit END)=json_extract(OLD.result,'$.amountMinor'))
  OR NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,'$.policy.paymentAccount') AND (CASE WHEN json_extract(OLD.payload,'$.command.direction')='Receive' THEN g.debit-g.credit ELSE g.credit-g.debit END)=json_extract(OLD.result,'$.amountMinor'))
 ))
 OR (OLD.kind='Credit Allocation' AND (json_array_length(OLD.result,'$.gl') IS NOT 0 OR (SELECT COALESCE(SUM(amount),0) FROM p_ple WHERE tenant=OLD.tenant AND id=OLD.id)<>0))
 ))`;
const sealV9=sealV8
 .replace("THEN 0 ELSE 2 END", "OR OLD.kind='Credit Allocation' THEN 0 ELSE 2 END")
 .replace("WHEN OLD.kind IN ('Stock Entry','Delivery Note','Purchase Receipt','Delivery Return','Purchase Receipt Return') THEN 0 ELSE 1 END","WHEN OLD.kind IN ('Stock Entry','Delivery Note','Purchase Receipt','Delivery Return','Purchase Receipt Return') THEN 0 WHEN OLD.kind IN ('Allocated Payment','Credit Allocation') THEN json_array_length(OLD.result,'$.pleRows') ELSE 1 END")
 .replace("OLD.kind NOT IN ('Stock Entry','Delivery Note','Purchase Receipt','Delivery Return','Purchase Receipt Return')","OLD.kind NOT IN ('Stock Entry','Delivery Note','Purchase Receipt','Delivery Return','Purchase Receipt Return','Allocated Payment','Credit Allocation')")
 .replace(" BEGIN SELECT RAISE(ABORT,'Invalid journal seal'); END",allocationSeal+" BEGIN SELECT RAISE(ABORT,'Invalid journal seal'); END");
OK(sealV9!==sealV8,'Allocation seal construction mismatch');
const refundSeal=` OR (OLD.kind='Credit Refund' AND (
 json_extract(OLD.payload,'$.command.kind') IS NOT 'Credit Refund'
 OR json_extract(OLD.result,'$.kind') IS NOT 'Credit Refund'
 OR json_extract(OLD.result,'$.direction') IS NOT json_extract(OLD.payload,'$.command.direction')
 OR json_extract(OLD.result,'$.party') IS NOT json_extract(OLD.payload,'$.command.party')
 OR json_extract(OLD.result,'$.direction') NOT IN ('Pay','Receive')
 OR json_type(OLD.result,'$.ple') IS NOT NULL
 OR json_array_length(${stocksSQL})<>0
 OR COALESCE(json_array_length(OLD.payload,'$.command.allocations'),0) NOT BETWEEN 1 AND 100
 OR json_array_length(OLD.result,'$.pleRows') IS NOT json_array_length(OLD.payload,'$.command.allocations')
 OR COALESCE(json_extract(OLD.result,'$.amountMinor'),0)<=0
 OR json_extract(OLD.result,'$.amountMinor') IS NOT json_extract(OLD.payload,'$.command.amountMinor')
 OR (SELECT COALESCE(SUM(json_extract(a.value,'$.amountMinor')),0) FROM json_each(OLD.payload,'$.command.allocations') a) IS NOT json_extract(OLD.result,'$.amountMinor')
 OR (SELECT COALESCE(SUM(amount),0) FROM p_ple WHERE tenant=OLD.tenant AND id=OLD.id) IS NOT json_extract(OLD.result,'$.amountMinor')
 OR json_array_length(OLD.result,'$.gl') IS NOT 2
 OR json_extract(OLD.payload,'$.policy.paymentAccount') IS json_extract(OLD.payload,'$.policy.partyAccount')
 OR NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,'$.policy.partyAccount') AND (CASE WHEN json_extract(OLD.result,'$.direction')='Pay' THEN g.debit-g.credit ELSE g.credit-g.debit END)=json_extract(OLD.result,'$.amountMinor'))
 OR NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,'$.policy.paymentAccount') AND (CASE WHEN json_extract(OLD.result,'$.direction')='Pay' THEN g.credit-g.debit ELSE g.debit-g.credit END)=json_extract(OLD.result,'$.amountMinor'))
 OR EXISTS(SELECT 1 FROM p_ple p WHERE p.tenant=OLD.tenant AND p.id=OLD.id AND (
  p.amount<=0 OR p.account IS NOT json_extract(OLD.payload,'$.policy.partyAccount')
  OR NOT EXISTS(SELECT 1 FROM json_each(OLD.result,'$.pleRows') j WHERE p.invoice IS json_extract(j.value,'$.invoice') AND p.account IS json_extract(j.value,'$.account') AND p.amount IS json_extract(j.value,'$.amountMinor'))
  OR NOT EXISTS(SELECT 1 FROM json_each(OLD.payload,'$.command.allocations') a JOIN p_doc source ON source.tenant=OLD.tenant AND source.id=json_extract(a.value,'$.credit') WHERE source.id=p.invoice AND source.sealed=1 AND source.date<=OLD.date AND ((json_extract(OLD.result,'$.direction')='Pay' AND source.kind='Sales Return') OR (json_extract(OLD.result,'$.direction')='Receive' AND source.kind='Purchase Return')) AND p.amount=json_extract(a.value,'$.amountMinor'))
  OR (SELECT COALESCE(SUM(q.amount),0) FROM p_ple q WHERE q.tenant=OLD.tenant AND q.invoice=p.invoice)>0
 ))
 ))`;
const sealV10=sealV9
 .replace("WHEN OLD.kind IN ('Allocated Payment','Credit Allocation') THEN json_array_length", "WHEN OLD.kind IN ('Allocated Payment','Credit Allocation','Credit Refund') THEN json_array_length")
 .replace("OLD.kind NOT IN ('Stock Entry','Delivery Note','Purchase Receipt','Delivery Return','Purchase Receipt Return','Allocated Payment','Credit Allocation')","OLD.kind NOT IN ('Stock Entry','Delivery Note','Purchase Receipt','Delivery Return','Purchase Receipt Return','Allocated Payment','Credit Allocation','Credit Refund')")
 .replace(" BEGIN SELECT RAISE(ABORT,'Invalid journal seal'); END",refundSeal+" BEGIN SELECT RAISE(ABORT,'Invalid journal seal'); END");
OK(sealV10!==sealV9,'Refund seal construction mismatch');
function migrateRefundSchema(db){
 const predicate=sealV9.slice(sealV9.indexOf(' OR json_valid(OLD.result)'),sealV9.indexOf(' BEGIN SELECT RAISE')).replaceAll('OLD.','migrated_doc.');
 OK(db.rows(`SELECT migrated_doc.id FROM p_doc migrated_doc WHERE migrated_doc.sealed<>1${predicate} LIMIT 1`).length===0,'Existing v9 posting snapshot failed migration integrity check');
 for(const [table,parent,refs] of [['p_gl','p_doc','d.id=c.id'],['p_stock','p_doc','d.id=c.id'],['p_ple','p_doc','d.id=c.id'],['p_ple','p_doc','d.id=c.invoice'],['p_fifo','p_stock','d.id=c.id AND d.line_idx=c.line_idx'],['p_return','p_doc','d.id=c.id'],['p_return','p_doc','d.id=c.original'],['p_return_line','p_return','d.id=c.id']])
  OK(db.rows(`SELECT 1 FROM ${table} c LEFT JOIN ${parent} d ON d.tenant=c.tenant AND ${refs} WHERE d.id IS NULL LIMIT 1`).length===0,'Orphan posting row');
 db.run('DROP TRIGGER p_doc_seal');db.run(sealV10);
}
// Accounting-only unallocated payment under the existing party-control
// account policy. No tax invoice or VAT recognition is asserted here.
const advanceSeal=` OR (OLD.kind IN ('Customer Advance','Supplier Advance') AND (
 json_extract(OLD.result,'$.kind') IS NOT OLD.kind
 OR json_extract(OLD.payload,'$.command.kind') IS NOT OLD.kind
 OR json_extract(OLD.result,'$.party') IS NOT json_extract(OLD.payload,'$.command.party')
 OR json_extract(OLD.result,'$.direction') IS NOT CASE WHEN OLD.kind='Customer Advance' THEN 'Receive' ELSE 'Pay' END
 OR json_extract(OLD.result,'$.direction') IS NOT json_extract(OLD.payload,'$.command.direction')
 OR COALESCE(json_extract(OLD.result,'$.amountMinor'),0)<=0
 OR json_extract(OLD.result,'$.amountMinor') IS NOT json_extract(OLD.payload,'$.command.amountMinor')
 OR json_array_length(OLD.result,'$.gl') IS NOT 2
 OR json_array_length(${stocksSQL})<>0
 OR json_extract(OLD.payload,'$.policy.paymentAccount') IS json_extract(OLD.payload,'$.policy.partyAccount')
 OR NOT EXISTS(SELECT 1 FROM p_ple p WHERE p.tenant=OLD.tenant AND p.id=OLD.id AND p.invoice=OLD.id AND p.account=json_extract(OLD.payload,'$.policy.partyAccount') AND p.amount=-json_extract(OLD.result,'$.amountMinor'))
 OR NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,'$.policy.partyAccount') AND (CASE WHEN OLD.kind='Customer Advance' THEN g.credit-g.debit ELSE g.debit-g.credit END)=json_extract(OLD.result,'$.amountMinor'))
 OR NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,'$.policy.paymentAccount') AND (CASE WHEN OLD.kind='Customer Advance' THEN g.debit-g.credit ELSE g.credit-g.debit END)=json_extract(OLD.result,'$.amountMinor'))
 ))`;
const sealV11=sealV10
 .replace("c.kind='Sales Return') OR (json_extract(OLD.payload,'$.command.direction')='Pay' AND c.kind='Purchase Return')","c.kind IN ('Sales Return','Customer Advance')) OR (json_extract(OLD.payload,'$.command.direction')='Pay' AND c.kind IN ('Purchase Return','Supplier Advance'))")
 .replace("source.kind='Sales Return') OR (json_extract(OLD.result,'$.direction')='Receive' AND source.kind='Purchase Return')","source.kind IN ('Sales Return','Customer Advance')) OR (json_extract(OLD.result,'$.direction')='Receive' AND source.kind IN ('Purchase Return','Supplier Advance'))")
 .replace(" BEGIN SELECT RAISE(ABORT,'Invalid journal seal'); END",advanceSeal+" BEGIN SELECT RAISE(ABORT,'Invalid journal seal'); END");
OK(sealV11.includes("c.kind IN ('Sales Return','Customer Advance')")&&sealV11.includes("source.kind IN ('Sales Return','Customer Advance')"),'Advance seal construction mismatch');
function migrateAdvanceSchema(db){
 const predicate=sealV10.slice(sealV10.indexOf(' OR json_valid(OLD.result)'),sealV10.indexOf(' BEGIN SELECT RAISE')).replaceAll('OLD.','migrated_doc.');
 OK(db.rows(`SELECT migrated_doc.id FROM p_doc migrated_doc WHERE migrated_doc.sealed<>1${predicate} LIMIT 1`).length===0,'Existing v10 posting snapshot failed migration integrity check');
 for(const [table,parent,refs] of [['p_gl','p_doc','d.id=c.id'],['p_stock','p_doc','d.id=c.id'],['p_ple','p_doc','d.id=c.id'],['p_ple','p_doc','d.id=c.invoice'],['p_fifo','p_stock','d.id=c.id AND d.line_idx=c.line_idx'],['p_return','p_doc','d.id=c.id'],['p_return','p_doc','d.id=c.original'],['p_return_line','p_return','d.id=c.id']])
  OK(db.rows(`SELECT 1 FROM ${table} c LEFT JOIN ${parent} d ON d.tenant=c.tenant AND ${refs} WHERE d.id IS NULL LIMIT 1`).length===0,'Orphan posting row');
 db.run('DROP TRIGGER p_doc_seal');db.run(sealV11);
}
function migrateAllocationSchema(db){
 // The old physical-return seal has a nested p_doc alias d. Use a
 // distinct outer migration alias so source-document references don't
 // accidentally resolve to their own inner row during replay validation.
 const predicate=sealV8.slice(sealV8.indexOf(' OR json_valid(OLD.result)'),sealV8.indexOf(' BEGIN SELECT RAISE')).replaceAll('OLD.','migrated_doc.');
 OK(db.rows(`SELECT migrated_doc.id FROM p_doc migrated_doc WHERE migrated_doc.sealed<>1${predicate} LIMIT 1`).length===0,'Existing v8 posting snapshot failed migration integrity check');
 for(const [table,parent,refs] of [['p_gl','p_doc','d.id=c.id'],['p_stock','p_doc','d.id=c.id'],['p_ple','p_doc','d.id=c.id'],['p_ple','p_doc','d.id=c.invoice'],['p_fifo','p_stock','d.id=c.id AND d.line_idx=c.line_idx'],['p_return','p_doc','d.id=c.id'],['p_return','p_doc','d.id=c.original'],['p_return_line','p_return','d.id=c.id']])
  OK(db.rows(`SELECT 1 FROM ${table} c LEFT JOIN ${parent} d ON d.tenant=c.tenant AND ${refs} WHERE d.id IS NULL LIMIT 1`).length===0,'Orphan posting row');
 db.run('DROP TRIGGER p_doc_seal');db.run(sealV9);
}
function migratePhysicalReturnSchema(db){
 const predicate=sealV7.slice(sealV7.indexOf(' OR json_valid(OLD.result)'),sealV7.indexOf(' BEGIN SELECT RAISE')).replaceAll('OLD.','d.');
 OK(db.rows(`SELECT d.id FROM p_doc d WHERE d.sealed<>1${predicate} LIMIT 1`).length===0,'Existing v7 posting snapshot failed migration integrity check');
 for(const [table,parent,refs] of [['p_gl','p_doc','d.id=c.id'],['p_stock','p_doc','d.id=c.id'],['p_ple','p_doc','d.id=c.id'],['p_ple','p_doc','d.id=c.invoice'],['p_fifo','p_stock','d.id=c.id AND d.line_idx=c.line_idx'],['p_return','p_doc','d.id=c.id'],['p_return','p_doc','d.id=c.original'],['p_return_line','p_return','d.id=c.id']])
  OK(db.rows(`SELECT 1 FROM ${table} c LEFT JOIN ${parent} d ON d.tenant=c.tenant AND ${refs} WHERE d.id IS NULL LIMIT 1`).length===0,'Orphan posting row');
 db.run('DROP TRIGGER p_doc_seal');db.run(sealV8);
}
function migrateCreditSchema(db){
 const predicate=sealV6.slice(sealV6.indexOf(' OR json_valid(OLD.result)'),sealV6.indexOf(' BEGIN SELECT RAISE')).replaceAll('OLD.','d.');
 OK(db.rows(`SELECT d.id FROM p_doc d WHERE d.sealed<>1${predicate} LIMIT 1`).length===0,'Existing v6 posting snapshot failed migration integrity check');
 for(const [table,parent,refs] of [['p_gl','p_doc','d.id=c.id'],['p_stock','p_doc','d.id=c.id'],['p_ple','p_doc','d.id=c.id'],['p_ple','p_doc','d.id=c.invoice'],['p_fifo','p_stock','d.id=c.id AND d.line_idx=c.line_idx'],['p_return','p_doc','d.id=c.id'],['p_return','p_doc','d.id=c.original'],['p_return_line','p_return','d.id=c.id']])
  OK(db.rows(`SELECT 1 FROM ${table} c LEFT JOIN ${parent} d ON d.tenant=c.tenant AND ${refs} WHERE d.id IS NULL LIMIT 1`).length===0,'Orphan posting row');
 db.run('DROP TRIGGER p_doc_seal');db.run(sealV7);
}
function migratePhysicalSchema(db){
 const predicate=sealV5.slice(sealV5.indexOf(' OR json_valid(OLD.result)'),sealV5.indexOf(' BEGIN SELECT RAISE')).replaceAll('OLD.','d.');
 OK(db.rows(`SELECT d.id FROM p_doc d WHERE d.sealed<>1${predicate} LIMIT 1`).length===0,'Existing v5 posting snapshot failed migration integrity check');
 for(const [table,parent,refs] of [['p_gl','p_doc','d.id=c.id'],['p_stock','p_doc','d.id=c.id'],['p_ple','p_doc','d.id=c.id'],['p_ple','p_doc','d.id=c.invoice'],['p_fifo','p_stock','d.id=c.id AND d.line_idx=c.line_idx'],['p_return','p_doc','d.id=c.id'],['p_return','p_doc','d.id=c.original'],['p_return_line','p_return','d.id=c.id']])
  OK(db.rows(`SELECT 1 FROM ${table} c LEFT JOIN ${parent} d ON d.tenant=c.tenant AND ${refs} WHERE d.id IS NULL LIMIT 1`).length===0,'Orphan posting row');
 db.run('DROP TRIGGER p_doc_seal');db.run(sealV6);
}
function migrateTransferSchema(db){
 const predicate=sealV4.slice(sealV4.indexOf(' OR json_valid(OLD.result)'),sealV4.indexOf(' BEGIN SELECT RAISE')).replaceAll('OLD.','d.');
 OK(db.rows(`SELECT d.id FROM p_doc d WHERE d.sealed<>1${predicate} LIMIT 1`).length===0,'Existing v4 posting snapshot failed migration integrity check');
 for(const [table,parent,refs] of [['p_gl','p_doc','d.id=c.id'],['p_stock','p_doc','d.id=c.id'],['p_ple','p_doc','d.id=c.id'],['p_ple','p_doc','d.id=c.invoice'],['p_fifo','p_stock','d.id=c.id AND d.line_idx=c.line_idx'],['p_return','p_doc','d.id=c.id'],['p_return','p_doc','d.id=c.original'],['p_return_line','p_return','d.id=c.id']])
  OK(db.rows(`SELECT 1 FROM ${table} c LEFT JOIN ${parent} d ON d.tenant=c.tenant AND ${refs} WHERE d.id IS NULL LIMIT 1`).length===0,'Orphan posting row');
 db.run('DROP TRIGGER p_doc_seal');db.run(sealV5);
}

function migrateStockEntrySchema(db){
 const predicate=sealV3.slice(sealV3.indexOf(' OR json_valid(OLD.result)'),sealV3.indexOf(' BEGIN SELECT RAISE')).replaceAll('OLD.','d.');
 OK(db.rows(`SELECT d.id FROM p_doc d WHERE d.sealed<>1${predicate} LIMIT 1`).length===0,'Existing v3 posting snapshot failed migration integrity check');
 for(const [table,parent,refs] of [['p_gl','p_doc','d.id=c.id'],['p_stock','p_doc','d.id=c.id'],['p_ple','p_doc','d.id=c.id'],['p_ple','p_doc','d.id=c.invoice'],['p_fifo','p_stock','d.id=c.id AND d.line_idx=c.line_idx'],['p_return','p_doc','d.id=c.id'],['p_return','p_doc','d.id=c.original'],['p_return_line','p_return','d.id=c.id']])
  OK(db.rows(`SELECT 1 FROM ${table} c LEFT JOIN ${parent} d ON d.tenant=c.tenant AND ${refs} WHERE d.id IS NULL LIMIT 1`).length===0,'Orphan posting row');
 db.run('DROP TRIGGER p_doc_seal');db.run(sealV4);
}

function validateV2Posting(db){
 const predicate=sealV2.slice(sealV2.indexOf(' OR json_valid(OLD.result)'),sealV2.indexOf(' BEGIN SELECT RAISE')).replaceAll('OLD.','d.');
 OK(db.rows(`SELECT d.id FROM p_doc d WHERE d.sealed<>1${predicate} LIMIT 1`).length===0,'Existing v2 posting snapshot failed migration integrity check');
 for(const table of ['p_gl','p_ple','p_stock','p_return','p_fifo']){
  OK(db.rows(`SELECT 1 FROM ${table} c LEFT JOIN p_doc d ON d.tenant=c.tenant AND d.id=c.id WHERE d.id IS NULL LIMIT 1`).length===0,'Orphan posting row');
 }
 for(const [table,link] of [['p_ple','invoice'],['p_return','original']]){
  OK(db.rows(`SELECT 1 FROM ${table} c LEFT JOIN p_doc d ON d.tenant=c.tenant AND d.id=c.${link} WHERE d.id IS NULL LIMIT 1`).length===0,'Orphan posting reference');
 }
 OK(db.rows('SELECT 1 FROM p_return WHERE qty IS NULL LIMIT 1').length===0,'Invalid v2 return quantity');
}
function migrateReturnRows(db){
 validateV2Posting(db);
 db.run('DROP TRIGGER p_doc_seal');db.run(returnV3);
 db.run(`INSERT INTO p_return_v3(${returnColumns}) SELECT ${returnColumns} FROM p_return`);
 OK(db.rows(`SELECT ${returnColumns} FROM p_return EXCEPT SELECT ${returnColumns} FROM p_return_v3`).length===0&&db.rows(`SELECT ${returnColumns} FROM p_return_v3 EXCEPT SELECT ${returnColumns} FROM p_return`).length===0,'Historical return migration mismatch');
 db.run('DROP TABLE p_return');db.run('ALTER TABLE p_return_v3 RENAME TO p_return');
 db.run('CREATE INDEX p_return_original ON p_return(tenant,original)');
 db.run(returnLineV3);
 for(const s of schemas.filter(s=>/^CREATE TRIGGER IF NOT EXISTS p_return_/.test(s)))db.run(s);
 for(const s of schemas.filter(s=>/^CREATE TRIGGER IF NOT EXISTS p_return_/.test(s)))db.run(s.replaceAll('p_return','p_return_line'));
 db.run(sealV3);
}
function migrateStockRows(db){
 db.run('DROP TRIGGER p_doc_seal');
 db.run(stockV2);db.run(fifoV2);
 db.run(`INSERT INTO p_stock_v2(${stockColumns},line_idx) SELECT ${stockColumns},0 FROM p_stock`);
 db.run(`INSERT INTO p_fifo_v2(${fifoColumns},line_idx) SELECT ${fifoColumns},0 FROM p_fifo`);
 for(const [table,cols] of [['p_stock',stockColumns],['p_fifo',fifoColumns]]){
  OK(db.rows(`SELECT ${cols} FROM ${table} EXCEPT SELECT ${cols} FROM ${table}_v2`).length===0&&db.rows(`SELECT ${cols} FROM ${table}_v2 EXCEPT SELECT ${cols} FROM ${table}`).length===0,'Historical stock migration mismatch');
 }
 db.run('DROP TABLE p_fifo');db.run('DROP TABLE p_stock');
 db.run('ALTER TABLE p_stock_v2 RENAME TO p_stock');db.run('ALTER TABLE p_fifo_v2 RENAME TO p_fifo');
 for(const s of schemas.filter(s=>/^CREATE TRIGGER IF NOT EXISTS p_(stock|fifo)_/.test(s)))db.run(s);
 db.run(sealV2);
}
// V12 extends the existing allocation witness to the new independently
// payable debit notes and independently settleable credit notes.
const sealV12=sealV11
 .replace("d.kind='Sales Invoice') OR (json_extract(OLD.payload,'$.command.direction')='Pay' AND d.kind='Purchase Invoice')","d.kind IN ('Sales Invoice','Sales Debit Note')) OR (json_extract(OLD.payload,'$.command.direction')='Pay' AND d.kind IN ('Purchase Invoice','Purchase Debit Note'))")
 .replaceAll("('Sales Return','Customer Advance')","('Sales Return','Customer Advance','Sales Credit Note')")
 .replaceAll("('Purchase Return','Supplier Advance')","('Purchase Return','Supplier Advance','Purchase Credit Note')");
OK(sealV12.includes("'Sales Debit Note'")&&sealV12.includes("'Purchase Debit Note'")&&sealV12.includes("'Sales Credit Note'"),'Price note allocation seal construction mismatch');
function migratePriceNoteAllocation(db){
 const predicate=sealV11.slice(sealV11.indexOf(' OR json_valid(OLD.result)'),sealV11.indexOf(' BEGIN SELECT RAISE')).replaceAll('OLD.','migrated_doc.');
 OK(db.rows(`SELECT migrated_doc.id FROM p_doc migrated_doc WHERE migrated_doc.sealed<>1${predicate} LIMIT 1`).length===0,'Existing v11 posting snapshot failed migration integrity check');
 db.run('DROP TRIGGER p_doc_seal');db.run(sealV12);
 db.run('UPDATE p_schema_version SET version=12 WHERE slot=1');
}
// A fractional inward transfer must carry the exact outward amount as a
// compact rational layer, instead of rounding the average rate. Preserve
// the v12 definition and verify all sealed rows before migrating it.
const oldTransferRemainder="OR (-s.value_diff)%(-s.quantity)<>0";
const exactTransferRemainder="OR ((-s.value_diff)%(-s.quantity)<>0 AND NOT EXISTS(SELECT 1 FROM p_fifo f WHERE f.tenant=t.tenant AND f.id=t.id AND f.line_idx=t.line_idx AND json_array_length(f.queue,'$[#-1]')=5 AND json_extract(f.queue,'$[#-1][0]') IS t.quantity AND json_extract(f.queue,'$[#-1][2]') IS t.quantity AND json_extract(f.queue,'$[#-1][3]') IS t.value_diff AND json_extract(f.queue,'$[#-1][4]') IS 0))";
const sealV13=sealV12.replace(oldTransferRemainder,exactTransferRemainder)
 .replace("OLD.kind='Purchase Receipt' AND (s.quantity<=0 OR s.value_diff IS NOT s.quantity*json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].rateMinor'))","OLD.kind='Purchase Receipt' AND (s.quantity<=0 OR s.value_diff IS NOT COALESCE(json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].netMinor'),s.quantity*json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].rateMinor')))")
 .replace("SUM(CAST(json_extract(l.value,'$.quantity') AS INTEGER)*json_extract(l.value,'$.rateMinor'))","SUM(COALESCE(json_extract(l.value,'$.netMinor'),CAST(json_extract(l.value,'$.quantity') AS INTEGER)*json_extract(l.value,'$.rateMinor')))")
 .replace("OLD.kind='Delivery Return' AND (s.quantity<=0 OR s.value_diff IS NOT s.quantity*json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].rateMinor'))","OLD.kind='Delivery Return' AND (s.quantity<=0 OR s.value_diff IS NOT COALESCE(json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].netMinor'),s.quantity*json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].rateMinor')))")
 .replace("ABS(orig.value_diff)=ABS(orig.quantity)*json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].rateMinor')","ABS(orig.value_diff)=COALESCE(json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].sourceValueMinor'),ABS(orig.quantity)*json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].rateMinor'))")
 .replace("IS NOT ABS(s.quantity)*json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].rateMinor')","IS NOT COALESCE(json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].netMinor'),ABS(s.quantity)*json_extract(OLD.payload,'$.command.lines['||s.line_idx||'].rateMinor'))");
OK(sealV13!==sealV12,'Exact transfer seal construction mismatch');
function migrateExactTransfer(db){
 const predicate=sealV12.slice(sealV12.indexOf(' OR json_valid(OLD.result)'),sealV12.indexOf(' BEGIN SELECT RAISE')).replaceAll('OLD.','migrated_doc.');
 OK(db.rows(`SELECT migrated_doc.id FROM p_doc migrated_doc WHERE migrated_doc.sealed<>1${predicate} LIMIT 1`).length===0,'Existing v12 posting snapshot failed migration integrity check');
 db.run('DROP TRIGGER p_doc_seal');db.run(sealV13);db.run('UPDATE p_schema_version SET version=13 WHERE slot=1');
}
// V14 allows immutable *value-only* stock events. Existing quantity and
// FIFO history is copied byte-for-byte; all dependent triggers are restored.
const stockValueV14=stockV2.replaceAll('p_stock_v2','p_stock_v14').replace('CHECK(quantity<>0)','CHECK(quantity<>0 OR value_diff<>0)').replace('CHECK(rate>0)','CHECK(rate>=0)');
const fifoValueV14=fifoV2.replaceAll('p_fifo_v2','p_fifo_v14').replaceAll('p_stock_v2','p_stock_v14');
const zeroPhysical="OLD.kind IN ('Stock Entry','Delivery Note','Purchase Receipt','Delivery Return','Purchase Receipt Return') AND json_extract(OLD.result,'$.valueMinor')=0 AND COALESCE(json_extract(OLD.result,'$.originalValueMinor'),0)=0";
const sealV14=sealV13
 .replace("OR OLD.kind='Credit Allocation' THEN 0 ELSE 2 END","OR OLD.kind='Credit Allocation' OR ("+zeroPhysical+") THEN 0 ELSE 2 END")
 .replaceAll("OR COALESCE(json_extract(OLD.result,'$.valueMinor'),0)<=0","OR json_type(OLD.result,'$.valueMinor') IS NOT 'integer' OR json_extract(OLD.result,'$.valueMinor')<0")
 .replace("OR COALESCE(json_extract(OLD.result,'$.originalValueMinor'),0)<=0","OR json_type(OLD.result,'$.originalValueMinor') IS NOT 'integer' OR json_extract(OLD.result,'$.originalValueMinor')<0")
 .replaceAll("s.quantity>=0 OR s.value_diff>=0","s.quantity>=0 OR s.value_diff>0")
 .replace("s.quantity<=0 OR s.value_diff<=0 OR s.warehouse","s.quantity<=0 OR s.value_diff<0 OR s.warehouse")
 .replace("OR json_array_length(OLD.result,'$.gl') IS NOT 2\n OR json_extract(OLD.payload,'$.policy.inventory')","OR json_array_length(OLD.result,'$.gl') IS NOT CASE WHEN json_extract(OLD.result,'$.valueMinor')=0 THEN 0 ELSE 2 END\n OR json_extract(OLD.payload,'$.policy.inventory')")
 .replace("OR json_array_length(OLD.result,'$.gl') IS NOT 2\n OR COALESCE(json_array_length(OLD.payload,'$.command.lines'),0)","OR json_array_length(OLD.result,'$.gl') IS NOT CASE WHEN json_extract(OLD.result,'$.valueMinor')=0 THEN 0 ELSE 2 END\n OR COALESCE(json_array_length(OLD.payload,'$.command.lines'),0)")
 .replace("OR json_array_length(OLD.result,'$.gl') IS NOT CASE WHEN json_extract(OLD.result,'$.varianceMinor')<>0 THEN 3 ELSE 2 END","OR json_array_length(OLD.result,'$.gl') IS NOT (CASE WHEN json_extract(OLD.result,'$.valueMinor')<>0 THEN 1 ELSE 0 END+CASE WHEN json_extract(OLD.result,'$.originalValueMinor')<>0 THEN 1 ELSE 0 END+CASE WHEN json_extract(OLD.result,'$.varianceMinor')<>0 THEN 1 ELSE 0 END)")
 .replace(/OR NOT EXISTS\(SELECT 1 FROM p_gl g WHERE[^\n]+?=json_extract\(OLD\.result,'\$\.valueMinor'\)\)/g,m=>"OR (json_extract(OLD.result,'$.valueMinor')<>0 AND "+m.slice(3)+")")
 .replace(/OR NOT EXISTS\(SELECT 1 FROM p_gl g WHERE[^\n]+?=json_extract\(OLD\.result,'\$\.originalValueMinor'\)\)/g,m=>"OR (json_extract(OLD.result,'$.originalValueMinor')<>0 AND "+m.slice(3)+")");
OK(sealV14!==sealV13,'Zero-cost physical seal construction mismatch');
function migrateStockValueRows(db){
 const predicate=sealV13.slice(sealV13.indexOf(' OR json_valid(OLD.result)'),sealV13.indexOf(' BEGIN SELECT RAISE')).replaceAll('OLD.','migrated_doc.');
 OK(db.rows(`SELECT migrated_doc.id FROM p_doc migrated_doc WHERE migrated_doc.sealed<>1${predicate} LIMIT 1`).length===0,'Existing v13 posting snapshot failed migration integrity check');
 const triggers=db.rows("SELECT name,sql FROM sqlite_master WHERE type='trigger' AND (tbl_name IN ('p_stock','p_fifo') OR instr(lower(sql),'p_stock')>0 OR instr(lower(sql),'p_fifo')>0) ORDER BY name");
 for(const t of triggers){OK(/^[A-Za-z0-9_]+$/.test(t.name)&&typeof t.sql==='string','Unknown stock dependency');db.run('DROP TRIGGER "'+t.name+'"');}
 db.run(stockValueV14);db.run(fifoValueV14);
 for(const [table,cols] of [['p_stock',stockColumns+',line_idx'],['p_fifo',fifoColumns+',line_idx']]){
  db.run(`INSERT INTO ${table}_v14(${cols}) SELECT ${cols} FROM ${table}`);
  OK(db.rows(`SELECT ${cols} FROM ${table} EXCEPT SELECT ${cols} FROM ${table}_v14`).length===0&&db.rows(`SELECT ${cols} FROM ${table}_v14 EXCEPT SELECT ${cols} FROM ${table}`).length===0,'Historical exact value migration mismatch');
 }
 db.run('DROP TABLE p_fifo');db.run('DROP TABLE p_stock');db.run('ALTER TABLE p_stock_v14 RENAME TO p_stock');db.run('ALTER TABLE p_fifo_v14 RENAME TO p_fifo');
 for(const t of triggers)db.run(t.name==='p_doc_seal'?sealV14:t.sql);
 db.run('UPDATE p_schema_version SET version=14 WHERE slot=1');
}
// V15: a linked inverse of a sealed payment, never a free-form posting.
const reversiblePaymentKinds=REVERSIBLE_PAYMENTS.map(k=>"'"+k+"'").join(',');
const previousSealPredicate=sealV14.slice(sealV14.indexOf('WHEN')+4,sealV14.lastIndexOf(' BEGIN SELECT RAISE'));
const reversalPredicate=`OLD.sealed<>0 OR NEW.sealed<>1 OR NEW.tenant<>OLD.tenant OR NEW.id<>OLD.id OR NEW.kind<>OLD.kind OR NEW.date<>OLD.date OR NEW.payload<>OLD.payload OR NEW.result<>OLD.result
 OR json_valid(OLD.result)=0 OR json_valid(OLD.payload)=0
 OR json_extract(OLD.result,'$.id') IS NOT OLD.id OR json_extract(OLD.result,'$.kind') IS NOT OLD.kind OR json_extract(OLD.result,'$.date') IS NOT OLD.date
 OR json_extract(OLD.payload,'$.command.id') IS NOT OLD.id OR json_extract(OLD.payload,'$.command.date') IS NOT OLD.date OR json_extract(OLD.payload,'$.command.kind') IS NOT OLD.kind
 OR json_extract(OLD.result,'$.original') IS NOT json_extract(OLD.payload,'$.command.original') OR json_extract(OLD.result,'$.reason') IS NOT json_extract(OLD.payload,'$.command.reason')
 OR json_extract(OLD.payload,'$.policy.currency') IS NOT 'SAR' OR json_type(OLD.result,'$.reason') IS NOT 'text' OR length(trim(json_extract(OLD.result,'$.reason'))) NOT BETWEEN 1 AND 500
 OR json_type(OLD.result,'$.gl') IS NOT 'array' OR json_type(OLD.result,'$.pleRows') IS NOT 'array' OR json_type(OLD.result,'$.ple') IS NOT NULL
 OR json_type(OLD.result,'$.stock') NOT IN ('null') OR json_array_length(COALESCE(json_extract(OLD.result,'$.stocks'),'[]'))<>0 OR json_type(OLD.result,'$.returnLink') IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM p_doc src WHERE src.tenant=OLD.tenant AND src.id=json_extract(OLD.result,'$.original') AND src.sealed=1 AND src.date<=OLD.date AND src.kind IN (${reversiblePaymentKinds})
  AND src.kind IS json_extract(OLD.result,'$.originalKind') AND json_extract(OLD.result,'$.amountMinor') IS COALESCE(json_extract(src.result,'$.amountMinor'),ABS(json_extract(src.result,'$.ple.amountMinor')))
  AND json_extract(OLD.result,'$.direction') IS CASE WHEN src.kind='Credit Allocation' THEN 'Allocation' WHEN COALESCE(json_extract(src.result,'$.direction'),json_extract(src.result,'$.paymentType'),'Receive')='Receive' THEN 'Pay' ELSE 'Receive' END)
 OR json_type(OLD.result,'$.amountMinor') IS NOT 'integer' OR json_extract(OLD.result,'$.amountMinor')<=0
 OR (SELECT COUNT(*) FROM p_stock WHERE tenant=OLD.tenant AND id=OLD.id)<>0 OR (SELECT COUNT(*) FROM p_fifo WHERE tenant=OLD.tenant AND id=OLD.id)<>0 OR (SELECT COUNT(*) FROM p_return WHERE tenant=OLD.tenant AND id=OLD.id)<>0 OR (SELECT COUNT(*) FROM p_return_line WHERE tenant=OLD.tenant AND id=OLD.id)<>0
 OR (SELECT COUNT(*) FROM p_gl WHERE tenant=OLD.tenant AND id=OLD.id) IS NOT json_array_length(OLD.result,'$.gl')
 OR (SELECT COUNT(*) FROM p_gl WHERE tenant=OLD.tenant AND id=json_extract(OLD.result,'$.original')) IS NOT json_array_length(OLD.result,'$.gl')
 OR json_array_length(OLD.result,'$.gl') IS NOT CASE WHEN json_extract(OLD.result,'$.originalKind')='Credit Allocation' THEN 0 ELSE 2 END
 OR EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND (NOT EXISTS(SELECT 1 FROM p_gl src WHERE src.tenant=g.tenant AND src.id=json_extract(OLD.result,'$.original') AND src.idx=g.idx AND src.account=g.account AND src.debit=g.credit AND src.credit=g.debit)
  OR NOT EXISTS(SELECT 1 FROM json_each(OLD.result,'$.gl') j WHERE CAST(j.key AS INTEGER)=g.idx AND json_extract(j.value,'$.account') IS g.account AND json_extract(j.value,'$.debit') IS g.debit AND json_extract(j.value,'$.credit') IS g.credit)))
 OR json_array_length(OLD.result,'$.pleRows') NOT BETWEEN 1 AND 101
 OR (SELECT COUNT(*) FROM p_ple WHERE tenant=OLD.tenant AND id=OLD.id) IS NOT json_array_length(OLD.result,'$.pleRows')
 OR (SELECT COUNT(*) FROM p_ple WHERE tenant=OLD.tenant AND id=json_extract(OLD.result,'$.original')) IS NOT json_array_length(OLD.result,'$.pleRows')
 OR EXISTS(SELECT 1 FROM p_ple p WHERE p.tenant=OLD.tenant AND p.id=OLD.id AND (
  NOT EXISTS(SELECT 1 FROM p_ple src WHERE src.tenant=p.tenant AND src.id=json_extract(OLD.result,'$.original') AND src.invoice=p.invoice AND src.account=p.account AND src.amount=-p.amount)
  OR NOT EXISTS(SELECT 1 FROM json_each(OLD.result,'$.pleRows') j WHERE json_extract(j.value,'$.invoice') IS p.invoice AND json_extract(j.value,'$.account') IS p.account AND json_extract(j.value,'$.amountMinor') IS p.amount)
  OR NOT EXISTS(SELECT 1 FROM p_ple initial JOIN p_doc target ON target.tenant=initial.tenant AND target.id=initial.id AND target.sealed=1 WHERE initial.tenant=p.tenant AND initial.id=p.invoice AND initial.invoice=p.invoice AND initial.account=p.account
    AND (SELECT SUM(q.amount) FROM p_ple q WHERE q.tenant=p.tenant AND q.invoice=p.invoice) BETWEEN MIN(initial.amount,0) AND MAX(initial.amount,0)
    AND (SELECT SUM(q.amount) FROM p_ple q WHERE q.tenant=p.tenant AND q.invoice=p.invoice)-p.amount BETWEEN MIN(initial.amount,0) AND MAX(initial.amount,0))
  OR EXISTS(SELECT 1 FROM p_ple q JOIN p_doc d ON d.tenant=q.tenant AND d.id=q.id AND d.sealed=1 WHERE q.tenant=p.tenant AND q.invoice=p.invoice AND d.date>OLD.date)
 ))
`;
const sealV15=`CREATE TRIGGER p_doc_seal BEFORE UPDATE ON p_doc WHEN (OLD.kind<>'Payment Reversal' AND (${previousSealPredicate})) OR (OLD.kind='Payment Reversal' AND (${reversalPredicate})) BEGIN SELECT RAISE(ABORT,'Invalid journal seal'); END`;
const reversalIndex="CREATE UNIQUE INDEX p_payment_reversal_original ON p_doc(tenant,json_extract(result,'$.original')) WHERE kind='Payment Reversal'";
function migratePaymentReversal(db){
 const predicate=sealV14.slice(sealV14.indexOf(' OR json_valid(OLD.result)'),sealV14.lastIndexOf(' BEGIN SELECT RAISE')).replaceAll('OLD.','migrated_doc.');
 OK(db.rows(`SELECT migrated_doc.id FROM p_doc migrated_doc WHERE migrated_doc.sealed<>1 OR migrated_doc.kind='Payment Reversal'${predicate} LIMIT 1`).length===0,'Existing v14 posting snapshot failed migration integrity check');
 db.run('DROP TRIGGER p_doc_seal');db.run(sealV15);db.run(reversalIndex);db.run('UPDATE p_schema_version SET version=15 WHERE slot=1');
}
const priceNoteKinds="'Sales Credit Note','Sales Debit Note','Purchase Credit Note','Purchase Debit Note'";
const priceNoteSeal=`CREATE TRIGGER p_price_note_seal BEFORE UPDATE ON p_doc WHEN OLD.kind IN (${priceNoteKinds}) AND (
 OLD.sealed<>0 OR NEW.sealed<>1
 OR json_extract(OLD.result,'$.kind') IS NOT OLD.kind
 OR json_extract(OLD.result,'$.priceAdjustment') IS NOT 1
 OR json_extract(OLD.result,'$.original') IS NOT json_extract(OLD.payload,'$.command.original')
 OR json_extract(OLD.result,'$.reason') IS NOT json_extract(OLD.payload,'$.command.reason')
 OR json_extract(OLD.result,'$.direction') IS NOT json_extract(OLD.payload,'$.command.direction')
 OR OLD.kind IS NOT (CASE WHEN OLD.kind LIKE 'Sales %' THEN 'Sales ' ELSE 'Purchase ' END)||json_extract(OLD.payload,'$.command.direction')||' Note'
 OR json_array_length(OLD.result,'$.adjustmentLines') IS NOT json_array_length(OLD.payload,'$.command.lines')
 OR COALESCE(json_array_length(OLD.result,'$.adjustmentLines'),0) NOT BETWEEN 1 AND 100
 OR json_array_length(${stocksSQL})<>0
 OR NOT EXISTS(SELECT 1 FROM p_doc src WHERE src.tenant=OLD.tenant AND src.id=json_extract(OLD.result,'$.original') AND src.sealed=1 AND src.date<=OLD.date AND src.kind=CASE WHEN OLD.kind LIKE 'Sales %' THEN 'Sales Invoice' ELSE 'Purchase Invoice' END)
 OR NOT EXISTS(SELECT 1 FROM p_doc src WHERE src.tenant=OLD.tenant AND src.id=json_extract(OLD.result,'$.original') AND src.sealed=1 AND json_extract(src.payload,'$.policy.taxRate') IS json_extract(OLD.payload,'$.policy.taxRate') AND json_extract(src.payload,'$.policy.currency') IS json_extract(OLD.payload,'$.policy.currency') AND json_extract(src.payload,'$.policy.accounts') IS json_extract(OLD.payload,'$.policy.accounts'))
 OR json_extract(OLD.result,'$.ple.account') IS NOT json_extract(OLD.payload,CASE WHEN OLD.kind LIKE 'Sales %' THEN '$.policy.accounts.receivable' ELSE '$.policy.accounts.payable' END)
 OR ABS(json_extract(OLD.result,'$.calculation.taxMinor')) IS NOT (ABS(json_extract(OLD.result,'$.calculation.netMinor'))*json_extract(OLD.payload,'$.policy.taxRate')+5000)/10000
 OR json_extract(OLD.result,'$.calculation.netMinor') IS NOT (SELECT COALESCE(SUM(json_extract(l.value,'$.netMinor')),0) FROM json_each(OLD.result,'$.adjustmentLines') l)
 OR EXISTS(SELECT 1 FROM json_each(OLD.result,'$.adjustmentLines') l WHERE json_extract(l.value,'$.originalLineIndex') IS NOT json_extract(OLD.payload,'$.command.lines['||l.key||'].originalLineIndex') OR json_extract(l.value,'$.netMinor') IS NOT (CASE WHEN OLD.kind LIKE '%Credit Note' THEN -1 ELSE 1 END)*json_extract(OLD.payload,'$.command.lines['||l.key||'].netMinor'))
 OR json_extract(OLD.result,'$.calculation.totalMinor') IS NOT json_extract(OLD.result,'$.calculation.netMinor')+json_extract(OLD.result,'$.calculation.taxMinor')
 OR (CASE WHEN OLD.kind LIKE '%Credit Note' THEN -1 ELSE 1 END)*json_extract(OLD.result,'$.calculation.netMinor')<=0
 OR (CASE WHEN OLD.kind LIKE '%Credit Note' THEN -1 ELSE 1 END)*json_extract(OLD.result,'$.calculation.taxMinor')<0
 OR json_extract(OLD.result,'$.ple.invoice') IS NOT OLD.id
 OR json_extract(OLD.result,'$.ple.amountMinor') IS NOT json_extract(OLD.result,'$.calculation.totalMinor')
 OR json_array_length(OLD.result,'$.gl') IS NOT CASE WHEN json_extract(OLD.result,'$.calculation.taxMinor')<>0 THEN 3 ELSE 2 END
 OR NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.result,'$.ple.account') AND (CASE WHEN OLD.kind LIKE 'Sales %' THEN g.debit-g.credit ELSE g.credit-g.debit END)=json_extract(OLD.result,'$.calculation.totalMinor'))
 OR NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,CASE WHEN OLD.kind LIKE 'Sales %' THEN '$.policy.accounts.revenue' ELSE '$.policy.accounts.expense' END) AND (CASE WHEN OLD.kind LIKE 'Sales %' THEN g.credit-g.debit ELSE g.debit-g.credit END)=json_extract(OLD.result,'$.calculation.netMinor'))
 OR (json_extract(OLD.result,'$.calculation.taxMinor')<>0 AND NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,CASE WHEN OLD.kind LIKE 'Sales %' THEN '$.policy.accounts.outputTax' ELSE '$.policy.accounts.inputTax' END) AND (CASE WHEN OLD.kind LIKE 'Sales %' THEN g.credit-g.debit ELSE g.debit-g.credit END)=json_extract(OLD.result,'$.calculation.taxMinor')))
 ) BEGIN SELECT RAISE(ABORT,'Invalid price adjustment seal'); END`;
const priceNoteSealV2=priceNoteSeal
 .replace("OR json_array_length("+stocksSQL+")<>0","OR (json_extract(OLD.result,'$.stockCostAdjustment') IS NOT 1 AND json_array_length("+stocksSQL+")<>0)")
 .replace("OR json_array_length(OLD.result,'$.gl') IS NOT CASE WHEN json_extract(OLD.result,'$.calculation.taxMinor')<>0 THEN 3 ELSE 2 END","OR (json_extract(OLD.result,'$.stockCostAdjustment') IS NOT 1 AND json_array_length(OLD.result,'$.gl') IS NOT CASE WHEN json_extract(OLD.result,'$.calculation.taxMinor')<>0 THEN 3 ELSE 2 END)")
 .replace("OR NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,CASE WHEN OLD.kind LIKE 'Sales %' THEN '$.policy.accounts.revenue' ELSE '$.policy.accounts.expense' END) AND (CASE WHEN OLD.kind LIKE 'Sales %' THEN g.credit-g.debit ELSE g.debit-g.credit END)=json_extract(OLD.result,'$.calculation.netMinor'))","OR (json_extract(OLD.result,'$.stockCostAdjustment') IS NOT 1 AND NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,CASE WHEN OLD.kind LIKE 'Sales %' THEN '$.policy.accounts.revenue' ELSE '$.policy.accounts.expense' END) AND (CASE WHEN OLD.kind LIKE 'Sales %' THEN g.credit-g.debit ELSE g.debit-g.credit END)=json_extract(OLD.result,'$.calculation.netMinor')))");
OK(priceNoteSealV2!==priceNoteSeal,'Stock cost note seal construction mismatch');
// V3: a credit may take its exact share of the tax still on the invoice.
const priceNoteSealV3=priceNoteSealV2.replace("OR ABS(json_extract(OLD.result,'$.calculation.taxMinor')) IS NOT (ABS(json_extract(OLD.result,'$.calculation.netMinor'))*json_extract(OLD.payload,'$.policy.taxRate')+5000)/10000","OR (json_type(OLD.result,'$.taxShare') IS NULL AND ABS(json_extract(OLD.result,'$.calculation.taxMinor')) IS NOT (ABS(json_extract(OLD.result,'$.calculation.netMinor'))*json_extract(OLD.payload,'$.policy.taxRate')+5000)/10000)\n OR (json_type(OLD.result,'$.taxShare') IS NOT NULL AND (OLD.kind NOT LIKE '%Credit Note' OR (ABS(json_extract(OLD.result,'$.calculation.taxMinor'))<=json_extract(OLD.result,'$.taxShare.remainingTaxMinor') AND ABS(json_extract(OLD.result,'$.calculation.netMinor'))<=json_extract(OLD.result,'$.taxShare.remainingNetMinor') AND (ABS(json_extract(OLD.result,'$.calculation.netMinor'))<json_extract(OLD.result,'$.taxShare.remainingNetMinor') OR ABS(json_extract(OLD.result,'$.calculation.taxMinor'))=json_extract(OLD.result,'$.taxShare.remainingTaxMinor'))) IS NOT 1))");
OK(priceNoteSealV3!==priceNoteSealV2,'Price note tax seal construction mismatch');
const stockNoteSeal=`CREATE TRIGGER p_stock_note_seal BEFORE UPDATE ON p_doc WHEN (
 (EXISTS(SELECT 1 FROM p_stock s WHERE s.tenant=OLD.tenant AND s.id=OLD.id AND s.quantity=0) AND json_extract(OLD.result,'$.stockCostAdjustment') IS NOT 1)
 OR (json_extract(OLD.result,'$.stockCostAdjustment') IS 1 AND (
  OLD.kind NOT IN ('Purchase Credit Note','Purchase Debit Note')
  OR json_type(OLD.result,'$.costAllocation') IS NOT 'array' OR json_array_length(OLD.result,'$.costAllocation')<1
  OR EXISTS(SELECT 1 FROM p_stock s WHERE s.tenant=OLD.tenant AND s.id=OLD.id AND (s.quantity<>0 OR s.value_diff=0 OR (SELECT COUNT(*) FROM json_each(OLD.result,'$.costAllocation') a,json_each(a.value,'$.stockIndices') i WHERE i.value=s.line_idx)<>1))
  OR EXISTS(SELECT 1 FROM json_each(OLD.result,'$.adjustmentLines') l WHERE (json_extract(OLD.payload,'$.policy.items['||json_extract(l.value,'$.originalLineIndex')||'].stock')=1) IS NOT EXISTS(SELECT 1 FROM json_each(OLD.result,'$.costAllocation') c WHERE json_extract(c.value,'$.originalLineIndex')=json_extract(l.value,'$.originalLineIndex')))
  OR EXISTS(SELECT 1 FROM json_each(OLD.result,'$.costAllocation') c WHERE
   json_extract(c.value,'$.netMinor') IS NOT (SELECT json_extract(l.value,'$.netMinor') FROM json_each(OLD.result,'$.adjustmentLines') l WHERE json_extract(l.value,'$.originalLineIndex')=json_extract(c.value,'$.originalLineIndex'))
   OR json_extract(c.value,'$.inventoryMinor') IS NOT (SELECT COALESCE(SUM(s.value_diff),0) FROM json_each(c.value,'$.stockIndices') i JOIN p_stock s ON s.tenant=OLD.tenant AND s.id=OLD.id AND s.line_idx=i.value)
   OR json_array_length(c.value,'$.stockIndices') IS NOT (SELECT COUNT(*) FROM json_each(c.value,'$.stockIndices') i JOIN p_stock s ON s.tenant=OLD.tenant AND s.id=OLD.id AND s.line_idx=i.value)
   OR json_extract(c.value,'$.netMinor') IS NOT json_extract(c.value,'$.inventoryMinor')+(SELECT COALESCE(SUM(json_extract(e.value,'$.amountMinor')),0) FROM json_each(c.value,'$.expenses') e)
   OR EXISTS(SELECT 1 FROM json_each(c.value,'$.expenses') e WHERE json_type(e.value,'$.amountMinor') IS NOT 'integer' OR json_extract(e.value,'$.account') IN (json_extract(OLD.payload,'$.policy.accounts.inventory'),json_extract(OLD.payload,'$.policy.accounts.payable'),json_extract(OLD.payload,'$.policy.accounts.inputTax')))
  )
  OR (SELECT COALESCE(SUM(value_diff),0) FROM p_stock WHERE tenant=OLD.tenant AND id=OLD.id) IS NOT (SELECT COALESCE(SUM(debit-credit),0) FROM p_gl WHERE tenant=OLD.tenant AND id=OLD.id AND account=json_extract(OLD.payload,'$.policy.accounts.inventory'))
  OR EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account NOT IN (json_extract(OLD.payload,'$.policy.accounts.inventory'),json_extract(OLD.payload,'$.policy.accounts.payable'),json_extract(OLD.payload,'$.policy.accounts.inputTax')) AND g.debit-g.credit IS NOT (
   (SELECT COALESCE(SUM(json_extract(e.value,'$.amountMinor')),0) FROM json_each(OLD.result,'$.costAllocation') c,json_each(c.value,'$.expenses') e WHERE json_extract(e.value,'$.account')=g.account)
   +CASE WHEN g.account=json_extract(OLD.payload,'$.policy.accounts.expense') THEN (SELECT COALESCE(SUM(json_extract(l.value,'$.netMinor')),0) FROM json_each(OLD.result,'$.adjustmentLines') l WHERE json_extract(OLD.payload,'$.policy.items['||json_extract(l.value,'$.originalLineIndex')||'].stock')=0) ELSE 0 END
  ))
  OR (SELECT COALESCE(SUM(g.debit-g.credit),0) FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account NOT IN (json_extract(OLD.payload,'$.policy.accounts.payable'),json_extract(OLD.payload,'$.policy.accounts.inputTax'))) IS NOT json_extract(OLD.result,'$.calculation.netMinor')
 ))
 ) BEGIN SELECT RAISE(ABORT,'Invalid stock cost note seal'); END`;
const allocatedBillingSeal=`CREATE TRIGGER p_allocated_billing_seal BEFORE UPDATE ON p_doc WHEN (json_type(OLD.payload,'$.command.priceAllocation') IS NOT NULL OR (json_extract(OLD.result,'$.allocatedConsideration') IS 1 AND json_type(OLD.payload,'$.command.billingOrder') IS NOT NULL)) AND (
 json_type(OLD.payload,'$.command.priceAllocation') IS NOT 'array' OR OLD.kind<>'Sales Invoice' OR json_extract(OLD.result,'$.allocatedConsideration') IS NOT 1
 OR json_array_length(OLD.payload,'$.command.priceAllocation') IS NOT json_array_length(OLD.result,'$.calculation.lines')
 OR EXISTS(SELECT 1 FROM json_each(OLD.payload,'$.command.priceAllocation') p WHERE
  json_type(p.value,'$.netMinor') IS NOT 'integer' OR json_extract(p.value,'$.netMinor')<0
  OR json_extract(p.value,'$.quantity') IS NOT CAST(json_extract(OLD.payload,'$.command.lines['||p.key||'].quantity') AS INTEGER)
  OR json_extract(p.value,'$.netMinor') IS NOT json_extract(OLD.result,'$.calculation.lines['||p.key||'].netMinor')
  OR json_extract(p.value,'$.netMinor') IS NOT json_extract(OLD.result,'$.calculation.lines['||p.key||'].amountMinor')
  OR json_extract(p.value,'$.afterQuantity') IS NOT json_extract(p.value,'$.billedQuantity')+json_extract(p.value,'$.quantity')
  OR json_extract(p.value,'$.afterNetMinor') IS NOT json_extract(p.value,'$.billedNetMinor')+json_extract(p.value,'$.netMinor')
  OR json_extract(p.value,'$.afterQuantity')>json_extract(p.value,'$.ordered')
  OR json_extract(p.value,'$.afterNetMinor')>json_extract(p.value,'$.originalNetMinor'))
 OR json_extract(OLD.result,'$.calculation.netMinor') IS NOT (SELECT COALESCE(SUM(json_extract(p.value,'$.netMinor')),0) FROM json_each(OLD.payload,'$.command.priceAllocation') p)
 OR json_extract(OLD.result,'$.calculation.discountMinor') IS NOT 0
 OR json_extract(OLD.result,'$.calculation.taxMinor') IS NOT (json_extract(OLD.result,'$.calculation.netMinor')*json_extract(OLD.payload,'$.policy.taxRate')+5000)/10000
 OR json_extract(OLD.result,'$.calculation.totalMinor') IS NOT json_extract(OLD.result,'$.calculation.netMinor')+json_extract(OLD.result,'$.calculation.taxMinor')
 ) BEGIN SELECT RAISE(ABORT,'Invalid allocated billing seal'); END`;
// V2: the tax of a partial bill may be its exact share of the order's tax.
const allocatedBillingSealV2=allocatedBillingSeal.replace("OR json_extract(OLD.result,'$.calculation.taxMinor') IS NOT (json_extract(OLD.result,'$.calculation.netMinor')*json_extract(OLD.payload,'$.policy.taxRate')+5000)/10000","OR (json_type(OLD.result,'$.taxShare') IS NULL AND json_extract(OLD.result,'$.calculation.taxMinor') IS NOT (json_extract(OLD.result,'$.calculation.netMinor')*json_extract(OLD.payload,'$.policy.taxRate')+5000)/10000)\n OR (json_type(OLD.result,'$.taxShare') IS NOT NULL AND (json_extract(OLD.result,'$.calculation.taxMinor') NOT BETWEEN 0 AND MAX(0,json_extract(OLD.result,'$.taxShare.baseTaxMinor')-json_extract(OLD.result,'$.taxShare.priorTaxMinor')) OR json_extract(OLD.result,'$.taxShare.priorNetMinor')+json_extract(OLD.result,'$.calculation.netMinor')>json_extract(OLD.result,'$.taxShare.baseNetMinor') OR (json_extract(OLD.result,'$.taxShare.priorNetMinor')+json_extract(OLD.result,'$.calculation.netMinor')=json_extract(OLD.result,'$.taxShare.baseNetMinor') AND json_extract(OLD.result,'$.calculation.taxMinor')<>MAX(0,json_extract(OLD.result,'$.taxShare.baseTaxMinor')-json_extract(OLD.result,'$.taxShare.priorTaxMinor')))) IS NOT 0)");
OK(allocatedBillingSealV2!==allocatedBillingSeal,'Allocated tax seal construction mismatch');
function initializeAllocatedBillingGuard(db){
 const actual=db.rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='p_allocated_billing_seal'")[0]?.sql;
 if(actual===undefined){OK(!db.rows("SELECT 1 FROM p_doc WHERE json_type(payload,'$.command.priceAllocation') IS NOT NULL LIMIT 1").length,'Missing allocated billing guard');db.run(allocatedBillingSealV2);}
 else if(actual===allocatedBillingSeal){db.run('DROP TRIGGER p_allocated_billing_seal');db.run(allocatedBillingSealV2);}
 else OK(actual===allocatedBillingSealV2,'Allocated billing guard mismatch');
}
// Exact purchase receipt/cost witnesses are protected separately from the
// historical sales-only allocated consideration trigger.
const purchaseCostSeal=`CREATE TRIGGER p_purchase_cost_seal BEFORE UPDATE ON p_doc WHEN (
 (OLD.kind='Purchase Receipt' AND EXISTS(SELECT 1 FROM json_each(OLD.payload,'$.command.lines') l WHERE json_type(l.value,'$.netMinor') IS NOT NULL AND (json_type(l.value,'$.netMinor') IS NOT 'integer' OR json_extract(l.value,'$.netMinor')<0 OR json_extract(l.value,'$.rateMinor') IS NOT (2*json_extract(l.value,'$.netMinor')+CAST(json_extract(l.value,'$.quantity') AS INTEGER))/(2*CAST(json_extract(l.value,'$.quantity') AS INTEGER)))))
 OR ((json_type(OLD.payload,'$.command.purchaseCosts') IS NOT NULL OR json_type(OLD.payload,'$.purchaseCosts') IS NOT NULL OR json_extract(OLD.result,'$.purchaseConsideration') IS 1) AND (
  OLD.kind NOT IN ('Purchase Invoice','Purchase Return') OR json_extract(OLD.result,'$.purchaseConsideration') IS NOT 1
  OR COALESCE(json_type(OLD.payload,'$.command.purchaseCosts'),json_type(OLD.payload,'$.purchaseCosts')) IS NOT 'array'
  OR json(COALESCE(json_extract(OLD.payload,'$.command.purchaseCosts'),json_extract(OLD.payload,'$.purchaseCosts'))) IS NOT json(json_extract(OLD.result,'$.purchaseCosts'))
  OR json_array_length(OLD.result,'$.purchaseCosts') IS NOT json_array_length(OLD.result,'$.calculation.lines')
  OR EXISTS(SELECT 1 FROM json_each(OLD.result,'$.purchaseCosts') c WHERE
   json_array_length(c.value,'$.links') IS NOT json_array_length(OLD.payload,CASE WHEN OLD.kind='Purchase Invoice' THEN '$.command.allocations['||c.key||'].links' ELSE '$.creditAllocations['||c.key||'].links' END)
   OR json_extract(c.value,CASE WHEN OLD.kind='Purchase Invoice' THEN '$.lineIndex' ELSE '$.orderLineIndex' END) IS NOT json_extract(OLD.payload,CASE WHEN OLD.kind='Purchase Invoice' THEN '$.command.allocations['||c.key||'].lineIndex' ELSE '$.creditAllocations['||c.key||'].orderLineIndex' END)
   OR (SELECT COALESCE(SUM(json_extract(k.value,'$.netMinor')),0) FROM json_each(c.value,'$.links') k) IS NOT ABS(json_extract(OLD.result,'$.calculation.lines['||c.key||'].netMinor'))
   OR EXISTS(SELECT 1 FROM json_each(c.value,'$.links') k WHERE
    json_type(k.value,'$.netMinor') IS NOT 'integer' OR json_extract(k.value,'$.netMinor')<0
    OR json_extract(k.value,'$.doc') IS NOT json_extract(OLD.payload,CASE WHEN OLD.kind='Purchase Invoice' THEN '$.command.allocations['||c.key||'].links['||k.key||'].doc' ELSE '$.creditAllocations['||c.key||'].links['||k.key||'].doc' END)
    OR json_extract(k.value,'$.quantity') IS NOT json_extract(OLD.payload,CASE WHEN OLD.kind='Purchase Invoice' THEN '$.command.allocations['||c.key||'].links['||k.key||'].quantity' ELSE '$.creditAllocations['||c.key||'].links['||k.key||'].quantity' END)
   )
  )
  OR (SELECT COALESCE(SUM(ABS(json_extract(l.value,'$.netMinor'))),0) FROM json_each(OLD.result,'$.calculation.lines') l) IS NOT ABS(json_extract(OLD.result,'$.calculation.netMinor'))
 ))
 ) BEGIN SELECT RAISE(ABORT,'Invalid purchase cost seal'); END`;
function initializePurchaseCostGuard(db){
 const actual=db.rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='p_purchase_cost_seal'")[0]?.sql;
 if(actual===undefined){OK(!db.rows("SELECT 1 FROM p_doc d WHERE json_type(d.payload,'$.command.purchaseCosts') IS NOT NULL OR json_type(d.payload,'$.purchaseCosts') IS NOT NULL OR (d.kind='Purchase Receipt' AND EXISTS(SELECT 1 FROM json_each(d.payload,'$.command.lines') l WHERE json_type(l.value,'$.netMinor') IS NOT NULL)) LIMIT 1").length,'Missing purchase cost guard');db.run(purchaseCostSeal);}
 else OK(actual===purchaseCostSeal,'Purchase cost guard mismatch');
}
function initializePriceNoteGuard(db){
 const actual=db.rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='p_price_note_seal'")[0]?.sql;
 if(actual===undefined){OK(!db.rows(`SELECT 1 FROM p_doc WHERE kind IN (${priceNoteKinds}) LIMIT 1`).length,'Missing price note integrity guard');db.run(priceNoteSealV3);}
 else if(actual===priceNoteSeal||actual===priceNoteSealV2){db.run('DROP TRIGGER p_price_note_seal');db.run(priceNoteSealV3);}
 else OK(actual===priceNoteSealV3,'Price note integrity guard mismatch');
 const stockActual=db.rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='p_stock_note_seal'")[0]?.sql;
 if(stockActual===undefined){OK(!db.rows("SELECT 1 FROM p_doc WHERE json_extract(result,'$.stockCostAdjustment')=1 LIMIT 1").length,'Missing stock note integrity guard');db.run(stockNoteSeal);}
 else OK(stockActual===stockNoteSeal,'Stock note integrity guard mismatch');
}
const inclusiveRoundingSeal=`CREATE TRIGGER p_inclusive_rounding_seal BEFORE UPDATE ON p_doc WHEN (json_type(OLD.result,'$.calculation.roundingMinor') IS NOT NULL OR json_type(OLD.payload,'$.roundingAccount') IS NOT NULL) AND (
 OLD.kind NOT IN ('Sales Invoice','Sales Return') OR (OLD.kind='Sales Invoice' AND json_extract(OLD.payload,'$.command.included') IS NOT 1) OR (OLD.kind='Sales Return' AND NOT EXISTS(SELECT 1 FROM p_doc source WHERE source.tenant=OLD.tenant AND source.id=json_extract(OLD.payload,'$.original') AND source.sealed=1 AND source.kind='Sales Invoice' AND json_extract(source.payload,'$.command.included')=1)) OR json_type(OLD.result,'$.calculation.roundingMinor') IS NOT 'integer' OR ABS(json_extract(OLD.result,'$.calculation.roundingMinor')) NOT BETWEEN 1 AND 5
 OR json_type(OLD.payload,'$.roundingAccount') IS NOT 'text' OR json_extract(OLD.result,'$.calculation.subtotalMinor') IS NOT json_extract(OLD.result,'$.calculation.totalMinor') OR json_extract(OLD.result,'$.calculation.totalMinor') IS NOT json_extract(OLD.result,'$.calculation.netMinor')+json_extract(OLD.result,'$.calculation.taxMinor')+json_extract(OLD.result,'$.calculation.roundingMinor')
 OR (SELECT COUNT(*) FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,'$.roundingAccount'))<>1
 OR NOT EXISTS(SELECT 1 FROM p_gl g WHERE g.tenant=OLD.tenant AND g.id=OLD.id AND g.account=json_extract(OLD.payload,'$.roundingAccount') AND (CASE WHEN OLD.kind LIKE 'Sales %' THEN g.credit-g.debit ELSE g.debit-g.credit END)=json_extract(OLD.result,'$.calculation.roundingMinor'))
 ) BEGIN SELECT RAISE(ABORT,'Invalid inclusive rounding seal'); END`;
const inclusiveReturnSeal=`CREATE TRIGGER p_inclusive_return_allocation_seal BEFORE UPDATE ON p_doc WHEN json_type(OLD.payload,'$.inclusiveReturnAllocation') IS NOT NULL AND (OLD.kind<>'Sales Return' OR json_extract(OLD.payload,'$.inclusiveReturnAllocation') IS NOT 1 OR NOT EXISTS(SELECT 1 FROM p_doc source WHERE source.tenant=OLD.tenant AND source.id=json_extract(OLD.payload,'$.original') AND source.sealed=1 AND source.kind='Sales Invoice' AND json_extract(source.payload,'$.command.included')=1) OR json_extract(OLD.result,'$.calculation.subtotalMinor') IS NOT json_extract(OLD.result,'$.calculation.totalMinor') OR json_extract(OLD.result,'$.calculation.totalMinor') IS NOT json_extract(OLD.result,'$.calculation.netMinor')+json_extract(OLD.result,'$.calculation.taxMinor')+COALESCE(json_extract(OLD.result,'$.calculation.roundingMinor'),0)) BEGIN SELECT RAISE(ABORT,'Invalid inclusive return allocation seal'); END`;
function initializeInclusiveRoundingGuard(db){const actual=db.rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='p_inclusive_rounding_seal'")[0]?.sql;if(actual===undefined){OK(!db.rows("SELECT 1 FROM p_doc WHERE json_type(result,'$.calculation.roundingMinor') IS NOT NULL OR json_type(payload,'$.roundingAccount') IS NOT NULL LIMIT 1").length,'Missing inclusive rounding guard');db.run(inclusiveRoundingSeal);}else OK(actual===inclusiveRoundingSeal,'Inclusive rounding integrity guard mismatch');const marker=db.rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='p_inclusive_return_allocation_seal'")[0]?.sql;if(marker===undefined){OK(!db.rows("SELECT 1 FROM p_doc WHERE json_type(payload,'$.inclusiveReturnAllocation') IS NOT NULL LIMIT 1").length,'Missing inclusive return allocation guard');db.run(inclusiveReturnSeal);}else OK(marker===inclusiveReturnSeal,'Inclusive return allocation integrity guard mismatch');}
export function initializePosting(db){
 return db.transaction(()=>{
 const versionResult=(()=>{
  db.run('CREATE TABLE IF NOT EXISTS p_schema_version(slot INTEGER PRIMARY KEY CHECK(slot=1),version INTEGER NOT NULL CHECK(version>0)) STRICT');
  const version=db.rows('SELECT version FROM p_schema_version WHERE slot=1')[0]?.version;
  OK(version===undefined||version===1||version===2||version===3||version===4||version===5||version===6||version===7||version===8||version===9||version===10||version===postingVersion||version===12||version===13||version===14||version===15,'Unsupported posting schema version');
  const actual=()=>db.rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='p_doc_seal'")[0]?.sql;
  if(version===15){OK(actual()===sealV15&&db.rows("SELECT sql FROM sqlite_master WHERE type='index' AND name='p_payment_reversal_original'")[0]?.sql===reversalIndex,'Payment reversal integrity guard mismatch');return version;}
  if(version===14){OK(actual()===sealV14,'Posting seal definition mismatch');return version;}
  if(version===13){OK(actual()===sealV13,'Posting seal definition mismatch');return version;}
  if(version===12){OK(actual()===sealV12,'Posting seal definition mismatch');return version;}
  if(version===postingVersion){
   OK(actual()===sealV11,'Posting seal definition mismatch');
   return version;
  }
  if(version===10){OK(actual()===sealV10,'Posting seal definition mismatch');migrateAdvanceSchema(db);db.run('UPDATE p_schema_version SET version=? WHERE slot=1',postingVersion);return postingVersion;}
  if(version===9){OK(actual()===sealV9,'Posting seal definition mismatch');migrateRefundSchema(db);migrateAdvanceSchema(db);db.run('UPDATE p_schema_version SET version=? WHERE slot=1',postingVersion);return postingVersion;}
  if(version===8){OK(actual()===sealV8,'Posting seal definition mismatch');migrateAllocationSchema(db);migrateRefundSchema(db);migrateAdvanceSchema(db);db.run('UPDATE p_schema_version SET version=? WHERE slot=1',postingVersion);return postingVersion;}
  if(version===7){OK(actual()===sealV7,'Posting seal definition mismatch');migratePhysicalReturnSchema(db);migrateAllocationSchema(db);migrateRefundSchema(db);migrateAdvanceSchema(db);db.run('UPDATE p_schema_version SET version=? WHERE slot=1',postingVersion);return postingVersion;}
  if(version===6){OK(actual()===sealV6,'Posting seal definition mismatch');migrateCreditSchema(db);migratePhysicalReturnSchema(db);migrateAllocationSchema(db);migrateRefundSchema(db);migrateAdvanceSchema(db);db.run('UPDATE p_schema_version SET version=? WHERE slot=1',postingVersion);return postingVersion;}
  if(version===5){OK(actual()===sealV5,'Posting seal definition mismatch');migratePhysicalSchema(db);migrateCreditSchema(db);migratePhysicalReturnSchema(db);migrateAllocationSchema(db);migrateRefundSchema(db);migrateAdvanceSchema(db);db.run('UPDATE p_schema_version SET version=? WHERE slot=1',postingVersion);return postingVersion;}
  if(version===4){OK(actual()===sealV4,'Posting seal definition mismatch');migrateTransferSchema(db);migratePhysicalSchema(db);migrateCreditSchema(db);migratePhysicalReturnSchema(db);migrateAllocationSchema(db);migrateRefundSchema(db);migrateAdvanceSchema(db);db.run('UPDATE p_schema_version SET version=? WHERE slot=1',postingVersion);return postingVersion;}
  if(version===3){
   OK(actual()===sealV3,'Posting seal definition mismatch');migrateStockEntrySchema(db);migrateTransferSchema(db);migratePhysicalSchema(db);migrateCreditSchema(db);migratePhysicalReturnSchema(db);migrateAllocationSchema(db);migrateRefundSchema(db);migrateAdvanceSchema(db);db.run('UPDATE p_schema_version SET version=? WHERE slot=1',postingVersion);return postingVersion;
  }
  if(version===2)OK(actual()===sealV2,'Posting seal definition mismatch');
  else{
   if(version===1)OK(actual()===sealV1.replace(' IF NOT EXISTS',''),'Posting seal definition mismatch');
   else for(const s of schemas)db.run(s);
   validateLegacyPosting(db);
   migrateStockRows(db);
  }
  migrateReturnRows(db);migrateStockEntrySchema(db);migrateTransferSchema(db);migratePhysicalSchema(db);migrateCreditSchema(db);migratePhysicalReturnSchema(db);migrateAllocationSchema(db);migrateRefundSchema(db);migrateAdvanceSchema(db);
  if(version!==undefined)db.run('UPDATE p_schema_version SET version=? WHERE slot=1',postingVersion);
  else db.run('INSERT INTO p_schema_version(slot,version) VALUES(1,?)',postingVersion);
  return postingVersion;
 })();
 if(versionResult===11)migratePriceNoteAllocation(db);
 if(versionResult<13)migrateExactTransfer(db);
 if(versionResult<14)migrateStockValueRows(db);
 if(versionResult<15)migratePaymentReversal(db);
 initializePriceNoteGuard(db);initializeAllocatedBillingGuard(db);initializePurchaseCostGuard(db);initializeInclusiveRoundingGuard(db);
 return 15;
 });
}
function authority(a,cap,date){
 OK(a&&id(a.tenant)&&Array.isArray(a.capabilities)&&a.capabilities.includes(cap),"Permission denied");
 OK(iso(date)>=iso(a.openFrom)&&date<=iso(a.openTo),"Posting period closed");
 return a;
}
function currency(a){OK(a.currency==="SAR","Unsupported currency");}
function account(a,name){const s=a.accounts[name];OK(typeof s==="string"&&s.length>0&&s.length<=256,"Missing authorized account");return s;}
function stockState(db,a,item,warehouse){
 return db.rows("SELECT id,line_idx,seq,date,balance_qty,balance_value,rate FROM p_stock WHERE tenant=? AND item=? AND warehouse=? ORDER BY seq DESC LIMIT 1",a.tenant,item,warehouse)[0];
}
function existing(db,a,doc,payload){
 const row=db.rows("SELECT payload,result,sealed FROM p_doc WHERE tenant=? AND id=?",a.tenant,doc)[0];
 if(!row)return null;
 OK(row.sealed===1&&row.payload===payload,"Document ID conflict");
 return {...JSON.parse(row.result),replayed:true};
}
function persist(db,a,doc,kind,date,payload,result){
 if(result.returnLink)assertPriceNoteReturnCompatible(db,a,result);
 const debit=result.gl.reduce((n,r)=>add(n,r.debit),0),credit=result.gl.reduce((n,r)=>add(n,r.credit),0);
 OK(debit===credit&&(debit>0||(kind==="Credit Allocation"||kind==="Payment Reversal"&&result.originalKind==="Credit Allocation"||['Stock Entry','Delivery Note','Purchase Receipt','Delivery Return','Purchase Receipt Return'].includes(kind)&&result.valueMinor===0&&(result.originalValueMinor??0)===0||kind==="Stock Entry"&&result.purpose==="Material Transfer")&&result.gl.length===0),"Unbalanced journal");
 db.run("INSERT INTO p_doc VALUES(?,?,?,?,?,?,0)",a.tenant,doc,kind,date,payload,JSON.stringify(result));
 result.gl.forEach((r,i)=>db.run("INSERT INTO p_gl VALUES(?,?,?,?,?,?)",a.tenant,doc,i,r.account,r.debit,r.credit));
 OK(!(result.ple&&result.pleRows),'Invalid payment ledger shape');
 if(result.ple)db.run("INSERT INTO p_ple VALUES(?,?,?,?,?)",a.tenant,doc,result.ple.invoice,result.ple.account,result.ple.amountMinor);
 for(const p of result.pleRows??[])db.run("INSERT INTO p_ple VALUES(?,?,?,?,?)",a.tenant,doc,p.invoice,p.account,p.amountMinor);
 for(const s of result.stocks??(result.stock?[result.stock]:[])){
  const idx=s.lineIndex??0;
  db.run("INSERT INTO p_stock VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",a.tenant,doc,s.item,s.warehouse,s.seq,date,s.quantity,s.balanceQty,s.valueDiffMinor,s.balanceValueMinor,s.rateMinor,idx);
  if(s.fifo)db.run("INSERT INTO p_fifo VALUES(?,?,?,?,?,?,?,?)",a.tenant,doc,s.item,s.warehouse,JSON.stringify(s.fifo.layers),s.balanceQty,s.balanceValueMinor,idx);
 }
 if(result.returnLink){
  db.run("INSERT INTO p_return VALUES(?,?,?,?,?)",a.tenant,doc,result.returnLink.original,result.returnLink.quantity??null,result.returnLink.absoluteTotalMinor);
  for(const l of result.returnLink.lines??[])db.run("INSERT INTO p_return_line VALUES(?,?,?,?)",a.tenant,doc,l.originalLineIndex,l.quantityMicros);
 }
 db.run("UPDATE p_doc SET sealed=1 WHERE tenant=? AND id=?",a.tenant,doc);
 return {...result,replayed:false};
}
export function postReferencePaymentReversal(db,a,command){
 authority(a,'payment:reverse',command.date);currency(a);
 OK(command&&Object.keys(command).sort().join(',')==='date,id,original,reason'&&id(command.id)&&id(command.original)&&command.id!==command.original&&typeof command.reason==='string'&&command.reason===command.reason.trim()&&command.reason.length>=1&&command.reason.length<=500&&!/[\u0000-\u001f\u007f]/.test(command.reason),'Invalid payment reversal command');
 const payload=JSON.stringify({command:{id:command.id,kind:'Payment Reversal',date:command.date,original:command.original,reason:command.reason},policy:{currency:a.currency}});
 return db.transaction(()=>{
  const prior=existing(db,a,command.id,payload);if(prior)return prior;
  const source=db.rows('SELECT * FROM p_doc WHERE tenant=? AND id=? AND sealed=1',a.tenant,command.original)[0];
  OK(source&&REVERSIBLE_PAYMENTS.includes(source.kind),'Invalid payment reversal source');
  OK(!db.rows("SELECT 1 FROM p_doc WHERE tenant=? AND kind='Payment Reversal' AND json_extract(result,'$.original')=?",a.tenant,source.id).length,'Payment already reversed');
  const r=JSON.parse(source.result),gl=db.rows('SELECT account,debit,credit FROM p_gl WHERE tenant=? AND id=? ORDER BY idx',a.tenant,source.id),pleRows=db.rows('SELECT invoice,account,amount amountMinor FROM p_ple WHERE tenant=? AND id=? ORDER BY invoice',a.tenant,source.id);
  const lookup=invoice=>{const target=db.rows('SELECT d.sealed,d.date,p.account,p.amount initialMinor,(SELECT SUM(q.amount) FROM p_ple q WHERE q.tenant=d.tenant AND q.invoice=d.id) currentMinor FROM p_doc d JOIN p_ple p ON p.tenant=d.tenant AND p.id=d.id AND p.invoice=d.id WHERE d.tenant=? AND d.id=?',a.tenant,invoice)[0];OK(!db.rows('SELECT 1 FROM p_ple p JOIN p_doc d ON d.tenant=p.tenant AND d.id=p.id WHERE p.tenant=? AND p.invoice=? AND d.sealed=1 AND d.date>? LIMIT 1',a.tenant,invoice,command.date).length,'Reversal date precedes a later settlement');return target;};
  const p=planPaymentReversal({...source,amountMinor:r.amountMinor??Math.abs(r.ple?.amountMinor),gl,pleRows},command.date,lookup);
  const direction=source.kind==='Credit Allocation'?'Allocation':(r.direction??r.paymentType??'Receive')==='Receive'?'Pay':'Receive';
  return persist(db,a,command.id,'Payment Reversal',command.date,payload,{id:command.id,kind:'Payment Reversal',date:command.date,original:source.id,originalKind:source.kind,reason:command.reason,direction,...p,stock:null});
 });
}
function line(acc,debit,credit){cents(debit);cents(credit);OK((debit>0)!==(credit>0),"Zero or contradictory posting");return {account:acc,debit,credit};}
function roundingAccount(a,calc){if(!calc.roundingMinor)return null;const name=a.resolveRoundingAccount?.();OK(a.allowInclusiveRounding===true&&typeof name==='string'&&name.length<=256&&!Object.values(a.accounts).includes(name),'Missing authorized invoice rounding account');return name;}
function roundingGL(gl,calc,label,sales,returned=false){if(!calc.roundingMinor)return;const delta=calc.roundingMinor*(sales?-1:1)*(returned?-1:1);gl.push(line(label,Math.max(delta,0),Math.max(-delta,0)));}
function roundingPayload(base,label){return JSON.stringify({...base,...(label?{roundingAccount:label}:{})});}
function appendInvoiceGL(gl,a,calc,sales,stockPurchaseMinor,party,vat){
 if(sales){
  gl.push(line(party,calc.totalMinor,0),line(account(a,"revenue"),0,calc.netMinor));
  if(calc.taxMinor)gl.push(line(vat,0,calc.taxMinor));
 }else{
  cents(stockPurchaseMinor);OK(stockPurchaseMinor<=calc.netMinor,"Invalid inventory receipt total");
  if(stockPurchaseMinor)gl.push(line(account(a,"inventory"),stockPurchaseMinor,0));
  if(calc.netMinor-stockPurchaseMinor)gl.push(line(account(a,"expense"),calc.netMinor-stockPurchaseMinor,0));
  gl.push(line(party,0,calc.totalMinor));
  if(calc.taxMinor)gl.push(line(vat,calc.taxMinor,0));
 }
}
// Shared single/multi-line stock valuation. The stream cache carries only
// transaction-local calculated balances; persistent evidence is written once
// by persist(), together with the complete journal and sealed snapshot.
function computeStock(db,a,{item,warehouse,quantity,itemPolicy,netMinor,date,sales,purchaseReturnRateMinor},stream){
 OK(itemPolicy.wholeUnit&&typeof quantity==="string"&&/^\d+$/.test(quantity)&&Number.isSafeInteger(Number(quantity))&&Number(quantity)>0,"Unsupported stock quantity");
 const q=Number(quantity),key=item+"\0"+warehouse;
 const prev=stream?.get(key)??stockState(db,a,item,warehouse);
 OK(!prev||date>=prev.date,"Backdated valuation not supported");
 let stock;
 if(itemPolicy.valuationMethod==="FIFO"){
  let layers=[];
  if(prev){
   const state=prev.fifo?{queue:JSON.stringify(prev.fifo.layers),balance_qty:prev.balance_qty,balance_value:prev.balance_value}:db.rows("SELECT queue,balance_qty,balance_value FROM p_fifo WHERE tenant=? AND id=? AND line_idx=?",a.tenant,prev.id,prev.line_idx)[0];
   OK(state&&state.balance_qty===prev.balance_qty&&state.balance_value===prev.balance_value,"Missing authoritative FIFO queue");
   layers=JSON.parse(state.queue);
   const totals=fifoExactTotals(layers);
   OK(totals.quantity===prev.balance_qty&&totals.value===prev.balance_value,"FIFO queue snapshot mismatch");
  }
  OK(sales||Number.isSafeInteger(netMinor)&&netMinor>=0,"Invalid exact receipt valuation");
  const fifo=stepFifoExact(layers,{quantity:sales?-q:q,receiptValueMinor:sales?undefined:netMinor,purchaseReturnRateMinor});
  let rateMinor=fifo.displayRateMinor;
  if(fifo.balanceQty===0){
   // Native stock_ledger retains the previous precise valuation rate and
   // represents the empty queue as [[0, rate]]. Internally [] is the same
   // zero-quantity queue; keep its exact prior rate ratio separately.
   OK(prev&&prev.balance_qty>0&&prev.rate>=0,"Missing previous closing valuation");
   fifo.retainedValuationNumerator=prev.balance_value;
   fifo.retainedValuationDenominator=prev.balance_qty;
   rateMinor=prev.rate;
  }
  stock={item,warehouse,seq:(prev?.seq||0)+1,quantity:sales?-q:q,balanceQty:fifo.balanceQty,rateMinor,balanceValueMinor:fifo.balanceValueMinor,valueDiffMinor:fifo.valueDiffMinor,fifo};
 }else{
  const oldQty=prev?.balance_qty||0,oldValue=prev?.balance_value||0;
  let rate,valueDiff,balanceQty,balanceValue;
  if(sales){
   OK(prev&&oldQty>=q,"Insufficient stock");
   rate=prev.rate;OK(oldValue===cents(oldQty*rate),"Unproven valuation state");
   valueDiff=-cents(q*rate);balanceQty=oldQty-q;balanceValue=oldValue+valueDiff;
  }else{
   OK(netMinor%q===0,"Fractional inventory valuation not supported");
   rate=netMinor/q;OK(rate>0&&(!oldQty||prev.rate===rate),"Mixed-cost valuation requires native contract");
   valueDiff=netMinor;balanceQty=oldQty+q;balanceValue=add(oldValue,valueDiff);
  }
  OK(Number.isSafeInteger(balanceQty)&&balanceQty>=0&&balanceValue===cents(balanceQty*rate),"Inventory valuation mismatch");
  stock={item,warehouse,seq:(prev?.seq||0)+1,quantity:sales?-q:q,balanceQty,rateMinor:rate,balanceValueMinor:balanceValue,valueDiffMinor:valueDiff};
 }
 if(stream)stream.set(key,{seq:stock.seq,date,balance_qty:stock.balanceQty,balance_value:stock.balanceValueMinor,rate:stock.rateMinor,fifo:stock.fifo});
 return stock;
}
function warehouseAllowed(a,policy,warehouse){
 const allowed=a.authorizedWarehouses??policy.warehouses??[policy.warehouse];
 return Array.isArray(allowed)&&allowed.includes(warehouse);
}
function appendCOGS(gl,a,stockCost){if(stockCost)gl.push(line(account(a,"expense"),stockCost,0),line(account(a,"inventory"),0,stockCost));}
// Native stock ledger/GL contract: material receipt increases inventory at
// the supplied whole-unit valuation rate; material issue consumes exact FIFO
// layers. No sale, purchase, tax or PLE is fabricated. One chosen difference
// account is authorized server-side, never accepted as a raw GL label.
// Same-company, same-inventory-account transfer. Both warehouse legs share
// the actual FIFO stream with source invoices; no fictitious GL or PLE.
export function postReferenceStockTransfer(db,a,command){
 OK(command&&typeof command==='object'&&!Array.isArray(command),'Invalid stock transfer');
 const {id:doc,date,purpose,lines}=command;id(doc);authority(a,'stock:post',date);currency(a);
 OK(Object.keys(command).every(k=>['id','date','purpose','lines'].includes(k))&&purpose==='Material Transfer'&&Array.isArray(lines)&&lines.length>0&&lines.length<=100,'Invalid stock transfer input');
 for(const l of lines){
  OK(l&&typeof l==='object'&&!Array.isArray(l)&&Object.keys(l).every(k=>['item','fromWarehouse','toWarehouse','quantity'].includes(k)),'Invalid transfer line');
  const item=id(l.item),from=id(l.fromWarehouse),to=id(l.toWarehouse),policy=a.items[item];
  OK(from!==to&&policy?.stock&&policy.wholeUnit&&policy.valuationMethod==='FIFO'&&warehouseAllowed(a,policy,from)&&warehouseAllowed(a,policy,to),'Unauthorized stock transfer warehouses');
  OK(typeof l.quantity==='string'&&/^\d+$/.test(l.quantity)&&Number.isSafeInteger(Number(l.quantity))&&Number(l.quantity)>0,'Invalid stock transfer quantity');
 }
 const payload=JSON.stringify({command:{doc,date,purpose,lines:lines.map(l=>({item:l.item,fromWarehouse:l.fromWarehouse,toWarehouse:l.toWarehouse,quantity:l.quantity}))},policy:{currency:a.currency,inventory:account(a,'inventory'),items:lines.map(l=>a.items[l.item])}});
 return db.transaction(()=>{
  const prior=existing(db,a,doc,payload);if(prior)return prior;
  const stream=new Map(),stocks=[];let amount=0;
  for(const [idx,l] of lines.entries()){
   const out=computeStock(db,a,{item:l.item,warehouse:l.fromWarehouse,itemPolicy:a.items[l.item],quantity:l.quantity,netMinor:0,date,sales:true},stream);
   const value=cents(-out.valueDiffMinor);OK(value>=0,'Invalid transfer valuation');
   const incoming=computeStock(db,a,{item:l.item,warehouse:l.toWarehouse,itemPolicy:a.items[l.item],quantity:l.quantity,netMinor:value,date,sales:false},stream);
   OK(incoming.valueDiffMinor===value&&out.quantity+incoming.quantity===0,'Transfer value reconciliation failed');
   amount=add(amount,value);stocks.push({...out,lineIndex:idx*2},{...incoming,lineIndex:idx*2+1});
  }
  return persist(db,a,doc,'Stock Entry',date,payload,{id:doc,kind:'Stock Entry',date,purpose,gl:[],stocks,stock:null,valueMinor:amount});
 });
}
export function postReferenceStockEntry(db,a,command){
 if(command?.purpose==='Material Transfer')return postReferenceStockTransfer(db,a,command);
 OK(command&&typeof command==='object'&&!Array.isArray(command),'Invalid stock entry');
 const {id:doc,date,purpose,lines}=command;id(doc);authority(a,'stock:post',date);currency(a);
 OK(Object.keys(command).every(k=>['id','date','purpose','lines'].includes(k))&&['Material Receipt','Material Issue'].includes(purpose)&&Array.isArray(lines)&&lines.length>0&&lines.length<=100,'Invalid stock entry input');
 const receipt=purpose==='Material Receipt',inventory=account(a,'inventory'),difference=account(a,'stockDifference');
 OK(inventory!==difference,'Invalid stock difference account');
 for(const l of lines){
  OK(l&&typeof l==='object'&&!Array.isArray(l)&&Object.keys(l).every(k=>['item','warehouse','quantity','rateMinor'].includes(k)),'Invalid stock entry line');
  const item=id(l.item),warehouse=id(l.warehouse),policy=a.items[item];
  OK(policy?.stock&&policy.wholeUnit&&policy.valuationMethod==='FIFO'&&warehouseAllowed(a,policy,warehouse),'Unauthorized stock item or warehouse');
  OK(typeof l.quantity==='string'&&/^\d+$/.test(l.quantity)&&Number.isSafeInteger(Number(l.quantity))&&Number(l.quantity)>0,'Invalid stock entry quantity');
  if(receipt){cents(l.rateMinor);cents(Number(l.quantity)*l.rateMinor);}
  else OK(l.rateMinor===undefined,'Issue cost must be calculated from FIFO');
 }
 const payload=JSON.stringify({command:{doc,date,purpose,lines:lines.map(l=>receipt?{item:l.item,warehouse:l.warehouse,quantity:l.quantity,rateMinor:l.rateMinor}:{item:l.item,warehouse:l.warehouse,quantity:l.quantity})},policy:{currency:a.currency,inventory,difference,items:lines.map(l=>a.items[l.item])}});
 return db.transaction(()=>{
  const prior=existing(db,a,doc,payload);if(prior)return prior;
  const stream=new Map(),stocks=[];let amount=0;
  for(const [idx,l] of lines.entries()){
   const s=computeStock(db,a,{item:l.item,warehouse:l.warehouse,itemPolicy:a.items[l.item],quantity:l.quantity,netMinor:receipt?Number(l.quantity)*l.rateMinor:0,date,sales:!receipt},stream);
   stocks.push({...s,lineIndex:idx});amount=add(amount,Math.abs(s.valueDiffMinor));
  }
  const gl=amount===0?[]:receipt?[line(inventory,amount,0),line(difference,0,amount)]:[line(difference,amount,0),line(inventory,0,amount)];
  return persist(db,a,doc,'Stock Entry',date,payload,{id:doc,kind:'Stock Entry',date,purpose,gl,stocks,stock:null,valueMinor:amount});
 });
}
// Called only inside the trusted order fulfillment transaction. Order prices
// and authorization come from the server, not the client. Billing is separate.
export function postReferencePhysicalFulfillment(db,a,command){
 OK(command&&typeof command==='object'&&!Array.isArray(command),'Invalid physical document');
 const {id:doc,kind,date,order,lines}=command;id(doc);id(order);authority(a,'fulfillment:post',date);currency(a);
 OK(Object.keys(command).every(k=>['id','kind','date','order','lines'].includes(k))&&['Delivery Note','Purchase Receipt'].includes(kind)&&Array.isArray(lines)&&lines.length>0&&lines.length<=100,'Invalid physical document input');
 const receipt=kind==='Purchase Receipt',inventory=account(a,'inventory'),counterAccount=account(a,receipt?'stockReceivedNotBilled':'expense');
 OK(inventory!==counterAccount,'Invalid physical counter account');
 const seen=new Set();
 for(const l of lines){
  OK(l&&typeof l==='object'&&!Array.isArray(l)&&Object.keys(l).every(k=>['lineIndex','item','warehouse','quantity','rateMinor','netMinor'].includes(k))&&Number.isInteger(l.lineIndex)&&l.lineIndex>=0&&l.lineIndex<100&&!seen.has(l.lineIndex),'Invalid physical order line');
  seen.add(l.lineIndex);
  const item=id(l.item),warehouse=id(l.warehouse),policy=a.items[item];
  OK(policy?.stock&&policy.wholeUnit&&policy.valuationMethod==='FIFO'&&warehouseAllowed(a,policy,warehouse),'Unauthorized physical item or warehouse');
  OK(typeof l.quantity==='string'&&/^\d+$/.test(l.quantity)&&Number.isSafeInteger(Number(l.quantity))&&Number(l.quantity)>0,'Invalid physical quantity');
  if(receipt){cents(l.rateMinor);if(l.netMinor===undefined)cents(Number(l.quantity)*l.rateMinor);else OK(cents(l.netMinor)>=0&&l.rateMinor===cumulativeMinor(l.netMinor,Number(l.quantity),1),'Invalid exact receipt cost');}
  else OK(l.rateMinor===undefined&&l.netMinor===undefined,'Delivery cost must come from FIFO');
 }
 const payload=JSON.stringify({command:{doc,kind,date,order,lines:lines.map(l=>receipt?{lineIndex:l.lineIndex,item:l.item,warehouse:l.warehouse,quantity:l.quantity,rateMinor:l.rateMinor,...(l.netMinor!==undefined?{netMinor:l.netMinor}:{})}:{lineIndex:l.lineIndex,item:l.item,warehouse:l.warehouse,quantity:l.quantity})},policy:{currency:a.currency,inventory,counterAccount,items:lines.map(l=>a.items[l.item])}});
 return db.transaction(()=>{
  const prior=existing(db,a,doc,payload);if(prior)return prior;
  const stream=new Map(),stocks=[];let amount=0;
  for(const [idx,l] of lines.entries()){
   const stock=computeStock(db,a,{item:l.item,warehouse:l.warehouse,itemPolicy:a.items[l.item],quantity:l.quantity,netMinor:receipt?(l.netMinor??Number(l.quantity)*l.rateMinor):0,date,sales:!receipt},stream);
   stocks.push({...stock,lineIndex:idx});amount=add(amount,Math.abs(stock.valueDiffMinor));
  }
  const gl=amount===0?[]:receipt?[line(inventory,amount,0),line(counterAccount,0,amount)]:[line(counterAccount,amount,0),line(inventory,0,amount)];
  return persist(db,a,doc,kind,date,payload,{id:doc,kind,date,order,gl,stocks,stock:null,valueMinor:amount});
 });
}
// Invoice already delivered/received goods: bill only the proven linked
// quantities, without any second inventory movement or COGS posting. Current
// bounded contract is whole-unit stock, tax exclusive, no document discount,
// exact original receipt unit price. Independent invoice tax is calculated
// with the established native rounding kernel, not prorated from the order.
function physicalSourceUsage(db,a,order,source,lineIndex,sales){
 const used=db.rows(`SELECT COALESCE(SUM(CAST(json_extract(k.value,'$.quantity') AS INTEGER)),0) qty FROM p_doc d,json_each(d.payload,'$.command.allocations') a,json_each(a.value,'$.links') k WHERE d.tenant=? AND d.kind=? AND d.sealed=1 AND json_extract(d.payload,'$.command.billingOrder')=? AND json_extract(a.value,'$.lineIndex')=? AND json_extract(k.value,'$.doc')=?`,a.tenant,sales?'Sales Invoice':'Purchase Invoice',order,lineIndex,source)[0].qty;
 const credited=db.rows(`SELECT COALESCE(SUM(CAST(json_extract(k.value,'$.quantity') AS INTEGER)),0) qty FROM p_doc d,json_each(d.payload,'$.creditAllocations') a,json_each(a.value,'$.links') k WHERE d.tenant=? AND d.kind=? AND d.sealed=1 AND json_extract(d.payload,'$.creditMode')='financial-cancel' AND json_extract(d.payload,'$.creditOrder')=? AND json_extract(a.value,'$.orderLineIndex')=? AND json_extract(k.value,'$.doc')=?`,a.tenant,sales?'Sales Return':'Purchase Return',order,lineIndex,source)[0].qty;
 const returned=db.rows(`SELECT COALESCE(SUM(CAST(json_extract(l.value,'$.quantity') AS INTEGER)),0) qty FROM p_doc d,json_each(d.payload,'$.command.lines') l WHERE d.tenant=? AND d.kind=? AND d.sealed=1 AND json_extract(d.payload,'$.command.returnAgainst')=? AND json_extract(l.value,'$.lineIndex')=?`,a.tenant,sales?'Delivery Return':'Purchase Receipt Return',source,lineIndex)[0].qty;
 OK(used>=credited&&returned>=0,'Invalid physical source usage');
 return {billed:used-credited,returned};
}
// Derive remaining quantity AND value from prior immutable bills, exact
// credits and physical returns for a specific original receipt row.
function purchaseSourceBalance(db,a,order,source,index){
 const d=db.rows("SELECT payload,result FROM p_doc WHERE tenant=? AND id=? AND kind='Purchase Receipt' AND sealed=1",a.tenant,source)[0];
 OK(d,'Unknown purchase receipt cost');const req=JSON.parse(d.payload),result=JSON.parse(d.result),pos=req.command.lines.findIndex(l=>l.lineIndex===index),line=req.command.lines[pos],stock=result.stocks[pos];
 OK(line&&stock&&req.command.order===order&&stock.quantity===Number(line.quantity)&&stock.valueDiffMinor>=0,'Invalid receipt valuation source');
 let quantity=stock.quantity,value=stock.valueDiffMinor;
 const bills=db.rows("SELECT payload FROM p_doc WHERE tenant=? AND kind='Purchase Invoice' AND sealed=1 AND json_extract(payload,'$.command.billingOrder')=?",a.tenant,order);
 for(const r of bills){const p=JSON.parse(r.payload).command;for(const [i,x] of p.allocations.entries())if(x.lineIndex===index)for(const l of x.links.filter(k=>k.doc===source)){
  const exact=p.purchaseCosts?.[i]?.links.find(k=>k.doc===source);OK(!p.purchaseCosts||exact&&exact.quantity===l.quantity,'Invalid billed purchase cost');
  quantity-=l.quantity;value-=exact?exact.netMinor:l.quantity*line.rateMinor;
 }}
 const credits=db.rows("SELECT payload FROM p_doc WHERE tenant=? AND kind='Purchase Return' AND sealed=1 AND json_extract(payload,'$.creditOrder')=?",a.tenant,order);
 for(const r of credits){const p=JSON.parse(r.payload);for(const [i,x] of p.creditAllocations.entries())if(x.orderLineIndex===index)for(const l of x.links.filter(k=>k.doc===source)){
  const exact=p.purchaseCosts?.[i]?.links.find(k=>k.doc===source);OK(!p.purchaseCosts||exact&&exact.quantity===l.quantity,'Invalid credited purchase cost');
  quantity+=l.quantity;value+=exact?exact.netMinor:l.quantity*line.rateMinor;
 }}
 for(const r of db.rows("SELECT result FROM p_doc WHERE tenant=? AND kind='Purchase Receipt Return' AND sealed=1 AND json_extract(payload,'$.command.returnAgainst')=?",a.tenant,source)){
  for(const l of JSON.parse(r.result).returnLines.filter(l=>l.lineIndex===index)){quantity-=l.quantity;value-=l.originalValueMinor;}
 }
 const usage=physicalSourceUsage(db,a,order,source,index,false);
 OK(quantity===stock.quantity-usage.billed-usage.returned&&Number.isSafeInteger(value)&&value>=0&&(quantity!==0||value===0),'Purchase receipt cost does not reconcile');
 return {quantity,value,sourceQuantity:stock.quantity,sourceValue:stock.valueDiffMinor,exact:Object.hasOwn(line,'netMinor'),line};
}
// A physical return is never an invoice credit. The already-billed quantity
// must first be explicitly financially cancelled. The original outgoing
// average determines a delivery return; receipt return prefers its original
// inward rate and uses the native FIFO fallback with a separate variance.
export function postReferencePhysicalReturn(db,a,command){
 OK(command&&typeof command==='object'&&!Array.isArray(command),'Invalid physical return');
 const {id:doc,date,original,lines,reason}=command;id(doc);id(original);authority(a,'fulfillment:physical-return',date);currency(a);
 OK(Object.keys(command).every(k=>['id','date','original','lines','reason'].includes(k))&&typeof reason==='string'&&reason.trim()===reason&&reason.length>0&&reason.length<=256&&!/[\u0000-\u001f\u007f]/.test(reason)&&Array.isArray(lines)&&lines.length>0&&lines.length<=100,'Invalid physical return input');
 const requested=lines.map(r=>{OK(r&&Object.keys(r).length===2&&Number.isInteger(r.lineIndex)&&Number.isSafeInteger(r.quantity)&&r.quantity>0,'Invalid physical return line');return {lineIndex:r.lineIndex,quantity:r.quantity};}).sort((x,y)=>x.lineIndex-y.lineIndex);
 return db.transaction(()=>{
  const source=db.rows('SELECT kind,date,payload,result FROM p_doc WHERE tenant=? AND id=? AND sealed=1',a.tenant,original)[0];
  OK(source&&['Delivery Note','Purchase Receipt'].includes(source.kind)&&date>=source.date,'Invalid original physical document');
  const sales=source.kind==='Delivery Note',kind=sales?'Delivery Return':'Purchase Receipt Return',req=JSON.parse(source.payload),previous=JSON.parse(source.result),order=req.command.order;
  const inventory=account(a,'inventory'),counterAccount=account(a,sales?'expense':'stockReceivedNotBilled'),varianceAccount=sales?null:account(a,'expense');
  OK(req.policy.inventory===inventory&&req.policy.counterAccount===counterAccount&&req.policy.currency===a.currency&&inventory!==counterAccount&&(sales||varianceAccount!==inventory&&varianceAccount!==counterAccount),'Original physical accounting policy differs');
  const replay=db.rows('SELECT payload,result,sealed FROM p_doc WHERE tenant=? AND id=?',a.tenant,doc)[0];
  if(replay){const p=JSON.parse(replay.payload).command;OK(replay.sealed===1&&p?.returnAgainst===original&&p.date===date&&p.reason===reason&&JSON.stringify(p.lines.map(l=>({lineIndex:l.lineIndex,quantity:Number(l.quantity)})))===JSON.stringify(requested),'Document ID conflict');return {...JSON.parse(replay.result),replayed:true};}
  const plan=planPhysicalReturn(req.command.lines,previous.stocks,requested,i=>physicalSourceUsage(db,a,order,original,i,sales),({line:l,stock,usage,quantity})=>{
   if(sales){const q=Math.abs(stock.quantity),value=Math.abs(stock.valueDiffMinor);return cumulativeMinor(value,q,usage.returned+quantity)-cumulativeMinor(value,q,usage.returned);}
   const b=purchaseSourceBalance(db,a,order,original,l.lineIndex);return allocateReceiptCost(b.quantity,b.value,quantity);
  });
  for(const l of plan){const policy=a.items[l.item];OK(policy?.stock&&policy.wholeUnit&&policy.valuationMethod==='FIFO'&&JSON.stringify(policy)===JSON.stringify(req.policy.items[l.sourceIndex])&&warehouseAllowed(a,policy,l.warehouse),'Original physical item policy differs');}
  const payload=JSON.stringify({command:{doc,kind,date,order,returnAgainst:original,reason,lines:plan.map(l=>({lineIndex:l.lineIndex,sourceIndex:l.sourceIndex,item:l.item,warehouse:l.warehouse,quantity:String(l.quantity),rateMinor:l.rateMinor,...(l.sourceValueMinor!==undefined?{sourceValueMinor:l.sourceValueMinor,netMinor:l.originalValueMinor}:{})}))},policy:{currency:a.currency,inventory,counterAccount,varianceAccount,items:plan.map(l=>a.items[l.item])}});
  const stream=new Map(),stocks=[],returnLines=[];let actual=0,commercial=0;
  for(const [idx,l] of plan.entries()){
   const movement=computeStock(db,a,{item:l.item,warehouse:l.warehouse,itemPolicy:a.items[l.item],quantity:String(l.quantity),netMinor:l.originalValueMinor,date,sales:!sales,purchaseReturnRateMinor:sales?undefined:l.sourceValueMinor!==undefined?{numerator:l.sourceValueMinor,denominator:Number(req.command.lines[l.sourceIndex].quantity)}:l.rateMinor},stream);
   const amount=cents(Math.abs(movement.valueDiffMinor));actual=add(actual,amount);commercial=add(commercial,l.originalValueMinor);
   stocks.push({...movement,lineIndex:idx});returnLines.push({...l,actualValueMinor:amount});
  }
  const variance=actual-commercial,gl=[];if(sales){if(actual)gl.push(line(inventory,actual,0));if(commercial)gl.push(line(counterAccount,0,commercial));}else{if(commercial)gl.push(line(counterAccount,commercial,0));if(actual)gl.push(line(inventory,0,actual));}
  OK(!sales||variance===0,'Delivery return value reconciliation failed');
  if(variance)gl.push(line(varianceAccount,Math.max(variance,0),Math.max(-variance,0)));
  return persist(db,a,doc,kind,date,payload,{id:doc,kind,date,order,original,reason,gl,stocks,stock:null,valueMinor:actual,originalValueMinor:commercial,varianceMinor:variance,returnLines});
 });
}
export function postReferenceFulfillmentBilling(db,a,command){
 OK(command&&typeof command==='object'&&!Array.isArray(command),'Invalid fulfillment invoice');
 const {id:doc,kind,date,order,lines,allocations,priceAllocation}=command;id(doc);id(order);authority(a,'fulfillment:bill',date);currency(a);
 OK(Object.keys(command).every(k=>['id','kind','date','order','lines','allocations','priceAllocation'].includes(k))&&['Sales Invoice','Purchase Invoice'].includes(kind)&&Array.isArray(lines)&&lines.length>0&&lines.length<=100&&Array.isArray(allocations)&&allocations.length===lines.length,'Invalid fulfillment invoice input');
 const sales=kind==='Sales Invoice',sourceKind=sales?'Delivery Note':'Purchase Receipt',taxRate=a.taxRateBps,party=account(a,sales?'receivable':'payable'),vat=account(a,sales?'outputTax':'inputTax'),counterAccount=account(a,sales?'revenue':'stockReceivedNotBilled');
 OK(new Set([party,vat,counterAccount]).size===3&&counterAccount!==account(a,'inventory'),'Invalid fulfillment accounts');
 const seen=new Set();
 for(const [idx,l] of lines.entries()){
  OK(l&&Object.keys(l).every(k=>['item','warehouse','quantity','unitPrice'].includes(k))&&Object.keys(l).length===4&&typeof l.quantity==='string'&&/^\d+$/.test(l.quantity)&&Number.isSafeInteger(Number(l.quantity))&&Number(l.quantity)>0,'Invalid billing line');
  const item=id(l.item),warehouse=id(l.warehouse),policy=a.items[item],alloc=allocations[idx];
  OK(policy?.stock&&policy.wholeUnit&&policy.valuationMethod==='FIFO'&&warehouseAllowed(a,policy,warehouse),'Unauthorized billing item');
  OK(alloc&&Object.keys(alloc).length===2&&Number.isInteger(alloc.lineIndex)&&alloc.lineIndex>=0&&alloc.lineIndex<100&&!seen.has(alloc.lineIndex)&&Array.isArray(alloc.links)&&alloc.links.length>0&&alloc.links.length<=1000,'Invalid billing allocation');seen.add(alloc.lineIndex);
  OK(alloc.links.every(x=>x&&Object.keys(x).length===2&&typeof x.doc==='string'&&Number.isSafeInteger(x.quantity)&&x.quantity>0)&&new Set(alloc.links.map(x=>x.doc)).size===alloc.links.length&&alloc.links.reduce((n,x)=>n+x.quantity,0)===Number(l.quantity),'Invalid billing source quantity');
 }
 OK(allocations.reduce((n,x)=>n+x.links.length,0)<=1000,'Unsupported billing source link count');
 OK(priceAllocation===undefined||sales&&Array.isArray(priceAllocation)&&priceAllocation.length===lines.length&&priceAllocation.every((p,i)=>p.quantity===Number(lines[i].quantity)),'Invalid allocated sale billing evidence');
 const base={command:{doc,kind,date,lines,discount:'0',included:false,billingOrder:order,allocations,...(priceAllocation?{priceAllocation}:{})},policy:{taxRate,accounts:a.accounts,items:lines.map(l=>a.items[l.item]),currency:a.currency,counterAccount}};
 return db.transaction(()=>{
  const found=db.rows('SELECT payload,result,sealed FROM p_doc WHERE tenant=? AND id=?',a.tenant,doc)[0];
  if(found){const p=JSON.parse(found.payload);delete p.command.purchaseCosts;OK(found.sealed===1&&JSON.stringify(p)===JSON.stringify(base),'Document ID conflict');return {...JSON.parse(found.result),replayed:true};}
  const balances=new Map();let exactPurchase=false;
  if(!sales)for(const alloc of allocations)for(const link of alloc.links){const balance=purchaseSourceBalance(db,a,order,link.doc,alloc.lineIndex);balances.set(link.doc+'|'+alloc.lineIndex,balance);exactPurchase||=balance.exact;}
  const purchaseCosts=exactPurchase?allocations.map(alloc=>({lineIndex:alloc.lineIndex,links:alloc.links.map(link=>{const b=balances.get(link.doc+'|'+alloc.lineIndex);return {...link,netMinor:allocateReceiptCost(b.quantity,b.value,link.quantity)};})})):null;
  const {calc,share}=withTaxShare(purchaseCosts?purchaseCostCalculation(purchaseCosts,taxRate):priceAllocation?allocatedBillingCalculation(priceAllocation,taxRate):calculateReferenceInvoice({lines,wholeUnit:true,taxRateBps:taxRate,discount:'0',included:false}),a.taxBase);
  OK(calc.netMinor>0&&calc.totalMinor>0,'Zero invoice not supported');
  const payload=JSON.stringify({...base,command:{...base.command,...(purchaseCosts?{purchaseCosts}:{})}});
  for(const [idx,alloc] of allocations.entries()){
   const l=lines[idx],unit=calc.lines[idx].unitMinor;
   for(const link of alloc.links){
    const sr=db.rows('SELECT kind,date,payload FROM p_doc WHERE tenant=? AND id=? AND sealed=1',a.tenant,id(link.doc))[0];
    OK(sr?.kind===sourceKind&&date>=sr.date,'Invalid or future fulfillment reference');
    const src=JSON.parse(sr.payload),row=src.command.lines.find(x=>x.lineIndex===alloc.lineIndex);
    OK(src.command.order===order&&row&&row.item===l.item&&row.warehouse===l.warehouse&&(!sales&&(purchaseCosts||row.rateMinor===unit)&&src.policy.counterAccount===counterAccount||sales),'Original fulfillment values differ');
    const usage=physicalSourceUsage(db,a,order,link.doc,alloc.lineIndex,sales);
    OK(usage.billed+usage.returned+link.quantity<=Number(row.quantity),'Billing exceeds source fulfillment quantity');
   }
  }

  const gl=sales?[line(party,calc.totalMinor,0),line(counterAccount,0,calc.netMinor)]:[line(counterAccount,calc.netMinor,0),line(party,0,calc.totalMinor)];
  if(calc.taxMinor)gl.push(sales?line(vat,0,calc.taxMinor):line(vat,calc.taxMinor,0));
  return persist(db,a,doc,kind,date,payload,{id:doc,kind,date,billingOrder:order,...(priceAllocation?{allocatedConsideration:true}:{}),...(purchaseCosts?{purchaseConsideration:true,purchaseCosts}:{}),calculation:calc,gl,ple:{invoice:doc,account:party,amountMinor:calc.totalMinor},stock:null,...(share?{taxShare:share}:{})});
 });
}
// Financial cancellation only, with explicit reason. The original physical
// receipt/delivery and COGS remain untouched; the original billed source
// quantity becomes eligible for a later replacement invoice. Purchase notes
// reverse the original receipt-clearing account, never invent a stock return.
export function postReferenceFulfillmentCredit(db,a,command){
 OK(command&&typeof command==='object'&&!Array.isArray(command),'Invalid fulfillment credit');
 const {id:doc,date,original,lines,reason}=command;id(doc);id(original);authority(a,'fulfillment:credit',date);currency(a);
 OK(Object.keys(command).every(k=>['id','date','original','lines','reason'].includes(k))&&typeof reason==='string'&&reason.trim()===reason&&reason.length>0&&reason.length<=256&&!/[\u0000-\u001f\u007f]/.test(reason)&&Array.isArray(lines)&&lines.length>0&&lines.length<=100,'Invalid fulfillment credit input');
 const requested=lines.map(l=>{OK(l&&Object.keys(l).length===2&&Number.isInteger(l.originalLineIndex)&&l.originalLineIndex>=0&&typeof l.quantity==='string','Invalid credit line');return {originalLineIndex:l.originalLineIndex,quantity:l.quantity};}).sort((x,y)=>x.originalLineIndex-y.originalLineIndex);
 return db.transaction(()=>{
  const source=db.rows('SELECT kind,date,payload,result FROM p_doc WHERE tenant=? AND id=? AND sealed=1',a.tenant,original)[0];
  OK(source&&['Sales Invoice','Purchase Invoice'].includes(source.kind)&&date>=source.date,'Invalid original invoice');
  const req=JSON.parse(source.payload),previous=JSON.parse(source.result),old=req.command,policy=req.policy;
  OK(old?.billingOrder&&Array.isArray(old.allocations)&&Array.isArray(old.lines)&&policy&&policy.taxRate===a.taxRateBps&&policy.currency===a.currency&&JSON.stringify(policy.accounts)===JSON.stringify(a.accounts),'Original fulfillment invoice policy differs');
  const sales=source.kind==='Sales Invoice',kind=sales?'Sales Return':'Purchase Return',party=account(a,sales?'receivable':'payable'),vat=account(a,sales?'outputTax':'inputTax'),counter=policy.counterAccount;
  OK(counter===account(a,sales?'revenue':'stockReceivedNotBilled'),'Original fulfillment counter account differs');
  const existingNote=db.rows('SELECT payload,result,sealed FROM p_doc WHERE tenant=? AND id=?',a.tenant,doc)[0];
  if(existingNote){const p=JSON.parse(existingNote.payload);OK(existingNote.sealed===1&&p.creditMode==='financial-cancel'&&p.original===original&&p.date===date&&p.reason===reason&&JSON.stringify(p.lines)===JSON.stringify(requested),'Document ID conflict');return {...JSON.parse(existingNote.result),replayed:true};}
  const prior=db.rows('SELECT d.payload,d.result,d.date FROM p_return h JOIN p_doc d ON h.tenant=d.tenant AND h.id=d.id WHERE h.tenant=? AND h.original=? ORDER BY d.rowid',a.tenant,original).map(r=>({...r,payload:JSON.parse(r.payload),result:JSON.parse(r.result)}));
  OK(prior.every(r=>r.payload.creditMode==='financial-cancel'&&Array.isArray(r.payload.creditAllocations)&&date>=r.date),'Invalid prior fulfillment credit history');
  const allocations=planFulfillmentCredit(old.lines,old.allocations,prior.flatMap(r=>r.payload.creditAllocations),requested);
  const allocated=old.priceAllocation?requested.map(r=>{
   let creditedQuantity=0,creditedNetMinor=0;for(const p of prior){const pos=p.payload.lines.findIndex(l=>l.originalLineIndex===r.originalLineIndex);if(pos>=0){creditedQuantity+=Number(p.payload.lines[pos].quantity);creditedNetMinor-=p.result.calculation.lines[pos].netMinor;}}
   return remainingConsideration({ordered:Number(old.lines[r.originalLineIndex].quantity),originalNetMinor:previous.calculation.lines[r.originalLineIndex].netMinor,billedQuantity:creditedQuantity,billedNetMinor:creditedNetMinor,quantity:Number(r.quantity)});
  }):null;
  const purchaseCosts=old.purchaseCosts?purchaseCreditCosts(old.purchaseCosts,prior.flatMap(r=>r.payload.purchaseCosts??[]),allocations):null;
  const own=purchaseCosts?purchaseCostCalculation(purchaseCosts,a.taxRateBps,{credit:true}):allocated?allocatedBillingCalculation(allocated,a.taxRateBps,{credit:true}):calculateReferenceReturn({lines:requested.map(r=>({quantity:r.quantity,unitPrice:old.lines[r.originalLineIndex].unitPrice})),wholeUnit:true,taxRateBps:a.taxRateBps,discount:'0',included:false});
  const n=prior.reduce((sum,r)=>add(sum,-r.result.calculation.netMinor),0),t=prior.reduce((sum,r)=>add(sum,-r.result.calculation.taxMinor),0);
  // The first partial credit keeps its own tax; later ones share what is left.
  const first=n===0&&own.netMinor<previous.calculation.netMinor&&own.taxMinor<=previous.calculation.taxMinor;
  const {calc,share}=withTaxShare(own,first||a.legacyRounding?null:{baseNetMinor:previous.calculation.netMinor,baseTaxMinor:previous.calculation.taxMinor,priorNetMinor:n,priorTaxMinor:t});
  OK(calc.netMinor>0&&calc.totalMinor>0&&add(n,calc.netMinor)<=previous.calculation.netMinor&&add(t,calc.taxMinor)<=previous.calculation.taxMinor,'Return exceeds original financial value');
  const fully=old.lines.every((l,i)=>Number(l.quantity)===prior.flatMap(r=>r.payload.creditAllocations).filter(x=>x.originalLineIndex===i).reduce((s,x)=>s+Number(x.quantity),0)+allocations.filter(x=>x.originalLineIndex===i).reduce((s,x)=>s+Number(x.quantity),0));
  OK(!fully||n+calc.netMinor===previous.calculation.netMinor&&t+calc.taxMinor===previous.calculation.taxMinor,'Unsupported full credit rounding difference');
  const gl=sales?[line(counter,calc.netMinor,0),line(party,0,calc.totalMinor)]:[line(counter,0,calc.netMinor),line(party,calc.totalMinor,0)];
  if(calc.taxMinor)gl.push(sales?line(vat,calc.taxMinor,0):line(vat,0,calc.taxMinor));
  const signed={subtotalMinor:-calc.subtotalMinor,discountMinor:0,netMinor:-calc.netMinor,taxMinor:0-calc.taxMinor,totalMinor:-calc.totalMinor,lines:calc.lines.map(l=>({amountMinor:0-l.amountMinor,netMinor:0-l.netMinor,netRateMinor:l.netRateMinor,unitMinor:l.unitMinor}))};
  const payload=JSON.stringify({doc,date,original,lines:requested,reason,kind,policy,creditMode:'financial-cancel',creditOrder:old.billingOrder,creditAllocations:allocations,...(allocated?{priceAllocation:allocated}:{}),...(purchaseCosts?{purchaseCosts}:{})});
  const result={id:doc,kind,nativeType:source.kind,date,original,creditMode:'financial-cancel',creditOrder:old.billingOrder,creditAllocations:allocations,...(allocated?{allocatedConsideration:true}:{}),...(purchaseCosts?{purchaseConsideration:true,purchaseCosts}:{}),reason,returnLink:{original,absoluteTotalMinor:calc.totalMinor,lines:requested.map(r=>({originalLineIndex:r.originalLineIndex,quantityMicros:quantityMicros(r.quantity,true)}))},calculation:signed,gl,ple:{invoice:doc,account:party,amountMinor:-calc.totalMinor},stock:null,...(share?{taxShare:share}:{})};
  return persist(db,a,doc,kind,date,payload,result);
 });
}
export function postReferenceInvoice(db,a,command){
 OK(command&&typeof command==="object"&&!Array.isArray(command),"Invalid invoice");
 if(Object.hasOwn(command,"lines"))return postInvoiceLines(db,a,command);
 const {id:doc,kind,date,item,quantity,unitPrice,discount,included=false}=command;
 id(doc);id(item);authority(a,"invoice:post",date);currency(a);
 OK(Object.keys(command).every(k=>["id","kind","date","item","quantity","unitPrice","discount","included"].includes(k)),"Unsupported invoice input");
 OK(["Sales Invoice","Purchase Invoice"].includes(kind),"Unsupported invoice type");
 const itemPolicy=a.items[item];OK(itemPolicy&&typeof itemPolicy.wholeUnit==="boolean"&&typeof itemPolicy.stock==="boolean","Unauthorized item");
 const sales=kind==="Sales Invoice";
 const taxRate=a.taxRateBps;OK(Number.isInteger(taxRate),"Tax policy unavailable");
 const calc=calculateReferenceInvoice({lines:[{quantity,unitPrice}],wholeUnit:itemPolicy.wholeUnit,taxRateBps:taxRate,discount,included});
 OK(calc.totalMinor>0,"Zero invoice not supported");
 const payload=JSON.stringify({command:{doc,kind,date,item,quantity,unitPrice,discount,included},policy:{taxRate,accounts:a.accounts,item:itemPolicy,currency:a.currency}});
 return db.transaction(()=>{
  const prior=existing(db,a,doc,payload);if(prior)return prior;
  const party=account(a,sales?"receivable":"payable"),vat=account(a,sales?"outputTax":"inputTax");
  const gl=[];let stock=null;
  if(itemPolicy.stock){
   stock=computeStock(db,a,{item,warehouse:id(itemPolicy.warehouse),quantity,itemPolicy,netMinor:calc.netMinor,date,sales});
   if(sales)appendCOGS(gl,a,-stock.valueDiffMinor);
  }
  appendInvoiceGL(gl,a,calc,sales,itemPolicy.stock?calc.netMinor:0,party,vat);
  const result={id:doc,kind,date,calculation:calc,gl,ple:{invoice:doc,account:party,amountMinor:calc.totalMinor},stock};
  return persist(db,a,doc,kind,date,payload,result);
 });
}
// Actual native multi-line service/stock, FIFO, one shared account map/tax.
function postInvoiceLines(db,a,command){
 const {id:doc,kind,date,lines,discount,included=false}=command;
 id(doc);authority(a,"invoice:post",date);currency(a);
 OK(Object.keys(command).every(k=>["id","kind","date","lines","discount","included"].includes(k)),"Unsupported invoice input");
 OK(["Sales Invoice","Purchase Invoice"].includes(kind),"Unsupported invoice type");
 OK(Array.isArray(lines)&&lines.length>0&&lines.length<=500,"Invalid invoice line count");
 const items=lines.map(row=>{
  OK(row&&typeof row==="object"&&!Array.isArray(row)&&Object.keys(row).every(k=>["item","quantity","unitPrice","warehouse"].includes(k)),"Unsupported invoice line");
  const item=id(row.item),policy=a.items[item];
  OK(policy&&typeof policy.wholeUnit==="boolean"&&typeof policy.stock==="boolean","Unauthorized item");
  let warehouse;
  if(policy.stock){
   OK(policy.valuationMethod==="FIFO","Multi-line stock posting requires native FIFO contract");
   warehouse=id(row.warehouse??policy.warehouse);
   OK(warehouseAllowed(a,policy,warehouse),"Unauthorized warehouse");
  }else OK(row.warehouse===undefined,"Warehouse not applicable");
  return {item,quantity:row.quantity,unitPrice:row.unitPrice,policy,warehouse};
 });
 const taxRate=a.taxRateBps;OK(Number.isInteger(taxRate),"Tax policy unavailable");
 const {calc,share}=withTaxShare(calculateReferenceInvoice({lines:items.map(r=>({quantity:r.quantity,unitPrice:r.unitPrice,wholeUnit:r.policy.wholeUnit})),wholeUnit:false,taxRateBps:taxRate,discount,included,allowInclusiveRounding:a.allowInclusiveRounding===true}),a.taxBase);
 OK(calc.netMinor>0&&calc.totalMinor>0,"Zero invoice not supported");
 const payloadBase={command:{doc,kind,date,lines:items.map(({item,quantity,unitPrice,warehouse})=>warehouse===undefined?{item,quantity,unitPrice}:{item,quantity,unitPrice,warehouse}),discount,included},policy:{taxRate,accounts:a.accounts,items:items.map(r=>r.policy),currency:a.currency}};
 return db.transaction(()=>{
  const roundAccount=roundingAccount(a,calc),payload=roundingPayload(payloadBase,roundAccount);
  const prior=existing(db,a,doc,payload);if(prior)return prior;
  const sales=kind==="Sales Invoice",party=account(a,sales?"receivable":"payable"),vat=account(a,sales?"outputTax":"inputTax");
  // The reference adapter has one authorized income/expense/inventory
  // account and no dimensions. The native fixture merges identical heads.
  const gl=[],stocks=[],stream=new Map();let stockPurchaseMinor=0,stockCost=0;
  for(const [idx,r] of items.entries())if(r.policy.stock){
   const netMinor=calc.lines[idx].netMinor;
   const s=computeStock(db,a,{item:r.item,itemPolicy:r.policy,quantity:r.quantity,warehouse:r.warehouse,netMinor,date,sales},stream);
   stocks.push({...s,lineIndex:idx});
   if(sales)stockCost=add(stockCost,-s.valueDiffMinor);
   else stockPurchaseMinor=add(stockPurchaseMinor,s.valueDiffMinor);
  }
  if(sales)appendCOGS(gl,a,stockCost);
  appendInvoiceGL(gl,a,calc,sales,stockPurchaseMinor,party,vat);roundingGL(gl,calc,roundAccount,sales);
  const result={id:doc,kind,date,calculation:calc,gl,ple:{invoice:doc,account:party,amountMinor:calc.totalMinor},stock:null,...(share?{taxShare:share}:{})};
  if(stocks.length)result.stocks=stocks;
  return persist(db,a,doc,kind,date,payload,result);
 });
}
// Financial allocations are separate immutable PLE events. The caller
// resolves a real party and authorized cash/bank account; never accept
// raw client GL labels. The original source ledger remains unchanged.
function allocationSource(db,a,partyAccount,doc){
 const d=db.rows('SELECT kind,date FROM p_doc WHERE tenant=? AND id=? AND sealed=1',a.tenant,id(doc))[0];
 if(!d)return null;
 const p=db.rows('SELECT account FROM p_ple WHERE tenant=? AND id=? AND invoice=?',a.tenant,doc,doc)[0];
 if(p?.account!==partyAccount)return null;
 return {...d,party:a.partyOf(doc),outstanding:db.rows('SELECT COALESCE(SUM(amount),0) amount FROM p_ple WHERE tenant=? AND invoice=?',a.tenant,doc)[0].amount};
}
function allocatedCommand(a,command,creditMode){
 OK(command&&typeof command==='object'&&!Array.isArray(command),'Invalid allocation command');
 const {id:doc,date,direction,party,allocations}=command;id(doc);id(party);authority(a,creditMode?'credit:allocate':'payment:allocate',date);currency(a);
 OK(Object.keys(command).every(k=>(creditMode?['id','date','direction','party','credit','allocations']:['id','date','direction','party','amountMinor','allocations']).includes(k))&&['Receive','Pay'].includes(direction)&&typeof a.partyOf==='function'&&Array.isArray(allocations)&&allocations.length>0&&allocations.length<=100,'Invalid allocation command');
 const requested=allocations.map(r=>{OK(r&&Object.keys(r).length===2&&typeof r.invoice==='string'&&cents(r.amountMinor)>0,'Invalid allocation line');return {invoice:id(r.invoice),amountMinor:r.amountMinor};}).sort((x,y)=>x.invoice<y.invoice?-1:x.invoice>y.invoice?1:0);
 return {doc,date,direction,party,requested,partyAccount:account(a,direction==='Receive'?'receivable':'payable')};
}
export function postReferenceAllocatedPayment(db,a,command){
 const {doc,date,direction,party,requested,partyAccount}=allocatedCommand(a,command,false),amountMinor=cents(command.amountMinor),paymentAccount=account(a,'paymentAccount'),kind='Allocated Payment';
 OK(amountMinor>0&&paymentAccount!==partyAccount,'Invalid authorized payment account');
 const payload=JSON.stringify({command:{doc,kind,date,direction,party,amountMinor,allocations:requested},policy:{currency:a.currency,partyAccount,paymentAccount}});
 return db.transaction(()=>{
  const prior=existing(db,a,doc,payload);if(prior)return prior;
  const p=planPaymentAllocation(direction,party,date,amountMinor,requested,i=>allocationSource(db,a,partyAccount,i));
  const gl=direction==='Receive'?[line(paymentAccount,amountMinor,0),line(partyAccount,0,amountMinor)]:[line(partyAccount,amountMinor,0),line(paymentAccount,0,amountMinor)];
  const pleRows=p.allocations.map(l=>({invoice:l.invoice,account:partyAccount,amountMinor:-l.amountMinor}));
  return persist(db,a,doc,kind,date,payload,{id:doc,kind,date,direction,party,amountMinor,gl,pleRows,stock:null});
 });
}
export function postReferenceCreditAllocation(db,a,command){
 const {doc,date,direction,party,requested,partyAccount}=allocatedCommand(a,command,true),credit=id(command.credit),kind='Credit Allocation';
 const payload=JSON.stringify({command:{doc,kind,date,direction,party,credit,allocations:requested},policy:{currency:a.currency,partyAccount}});
 return db.transaction(()=>{
  const prior=existing(db,a,doc,payload);if(prior)return prior;
  const p=planCreditAllocation(direction,party,date,credit,requested,i=>allocationSource(db,a,partyAccount,i));
  const pleRows=[{invoice:credit,account:partyAccount,amountMinor:p.total},...p.allocations.map(l=>({invoice:l.invoice,account:partyAccount,amountMinor:-l.amountMinor}))];
  return persist(db,a,doc,kind,date,payload,{id:doc,kind,date,direction,party,credit,amountMinor:p.total,gl:[],pleRows,stock:null});
 });
}
export function postReferenceCreditRefund(db,a,command){
 const {id:doc,date,direction,party,amountMinor,allocations}=command??{};id(doc);id(party);authority(a,'credit:refund',date);currency(a);
 OK(command&&Object.keys(command).length===6&&Object.keys(command).every(k=>['id','date','direction','party','amountMinor','allocations'].includes(k))&&['Receive','Pay'].includes(direction)&&typeof a.partyOf==='function'&&cents(amountMinor)>0&&Array.isArray(allocations)&&allocations.length>0&&allocations.length<=100,'Invalid refund command');
 const requested=allocations.map(r=>{OK(r&&Object.keys(r).length===2&&typeof r.credit==='string'&&cents(r.amountMinor)>0,'Invalid refund allocation');return {credit:id(r.credit),amountMinor:r.amountMinor};}).sort((x,y)=>x.credit<y.credit?-1:x.credit>y.credit?1:0);
 const partyAccount=account(a,direction==='Pay'?'receivable':'payable'),paymentAccount=account(a,'paymentAccount'),kind='Credit Refund';
 OK(paymentAccount!==partyAccount,'Invalid authorized payment account');
 const payload=JSON.stringify({command:{doc,kind,date,direction,party,amountMinor,allocations:requested},policy:{currency:a.currency,partyAccount,paymentAccount}});
 return db.transaction(()=>{
  const prior=existing(db,a,doc,payload);if(prior)return prior;
  const p=planCreditRefund(direction,party,date,amountMinor,requested,i=>allocationSource(db,a,partyAccount,i));
  const gl=direction==='Pay'?[line(partyAccount,amountMinor,0),line(paymentAccount,0,amountMinor)]:[line(paymentAccount,amountMinor,0),line(partyAccount,0,amountMinor)];
  const pleRows=p.allocations.map(l=>({invoice:l.credit,account:partyAccount,amountMinor:l.amountMinor}));
  return persist(db,a,doc,kind,date,payload,{id:doc,kind,date,direction,party,amountMinor,gl,pleRows,stock:null});
 });
}
export function postReferenceAdvance(db,a,command){
 const {id:doc,date,direction,party,amountMinor}=command??{};id(doc);id(party);authority(a,'advance:post',date);currency(a);
 OK(command&&Object.keys(command).length===5&&Object.keys(command).every(k=>['id','date','direction','party','amountMinor'].includes(k))&&['Receive','Pay'].includes(direction)&&cents(amountMinor)>0,'Invalid advance command');
 const kind=direction==='Receive'?'Customer Advance':'Supplier Advance',partyAccount=account(a,direction==='Receive'?'receivable':'payable'),paymentAccount=account(a,'paymentAccount');
 OK(paymentAccount!==partyAccount,'Invalid authorized payment account');
 const payload=JSON.stringify({command:{doc,kind,date,direction,party,amountMinor},policy:{currency:a.currency,partyAccount,paymentAccount}});
 return db.transaction(()=>{
  const prior=existing(db,a,doc,payload);if(prior)return prior;
  const gl=direction==='Receive'?[line(paymentAccount,amountMinor,0),line(partyAccount,0,amountMinor)]:[line(partyAccount,amountMinor,0),line(paymentAccount,0,amountMinor)];
  return persist(db,a,doc,kind,date,payload,{id:doc,kind,date,direction,party,amountMinor,gl,ple:{invoice:doc,account:partyAccount,amountMinor:-amountMinor},stock:null});
 });
}
export function referenceAdvanceBalance(db,a,doc){
 id(doc);OK(a&&a.capabilities?.includes('invoice:read'),'Permission denied');
 const d=db.rows('SELECT kind,sealed FROM p_doc WHERE tenant=? AND id=?',a.tenant,doc)[0];OK(d?.sealed===1&&['Customer Advance','Supplier Advance'].includes(d.kind),'Unknown advance');
 const n=db.rows('SELECT COALESCE(SUM(amount),0) amount FROM p_ple WHERE tenant=? AND invoice=?',a.tenant,doc)[0].amount;OK(Number.isSafeInteger(n)&&n<=0,'Invalid advance balance');return n;
}
export function invoiceOutstanding(db,a,invoice){
 id(invoice);OK(a&&a.capabilities?.includes("invoice:read"),"Permission denied");
 const doc=db.rows("SELECT kind,sealed FROM p_doc WHERE tenant=? AND id=?",a.tenant,invoice)[0];
 OK(doc?.sealed===1&&["Sales Invoice","Purchase Invoice","Sales Debit Note","Purchase Debit Note"].includes(doc.kind),"Unknown invoice");
 return cents(db.rows("SELECT COALESCE(SUM(amount),0) AS amount FROM p_ple WHERE tenant=? AND invoice=?",a.tenant,invoice)[0].amount);
}
export function postReferenceReceipt(db,a,command){
 OK(command&&typeof command==="object"&&!Array.isArray(command),"Invalid receipt");
 const {id:doc,date,invoice,amountMinor}=command;id(doc);id(invoice);authority(a,"payment:post",date);currency(a);
 OK(Object.keys(command).every(k=>["id","date","invoice","amountMinor"].includes(k))&&cents(amountMinor)>0,"Unsupported receipt");
 const payload=JSON.stringify({doc,date,invoice,amountMinor,accounts:a.accounts});
 return db.transaction(()=>{
  const prior=existing(db,a,doc,payload);if(prior)return prior;
  const d=db.rows("SELECT date,kind,sealed FROM p_doc WHERE tenant=? AND id=?",a.tenant,invoice)[0];
  OK(d?.sealed===1&&["Sales Invoice","Sales Debit Note"].includes(d.kind)&&date>=d.date,"Unknown or future receivable");
  const outstanding=db.rows("SELECT COALESCE(SUM(amount),0) AS amount FROM p_ple WHERE tenant=? AND invoice=?",a.tenant,invoice)[0].amount;
  OK(cents(outstanding)>=amountMinor,"Payment exceeds outstanding");
  const result={id:doc,kind:"Payment Entry",date,gl:[line(account(a,"cash"),amountMinor,0),line(account(a,"receivable"),0,amountMinor)],ple:{invoice,account:account(a,"receivable"),amountMinor:-amountMinor},stock:null};
  return persist(db,a,doc,"Payment Entry",date,payload,result);
 });
}


// Bounded positive supplier payment, same-currency cash, one posted invoice.
// Native ERPNext Payment Entry.add_party_gl_entries debits the supplier on
// Pay; add_bank_gl_entries credits the cash/bank account. Native
// get_payment_ledger_entries computes Payable amounts as credit - debit.
export function postReferenceSupplierPayment(db,a,command){
 OK(command&&typeof command==="object"&&!Array.isArray(command),"Invalid supplier payment");
 const {id:doc,date,invoice,amountMinor}=command;id(doc);id(invoice);authority(a,"payment:post",date);currency(a);
 OK(Object.keys(command).every(k=>["id","date","invoice","amountMinor"].includes(k))&&cents(amountMinor)>0,"Unsupported supplier payment");
 const payload=JSON.stringify({doc,date,invoice,amountMinor,paymentType:"Pay",accounts:a.accounts});
 return db.transaction(()=>{
  const prior=existing(db,a,doc,payload);if(prior)return prior;
  const d=db.rows("SELECT date,kind,sealed FROM p_doc WHERE tenant=? AND id=?",a.tenant,invoice)[0];
  OK(d?.sealed===1&&["Purchase Invoice","Purchase Debit Note"].includes(d.kind)&&date>=d.date,"Unknown or future payable");
  const outstanding=db.rows("SELECT COALESCE(SUM(amount),0) AS amount FROM p_ple WHERE tenant=? AND invoice=?",a.tenant,invoice)[0].amount;
  OK(cents(outstanding)>=amountMinor,"Payment exceeds outstanding");
  const result={id:doc,kind:"Payment Entry",paymentType:"Pay",date,gl:[line(account(a,"payable"),amountMinor,0),line(account(a,"cash"),0,amountMinor)],ple:{invoice,account:account(a,"payable"),amountMinor:-amountMinor},stock:null};
  return persist(db,a,doc,"Payment Entry",date,payload,result);
 });
}


// A linked native return creates a separate negative Payment Ledger balance;
// do not silently allocate it against the original invoice or receipt.
function adjustmentSource(db,a,original){
 const row=db.rows('SELECT id,date,kind,payload,result,sealed FROM p_doc WHERE tenant=? AND id=?',a.tenant,original)[0];
 OK(row?.sealed===1&&['Sales Invoice','Purchase Invoice'].includes(row.kind),'Unknown original invoice');
 const r=JSON.parse(row.result),p=JSON.parse(row.payload),policy=p.policy;
 OK(policy&&r.calculation&&Array.isArray(r.calculation.lines),'Original invoice requires line history');
 return {...row,calculation:r.calculation,policy:{...policy,items:policy.items??[policy.item]}};
}
function adjustmentHistory(db,a,original){
 const rows=db.rows(`SELECT d.kind,d.date,d.result FROM p_doc d WHERE d.tenant=? AND d.sealed=1 AND ((d.kind IN (${priceNoteKinds}) AND json_extract(d.result,'$.original')=?) OR EXISTS(SELECT 1 FROM p_return r WHERE r.tenant=d.tenant AND r.id=d.id AND r.original=?)) ORDER BY d.rowid`,a.tenant,original,original);
 return rows.map(x=>{
  const r=JSON.parse(x.result);
  if(r.priceAdjustment)return {original,date:x.date,lines:r.adjustmentLines,taxMinor:r.calculation.taxMinor};
  const references=r.returnLink?.lines,calculation=r.calculation;
  OK(calculation&&Number.isSafeInteger(calculation.taxMinor),'Missing original return tax');
  const lines=references?references.map((l,index)=>({originalLineIndex:l.originalLineIndex,netMinor:calculation.lines[index].netMinor})):[{originalLineIndex:0,netMinor:calculation.netMinor}];
  return {original,date:x.date,lines,taxMinor:calculation.taxMinor};
 });
}
function assertPriceNoteReturnCompatible(db,a,result){
 const original=result.original;
 if(!original||!db.rows(`SELECT 1 FROM p_doc WHERE tenant=? AND sealed=1 AND kind IN (${priceNoteKinds}) AND json_extract(result,'$.original')=? LIMIT 1`,a.tenant,original).length)return;
 const source=adjustmentSource(db,a,original),previous=adjustmentHistory(db,a,original),calc=result.calculation;
 const refs=result.returnLink?.lines,lines=refs?refs.map((l,index)=>({originalLineIndex:l.originalLineIndex,netMinor:calc.lines[index].netMinor})):[{originalLineIndex:0,netMinor:calc.netMinor}];
 const balances=source.calculation.lines.map(l=>l.netMinor);let vat=source.calculation.taxMinor;
 for(const p of [...previous,{date:result.date,lines,taxMinor:calc.taxMinor}]){
  OK(p.date<=result.date,'Return cannot precede existing adjustment');
  for(const l of p.lines){OK(Number.isSafeInteger(l.netMinor)&&Number.isInteger(l.originalLineIndex)&&balances[l.originalLineIndex]!==undefined,'Invalid prior price note line');balances[l.originalLineIndex]+=l.netMinor;OK(Number.isSafeInteger(balances[l.originalLineIndex])&&balances[l.originalLineIndex]>=0,'Return would exceed adjusted consideration');}
  vat+=p.taxMinor;OK(Number.isSafeInteger(vat)&&vat>=0,'Return would exceed adjusted VAT');
 }
 OK(balances.some(v=>v!==0)||vat===0,'Return requires reconciliation of rounded VAT');
}
// This domain transaction is intentionally not wired to a web route until
// payment allocation, archive replay, branch/role policy and fiscal printing
// are verified. It retains original source policy and immutable source links.
export function postReferencePriceNote(db,a,command){
 OK(command&&Object.keys(command).every(k=>['id','date','original','direction','lines','reason'].includes(k)),'Invalid price note');
 const {id:doc,date,original,direction,lines,reason}=command;id(doc);id(original);authority(a,'price-note:post',date);currency(a);
 return db.transaction(()=>{
  const source=adjustmentSource(db,a,original);
  OK(JSON.stringify(source.policy.accounts)===JSON.stringify(a.accounts),'Original accounts differ');
  OK(Array.isArray(lines)&&lines.every(l=>l&&Object.keys(l).length===2&&Object.hasOwn(l,'originalLineIndex')&&Object.hasOwn(l,'netMinor')),'Invalid price adjustment lines');
  const req={doc,date,original,direction,lines:lines.map(l=>({originalLineIndex:l.originalLineIndex,netMinor:l.netMinor})).sort((x,y)=>x.originalLineIndex-y.originalLineIndex),reason};
  const payload=JSON.stringify({command:req,policy:source.policy});
  const replay=existing(db,a,doc,payload);if(replay)return replay;
  const note=planPriceAdjustment({original:source,previous:adjustmentHistory(db,a,original),direction,lines:req.lines,reason,date,legacyRounding:a.legacyRounding===true,stockCostPlanner:(index,delta,overlay)=>planPurchaseStockCost(db,a,source,index,delta,date,overlay.map(s=>({...s,doc})))});
  const result={id:doc,kind:note.kind,original,date,reason,direction,priceAdjustment:true,adjustmentLines:note.lines,calculation:{subtotalMinor:note.netMinor,discountMinor:0,netMinor:note.netMinor,taxMinor:note.taxMinor,totalMinor:note.totalMinor,lines:note.lines.map(l=>({amountMinor:l.netMinor,netMinor:l.netMinor,netRateMinor:Math.abs(l.netMinor),unitMinor:Math.abs(l.netMinor)}))},gl:note.gl,ple:{invoice:doc,account:note.partyAccount,amountMinor:note.totalMinor},stock:null,...(note.taxShare?{taxShare:note.taxShare}:{}),...(note.stockCostAdjustment?{stockCostAdjustment:true,costAllocation:note.costAllocation,stocks:note.stocks}:{})};
  return persist(db,a,doc,note.kind,date,payload,result);
 });
}
export function postReferenceReturn(db,a,command){
 OK(command&&typeof command==="object"&&!Array.isArray(command),"Invalid return");
 const invoice=db.rows("SELECT payload FROM p_doc WHERE tenant=? AND id=? AND sealed=1",a?.tenant??'',id(command.original))[0];
 OK(!invoice||!JSON.parse(invoice.payload)?.command?.billingOrder,"Unsupported return of fulfillment-linked invoice");
 if(Object.hasOwn(command,"lines"))return postReferenceReturnLines(db,a,command);
 const {id:doc,date,original,quantity}=command;id(doc);id(original);authority(a,"return:post",date);currency(a);
 OK(Object.keys(command).every(k=>["id","date","original","quantity"].includes(k))&&typeof quantity==="string"&&/^\d+$/.test(quantity)&&Number.isSafeInteger(Number(quantity))&&Number(quantity)>0,"Unsupported return quantity");
 const q=Number(quantity);
 return db.transaction(()=>{
  const source=db.rows("SELECT date,kind,payload,result,sealed FROM p_doc WHERE tenant=? AND id=?",a.tenant,original)[0];
  OK(source?.sealed===1&&["Sales Invoice","Purchase Invoice"].includes(source.kind)&&date>=source.date,"Invalid original invoice");
  const previous=JSON.parse(source.result),request=JSON.parse(source.payload);
  const old=request.command,policy=request.policy;
  OK(old&&typeof old.quantity==="string"&&/^\d+$/.test(old.quantity)&&Number.isSafeInteger(Number(old.quantity)),"Unsupported original quantity");
  const ip=a.items[old.item];OK(ip&&JSON.stringify(policy.item)===JSON.stringify(ip)&&JSON.stringify(policy.accounts)===JSON.stringify(a.accounts)&&policy.taxRate===a.taxRateBps&&policy.currency===a.currency,"Original accounting policy differs");
  const sales=source.kind==="Sales Invoice",kind=sales?"Sales Return":"Purchase Return";
  const payload=JSON.stringify({doc,date,original,quantity,kind,policy:request.policy});
  const prior=existing(db,a,doc,payload);if(prior)return prior;
  const totals=db.rows("SELECT COALESCE(SUM(qty),0) AS qty,COALESCE(SUM(total),0) AS total FROM p_return WHERE tenant=? AND original=?",a.tenant,original)[0];
  OK(Number.isSafeInteger(totals.qty)&&totals.qty+q<=Number(old.quantity),"Return exceeds original quantity");
  OK(previous.calculation.discountMinor===0||totals.qty===0,"Repeated discounted return requires native contract");
  const calc=calculateReferenceReturn({lines:[{quantity,unitPrice:old.unitPrice}],wholeUnit:ip.wholeUnit,taxRateBps:a.taxRateBps,discount:old.discount,included:old.included});
  OK(calc.totalMinor>0&&add(totals.total,calc.totalMinor)<=previous.calculation.totalMinor,"Return exceeds original value");
  const party=account(a,sales?"receivable":"payable"),vat=account(a,sales?"outputTax":"inputTax");
  let stock=null;const gl=[];
  if(ip.stock){
    OK(ip.valuationMethod!=="FIFO","FIFO return valuation requires native return contract");
    const warehouse=id(ip.warehouse),prev=stockState(db,a,old.item,warehouse);
    OK(previous.stock&&prev&&prev.rate===previous.stock.rateMinor&&date>=prev.date,"Return valuation requires native contract");
    const rate=prev.rate,diff=cents(q*rate),balanceQty=prev.balance_qty+(sales?q:-q),balanceValue=prev.balance_value+(sales?diff:-diff);
    OK(Number.isSafeInteger(balanceQty)&&balanceQty>=0&&balanceValue===cents(balanceQty*rate),"Insufficient stock or valuation difference");
    if(sales)gl.push(line(account(a,"expense"),0,diff),line(account(a,"inventory"),diff,0));
    stock={item:old.item,warehouse,seq:prev.seq+1,quantity:sales?q:-q,balanceQty,rateMinor:rate,balanceValueMinor:balanceValue,valueDiffMinor:sales?diff:-diff};
  }
  if(sales){gl.push(line(account(a,"revenue"),calc.netMinor,0),line(party,0,calc.totalMinor));if(calc.taxMinor)gl.push(line(vat,calc.taxMinor,0));}
  else {gl.push(line(account(a,ip.stock?"inventory":"expense"),0,calc.netMinor),line(party,calc.totalMinor,0));if(calc.taxMinor)gl.push(line(vat,0,calc.taxMinor));}
  const result={id:doc,kind,nativeType:source.kind,date,original,returnLink:{original,quantity:q,absoluteTotalMinor:calc.totalMinor},calculation:{netMinor:0-calc.netMinor,taxMinor:0-calc.taxMinor,totalMinor:0-calc.totalMinor,discountMinor:0-calc.discountMinor},gl,ple:{invoice:doc,account:party,amountMinor:-calc.totalMinor},stock};
  return persist(db,a,doc,kind,date,payload,result);
 });
}
// Quantity caps are exact six-decimal micro-units, including services. No
// floating-point comparison or caller-supplied price/cost/warehouse is used.
function quantityMicros(q,wholeUnit){
 OK(typeof q==="string"&&/^\d{1,10}(?:\.\d{1,6})?$/.test(q),"Invalid return quantity");
 const [w,f=""]=q.split("."),n=BigInt(w)*1000000n+BigInt(f.padEnd(6,"0"));
 OK(n>0n&&n<=1000000000000000n&&(!wholeUnit||n%1000000n===0n),"Unsupported return quantity");
 return Number(n);
}
function stockReturn(db,a,row,originalStock,date,sales,stream){
 OK(row.policy.valuationMethod==="FIFO"&&originalStock&&originalStock.item===row.item&&originalStock.warehouse===row.warehouse&&originalStock.fifo,"FIFO return requires authoritative original stock");
 const oq=Math.abs(originalStock.quantity),cost=Math.abs(originalStock.valueDiffMinor);
 OK(Number.isSafeInteger(oq)&&oq>0&&cost>=0,"Invalid original valuation");
 const q=Number(row.quantity),rate=cost%oq===0?cents(cost/oq):{numerator:cost,denominator:oq},offset=(row.alreadyReturnedMicros??0)/1000000;
 const returnCost=cumulativeMinor(cost,oq,offset+q)-cumulativeMinor(cost,oq,offset);
 // Native sales return uses original row outgoing average. Purchase return
 // prefers the original receipt rate, withdrawing other FIFO layers only
 // when the preferred layers are exhausted.
 return computeStock(db,a,{item:row.item,warehouse:row.warehouse,quantity:row.quantity,itemPolicy:row.policy,netMinor:sales?returnCost:row.netMinor,date,sales:!sales,purchaseReturnRateMinor:sales?undefined:rate},stream);
}
// Exact consideration for new priced procurement receipts. Return commands
// refer to original quantities; the server derives the remaining original
// net value (including discount or tax-inclusive conversion) without
// subtracting the entire discount again on each partial return.
function pricedPurchaseReturnCalculation(db,a,original,previous,rows,legacy){
 const priorByLine=new Map(),adjustedNet=new Map();let priorTax=0,adjustedTax=previous.calculation.taxMinor;
 for(const d of db.rows(`SELECT result FROM p_doc WHERE tenant=? AND sealed=1 AND kind IN (${priceNoteKinds}) AND json_extract(result,'$.original')=?`,a.tenant,original)){
  const r=JSON.parse(d.result);adjustedTax=add(adjustedTax,r.calculation.taxMinor);
  for(const l of r.adjustmentLines){const n=(adjustedNet.get(l.originalLineIndex)??0)+l.netMinor;OK(Number.isSafeInteger(n)&&Math.abs(n)<=1e12,'Invalid prior adjustment value');adjustedNet.set(l.originalLineIndex,n);}
 }
 for(const d of db.rows("SELECT d.result FROM p_return r JOIN p_doc d ON d.tenant=r.tenant AND d.id=r.id WHERE r.tenant=? AND r.original=? AND d.sealed=1",a.tenant,original)){
  const source=JSON.parse(d.result);priorTax+=Math.abs(source.calculation.taxMinor);
  for(const [i,l] of source.returnLink.lines.entries())priorByLine.set(l.originalLineIndex,add(priorByLine.get(l.originalLineIndex)??0,Math.abs(source.calculation.lines[i].netMinor)));
 }
 const round=(n,d)=>Number((2n*n+d)/(2n*d));
 const amounts=rows.map(r=>{
  const originalNet=previous.calculation.lines[r.originalLineIndex].netMinor+(adjustedNet.get(r.originalLineIndex)??0),remainingNet=originalNet-(priorByLine.get(r.originalLineIndex)??0),remainingQty=r.originalQuantity-r.alreadyReturnedMicros;
  OK(remainingNet>=0&&remainingQty>=r.quantityMicros,'Invalid original return consideration');
  return round(BigInt(remainingNet)*BigInt(r.quantityMicros),BigInt(remainingQty));
 });
 const money=n=>String(Math.floor(n/100))+'.'+String(n%100).padStart(2,'0');
 const result=calculateReferenceReturn({lines:amounts.map(v=>({quantity:'1',unitPrice:money(v)})),wholeUnit:true,taxRateBps:a.taxRateBps,discount:'0',included:false});
 result.lines=result.lines.map((l,i)=>({...l,netRateMinor:round(BigInt(l.netMinor)*1000000n,BigInt(rows[i].quantityMicros)),unitMinor:round(BigInt(l.netMinor)*1000000n,BigInt(rows[i].quantityMicros))}));
 if(!legacy)return result;
 OK(priorTax+result.taxMinor<=adjustedTax,'Return tax exceeds original tax; reconcile supplier rounding');
 if(rows.length===previous.calculation.lines.length&&rows.every(r=>r.alreadyReturnedMicros+r.quantityMicros===r.originalQuantity))OK(priorTax+result.taxMinor===adjustedTax,'Full return requires explicit supplier tax rounding reconciliation');
 return result;
}
// True for a sale that was posted with, or already partly returned through, the
// separate rounding account. Its remaining returns must use that account too.
export function usesRoundingAccount(db,tenant,original){
 return db.rows("SELECT 1 FROM p_doc WHERE tenant=? AND id=? AND json_type(result,'$.calculation.roundingMinor') IS NOT NULL UNION ALL SELECT 1 FROM p_return r JOIN p_doc d ON d.tenant=r.tenant AND d.id=r.id WHERE r.tenant=? AND r.original=? AND json_type(d.result,'$.calculation.roundingMinor') IS NOT NULL LIMIT 1",tenant,original,tenant,original).length>0;
}
// Same quantities and prices as before; only the halalas change, and only from
// the second return on, on the return that completes the invoice, or where its
// own rounding would exceed what is left. Shared with the POS preview.
export function exactReturnCalculation(db,tenant,original,previous,old,rows,natural,priced=false){
 const source=previous.calculation,lines=source.lines.map((l,i)=>({quantityMicros:quantityMicros(old.lines[i].quantity,false),returnedMicros:0,netMinor:l.netMinor,amountMinor:l.amountMinor,adjustedNetMinor:0,priorNetMinor:0,priorAmountMinor:0}));
 let baseTaxMinor=source.taxMinor,priorTaxMinor=0,priorNetMinor=0,returned=false,adjusted=false;
 for(const d of db.rows("SELECT d.result FROM p_return r JOIN p_doc d ON d.tenant=r.tenant AND d.id=r.id WHERE r.tenant=? AND r.original=? AND d.sealed=1",tenant,original)){
  const r=JSON.parse(d.result);returned=true;priorTaxMinor+=Math.abs(r.calculation.taxMinor);priorNetMinor+=Math.abs(r.calculation.netMinor);
  for(const [i,l] of r.returnLink.lines.entries()){const t=lines[l.originalLineIndex],c=r.calculation.lines[i];t.returnedMicros+=l.quantityMicros;t.priorNetMinor+=Math.abs(c.netMinor);t.priorAmountMinor+=Math.abs(c.amountMinor);}
 }
 for(const d of db.rows(`SELECT result FROM p_doc WHERE tenant=? AND sealed=1 AND kind IN (${priceNoteKinds}) AND json_extract(result,'$.original')=?`,tenant,original)){
  const r=JSON.parse(d.result);adjusted=true;baseTaxMinor+=r.calculation.taxMinor;for(const l of r.adjustmentLines)lines[l.originalLineIndex].adjustedNetMinor+=l.netMinor;
 }
 const taken=new Map(rows.map(r=>[r.originalLineIndex,r.quantityMicros])),complete=lines.every((l,i)=>l.returnedMicros+(taken.get(i)??0)===l.quantityMicros);
 const baseNetMinor=lines.reduce((n,l)=>n+l.netMinor+l.adjustedNetMinor,0);
 if(!returned&&!complete&&natural.taxMinor<=baseTaxMinor&&(natural.netMinor<baseNetMinor||natural.taxMinor===baseTaxMinor)&&rows.every((r,i)=>{const l=lines[r.originalLineIndex],net=l.netMinor+l.adjustedNetMinor,own=natural.lines[i].netMinor;return r.quantityMicros===l.quantityMicros?own===net:own<=(adjusted||priced?net:openNet(l,natural.lines[i].amountMinor));}))return {calc:natural,adjusted};
 const base={baseNetMinor,baseTaxMinor,priorNetMinor,priorTaxMinor};
 let calc=natural;
 if(!priced){
  const s=returnShare({lines,rows,baseTaxMinor:source.taxMinor,priorTaxMinor,included:old.included});
  calc={...natural,subtotalMinor:s.subtotalMinor,discountMinor:complete?source.discountMinor:natural.discountMinor,netMinor:s.netMinor,taxMinor:s.taxMinor,totalMinor:s.totalMinor,lines:natural.lines.map((l,i)=>({...l,...s.lines[i]}))};
 }
 // After price notes the tax follows the adjusted invoice. A return above the
 // adjusted value is not a rounding matter and stays refused on posting.
 if(priced||adjusted)calc=withTaxShare(calc,base).calc;
 return JSON.stringify(calc)===JSON.stringify(natural)?{calc:natural,adjusted}:{calc,share:base,adjusted};
}
function postReferenceReturnLines(db,a,command){
 const {id:doc,date,original,lines}=command;
 id(doc);id(original);authority(a,"return:post",date);currency(a);
 OK(Object.keys(command).every(k=>["id","date","original","lines"].includes(k))&&Array.isArray(lines)&&lines.length>0&&lines.length<=500,"Invalid return lines");
 const requested=lines.map(r=>{
  OK(r&&typeof r==="object"&&!Array.isArray(r)&&Object.keys(r).every(k=>["originalLineIndex","quantity"].includes(k))&&Number.isInteger(r.originalLineIndex)&&r.originalLineIndex>=0&&r.originalLineIndex<500,"Invalid original line reference");
  return {originalLineIndex:r.originalLineIndex,quantity:r.quantity};
 }).sort((x,y)=>x.originalLineIndex-y.originalLineIndex);
 OK(new Set(requested.map(r=>r.originalLineIndex)).size===requested.length,"Duplicate original line reference");
 return db.transaction(()=>{
  const source=db.rows("SELECT date,kind,payload,result,sealed FROM p_doc WHERE tenant=? AND id=?",a.tenant,original)[0];
  OK(source?.sealed===1&&["Sales Invoice","Purchase Invoice"].includes(source.kind)&&date>=source.date,"Invalid original invoice");
  const previous=JSON.parse(source.result),request=JSON.parse(source.payload),old=request.command,policy=request.policy;
  OK(Array.isArray(old?.lines)&&Array.isArray(policy?.items)&&old.lines.length===policy.items.length,"Original invoice is not line-based");
  OK(JSON.stringify(policy.accounts)===JSON.stringify(a.accounts)&&policy.taxRate===a.taxRateBps&&policy.currency===a.currency,"Original accounting policy differs");
  const sales=source.kind==="Sales Invoice",kind=sales?"Sales Return":"Purchase Return";
  const rows=requested.map(r=>{
   const item=old.lines[r.originalLineIndex],originalPolicy=policy.items[r.originalLineIndex],now=item&&a.items[item.item];
   OK(item&&now&&JSON.stringify(now)===JSON.stringify(originalPolicy),"Original line policy differs");
   const quantity=quantityMicros(r.quantity,now.wholeUnit);
   const originalQuantity=quantityMicros(item.quantity,now.wholeUnit);
   OK(quantity<=originalQuantity,"Return exceeds original line quantity");
   return {...r,item:item.item,warehouse:item.warehouse,unitPrice:item.unitPrice,policy:now,quantityMicros:quantity,originalQuantity};
  });
  // Native evidence covers mixed sales notes and multi-row stock purchase
  // notes (including expense from fallback valuation). Mixed stock and
  // service purchase notes still require a dedicated posted native fixture.
  const payloadBase={doc,date,original,lines:requested,kind,policy:request.policy};
  const replayRow=db.rows('SELECT payload,result FROM p_doc WHERE tenant=? AND id=?',a.tenant,doc)[0];
  if(replayRow){const priorCalculation=JSON.parse(replayRow.result).calculation,marker=JSON.parse(replayRow.payload).inclusiveReturnAllocation===true;OK(!marker||a.allowInclusiveRounding===true,'Unsupported inclusive return allocation');const prior=existing(db,a,doc,roundingPayload({...payloadBase,...(marker?{inclusiveReturnAllocation:true}:{})},roundingAccount(a,priorCalculation)));if(prior)return prior;}
  const totals=db.rows("SELECT COALESCE(SUM(total),0) AS total, COUNT(*) AS n FROM p_return WHERE tenant=? AND original=?",a.tenant,original)[0];
  OK(!db.rows("SELECT 1 FROM p_return WHERE tenant=? AND original=? AND qty IS NOT NULL LIMIT 1",a.tenant,original).length,"Legacy return header incompatible with line-based original");
  const hasStockAdjustment=!sales&&db.rows("SELECT 1 FROM p_doc WHERE tenant=? AND sealed=1 AND json_extract(result,'$.original')=? AND json_extract(result,'$.stockCostAdjustment')=1 LIMIT 1",a.tenant,original).length;
  const pricedPurchase=!sales&&policy.items.some(i=>i.stock)&&(old.included||previous.calculation.discountMinor>0||hasStockAdjustment);
  OK(pricedPurchase||previous.calculation.discountMinor===0||totals.n===0,"Repeated discounted return requires native contract");
  for(const r of rows){
   const n=db.rows("SELECT COALESCE(SUM(l.qty_micros),0) AS qty FROM p_return_line l JOIN p_return h ON h.tenant=l.tenant AND h.id=l.id WHERE h.tenant=? AND h.original=? AND l.line_idx=?",a.tenant,original,r.originalLineIndex)[0].qty;
   OK(Number.isSafeInteger(n)&&n+r.quantityMicros<=r.originalQuantity,"Return exceeds original line quantity");r.alreadyReturnedMicros=n;
  }
  const posAllocated=a.allowInclusiveRounding===true&&sales&&old.included&&(a.legacyRounding||usesRoundingAccount(db,a.tenant,original))?calculatePOSInclusiveReturn(db,a,original,requested):null;
  const natural=posAllocated?posAllocated.calculation:pricedPurchase?pricedPurchaseReturnCalculation(db,a,original,previous,rows,a.legacyRounding):calculateReferenceReturn({lines:rows.map(r=>({quantity:r.quantity,unitPrice:r.unitPrice,wholeUnit:r.policy.wholeUnit})),wholeUnit:false,taxRateBps:a.taxRateBps,discount:old.discount,included:old.included});
  const {calc,share,adjusted}=posAllocated||a.legacyRounding?{calc:natural}:exactReturnCalculation(db,a.tenant,original,previous,old,rows,natural,pricedPurchase);
  OK(calc.netMinor>0&&calc.totalMinor>0&&(hasStockAdjustment||adjusted||add(totals.total,calc.totalMinor)<=previous.calculation.totalMinor),"Return exceeds original value");
  const party=account(a,sales?"receivable":"payable"),vat=account(a,sales?"outputTax":"inputTax");
  const gl=[],stocks=[],stream=new Map();let stockValue=0,stockCommercial=0;
  for(const [idx,r] of rows.entries())if(r.policy.stock){
   const originalStock=(previous.stocks??[]).find(s=>s.lineIndex===r.originalLineIndex);
   const movement=stockReturn(db,a,{...r,netMinor:calc.lines[idx].netMinor},originalStock,date,sales,stream);
   stocks.push({...movement,lineIndex:r.originalLineIndex});
   stockValue=add(stockValue,Math.abs(movement.valueDiffMinor));
   stockCommercial=add(stockCommercial,calc.lines[idx].netMinor);
  }
  if(sales){
   if(stockValue)gl.push(line(account(a,"inventory"),stockValue,0),line(account(a,"expense"),0,stockValue));
   gl.push(line(account(a,"revenue"),calc.netMinor,0),line(party,0,calc.totalMinor));
   if(calc.taxMinor)gl.push(line(vat,calc.taxMinor,0));
  }else{
   if(stockValue)gl.push(line(account(a,"inventory"),0,stockValue));
   // Inventory reversal is the actual FIFO cost, while the vendor note
   // follows the commercial net. Native books the difference to expense.
   const expense=stockValue-stockCommercial-(calc.netMinor-stockCommercial);
   if(expense)gl.push(line(account(a,"expense"),Math.max(expense,0),Math.max(-expense,0)));
   gl.push(line(party,calc.totalMinor,0));if(calc.taxMinor)gl.push(line(vat,0,calc.taxMinor));
  }
  const roundAccount=roundingAccount(a,calc),payload=roundingPayload({...payloadBase,...(posAllocated?.allocated?{inclusiveReturnAllocation:true}:{})},roundAccount);roundingGL(gl,calc,roundAccount,sales,true);
  const signed={subtotalMinor:-calc.subtotalMinor,discountMinor:0-calc.discountMinor,netMinor:-calc.netMinor,taxMinor:0-calc.taxMinor,totalMinor:-calc.totalMinor,...(calc.roundingMinor?{roundingMinor:-calc.roundingMinor}:{}),lines:calc.lines.map(l=>({amountMinor:0-l.amountMinor,netMinor:0-l.netMinor,netRateMinor:l.netRateMinor,unitMinor:l.unitMinor}))};
  const result={id:doc,kind,nativeType:source.kind,date,original,returnLink:{original,absoluteTotalMinor:calc.totalMinor,lines:rows.map(r=>({originalLineIndex:r.originalLineIndex,quantityMicros:r.quantityMicros}))},calculation:signed,gl,ple:{invoice:doc,account:party,amountMinor:-calc.totalMinor},stock:null,...(share?{taxShare:share}:{})};
  if(stocks.length)result.stocks=stocks;
  return persist(db,a,doc,kind,date,payload,result);
 });
}
export function referenceReturnBalance(db,a,note){
 id(note);OK(a&&a.capabilities?.includes("invoice:read"),"Permission denied");
 const d=db.rows("SELECT kind,sealed FROM p_doc WHERE tenant=? AND id=?",a.tenant,note)[0];
 OK(d?.sealed===1&&["Sales Return","Purchase Return","Sales Credit Note","Purchase Credit Note"].includes(d.kind),"Unknown return");
 const value=db.rows("SELECT COALESCE(SUM(amount),0) AS amount FROM p_ple WHERE tenant=? AND invoice=?",a.tenant,note)[0].amount;
 OK(Number.isSafeInteger(value)&&value<=0,"Invalid return balance");return value;
}