"""Inspect each native controller's declared lifecycle entry points and calls.
Static evidence only: inherited/dynamic dispatch and runtime integrations require
execution traces and parity tests before marking a workflow complete.
"""
import ast,json
from pathlib import Path
import sys
root=Path(sys.argv[1])/"erpnext"
inventory=json.loads((root.parent/"portable/docs/native-inventory.json").read_text())
def dotted(node):
    if isinstance(node,ast.Name):return node.id
    if isinstance(node,ast.Attribute):return dotted(node.value)+"."+node.attr
    if isinstance(node,ast.Call):return dotted(node.func)+"()"
    return ""
lifecycle={"autoname","before_insert","after_insert","before_validate","validate","before_save","on_update","before_submit","on_submit","before_cancel","on_cancel","before_update_after_submit","on_update_after_submit","on_trash","after_delete","on_change","before_rename","after_rename"}
def scan(path):
    tree=ast.parse(path.read_text(encoding="utf-8"))
    result=[]
    for cls in (n for n in tree.body if isinstance(n,ast.ClassDef)):
        methods=[]
        for fn in cls.body:
            if isinstance(fn,(ast.FunctionDef,ast.AsyncFunctionDef)) and fn.name in lifecycle:
                calls=[]
                for call in sorted((n for n in ast.walk(fn) if isinstance(n,ast.Call)),key=lambda n:(n.lineno,n.col_offset)):
                    target=dotted(call.func)
                    if target and len(target)<180:calls.append({"target":target,"line":call.lineno})
                methods.append({"hook":fn.name,"line":fn.lineno,"calls":calls})
        if methods:result.append({"class":cls.name,"bases":[ast.unparse(b) for b in cls.bases],"hooks":methods})
    return result
out={}
for name,meta in inventory["doctypes"].items():
    path=(root/meta["source"]).with_suffix(".py")
    out[name]={"submittable":meta["submittable"],"child":meta["child"],"controller":str(path.relative_to(root)).replace("\\","/") if path.is_file() else None,"lifecycle":scan(path) if path.is_file() else []}
print(json.dumps(out,ensure_ascii=True,indent=2,sort_keys=True))
