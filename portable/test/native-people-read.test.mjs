import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {openReferencePeopleRead} from '../src/native-people-read.mjs';
const fixture=JSON.parse(readFileSync(new URL('./native-hrms-reference.json',import.meta.url)));
const {expected,...source}=fixture;
const auth={tenant:source.tenant,employeeIds:[source.employee.id],projectIds:[source.project.id],capabilities:['payroll:read','attendance:read','expenses:read','timesheet:read','project:read']};
const model=openReferencePeopleRead(source,auth);
for(const [method,ref] of [['salary','salary'],['attendance','attendance'],['expenses','expense'],['timesheet','timesheet'],['project','project']])test('native '+ref+' exact report parity',()=>assert.deepEqual(model[method](),expected[ref]));
test('project reader cannot obtain salary, expense, attendance or timesheet data',()=>{const restricted=openReferencePeopleRead(source,{...auth,capabilities:['project:read']});assert.deepEqual(restricted.project(),expected.project);for(const m of ['salary','expenses','attendance','timesheet'])assert.throws(()=>restricted[m](),/denied/);});
test('tenant mismatch refused',()=>assert.throws(()=>openReferencePeopleRead(source,{...auth,tenant:'other'}),/Tenant/));
test('employee and project scope enforced',()=>{const restricted=openReferencePeopleRead(source,{...auth,employeeIds:[],projectIds:[]});for(const m of ['salary','expenses','attendance','timesheet','project'])assert.throws(()=>restricted[m](),/denied/);});
for(const [name,method,edit] of [
 ['salary component tampering','salary',x=>{x.salary.earnings[0].amountMinor++}],
 ['attendance duplicate','attendance',x=>{x.attendance.push(x.attendance[0])}],
 ['expense ledger tampering','expenses',x=>{x.expense.ple[0].minor++}],
 ['timesheet duration tampering','timesheet',x=>{x.timesheet.lines[0].hours++}],
 ['wrong task link','timesheet',x=>{x.timesheet.lines[0].task='other'}],
 ['project duplicate task','project',x=>{x.project.tasks.push(x.project.tasks[0])}]
])test('reject '+name,()=>{const copy=structuredClone(source);edit(copy);assert.throws(()=>openReferencePeopleRead(copy,auth)[method]());});
