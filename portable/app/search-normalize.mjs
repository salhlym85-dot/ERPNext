// Keep the same exact NFKD search semantics used by the original UI. The
// SQL fast path is deliberately conservative: unsupported Unicode remains
// eligible for JavaScript matching rather than silently disappearing.
export const normalizeSearch=v=>String(v??'').normalize('NFKD').replace(/[\u064B-\u065F\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/[٠-٩]/g,n=>String(n.charCodeAt(0)-1632)).toLowerCase().trim();
const substitutions=[['آ','ا'],['أ','ا'],['إ','ا'],['ؤ','و'],['ئ','ي'],...Array.from({length:21},(_,i)=>[String.fromCharCode(0x064B+i),'']),['\u0670',''],...Array.from({length:10},(_,i)=>[String.fromCharCode(0x0660+i),String(i)])];
// Inputs are repository-owned SQL expressions only; user text is always a
// separate bound parameter. Do not extend the character set without parity
// evidence for every added Unicode code point.
export const sqlSearchKey=expr=>substitutions.reduce((x,[from,to])=>`replace(${x},'${from}','${to}')`,`lower(${expr})`);
export const sqlUnsupportedSearch=expr=>`(${expr} GLOB '*[^ -~ء-يً-ٟ٠-٩ٰ]*')`;
