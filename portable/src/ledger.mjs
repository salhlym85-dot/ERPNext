// Portable, deliberately bounded first parity slice. This is internal, not an
// invoice issuance API. Full tax, inventory, currency and note handling are not
// implemented here; do not route customer invoices into it.
const MAX = 1_000_000_000_000;
const TOKEN = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/;
function token(v, label) {
  if (typeof v !== 'string' || !TOKEN.test(v)) throw new TypeError('Invalid '+label);
  return v;
}
export function referenceJournal(tenant, raw) {
  token(tenant, 'tenant'); // Must be provided only by trusted authorization layer.
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError('Invalid command');
  const allowed = ['id','type','currency','netMinor','totalMinor','taxMinor','updateStock','isReturn','discountMinor'];
  if (Object.keys(raw).some(k=>!allowed.includes(k))) throw new TypeError('Unsupported field');
  const {id,type,currency,netMinor,totalMinor,taxMinor,updateStock,isReturn,discountMinor}=raw;
  token(id,'document ID');
  if (!['Sales Invoice','Purchase Invoice'].includes(type) ||
      currency !== 'SAR' || !Number.isSafeInteger(netMinor) || netMinor <= 0 || netMinor > MAX ||
      totalMinor !== netMinor || taxMinor !== 0 || discountMinor !== 0 ||
      updateStock !== false || isReturn !== false)
    throw new TypeError('Unsupported or invalid reference scenario');
  const map=type==='Sales Invoice' ? [['Receivable',netMinor,0],['Income',0,netMinor]] :
    [['Cost of Goods Sold',netMinor,0],['Payable',0,netMinor]];
  return {tenant,id,type,currency,netMinor,totalMinor,lines:map.map(([accountType,debit,credit],n)=>({n:n+1,accountType,debit,credit}))};
}
export function initialize(db) {
  // Single-tenant transaction boundary is controlled by the storage adapter.
  for(const statement of SCHEMA) db.run(statement);
}
export function postReferenceJournal(db, tenant, command) {
  const document=referenceJournal(tenant,command);
  const fingerprint=JSON.stringify(document); // deterministic and includes all implemented fiscal inputs
  return db.transaction(()=>{
    const existing=db.rows('SELECT payload, sealed FROM journal WHERE tenant=? AND id=?',tenant,document.id)[0];
    if(existing) {
      if(existing.payload!==fingerprint || existing.sealed!==1) throw new Error('Document conflict');
      return {...document,replayed:true};
    }
    db.run('INSERT INTO journal(tenant,id,payload,sealed) VALUES (?,?,?,0)',tenant,document.id,fingerprint);
    for(const line of document.lines)
      db.run('INSERT INTO journal_line(tenant,id,n,account_type,debit,credit) VALUES (?,?,?,?,?,?)',
        tenant,document.id,line.n,line.accountType,line.debit,line.credit);
    db.run('UPDATE journal SET sealed=1 WHERE tenant=? AND id=?',tenant,document.id);
    return {...document,replayed:false};
  });
}
export function readReferenceJournal(db, tenant, id) {
  token(tenant,'tenant');token(id,'document ID');
  return db.rows('SELECT l.account_type AS accountType,l.debit,l.credit FROM journal_line l JOIN journal j ON j.tenant=l.tenant AND j.id=l.id WHERE l.tenant=? AND l.id=? AND j.sealed=1 ORDER BY l.n',tenant,id);
}
const SCHEMA=[
  'CREATE TABLE IF NOT EXISTS journal (tenant TEXT NOT NULL,id TEXT NOT NULL,payload TEXT NOT NULL,sealed INTEGER NOT NULL CHECK(sealed IN(0,1)),PRIMARY KEY(tenant,id)) STRICT',
  'CREATE TABLE IF NOT EXISTS journal_line (tenant TEXT NOT NULL,id TEXT NOT NULL,n INTEGER NOT NULL CHECK(n>0),account_type TEXT NOT NULL,debit INTEGER NOT NULL CHECK(debit>=0 AND debit<=1000000000000),credit INTEGER NOT NULL CHECK(credit>=0 AND credit<=1000000000000),CHECK((debit>0 AND credit=0) OR (credit>0 AND debit=0)),PRIMARY KEY(tenant,id,n),FOREIGN KEY(tenant,id) REFERENCES journal(tenant,id)) STRICT',
  "CREATE TRIGGER IF NOT EXISTS journal_insert_gate BEFORE INSERT ON journal WHEN NEW.sealed<>0 OR EXISTS(SELECT 1 FROM journal WHERE tenant=NEW.tenant AND id=NEW.id) BEGIN SELECT RAISE(ABORT,'journal must start unsealed'); END",
  "CREATE TRIGGER IF NOT EXISTS journal_seal_gate BEFORE UPDATE ON journal WHEN OLD.sealed<>0 OR NEW.sealed<>1 OR NEW.tenant<>OLD.tenant OR NEW.id<>OLD.id OR NEW.payload<>OLD.payload OR (SELECT COUNT(*) FROM journal_line WHERE tenant=OLD.tenant AND id=OLD.id)<2 OR (SELECT COALESCE(SUM(debit-credit),0) FROM journal_line WHERE tenant=OLD.tenant AND id=OLD.id)<>0 BEGIN SELECT RAISE(ABORT,'invalid sealing'); END",
  "CREATE TRIGGER IF NOT EXISTS journal_delete_gate BEFORE DELETE ON journal BEGIN SELECT RAISE(ABORT,'immutable journal'); END",
  "CREATE TRIGGER IF NOT EXISTS line_insert_gate BEFORE INSERT ON journal_line WHEN COALESCE((SELECT sealed FROM journal WHERE tenant=NEW.tenant AND id=NEW.id),-1)<>0 BEGIN SELECT RAISE(ABORT,'journal unavailable'); END",
  "CREATE TRIGGER IF NOT EXISTS line_update_gate BEFORE UPDATE ON journal_line BEGIN SELECT RAISE(ABORT,'immutable line'); END",
  "CREATE TRIGGER IF NOT EXISTS line_delete_gate BEFORE DELETE ON journal_line BEGIN SELECT RAISE(ABORT,'immutable line'); END"
];