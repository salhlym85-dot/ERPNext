"""Verify browser-created synthetic PDF previews with pypdf."""
from pypdf import PdfReader
from pathlib import Path
import json,hashlib,re,sys
root=Path(sys.argv[1])
result=[]
for entry in json.loads((root/"manifest.json").read_text()):
 p=root/entry["file"];data=p.read_bytes()
 pages=[page.extract_text() or "" for page in PdfReader(p).pages]
 assert all(entry["id"] in re.sub(r"\s+","",x) and "TEST PREVIEW" in x for x in pages),entry["id"]
 text="\n".join(pages);compact=re.sub(r"\s+","",text)
 amount=f'{entry["totalMinor"]/100:,.2f}'
 assert amount in text and any("\u0600"<=c<="\u06ff" for c in text)
 for code in entry["lines"]:assert compact.count(code)>=1,(entry["id"],code)
 if entry["stress"]:
  assert len(pages)>1 and all(compact.count(code)==1 for code in entry["lines"])
 else:assert len(pages)==1,(entry["id"],len(pages))
 result.append({"id":entry["id"],"pages":len(pages),"lines":len(entry["lines"]),"totalMinor":entry["totalMinor"],"sha256":hashlib.sha256(data).hexdigest(),"repeatIdentityAndTestWarning":True,"status":"PASS"})
print(json.dumps(result,indent=2))
