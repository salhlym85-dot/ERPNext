"""Static inventory of the preserved native source. No site/DB access."""
import ast
import json
from pathlib import Path
from collections import Counter, defaultdict
import sys

APP=sys.argv[2] if len(sys.argv)>2 else "erpnext"
REFERENCE=sys.argv[3] if len(sys.argv)>3 else "6728cdf253f547742f09a40c1e6166d7900a9cb9"
ROOT=Path(sys.argv[1])/APP
LIFECYCLE={"before_insert","after_insert","before_validate","validate","before_save","on_update","before_submit","on_submit","before_cancel","on_cancel","on_trash","after_delete","on_update_after_submit","before_update_after_submit","on_change","before_rename","after_rename","autoname"}
fields_by_type=Counter()
modules=defaultdict(lambda: {"doctypes":0,"submittable":0,"child_tables":0,"singletons":0,"python_files":0,"frappe_import":0,"db_doc_calls":0,"whitelisted_functions":0})
docs={}
controllers=[]
other={}
issues=[]
def dotted(node):
    if isinstance(node,ast.Name):return node.id
    if isinstance(node,ast.Attribute):return dotted(node.value)+"."+node.attr
    return ""
for path in sorted(ROOT.rglob("*.json")):
    parts=path.relative_to(ROOT).parts
    if not parts or any(p in ("node_modules","dist","public","translations","change_log") for p in parts):continue
    if not any(p in ("doctype","report","workspace","print_format","page","dashboard","web_form","number_card","dashboard_chart") for p in parts):continue
    try:
        data=json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        issues.append({"path":str(path.relative_to(ROOT)),"error":type(exc).__name__})
        continue
    if not isinstance(data,dict):continue
    if data.get("doctype")=="DocType" and "fields" in data and data.get("name"):
        module=data.get("module") or parts[0]
        name=data["name"]
        if name in docs:issues.append({"duplicate":name});continue
        stats=modules[module]
        stats["doctypes"]+=1
        for k,field in (("submittable","is_submittable"),("child_tables","istable"),("singletons","issingle")):stats[k]+=bool(data.get(field))
        links=[]
        for f in data["fields"]:
            if not isinstance(f,dict):continue
            fields_by_type[f.get("fieldtype","unknown")]+=1
            if f.get("fieldtype") in ("Link","Dynamic Link","Table","Table MultiSelect"):
                links.append({"field":f.get("fieldname"),"type":f.get("fieldtype"),"target":f.get("options"),"required":bool(f.get("reqd"))})
        docs[name]={"module":module,"source":str(path.relative_to(ROOT)).replace("\\","/"),"submittable":bool(data.get("is_submittable")),"child":bool(data.get("istable")),"single":bool(data.get("issingle")),"links":links,"fields":len(data["fields"]),"permissions":len(data.get("permissions",[]))}
    elif data.get("doctype") in ("Report","Workspace","Print Format","Page","Dashboard","Web Form","Number Card","Dashboard Chart"):
        kind=data["doctype"]
        other.setdefault(kind,[]).append({"name":data.get("name"),"module":data.get("module"),"source":str(path.relative_to(ROOT)).replace("\\","/")})
for path in sorted(ROOT.rglob("*.py")):
    parts=path.relative_to(ROOT).parts
    if any(p in ("node_modules","public","dist","__pycache__") for p in parts):continue
    if path.name.startswith("test_") or "tests" in parts:continue
    module=parts[0]
    stats=modules[module]
    stats["python_files"]+=1
    try:tree=ast.parse(path.read_text(encoding="utf-8"))
    except Exception as exc:
        issues.append({"path":str(path.relative_to(ROOT)),"error":type(exc).__name__});continue
    imports=any((isinstance(node,ast.Import) and any(x.name=="frappe" or x.name.startswith("frappe.") for x in node.names)) or (isinstance(node,ast.ImportFrom) and (node.module=="frappe" or (node.module or "").startswith("frappe."))) for node in ast.walk(tree))
    if imports:stats["frappe_import"]+=1
    calls=Counter(dotted(node.func) for node in ast.walk(tree) if isinstance(node,ast.Call) and (dotted(node.func).startswith("frappe.db.") or dotted(node.func) in ("frappe.get_doc","frappe.get_all","frappe.get_list","frappe.get_value","frappe.new_doc","frappe.qb.from_")))
    if calls:stats["db_doc_calls"]+=1
    lifecycle=[];whitelist=[]
    for node in ast.walk(tree):
        if isinstance(node,(ast.FunctionDef,ast.AsyncFunctionDef)):
            if node.name in LIFECYCLE:lifecycle.append({"name":node.name,"line":node.lineno})
            if any(dotted(d.func if isinstance(d,ast.Call) else d)=="frappe.whitelist" for d in node.decorator_list):
                whitelist.append({"name":node.name,"line":node.lineno})
    stats["whitelisted_functions"]+=len(whitelist)
    if lifecycle or whitelist or calls:
        controllers.append({"source":str(path.relative_to(ROOT)).replace("\\","/"),"lifecycle":lifecycle,"whitelisted":whitelist,"db_calls":dict(calls)})
hooks={}
tree=ast.parse((ROOT/"hooks.py").read_text(encoding="utf-8"))
for node in tree.body:
    if isinstance(node,ast.Assign):
        for target in node.targets:
            if isinstance(target,ast.Name) and target.id in {"doc_events","scheduler_events","permission_query_conditions","has_permission","override_whitelisted_methods","override_doctype_class","extend_doctype_class","after_install","after_migrate","before_migrate"}:
                hooks[target.id]={"line":node.lineno,"value":ast.unparse(node.value)}
native=set(docs)
external=Counter(link["target"] for d in docs.values() for link in d["links"] if link["target"] and link["type"]!="Dynamic Link" and link["target"] not in native)
print(json.dumps({"source":REFERENCE,"app":APP,"doctypes":docs,"modules":modules,"other":other,"controllers":controllers,"hooks":hooks,"fieldtypes":fields_by_type,"external_link_targets":external,"parse_issues":issues},ensure_ascii=True,indent=2,sort_keys=True))
