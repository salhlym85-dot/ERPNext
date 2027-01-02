// Shared, deterministic company print palette and bounded image settings.
// No original company information or colors are hardcoded.
export const LETTERHEAD_LIMITS=Object.freeze({
 headerData:{max:72000,width:1440,height:360},footerData:{max:48000,width:1440,height:240},
 watermarkData:{max:48000,width:800,height:800}
});
export const EMPTY_LETTERHEAD=()=>({headerData:'',footerData:'',watermarkData:'',secondary:'#b88754',unifiedNumber:''});
const hex=x=>'#'+x.map(n=>Math.round(n).toString(16).padStart(2,'0')).join('');
const lum=([r,g,b])=>[r,g,b].map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((n,x,i)=>n+x*[.2126,.7152,.0722][i],0);
const colorDistance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const darken=x=>{let c=x;while((1.05/(lum(c)+.05))<4.5)c=c.map(v=>v*.9);return c;};
// Ignore white/transparent background and near-neutral antialiasing. Favor
// a legible dark brand color; choose a distinct supporting hue if present.
export function extractBrandPalette(samples,fallback='#825133'){
 const bins=new Map();
 for(const pixels of samples)for(let i=0;i+3<pixels.length;i+=4){
  const weight=4/pixels.length;
  const c=[pixels[i],pixels[i+1],pixels[i+2]],max=Math.max(...c),min=Math.min(...c);
  if(pixels[i+3]<200||max-min<24||max<26||min>230)continue;
  const key=c.map(v=>Math.floor(v/32)).join(','),old=bins.get(key)??{n:0,s:[0,0,0]};
  old.n+=weight;for(let j=0;j<3;j++)old.s[j]+=c[j]*weight;bins.set(key,old);
 }
 const ranked=[...bins.values()].map(v=>({n:v.n,c:v.s.map(s=>s/v.n)})).sort((a,b)=>b.n-a.n);
 if(!ranked.length)return {accent:fallback,secondary:fallback};
 const main=ranked.filter(v=>lum(v.c)<.27&&v.n>=ranked[0].n*.12)[0]??ranked[0];
 const other=ranked.find(v=>v.n>=ranked[0].n*.07&&colorDistance(v.c,main.c)>95)??main;
 return {accent:hex(darken(main.c)),secondary:hex(other.c)};
}

// Raster dimensions are read without executing embedded content. Both the
// profile validator and the renderer use the same parser.
export function rasterDimensions(data,png){
 const u=i=>data.charCodeAt(i),word=i=>u(i)*256+u(i+1);
 if(png){if(data.slice(12,16)!=='IHDR')return null;const n=i=>u(i)*16777216+u(i+1)*65536+u(i+2)*256+u(i+3);return [n(16),n(20)];}
 for(let i=2;i<data.length-9;){if(u(i)!==255)return null;while(u(i)===255)i++;const tag=u(i++);if(tag===0xda||tag===0xd9)return null;const size=word(i);if(size<2||i+size>data.length)return null;if([0xc0,0xc1,0xc2].includes(tag))return [word(i+5),word(i+3)];i+=size;}
 return null;
}
