// Cloudflare SQLite-backed Durable Object adapter. No Cloudflare dependency in
// the domain module, other runtimes can implement this same narrow interface.
export function durableStore(storage) {
  return {
    run(sql,...args){storage.sql.exec(sql,...args).toArray();},
    rows(sql,...args){return storage.sql.exec(sql,...args).toArray();},
    transaction(op){return storage.transactionSync(op);}
  };
}