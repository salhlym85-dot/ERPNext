import {DatabaseSync} from 'node:sqlite';
export function nodeStore(path=':memory:') {
  const sqlite=new DatabaseSync(path);
  sqlite.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  return {
    run(sql,...args){sqlite.prepare(sql).run(...args);},
    rows(sql,...args){return sqlite.prepare(sql).all(...args).map(row=>({...row}));},
    transaction(op){sqlite.exec('BEGIN IMMEDIATE');try{const value=op();sqlite.exec('COMMIT');return value;}catch(error){sqlite.exec('ROLLBACK');throw error;}},
    close(){sqlite.close();}
  };
}