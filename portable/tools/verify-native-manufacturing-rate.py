"""Execute the preserved ERPNext rate function in isolation for bounded FIFO inputs.

This is source-function differential evidence, not a native Frappe site or
submitted stock entry. No BOM estimates, scrap, secondary outputs, overhead,
or separate material consumption are involved in the tested branch.
"""
import ast
import json
import random
from pathlib import Path
from types import SimpleNamespace

root = Path(__file__).resolve().parents[2]
source = root / "erpnext/stock/doctype/stock_entry/stock_entry.py"
tree = ast.parse(source.read_text(encoding="utf-8"))
func = next(n for n in ast.walk(tree) if isinstance(n, ast.FunctionDef) and n.name == "get_basic_rate_for_manufactured_item")
isolated = ast.Module(body=[func], type_ignores=[])
scope = {
    "frappe": SimpleNamespace(get_single=lambda name: SimpleNamespace(material_consumption=False)),
    "flt": float,
}
exec(compile(isolated, str(source), "exec"), scope)
reference = scope[func.name]
entry = SimpleNamespace(
    get_costed_out_items_cost=lambda: 0,
    get_manually_rated_finished_items=lambda: (0, 0),
    flags=SimpleNamespace(via_repost=False),
)
rng = random.Random(20261231)
out = []
for _ in range(2000):
    quantity = rng.randint(1, 150)
    target_rate = rng.randint(1, 150000)
    value = quantity * target_rate
    native_rate = reference(entry, quantity, value / 100, True)
    cents = round(native_rate * 100)
    assert abs(native_rate * 100 - cents) < 1e-7
    split = rng.randint(1, value - 1) if value > 1 else value
    if split == value:
        values = [value]
    else:
        values = [split, value - split]
    out.append({"quantity": quantity, "valueMinor": value, "nativeRateMinor": cents, "sourceValues": values})
print(json.dumps(out, separators=(",", ":")))
