import test from 'node:test';
import assert from 'node:assert/strict';
import {calculatePayroll,payrollMonth} from '../app/payroll-calculation.mjs';
const employee='EMP-1',policy={overtimeHourlyMinor:3000,bonusMinor:10000,employerContributions:[{account:'2202',amountMinor:2000,reason:'Approved employer contribution'}],deductions:[{account:'2201',amountMinor:5000,reason:'Approved deduction'}]};
const person=(id,date)=>id===employee?{id,name:'Employee',department:'Operations',designation:'Clerk',status:'Active',compensation:{effective:date<'2026-02-15'?'2026-01-01':'2026-02-15',baseMinor:date<'2026-02-15'?280000:560000,allowancesMinor:28000}}:null;
const attendance=(id,date)=>({employee:id,date,revision:1,input:JSON.stringify({employee:id,date,status:date.endsWith('-01')?'Unpaid Leave':date.endsWith('-02')?'Paid Leave':'Present',workMinutes:date.endsWith('-01')||date.endsWith('-02')?0:480,overtimeMinutes:date.endsWith('-03')?90:0})});
test('calendar-day exact proration with midmonth salary change, unpaid and paid leave, approved overtime and deductions',()=>{
 const p=calculatePayroll('2026-02',employee,policy,person,attendance);
 assert.equal(p.activeDays,28);assert.equal(p.paidDays,27);assert.equal(p.baseMinor,410000);assert.equal(p.allowancesMinor,27000);assert.equal(p.overtimeMinor,4500);assert.equal(p.grossMinor,451500);assert.equal(p.netMinor,446500);assert.equal(p.employerMinor,2000);
 assert.equal(p.records.length,28);assert.equal(payrollMonth('2028-02').days,29);
});
test('hire or end mid-month, attendance missing, no implicit overtime/deduction, exact rounding',()=>{
 const hired=(id,d)=>d>='2026-02-15'&&d<'2026-02-20'?person(id,d):null;
 const p=calculatePayroll('2026-02',employee,{...policy,bonusMinor:0,deductions:[]},hired,attendance);assert.equal(p.activeDays,5);assert.equal(p.baseMinor,100000);assert.equal(p.allowancesMinor,5000);
 assert.throws(()=>calculatePayroll('2026-02',employee,policy,person,(id,d)=>d.endsWith('-15')?null:attendance(id,d)),/Missing approved attendance/);
 assert.throws(()=>calculatePayroll('2026-02',employee,{...policy,overtimeHourlyMinor:0},person,attendance),/overtime rate/);
 assert.throws(()=>calculatePayroll('2026-02',employee,{...policy,deductions:[{account:'2201',amountMinor:500000,reason:'Over'}]},person,attendance),/Deductions exceed/);
});
