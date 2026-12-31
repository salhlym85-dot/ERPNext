import {validId,requireThat,normalize,project} from './projection.mjs';

// One pre-provisioned binding per company. Identity, plan and grants come from
// trusted server configuration, never from a request body. No public handler.
export async function setup(db,company){
  requireThat(validId(company),'bad company');
  await db.exec('CREATE TABLE IF NOT EXISTS nx_identity (slot INTEGER PRIMARY KEY CHECK(slot=1),company TEXT NOT NULL)');
  await db.prepare('INSERT OR IGNORE INTO nx_identity VALUES(1,?)').bind(company).run();
  await verify(db,company);
  await db.exec('CREATE TABLE IF NOT EXISTS nx_commands (scope TEXT NOT NULL, rev INTEGER NOT NULL, id TEXT NOT NULL, actor TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(scope,rev), UNIQUE(scope,id))');
  await db.exec('CREATE TABLE IF NOT EXISTS nx_adjustments (scope TEXT NOT NULL, rev INTEGER NOT NULL, document TEXT NOT NULL, account TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount<>0), PRIMARY KEY(scope,rev,document,account))');
}
async function verify(db,company){
  requireThat(await db.prepare('SELECT company FROM nx_identity WHERE slot=1').first('company')===company,'company mismatch');
}
function deltas(before,after){
  const amounts=new Map();
  for(const [lines,sign] of [[before.ledger,-1],[after.ledger,1]]){
    for(const l of lines){
      const key=l.id+':'+l.account;
      const amount=(amounts.get(key)??0)+sign*l.amount;
      requireThat(Number.isSafeInteger(amount),'adjustment overflow');
      amounts.set(key,amount);
    }
  }
  return [...amounts].filter(([,v])=>v).map(([key,amount])=>{
    const [document,account]=key.split(':');
    return {document,account,amount};
  });
}
export function inventoryService(bindings,accessFor){
  const configured=new Map(bindings);
  requireThat(new Set(configured.values()).size===configured.size,'shared binding');
  async function authorize(identity,warehouse,item,action){
    const grant=await accessFor(identity);
    requireThat(grant && validId(grant.actor)&&validId(grant.company)&&validId(warehouse)&&validId(item)
      &&grant.warehouses?.includes(warehouse)&&grant.permissions?.includes(action)
      &&grant.plan?.includes(action),'access denied');
    const db=configured.get(grant.company);
    requireThat(db,'unknown company');
    await verify(db,grant.company);
    return {db,scope:warehouse+':'+item,actor:grant.actor};
  }
  async function load(db,scope){
    const {results}=await db.prepare('SELECT rev,actor,body FROM nx_commands WHERE scope=? ORDER BY rev').bind(scope).all();
    return results.map(({rev,actor,body},i)=>{
      requireThat(i+1===rev,'revision gap');
      return {rev,actor,command:JSON.parse(body)};
    });
  }
  return {
    async report(identity,warehouse,item,action){
      requireThat(['quantity','books','audit'].includes(action),'invalid report');
      const {db,scope}=await authorize(identity,warehouse,item,action);
      if(action==='audit'){
        const {results}=await db.prepare('SELECT c.rev,c.actor,c.id,c.body,a.document,a.account,a.amount FROM nx_commands c LEFT JOIN nx_adjustments a ON a.scope=c.scope AND a.rev=c.rev WHERE c.scope=? ORDER BY c.rev,a.document,a.account').bind(scope).all();
        return results;
      }
      const entries=await load(db,scope);
      const result=project(entries.map(x=>x.command));
      return action==='quantity'?{qty:result.stock.qty}:{revision:entries.length,...result};
    },
    async post(identity,warehouse,item,input){
      const e=normalize(input);
      const {db,scope,actor}=await authorize(identity,warehouse,item,e.kind);
      const body=JSON.stringify(e);
      for(let attempt=0;attempt<12;attempt++){
        const entries=await load(db,scope);
        const existing=entries.find(x=>x.command.id===e.id);
        if(existing){
          requireThat(existing.actor===actor&&JSON.stringify(existing.command)===body,'conflicting request');
          return {revision:existing.rev,id:e.id};
        }
        const history=entries.map(x=>x.command),revision=history.length+1;
        const changes=deltas(project(history),project([...history,e]));
        const statements=[
          db.prepare('INSERT INTO nx_commands(scope,rev,id,actor,body) VALUES(?,?,?,?,?)').bind(scope,revision,e.id,actor,body)
        ];
        // Repricing changes are appended, never written over historical lines.
        if(changes.length)statements.push(db.prepare(
          "INSERT INTO nx_adjustments(scope,rev,document,account,amount) SELECT ?,?,json_extract(value,'$.document'),json_extract(value,'$.account'),json_extract(value,'$.amount') FROM json_each(?)"
        ).bind(scope,revision,JSON.stringify(changes)));
        try{
          await db.batch(statements);
          return {revision,id:e.id};
        }catch(err){
          if(!/UNIQUE constraint failed: nx_commands\.scope, nx_commands\.(rev|id)/.test(String(err)))throw err;
        }
      }
      throw new Error('contention; retry with same id');
    }
  };
}
