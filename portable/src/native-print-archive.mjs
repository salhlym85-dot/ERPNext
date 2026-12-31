// Read-only archival output adapter. It does not generate new PDFs or assert
// PDF/A, ZATCA or legal approval. Metadata must come from trusted immutable
// storage, not the browser or caller. The actual document was rendered natively.
export async function readVerifiedNativePrint({authorizedTenant,model,type,id,manifest,loadBytes}){
  if(!authorizedTenant||typeof authorizedTenant!=='string'||!model||!Array.isArray(manifest))throw new Error('Print access denied');
  const doc=model.document(type,id);
  const eligible=manifest.filter(x=>x.tenant===authorizedTenant&&x.type===type&&x.id===id&&x.format==='Standard');
  if(eligible.length!==1)throw new Error('Print artifact unavailable or access denied');
  const x=eligible[0];
  if(x.totalMinor!==doc.totalMinor||!Number.isSafeInteger(x.bytes)||x.bytes<=0||x.bytes>20_000_000||!/^[a-f0-9]{64}$/.test(x.sha256)||!/^[a-z0-9_-]+\.pdf$/.test(x.file)||x.nativeExtractVerified!==true)throw new Error('Invalid print metadata');
  const loaded=await loadBytes(x.file);
  if(!(loaded instanceof Uint8Array)||loaded.byteLength!==x.bytes)throw new Error('Print byte length mismatch');
  const bytes=new Uint8Array(loaded); // never hand back a mutable storage buffer
  if(new TextDecoder().decode(bytes.subarray(0,5))!=='%PDF-')throw new Error('Invalid PDF header');
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
  if(sha!==x.sha256)throw new Error('Print integrity mismatch');
  return {contentType:'application/pdf',sha256:sha,bytes};
}
