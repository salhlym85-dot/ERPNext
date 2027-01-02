import {reasons,legacyErrors} from './web/operation-feedback.mjs';
import {workspaceOrderProfit,workspaceOrderCosts,workspaceAssignOrderCost,workspaceReleaseOrderCost} from './workspace.mjs';
import {workspaceExpenseLifecycle} from './workspace.mjs';
import {expenseMember,expenseMembers,bindExpenseMember} from './directory.mjs';
import {verifyExpenseMember,personalExpenseList,personalExpenseDetail,personalExpenseSubmit,personalExpenseAttach,personalExpenseFile} from './workspace.mjs';
import {applyCompanyLetterhead} from '../src/company-letterhead.mjs';
import {companyPrintProfile} from './commercial-print-data.mjs';
import {WorkspaceReadCache,preservesWorkspaceReadCache} from './workspace-read-cache.mjs';
import {paginateA4Document} from '../src/print-pagination.mjs';
import {commercialWorkflow} from './commercial-workflow.mjs';
import {workspaceStreamExport,workspaceArchiveSchema,restoreWorkspaceSteps} from './workspace.mjs';
import {streamSnapshotRange,removeStreamSnapshot} from './archive-stream-snapshot.mjs';
import {beginStreamRestore,putStreamRestoreChunk,validateStreamRestore,commitStreamRestore,cancelStreamRestore,inspectStreamRestore,activeStreamRestore,stepStreamRestore,guardReplay} from './archive-stream-stage.mjs';
import {monthlyArchiveFrames,encodeArchiveFrames,STREAM_REPLAY_LIMIT} from './web/archive-stream-file.mjs';
import {storeVaultStream,readVaultArtifactBody} from './monthly-backup-engine.mjs';
import {unifiedReport} from './report-preview.mjs';
import {reportDocument} from './report-document.mjs';
import {documentRegisterCSV,documentRegisterPrint} from './document-register.mjs';
import {workspaceApprovalsView,workspaceDocumentsView,workspaceReportDirectory} from './workspace.mjs';
import {workspaceManufacturingView,workspaceManufacturingDetail,workspaceManufacturingReadiness,workspaceManufacturingLookups,workspaceManufacturingPreview,workspaceManufacturingSourceRecord} from './workspace.mjs';
import {manufacturingCSV,manufacturingPrint,manufacturingReadinessCSV,manufacturingReadinessPrint} from './manufacturing-print.mjs';
import {rentalCSV,rentalPrint,rentalCalendarCSV,rentalCalendarPrint} from './rental-print.mjs';
import {workspaceRentalView,workspaceRentalDetail,workspaceRentalCalendar,workspaceRentalLookups,workspaceRentalInvoicePreview} from './workspace.mjs';
import {assetCSV,assetPrint} from './asset-print.mjs';
import {workspaceAssetView,workspaceAssetDetail,workspaceAssetLookups,workspaceAssetDepreciationCandidates,saveWorkspaceAssetProfile,workspaceAssetCustodians,depreciateWorkspaceAssetBatch} from './workspace.mjs';
import {projectCSV,projectPrint} from './project-print.mjs';
import {createBackupChallenge,configureMonthlyBackup,backupPlan,scheduleWorkspaceAlarm,backupVaultName,vaultHistory,storeVaultArtifact,runMonthlyBackup} from './monthly-backup-engine.mjs';
import {MONTHLY_MAX,slotOK,digest} from './web/monthly-backup-crypto.mjs';
import {payrollRegisterPrint,payrollRegisterCSV,payrollPaymentPrint} from './payroll-print.mjs';
import {workspacePayrollView,workspacePayrollDetail,workspacePayrollBalances,workspacePayrollSlip,workspacePayrollRoster,workspacePayrollAccounts,workspacePayrollPrepare,workspacePayrollPreviewPage,workspacePayrollConfirm,workspacePayrollCommandStatus,workspacePayrollPreviewSlip,workspacePayrollCancelPreview,workspacePayrollPaymentDetail,workspacePayrollRegister,workspacePayrollStage,workspacePayrollExecute,workspacePayrollCancelCommand,workspacePayrollQueue} from './workspace.mjs';
import {PAYROLL_REQUEST_MAX} from './payroll-engine.mjs';
import {hrCSV,attendanceCSV,hrDirectoryPrint,hrAttendancePrint,hrProfilePrint} from './hr-print.mjs';
import {COMMERCIAL_EVIDENCE_REQUEST_MAX} from './commercial-evidence.mjs';
import {ATTACHMENT_REQUEST_MAX,verifyExpenseArchiveAttachments} from './expense-attachments.mjs';
import {expenseCSV,expensePrint} from './expense-print.mjs';
import {paymentCSV,paymentPrint} from './payment-print.mjs';
import {accountingCSV,accountingPrint,accountingDetailPrint,bankPrint,bankCSV} from './accounting-print.mjs';
import {inventoryView,inventoryDirectory,inventoryQuery,inventoryCSV,stockLedgerCSV,inventoryPrintInput,renderInventoryPrint} from './inventory-view.mjs';
import {commercialSalesPage,salesListInput,commercialTradePage,commercialListCSV,tradeListInput,tradeNavigationIds,recordPosition} from './sales-query.mjs';
import {documentActivityType,activityPermits,scopeSalesInput,noteOtherActivities} from './activity-scope.mjs';
import {salesDeliveryInput,salesDeliveryPage,matchesActivity} from './sales-cycle.mjs';
import {withInvoiceFacts} from './invoice-due.mjs';
import {invoiceDraftId} from './invoice-draft.mjs';
import {createTradeRegisterCache,tradeRegisterSource} from './trade-register-cache.mjs';
import {renderBalanceConfirmation} from './confirmation-print.mjs';
import {listInput,detailInput,statementInput,contactMatches,contactDirectory,contactDetail,contactsCSV,statementHTML} from './contact-query.mjs';
import {homeProjection} from './home-state.mjs';
import {developerLogin,developerSession,developerLogout} from './developer-auth.mjs';
import {preparedFiscalPeriods,runFiscalPreparation} from './fiscal-preparation.mjs';
import {archiveCapacity} from './archive-capacity.mjs';
import {grantProof,enforceBranchScope,projectBranchState,projectBranchPOS,projectBranchCarts} from './branch-scope.mjs';
import {projectDocumentMutation} from './entitlement-projection.mjs';
import {saveRoleProfile,assignRoleProfile,effectiveRoleProfile,roleProfileCatalog} from './role-policy-engine.mjs';
import {workspaceEntitlement,savePlatformPlan,savePlatformSubscription,savePlatformActivity,platformCatalog,platformManagementView,platformTenantDetail,platformPlanDetail,isPlatformAdmin} from './entitlement-engine.mjs';
import {enforceWorkspaceEntitlement,projectEntitledState,hasModule} from './entitlement-policy.mjs';
import {beginRestoreStage,putRestoreChunk,commitRestoreStage,abortRestoreStage,CHUNK_REQUEST_MAX} from './restore-staging.mjs';
import {verifyArchivePayload} from './web/archive-crypto.mjs';
import {seedPrivateLab} from './private-lab.mjs';
import {DurableObject} from 'cloudflare:workers';
import {durableStore} from '../src/do-store.mjs';
import {initializeDirectoryProtection,provisionOwner,openDeveloperLab,signInWorkspace,authenticateWorkspace,signOutWorkspace,createWorkspaceMember,listWorkspaceMembers,deactivateWorkspaceMember,resetWorkspaceMemberKey,resetPlatformOwnerKey,workspaceMemberHistory,verifyMessageRecipient,listMessageRecipients,verifyPOSSupervisor} from './directory.mjs';
import {workspaceExpenseTypeSave,attachCommercialEvidence,readCommercialEvidence,initializeWorkspace,workspaceState,workspaceSettingsSource,workspaceHomeSource,workspaceSalesSource,workspaceSalesDeliverySource,workspaceInvoiceDraft,workspaceInvoiceDraftPolicy,workspaceInvoiceDraftDetail,workspaceOpenInvoiceDrafts,workspaceSalesPagedSource,workspaceSalesDetailSource,workspaceSalesRecordPosition,workspaceSalesNavigationIds,workspaceTradeNavigationSource,workspaceSalesTradeDetailSource,workspaceSalesFormSource,workspaceCommercialMasterLookup,workspaceContactSource,workspaceContactsPagedSource,workspaceContactPagedDetail,workspaceContactHistory,workspacePartyStatement,workspaceInventorySource,workspaceInventoryPagedSource,workspaceInventoryControls,workspaceStockLedger,workspaceReservationCandidates,workspaceCreateConfirmation,workspaceListConfirmations,workspaceReadConfirmation,workspaceRecordConfirmation,saveCompany,readWorkspaceFiscalPeriods,activateWorkspaceFiscalPeriod,previewWorkspaceFiscalClose,closeWorkspaceFiscalPeriod,readWorkspaceFiscalBalance,saveWarehouse,createWorkspaceBranch,reviseWorkspaceBranch,createWorkspaceBranchWarehouse,readWorkspaceBranches,reportWorkspaceBranchStock,saveParty,saveItem,issueInvoice,issueAttributedWorkspaceDocument,issueReceipt,issueSupplierPayment,issueReturn,issueWorkspacePriceNote,issueServiceProgress,issueTrade,invoiceTrade,createWorkspaceAccount,postWorkspaceJournal,issueStockEntry,issueStockCount,issueReservation,issueFulfillment,issueFulfillmentCredit,issuePhysicalReturn,issueAllocatedPayment,issueCreditAllocation,issueCreditRefund,issuePaymentReversal,issueAdvance,issueWorkspaceExpense,reverseWorkspaceExpense,readWorkspaceExpenses,workspaceExpenseView,workspaceExpenseDetail,workspaceHRView,workspaceHRDetail,workspaceHRAttendanceView,workspaceHRAttendanceHistory,workspaceHRCommandStatus,saveWorkspaceHRRecord,workspaceHROrganization,saveWorkspaceHROrganization,addWorkspaceHRFile,readWorkspaceHRFile,workspaceLeaveDirectory,workspaceLeavePolicy,saveWorkspaceLeaveCategory,saveWorkspaceLeaveQuota,submitWorkspaceLeave,decideWorkspaceLeave,revokeWorkspaceLeave,addWorkspaceExpenseAttachment,readWorkspaceExpenseAttachment,hireWorkspaceEmployee,updateWorkspaceEmployment,correctWorkspaceEmployment,setWorkspaceCompensation,correctWorkspaceCompensation,readWorkspaceHR,recordWorkspaceAttendance,batchWorkspaceAttendance,readWorkspaceAttendance,previewWorkspacePayroll,postWorkspacePayroll,payWorkspacePayroll,reverseWorkspacePayrollPayment,voidWorkspacePayroll,readWorkspacePayroll,submitWorkspaceClaim,decideWorkspaceClaim,decideWorkspaceClaimBatch,payWorkspaceClaim,reverseWorkspaceClaimPayment,voidWorkspaceClaim,readWorkspaceClaims,registerWorkspaceAsset,depreciateWorkspaceAsset,disposeWorkspaceAsset,readWorkspaceAssets,createWorkspaceProject,reviseWorkspaceProject,reviseWorkspaceTask,workspaceProjectView,workspaceProjectDetail,workspaceProjectTaskBoard,workspaceProjectCandidates,workspaceProjectLookups,setWorkspaceProjectStatus,assignWorkspaceProject,releaseWorkspaceProject,reportWorkspaceProjects,createWorkspaceTask,setWorkspaceTaskStatus,changeWorkspaceTaskDependency,changeWorkspaceProjectMilestone,recordWorkspaceTime,voidWorkspaceTime,readWorkspaceTasks,readWorkspaceTime,registerWorkspaceRentalUnit,saveWorkspaceRentalIdentity,bookWorkspaceRental,operateWorkspaceRental,readWorkspaceRentals,invoiceWorkspaceRental,createWorkspaceBOM,createWorkspaceWorkOrder,completeWorkspaceWorkOrder,cancelWorkspaceWorkOrder,readWorkspaceManufacturing,createWorkspacePOSTerminal,setWorkspacePOSPrice,openWorkspacePOSShift,postWorkspacePOSDrawer,postWorkspacePOSSettlement,closeWorkspacePOSShift,postWorkspacePOSSale,postWorkspacePOSRefund,readWorkspacePOS,workspacePOSViewSource,workspacePOSMasterLookup,workspacePOSProductPage,workspacePOSHistoryCSV,saveWorkspacePOSCatalog,createWorkspacePOSTable,createWorkspacePOSCart,reviseWorkspacePOSCart,checkoutWorkspacePOSCart,cancelWorkspacePOSCart,dispatchWorkspacePOSKitchen,readWorkspacePOSCarts,workspacePOSDetail,workspacePOSRefundQuote,workspacePaymentView,workspacePaymentPartyLookup,workspacePaymentDetail,workspacePaymentTerms,saveWorkspacePaymentTerms,workspaceAccountingView,workspaceAccountingDetail,saveWorkspaceFinancialBudget,workspaceAccountGroup,workspaceAccountAssignment,workspaceReportingEvent,workspaceBankBalance,readWorkspaceSettings,saveWorkspaceSettings,readWorkspaceSettingsHistory,sendWorkspaceMessage,markWorkspaceMessage,readWorkspaceMessages,createWorkspaceNote,reviseWorkspaceNote,readWorkspaceNotes,readWorkspaceNotifications,markWorkspaceNotification,importWorkspaceBank,allocateWorkspaceBank,releaseWorkspaceBank,readWorkspaceBank,workspaceBankView,workspaceBankDetail,importWorkspaceBankBatch,workspacePrint,workspaceExport,restoreWorkspace} from './workspace.mjs';
// Preserve already deployed preview classes without using their expiring
// demo storage for actual workspace documents.
export {DemoGate,DemoSession} from '../preview/worker.mjs';
const MODE='workspace-development-v1',COOKIE='__Host-next-workspace',DEV_COOKIE='__Host-next-developer';
const HEADERS={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(), geolocation=()'};
const CSP="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
const js=(o,status=200,h={})=>Response.json(o,{status,headers:{...HEADERS,...h}});
function authResponse(o,cookies){const headers=new Headers(HEADERS);for(const c of cookies)headers.append('Set-Cookie',c);return Response.json(o,{status:200,headers});}
const err=(error,status=400)=>js({ok:false,error},status);
const notFound=()=>err('Not found',404);
const fail=e=>{const m=String(e?.message??'Operation failed');if(Object.hasOwn(reasons,m)||Object.hasOwn(legacyErrors,m))return err(m,m==='Permission denied'?403:409);return err(/^(Invalid|Invoice draft|Equipment |Sales order |Measured (?:sales order|service)|Actual hours exceed|Progress billing|Prior billing|Prior adjustments|No service lines|Activity requires|Item (?:changed|code conflicts|is not allowed)|Quotation |Commercial terms|There are unbilled|Use financial notes|Reverse dependent|Refund exceeds|Allocation exceeds|Cannot increase|Only actual|Only undelivered|Dispatch outside|Owned rental|Rental (?:already|billing|service period|interim|return evidence|invoice precedes|charge)|Other sales order lines|Customer (?:timesheet|rental|purchase)|Service (?:order|completion|period)|Additional (?:service )?charge|Charge must|Linked sales invoice|Unsupported|Permission|Unknown|Backdated|Fractional|Zero|Mixed|Missing|Inventory|Insufficient|Return|Repeated|Original|Duplicate|Existing|Document|Payment|Reversal date precedes a later settlement|Tax|Discount|Measured rental|Unexpected measured rental|Quantity cannot be a fraction|Amount outside supported range|Asset depreciation batch|Asset profile|Asset not available|Asset custodian|Complete|Workspace|Fiscal|Close open POS shifts|Account|Member|Registration|Contact|Confirmation|Posting period|Stock|Order|Billing|Fulfillment|Credit|POS |Dispatch current|No kitchen|Cash difference|Branch |Warehouse |Role |Settings |Backup |Unknown member|Account name unavailable|Company profile changed|Project |Task |Circular task dependency|Milestone |Finish linked milestone tasks|Review project milestones|Reopen reached milestone|Reopen milestone|Finish project tasks|Employee time overlaps|Reopen project|Plan revision conflict|Plan request conflict|Plan unavailable|Plan history capacity|Activity revision conflict|Activity request conflict|Subscription revision conflict|Subscription request conflict|Subscription history capacity|Active subscription cannot be replaced|Owner key revision conflict|Owner key request conflict|Owner key recovery limit)/.test(m)?m.slice(0,160):'Operation failed',m==='Permission denied'?403:409);};
function cookie(session){return COOKIE+'='+(session??'')+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+(session?43200:0);}
function devCookie(token){return DEV_COOKIE+'='+(token??'')+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+(token?7200:0);}
function sid(r,name=COOKIE){const x=r.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='))?.slice(name.length+1);return /^[a-f0-9]{64}$/.test(x??'')?x:null;}
function originOK(r){return r.headers.get('origin')===new URL(r.url).origin;}
const RESTORE_MAX=2*1024*1024;
async function body(r,max=65536){
 if(!r.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw Error('Invalid content type');
 const reader=r.body?.getReader();if(!reader)throw Error('Invalid JSON');let n=0,parts=[];
 try{for(;;){const x=await reader.read();if(x.done)break;n+=x.value.length;if(n>max){await reader.cancel();throw Error('Invalid request size');}parts.push(x.value);}}finally{reader.releaseLock();}
 const b=new Uint8Array(n);let i=0;for(const v of parts){b.set(v,i);i+=v.length;}
 const o=JSON.parse(new TextDecoder().decode(b));if(!o||typeof o!=='object'||Array.isArray(o))throw Error('Invalid JSON');return o;
}
export class WorkspaceDirectory extends DurableObject{
 async fetch(request){
  const db=durableStore(this.ctx.storage),path=new URL(request.url).pathname;
  try{
   if(request.method!=='POST')return notFound();
   const v=await body(request);
   const migration=this.directoryProtection??(this.directoryProtection=initializeDirectoryProtection(db));
   if(path==='/security-status')return js({ok:true,accountProtection:true});
   if(path==='/developer/login'){const token=await developerLogin(db,this.env.NEXT_DEVELOPER_KEY,v);return token?js({ok:true,token}):err('Authentication required',401);}
   if(path==='/developer/logout'){await developerLogout(db,v.token);return js({ok:true});}
   if(path.startsWith('/developer/')){
    if(!await developerSession(db,this.env.NEXT_DEVELOPER_KEY,v.token))return err('Authentication required',401);
    const actor={login:'platform-developer',role:'developer'},config={developer:true};
    if(path==='/developer/validate')return js({ok:true,migration});
    if(path==='/developer/owner')return js({ok:true,...await provisionOwner(db,v.input)});
    if(path==='/developer/private-lab'){if(!v.input||Object.keys(v.input).length!==0)return err('Invalid private lab input',400);return js({ok:true,...await openDeveloperLab(db)});}
    if(path==='/developer/owner-key')return js({ok:true,...await resetPlatformOwnerKey(db,actor,v.input)});
    if(path==='/developer/catalog')return js(platformCatalog(db,actor,config,v.input));
    if(path==='/developer/management')return js(platformManagementView(db,actor,config,v.input));
    if(path==='/developer/tenant-detail')return js(platformTenantDetail(db,actor,config,v.input));
    if(path==='/developer/plan-detail')return js(platformPlanDetail(db,actor,config,v.input));
    if(path==='/developer/plan')return js({ok:true,result:savePlatformPlan(db,actor,config,v.input)});
    if(path==='/developer/activity')return js({ok:true,result:savePlatformActivity(db,actor,config,v.input)});
    if(path==='/developer/subscription')return js({ok:true,result:savePlatformSubscription(db,actor,config,v.input)});
    return notFound();
   }
   if(path==='/login')return js({ok:true,...await signInWorkspace(db,v,Date.now(),true)});
   if(path==='/logout')return js(await signOutWorkspace(db,v.session));
   const actor=await authenticateWorkspace(db,v.session,Date.now(),true);if(!actor)return err('Authentication required',401);
   const config={};
   if(path==='/validate'){const entitlement=workspaceEntitlement(db,actor.tenant);if(entitlement.status==='PrivateLab'&&!await developerSession(db,this.env.NEXT_DEVELOPER_KEY,v.developerToken))return err('Authentication required',401);return js({ok:true,actor:{...actor,entitlement,platformAdmin:isPlatformAdmin(actor,config),roleProfile:effectiveRoleProfile(db,actor),expenseEmployee:expenseMember(db,actor)}});}
   if(path.startsWith('/platform/'))return err('Permission denied',403);
   if(path==='/pos-supervisor'){const supervisor=await verifyPOSSupervisor(db,actor,v.input);return js({ok:true,supervisor:{...supervisor,entitlement:workspaceEntitlement(db,supervisor.tenant),roleProfile:effectiveRoleProfile(db,supervisor)}});}
   if(path==='/message-recipient')return js({ok:true,recipient:verifyMessageRecipient(db,actor,v.input)});
   if(path==='/message-recipients')return js({ok:true,recipients:listMessageRecipients(db,actor)});
   if(path==='/roles/catalog')return js(roleProfileCatalog(db,actor,v.input));
   if(path==='/roles/profile'||path==='/roles/assign'){if(!workspaceEntitlement(db,actor.tenant).canWrite)return err('Permission denied',403);return js({ok:true,result:path==='/roles/profile'?saveRoleProfile(db,actor,v.input,new Date().toISOString(),v.verifiedBranches):assignRoleProfile(db,actor,v.input)});}
   if(path==='/expense-members')return js({members:expenseMembers(db,actor)});
   if(path==='/expense-member-bind')return js(bindExpenseMember(db,actor,v.input,v.verifiedEmployee));
   if(path==='/members')return js({ok:true,members:listWorkspaceMembers(db,actor)});
   if(path==='/member/create')return js({ok:true,...await createWorkspaceMember(db,actor,v.input)});
   if(path==='/member/deactivate')return js(deactivateWorkspaceMember(db,actor,v.input));
   if(path==='/member/reset-key'||path==='/member/reactivate')return js({ok:true,...await resetWorkspaceMemberKey(db,actor,v.input,path==='/member/reactivate')});
   if(path==='/member/history')return js(workspaceMemberHistory(db,actor,v.input));
   return notFound();
  }catch(e){return fail(e);}
 }
}
export class OperationalWorkspace extends DurableObject{
 // Run migrations once per live durable object; failed initialization must
 // never mark the schema ready. Cold start or deployment revalidates it.
 initializeRuntimeWorkspace(db){initializeWorkspace(db,this.env.NEXT_RUNTIME_ARCHIVE_BUDGET);}
 ensureWorkspaceSchema(db){if(!this.workspaceSchemaReady){this.initializeRuntimeWorkspace(db);this.workspaceSchemaReady=true;}}
 // True while a restore is being rebuilt step by step in this workspace.
 restoring(db){return guardReplay(db,d=>this.initializeRuntimeWorkspace(d),this.restoreSession??={});}
 backupVault(tenant){const stub=this.env.WORKSPACE.getByName(backupVaultName(tenant));const call=async(path,body)=>{const r=await stub.fetch('https://internal/backup-vault-'+path,{method:'POST',headers:{'X-NEXT-Backup-Tenant':tenant,'Content-Type':'application/json'},...(body!==undefined?{body}: {})});if(!r.ok&&!(path==='download'&&r.status===404)){const e=await r.json().catch(()=>({}));throw Error(e.error??'Backup vault unavailable');}return r;};const legacy={history:async()=>await (await call('history')).json(),store:async raw=>await (await call('store',raw)).json(),storeStream:async body=>await (await call('store-stream',body)).json(),download:async slot=>await call('download',JSON.stringify({slot}))};return this.env.NEXT_NATIVE_VAULT?this.env.NEXT_NATIVE_VAULT(tenant,legacy):legacy;}
 async captureBackup(db,tenant,baseline=false){if(this.backupRunning)return {state:'Busy'};this.backupRunning=true;const actor={tenant,login:'backup-scheduler',role:'owner'};try{
 const streamed=archiveCapacity(db,actor).streamRequired?(async(spki,metadata,vault)=>{const snapshot=workspaceStreamExport(db,actor,{maxBytes:STREAM_REPLAY_LIMIT,replace:true});async function* source(){let offset=0;while(offset!==null){const r=streamSnapshotRange(db,actor,snapshot.id,offset);yield r.bytes;offset=r.next;}}const frames=encodeArchiveFrames(monthlyArchiveFrames(snapshot.manifest,source(),spki,metadata)),iter=frames[Symbol.asyncIterator]();
 const body=new ReadableStream({async pull(controller){try{const r=await iter.next();if(r.done)controller.close();else controller.enqueue(r.value);}catch(e){controller.error(e);}},async cancel(){await iter.return?.();}});
 try{return await vault.storeStream(body);}finally{await iter.return?.();removeStreamSnapshot(db,actor,snapshot.id);}}):null;
 return await runMonthlyBackup(db,tenant,this.backupVault(tenant),async()=>{const payload=workspaceExport(db,actor),sha256=await digest(JSON.stringify(payload));return JSON.stringify({sha256,payload});},Date.now(),baseline,streamed);
 }finally{this.backupRunning=false;}}
 async alarm(){this.workspaceReadCache?.clear();this.posCatalogCache?.clear();this.tradeRegisterCache?.clear();const db=durableStore(this.ctx.storage);this.ensureWorkspaceSchema(db);if(this.restoring(db))return;const tenants=db.rows('SELECT tenant FROM w_company');if(tenants.length!==1)return;const tenant=tenants[0].tenant;let fiscalError=null;try{runFiscalPreparation(db,tenant);}catch(e){fiscalError=e;}await this.captureBackup(db,tenant);await scheduleWorkspaceAlarm(db,this.ctx.storage,tenant);if(fiscalError)throw fiscalError;}
 async prepareSchedule(db,tenant,force=false){if(this.fiscalScheduled&&!force)return true;try{await scheduleWorkspaceAlarm(db,this.ctx.storage,tenant);this.fiscalScheduled=true;return true;}catch{/* retry at the next owner request; never mislabel a committed business write as failed */this.fiscalScheduled=false;return false;}}
 async fetch(request){
  const db=durableStore(this.ctx.storage),path=new URL(request.url).pathname;
  try{
   if(request.method!=='POST')return notFound();
   // This vault branch is never exposed through the public routing table.
   // The originating workspace derives the vault identity from the authenticated tenant.
   if(path.startsWith('/backup-vault-')){
    const tenant=request.headers.get('X-NEXT-Backup-Tenant');if(!tenant||this.ctx.id.toString()!==this.env.WORKSPACE.idFromName(backupVaultName(tenant)).toString())return err('Permission denied',403);
    if(path==='/backup-vault-history')return js(vaultHistory(db,tenant,this.env.NEXT_RUNTIME_VAULT_BUDGET));
    if(path==='/backup-vault-store'){const raw=await request.text();if(raw.length>MONTHLY_MAX)return err('Invalid backup size',400);return js(await storeVaultArtifact(db,tenant,raw,this.env.NEXT_RUNTIME_VAULT_BUDGET));}
    if(path==='/backup-vault-store-stream')return js(await storeVaultStream(db,tenant,request.body,Date.now(),this.env.NEXT_RUNTIME_VAULT_BUDGET));
    if(path==='/backup-vault-download'){const v=await body(request,1024),raw=await readVaultArtifactBody(db,tenant,v.slot);return raw===null?notFound():new Response(raw.body,{headers:{...HEADERS,'Content-Type':raw.format==='v2'?'application/x-ndjson':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="NEXT-'+v.slot+'.nextbackup"'}});}
    return notFound();
   }
   // This class is never directly routed from the browser. Only the outer
   // Worker supplies the verified directory actor to this private binding.
   const {actor,input,verifiedRecipient,supervisor}=await body(request,path==='/commercial-evidence-upload'?COMMERCIAL_EVIDENCE_REQUEST_MAX+16384:path==='/restore'?RESTORE_MAX+1024:['/restore-stage-chunk','/stream-restore-chunk'].includes(path)?CHUNK_REQUEST_MAX+16384:path==='/settings-save'?256*1024+16384:path==='/fiscal-close'?256*1024+16384:['/expense-attach','/my-expense-attach','/hr-file-save'].includes(path)?ATTACHMENT_REQUEST_MAX+16384:['/payroll-preview','/payroll-post','/payroll-prepare','/payroll-pay','/payroll-stage-command'].includes(path)?PAYROLL_REQUEST_MAX+16384:65536);
   if(!actor||typeof actor.tenant!=='string')return err('Permission denied',403);
   this.ensureWorkspaceSchema(db);
   // Rows of an unfinished replay are unproven: only the replay may continue.
   if(path==='/stream-restore-abort'&&actor.role==='owner'&&this.restoreSession?.active)this.restoreSession.active.touched=0;
   if(path!=='/stream-restore-replay'&&this.restoring(db))return err('Workspace restore in progress',409);
   this.workspaceReadCache??=new WorkspaceReadCache();this.posCatalogCache??=new WorkspaceReadCache({limit:4,maxBytes:1024*1024,ttl:30000});this.tradeRegisterCache??=createTradeRegisterCache();if(!preservesWorkspaceReadCache(path)){this.workspaceReadCache.clear();this.posCatalogCache.clear();this.tradeRegisterCache.clear();}
   if(path==='/private-lab-seed'){if(actor.privateLab!==true||this.ctx.id.toString()!==this.env.WORKSPACE.idFromName(actor.tenant).toString())return err('Permission denied',403);return js(seedPrivateLab(db,actor));}
   if(['/backup-plan','/backup-configure','/backup-challenge','/backup-history','/backup-run','/backup-download'].includes(path)){
    if(actor.role!=='owner')return err('Permission denied',403);
    if(['/backup-configure','/backup-challenge','/backup-run'].includes(path)&&actor.entitlement?.canWrite===false)return err('Permission denied',403);
    if(path==='/backup-plan')return js({...backupPlan(db,actor),scheduleReady:await this.prepareSchedule(db,actor.tenant,true)});
    if(path==='/backup-challenge')return js(await createBackupChallenge(db,actor,input));
    if(path==='/backup-configure'){if(!db.rows('SELECT 1 FROM w_company WHERE tenant=?',actor.tenant).length)return err('Complete company setup first',409);const result=await configureMonthlyBackup(db,actor,input);return js({...result,scheduleReady:await this.prepareSchedule(db,actor.tenant,true)});}
    if(path==='/backup-history')return js(await this.backupVault(actor.tenant).history());
    if(path==='/backup-run'){const r=await this.captureBackup(db,actor.tenant,true);return js(r);}
    if(!slotOK(input?.slot))return err('Invalid backup slot',400);return this.backupVault(actor.tenant).download(input.slot);
   }
   if(path==='/pos-supervised'){
    if(!supervisor||supervisor.tenant!==actor.tenant||!['owner','accountant'].includes(supervisor.role)||!['owner','accountant','sales'].includes(actor.role)||!input||!['pos-cart-cancel','pos-refund'].includes(input.action))return err('Permission denied',403);
    const command=input.command,op=input.action,callerPath=op==='pos-cart-cancel'?'pos-cart-revise':'pos-sale';
    enforceWorkspaceEntitlement(db,actor,callerPath,command);enforceBranchScope(db,actor,op,command);
    enforceWorkspaceEntitlement(db,supervisor,op,command);enforceBranchScope(db,supervisor,op,command);
    // For a cancellation the requester owns the draft; for a refund they
    // own the current shift and may read the original receipt. The actual
    // approving supervisor remains the recorded financial actor.
    if(op==='pos-cart-cancel'){
      const q=db.rows('SELECT s.operator FROM ps_cart c JOIN ps_shift s ON s.tenant=c.tenant AND s.id=c.shift WHERE c.tenant=? AND c.id=?',actor.tenant,command?.cart)[0];
      if(q?.operator!==actor.login)return err('Permission denied',403);
      const r=cancelWorkspacePOSCart(db,supervisor,command);return js({ok:true,result:{id:r.id,kind:r.kind,result:r.result,replayed:r.replayed}});
    }
    const current=db.rows('SELECT operator FROM ps_shift WHERE tenant=? AND id=?',actor.tenant,command?.shift)[0];if(current?.operator!==actor.login)return err('Permission denied',403);
    workspacePOSDetail(db,actor,command.sale);
    const r=postWorkspacePOSRefund(db,supervisor,command),out=JSON.parse(r.result);return js({ok:true,result:{id:r.id,credit:r.credit,result:JSON.stringify({...out,payments:out.payments.map(({account,...p})=>p)}),replayed:r.replayed}});
   }
   if(path==='/verify-expense-member')return js(verifyExpenseMember(db,actor,input));
   if(path==='/my-expense-list')return js(personalExpenseList(db,actor,input));
   if(path==='/my-expense-detail')return js(personalExpenseDetail(db,actor,input));
   if(path==='/my-expense-submit')return js({ok:true,result:personalExpenseSubmit(db,actor,input)});
   if(path==='/my-expense-attach')return js({ok:true,result:await personalExpenseAttach(db,actor,input)});
   if(path==='/my-expense-file'){const file=await personalExpenseFile(db,actor,input.id);return new Response(file.bytes,{headers:{...HEADERS,'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(file.name),'Cache-Control':'no-store'}});}
   if(path==='/verify-branch-grant')return js(grantProof(db,actor,input?.branchCodes));
    const draftPolicy=path==='/invoice-draft'?workspaceInvoiceDraftPolicy(db,actor,input):null;
    const policyPath=draftPolicy?draftPolicy.path:path==='/rental-identity'?'rental-unit':['/order-profit','/order-cost-lookup'].includes(path)?'state':['/order-cost-assign','/order-cost-release'].includes(path)?'journal':path==='/expense-lifecycle'?(input?.kind==='Reverse'?'expense-reverse':'expense'):path==='/commercial-evidence-upload'?(['trade','trade-invoice','service-progress','fulfillment'].includes(input?.flow)?input.flow:'trade-invoice'):path==='/commercial-evidence-download'?'state':path==='/settings-source'?'state':path==='/project-task-board'?'task-read':['/task-dependency','/project-milestone'].includes(path)?'task-revise':path==='/claim-batch-decide'?'claim-decide':path==='/hr-org-view'?'hr-read':path==='/hr-org-save'?'hr-profile':['/financial-budget','/payment-terms-save'].includes(path)?'journal':path==='/payment-terms'?'state':path==='/pos-catalog'?'pos-terminal':path==='/commercial-preview'?'print':['/approvals-view','/documents-view','/documents-export','/documents-print','/reports-view','/reports-preview','/reports-export','/reports-print','/reports-document','/reports-document-preview'].includes(path)?'state':['/manufacturing-readiness','/manufacturing-readiness-print','/manufacturing-readiness-export','/manufacturing-view','/manufacturing-detail','/manufacturing-lookups','/manufacturing-preview','/manufacturing-source','/manufacturing-source-print','/manufacturing-source-preview','/manufacturing-export','/manufacturing-print'].includes(path)?'manufacturing-read':['/rental-calendar','/rental-calendar-export','/rental-calendar-print','/rental-view','/rental-detail','/rental-lookups','/rental-invoice-print','/rental-invoice-preview','/rental-export','/rental-print'].includes(path)?'rental-read':['/asset-depreciation-batch','/asset-depreciation-candidates'].includes(path)?'asset-depreciate':['/asset-profile','/asset-custodians'].includes(path)?'asset-register':['/asset-view','/asset-detail','/asset-lookups','/asset-print','/asset-export'].includes(path)?'assets':['/project-view','/project-detail','/project-candidates','/project-lookups','/project-export','/project-print'].includes(path)?(actor.roleProfile&&!actor.roleProfile.operations.includes('project-view')?(actor.roleProfile.operations.includes('project-report')?'project-report':'task-read'):'project-view'):['/payroll-view','/payroll-detail','/payroll-balances','/payroll-slip','/payroll-accounts','/payroll-command-status','/payroll-payment-detail','/payroll-register-print','/payroll-register-preview','/payroll-register-csv','/payroll-payment-print','/payroll-payment-preview','/payroll-stage-command','/payroll-execute-command','/payroll-cancel-command','/payroll-preview-page','/payroll-preview-slip','/payroll-cancel-preview','/payroll-queue'].includes(path)?'payroll-read':['/payroll-roster','/payroll-prepare'].includes(path)?'payroll-preview':path==='/payroll-confirm'?'payroll-post':path==='/hr-leave-view'?'leave-read':path==='/leave-policy'?'leave-policy-read':['/hr-view','/hr-detail','/hr-command-status','/hr-export','/hr-directory-print','/hr-profile-print','/hr-profile-preview'].includes(path)?'hr-read':['/hr-attendance-view','/hr-attendance-history','/hr-attendance-export','/hr-attendance-print'].includes(path)?'attendance-read':path==='/expense-attach'?(input?.kind==='claim'?'claim-attach':'expense-attach'):['/expense-attachment','/expense-attachment-preview'].includes(path)?'expense-attachment':['/account-group','/account-assign','/account-reporting'].includes(path)?'account':['/bank-view','/bank-detail','/bank-print','/bank-export'].includes(path)?'bank-state':['/bank-import-batch','/bank-balance'].includes(path)?'bank-import':['/pos-screen','/pos-products','/pos-master-lookup','/pos-history-export','/pos-detail','/pos-refund-quote'].includes(path)?'pos-read':(path.startsWith('/restore-stage-')||path.startsWith('/stream-restore-'))?'restore':path.startsWith('/stream-export-')?'export':path==='/capacity'||path==='/contact-export'?'export':['/confirmation-print','/confirmation-preview'].includes(path)?'confirmation-list':['/expense-view','/expense-detail','/expense-export','/expense-print','/payment-view','/payment-party-search','/payment-detail','/payment-export','/payment-print','/accounting-view','/accounting-detail','/accounting-export','/accounting-print','/accounting-journal-print','/accounting-journal-preview','/home','/contacts','/contact-detail','/contact-statement','/contact-statement-print','/sales-list','/sales-detail','/sales-form','/sales-lookup','/purchase-lookup','/sales-delivery','/purchase-delivery','/sales-trade-list','/sales-trade-detail','/purchase-list','/purchase-detail','/purchase-form','/purchase-trade-list','/purchase-trade-detail','/sales-export','/purchase-export','/sales-trade-export','/purchase-trade-export','/inventory','/inventory-form','/inventory-detail','/stock-ledger','/inventory-print','/inventory-preview','/inventory-export','/stock-ledger-export'].includes(path)?'state':['/fiscal-periods','/fiscal-close-preview','/fiscal-balance'].includes(path)?'settings-read':['/fiscal-activate','/fiscal-close'].includes(path)?'company':path.slice(1);
   const policyInput=draftPolicy?{order:draftPolicy.order}:input;enforceBranchScope(db,actor,policyPath,policyInput);
    enforceWorkspaceEntitlement(db,actor,policyPath,policyInput);
   const result=r=>js({ok:true,result:projectDocumentMutation(actor,path.slice(1),r,hasModule)});
   if(path==='/bank-balance')return js({ok:true,result:workspaceBankBalance(db,actor,input)});
   if(path==='/account-reporting')return js({ok:true,result:workspaceReportingEvent(db,actor,input)});
   if(path==='/account-group')return js({ok:true,result:workspaceAccountGroup(db,actor,input)});
   if(path==='/account-assign')return js({ok:true,result:workspaceAccountAssignment(db,actor,input)});
   if(path==='/expense-attach')return js({ok:true,result:await addWorkspaceExpenseAttachment(db,actor,input)});
   if(path==='/commercial-evidence-upload')return result(await attachCommercialEvidence(db,actor,input));
   if(path==='/commercial-evidence-download'){const file=await readCommercialEvidence(db,actor,input.id);return new Response(file.bytes,{headers:{...HEADERS,'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(file.name).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase()),'Content-Security-Policy':"default-src 'none'; sandbox",'X-Content-SHA256':file.sha256,'Cache-Control':'private, no-store'}});}
   if(['/expense-attachment','/expense-attachment-preview'].includes(path)){const file=await readWorkspaceExpenseAttachment(db,actor,input.id),preview=path==='/expense-attachment-preview';return new Response(file.bytes,{headers:{...HEADERS,...(preview?{'X-Frame-Options':'SAMEORIGIN'}:{}),'Content-Type':preview?file.mime:'application/octet-stream','Content-Disposition':(preview?'inline':'attachment')+"; filename*=UTF-8''"+encodeURIComponent(file.name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16)),'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox; frame-ancestors "+(preview?"'self'":"'none'"),'Cache-Control':'private, no-store','X-Content-SHA256':file.sha256}});}
   if(path==='/hr-view')return js(this.workspaceReadCache.get(db,actor,path,input,()=>projectEntitledState(db,actor,workspaceHRView(db,actor,input))));
   if(['/hr-export','/hr-directory-print','/hr-profile-print','/hr-profile-preview','/hr-attendance-export','/hr-attendance-print'].includes(path)){
    const exportCSV=path.endsWith('export');if(actor.roleProfile&&!actor.roleProfile.operations.includes(exportCSV?'export':'print'))return err('Permission denied',403);
    const profile=['/hr-profile-print','/hr-profile-preview'].includes(path),preview=path==='/hr-profile-preview',attendance=path.startsWith('/hr-attendance');
    const data=attendance?workspaceHRAttendanceView(db,actor,input,true):profile?workspaceHRDetail(db,actor,input):workspaceHRView(db,actor,input,true).hr;
    const company=db.rows('SELECT legal_name FROM w_company WHERE tenant=?',actor.tenant)[0]?.legal_name;if(!company)return err('Complete company setup first',409);
    if(exportCSV)return new Response(attendance?attendanceCSV(data):hrCSV(data),{headers:{...HEADERS,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="NEXT-HR.csv"'}});
    return new Response(reportDocument(db,actor,attendance?hrAttendancePrint(company,data):profile?hrProfilePrint(company,data):hrDirectoryPrint(company,data),preview,{}),{headers:{...HEADERS,...(preview?{'X-Frame-Options':'SAMEORIGIN'}:{}),'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; frame-ancestors "+(preview?"'self'":"'none'")+"; base-uri 'none'"}});
   }
   if(path==='/leave-policy')return js(workspaceLeavePolicy(db,actor,input));
   if(path==='/leave-policy-save')return js({ok:true,result:saveWorkspaceLeaveCategory(db,actor,input)});
   if(path==='/leave-quota-save')return js({ok:true,result:saveWorkspaceLeaveQuota(db,actor,input)});
   if(path==='/hr-leave-view')return js(workspaceLeaveDirectory(db,actor,input));
   if(path==='/leave-submit')return js({ok:true,result:submitWorkspaceLeave(db,actor,input)});
   if(path==='/leave-decide')return js({ok:true,result:decideWorkspaceLeave(db,actor,input)});
   if(path==='/leave-revoke')return js({ok:true,result:revokeWorkspaceLeave(db,actor,input)});
   if(path==='/hr-org-view')return js(workspaceHROrganization(db,actor,input));
   if(path==='/hr-org-save')return js({ok:true,result:saveWorkspaceHROrganization(db,actor,input)});
   if(path==='/hr-record-save')return js({ok:true,result:saveWorkspaceHRRecord(db,actor,input)});
   if(path==='/hr-file-save')return js({ok:true,result:await addWorkspaceHRFile(db,actor,input)});
   if(path==='/hr-file-read'){const file=await readWorkspaceHRFile(db,actor,input.id);return new Response(file.bytes,{headers:{...HEADERS,'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(file.name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16)),'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Cache-Control':'private, no-store','X-Content-SHA256':file.sha256}});}
   if(path==='/hr-command-status')return js(workspaceHRCommandStatus(db,actor,input));
   if(path==='/hr-detail')return js(workspaceHRDetail(db,actor,input));
   if(path==='/hr-attendance-view')return js(this.workspaceReadCache.get(db,actor,path,input,()=>workspaceHRAttendanceView(db,actor,input)));
   if(path==='/hr-attendance-history')return js(workspaceHRAttendanceHistory(db,actor,input));
   if(path==='/expense-type-save')return result(workspaceExpenseTypeSave(db,actor,input));
   if(path==='/expense-view'&&input?.tab==='costs')return err('Employee cost centers are available in reports only',403);
   if(path==='/expense-view')return js(this.workspaceReadCache.get(db,actor,path,input,()=>projectEntitledState(db,actor,workspaceExpenseView(db,actor,input))));
   if(path==='/expense-detail')return js(workspaceExpenseDetail(db,actor,input));
   if(['/expense-export','/expense-print'].includes(path)){
    const exp=path==='/expense-export';if(actor.roleProfile&&!actor.roleProfile.operations.includes(exp?'export':'print')||exp&&!['owner','accountant'].includes(actor.role))return err('Permission denied',403);
    const view=workspaceExpenseView(db,actor,input,true);if(!view.company)return err('Complete company setup first',409);
    if(exp)return new Response(expenseCSV(view.expenses),{headers:{...HEADERS,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="NEXT-expenses.csv"'}});
    return new Response(reportDocument(db,actor,expensePrint(view.company.legal_name,view.expenses),false,{},{language:view.expenses.query.language}),{headers:{...HEADERS,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'"}});
   }

   if(path==='/payment-view')return js(this.workspaceReadCache.get(db,actor,path,input,()=>projectEntitledState(db,actor,workspacePaymentView(db,actor,input))));
   if(path==='/payment-party-search')return js(this.workspaceReadCache.get(db,actor,path,input,()=>workspacePaymentPartyLookup(db,actor,input)));
   if(path==='/payment-detail')return js(this.workspaceReadCache.get(db,actor,path,input,()=>workspacePaymentDetail(db,actor,input)));
   if(['/payment-export','/payment-print'].includes(path)){
    const exp=path==='/payment-export';if(actor.roleProfile&&!actor.roleProfile.operations.includes(exp?'export':'print')||exp&&!['owner','accountant'].includes(actor.role))return err('Permission denied',403);
    const view=workspacePaymentView(db,actor,input,true);if(!view.company)return err('Complete company setup first',409);
    if(exp)return new Response(paymentCSV(view.payments),{headers:{...HEADERS,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="NEXT-payments.csv"'}});
    return new Response(reportDocument(db,actor,paymentPrint(view.company.legal_name,view.payments),false,{}),{headers:{...HEADERS,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'"}});
   }
   if(path==='/payment-terms')return js(workspacePaymentTerms(db,actor,input));
   if(path==='/payment-terms-save')return js({ok:true,result:saveWorkspacePaymentTerms(db,actor,input)});
   if(path==='/financial-budget')return js({ok:true,result:saveWorkspaceFinancialBudget(db,actor,input)});
   if(path==='/accounting-view')return js(this.workspaceReadCache.get(db,actor,path,input,()=>projectEntitledState(db,actor,workspaceAccountingView(db,actor,input,false,{readCache:this.workspaceReadCache}))));
   if(path==='/accounting-detail')return js(workspaceAccountingDetail(db,actor,input));
   if(['/accounting-export','/accounting-print','/accounting-journal-print','/accounting-journal-preview'].includes(path)){
    const detailMode=path==='/accounting-journal-print'||path==='/accounting-journal-preview',preview=path==='/accounting-journal-preview';
    const exportMode=path==='/accounting-export';if(actor.roleProfile&&!actor.roleProfile.operations.includes(exportMode?'export':'print')||exportMode&&!['owner','accountant'].includes(actor.role))return err('Permission denied',403);
    const detail=detailMode?workspaceAccountingDetail(db,actor,input):null,view=detailMode?null:workspaceAccountingView(db,actor,input,true,{readCache:this.workspaceReadCache}),company=detailMode?db.rows('SELECT legal_name FROM w_company WHERE tenant=?',actor.tenant)[0]?.legal_name:view.company?.legal_name;if(!company)return err('Complete company setup first',409);
    if(exportMode)return new Response(accountingCSV(view.accounting),{headers:{...HEADERS,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="NEXT-accounting.csv"'}});
    const html=detailMode?reportDocument(db,actor,accountingDetailPrint(company,detail),preview,{}):reportDocument(db,actor,accountingPrint(company,view.accounting),false,{});
    return new Response(html,{headers:{...HEADERS,...(preview?{'X-Frame-Options':'SAMEORIGIN'}:{}),'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; frame-ancestors "+(preview?"'self'":"'none'")+"; base-uri 'none'"}});
   }
   if(path==='/confirmation-list')return js(workspaceListConfirmations(db,actor,input));
   if(path==='/confirmation-create')return js({ok:true,result:workspaceCreateConfirmation(db,actor,input)});
   if(path==='/confirmation-response')return js({ok:true,result:workspaceRecordConfirmation(db,actor,input)});
   if(['/confirmation-print','/confirmation-preview'].includes(path)){if(actor.roleProfile&&!actor.roleProfile.operations.includes('print'))return err('Permission denied',403);const r=workspaceReadConfirmation(db,actor,input?.id),preview=path.endsWith('-preview'),html=paginateA4Document(applyCompanyLetterhead(renderBalanceConfirmation(r),companyPrintProfile(db,actor.tenant)),input?.id),rendered=preview?html.replace('</head>',()=>'<style>@media screen{html{background:#ece4d8}body{box-sizing:border-box;background:white;width:720px;max-width:100%;margin:0 auto;padding:21px;zoom:.48}}@media screen and (min-width:480px){body{zoom:.65}}</style></head>'):html;return new Response(rendered,{headers:{...HEADERS,...(preview?{'X-Frame-Options':'SAMEORIGIN'}:{}),'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; frame-ancestors "+(preview?"'self'":"'none'")+"; base-uri 'none'"}});}
   if(path==='/inventory'){const v=inventoryQuery(input),controls=workspaceInventoryControls(db,actor),size=readWorkspaceSettings(db,actor).effective.pageSize;if(!Array.isArray(actor.roleProfile?.branchCodes)&&['catalog','balances','entries','counts','reservations','warehouses'].includes(v.tab)){const ready=db.rows('SELECT complete FROM w_stock_latest_sync WHERE tenant=?',actor.tenant)[0]?.complete===1&&db.rows('SELECT complete FROM w_inventory_reserved_sync WHERE tenant=?',actor.tenant)[0]?.complete===1&&(v.tab!=='entries'||db.rows('SELECT complete FROM w_stock_entry_search_sync WHERE tenant=?',actor.tenant)[0]?.complete===1),produce=()=>{const page=workspaceInventoryPagedSource(db,actor,v,controls,size);return page?projectEntitledState(db,actor,page):null;};const page=ready?this.workspaceReadCache.get(db,actor,path,{v,size,controls},produce):produce();if(page)return js(page);}const st=projectEntitledState(db,actor,projectBranchState(db,actor,workspaceInventorySource(db,actor,{tab:v.tab})));return js(inventoryDirectory(st,controls,v,false,size));}
   if(path==='/inventory-form'){if(!input||Object.keys(input).length)return err('Invalid inventory form query',400);const st=projectEntitledState(db,actor,projectBranchState(db,actor,workspaceInventorySource(db,actor,{tab:'form'}))),controls=workspaceInventoryControls(db,actor),candidates=workspaceReservationCandidates(db,actor,st.commercial);return js({items:st.items,warehouses:st.warehouses,stocks:st.stocks,controls,candidates});}
   if(path==='/inventory-detail'){
    const v=inventoryPrintInput(input);if(v.type==='ledger')return err('Invalid inventory detail',400);
    const st=projectEntitledState(db,actor,projectBranchState(db,actor,workspaceInventorySource(db,actor,{tab:v.type==='entry'?'entries':'counts',id:v.id}),true)),controls=workspaceInventoryControls(db,actor);
    const record=v.type==='entry'?inventoryView(st,controls,[]).inventory.entries.find(r=>r.id===v.id):st.inventoryCounts.find(r=>r.id===v.id);
    if(!record)return err('Permission denied',403);return js({record,costs:controls.costs});
   }
   if(path==='/stock-ledger')return js(input?.page?this.workspaceReadCache.get(db,actor,path,input,()=>workspaceStockLedger(db,actor,input)):workspaceStockLedger(db,actor,input));
   if(['/inventory-export','/stock-ledger-export'].includes(path)){
    if(!['owner','accountant'].includes(actor.role)||actor.roleProfile&&!actor.roleProfile.operations.includes('export'))return err('Permission denied',403);
    let csv;
    if(path==='/stock-ledger-export'){if(!input||Object.hasOwn(input,'page'))return err('Invalid ledger export',400);csv=stockLedgerCSV(workspaceStockLedger(db,actor,input));}
    else{const v=inventoryQuery(input),st=projectEntitledState(db,actor,projectBranchState(db,actor,workspaceInventorySource(db,actor,{tab:v.tab})));csv=inventoryCSV(inventoryDirectory(st,workspaceInventoryControls(db,actor),v,true).inventory);}
    return new Response(csv,{headers:{...HEADERS,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="NEXT-inventory.csv"'}});
   }

   if(path==='/inventory-print'||path==='/inventory-preview'){
    if(actor.roleProfile&&!actor.roleProfile.operations.includes('print'))return err('Permission denied',403);
    const v=inventoryPrintInput(input);let record,company;const controls=workspaceInventoryControls(db,actor);
    if(v.type==='ledger'){record=workspaceStockLedger(db,actor,{item:v.item,warehouse:v.warehouse,from:v.from,to:v.to});company=db.rows('SELECT legal_name FROM w_company WHERE tenant=?',actor.tenant)[0];}
    else {const st=projectEntitledState(db,actor,projectBranchState(db,actor,workspaceInventorySource(db,actor,{tab:v.type==='entry'?'entries':'counts',id:v.id}),true));company=st.company;record=v.type==='entry'?inventoryView(st,controls,[]).inventory.entries.find(r=>r.id===v.id):st.inventoryCounts.find(r=>r.id===v.id);}
    if(!record||!company)return err('Permission denied',403);
    if(v.type==='entry'||v.type==='count'){
     const doc=v.type==='entry'?record.id:record.receiptDoc??record.issueDoc;
     if(doc){const saved=db.rows('SELECT company_json FROM w_meta WHERE tenant=? AND id=?',actor.tenant,doc)[0];if(saved)company=JSON.parse(saved.company_json);}
    }
    const preview=path==='/inventory-preview';return new Response(paginateA4Document(applyCompanyLetterhead(renderInventoryPrint(company,v,record,controls.costs,preview),companyPrintProfile(db,actor.tenant)),v.id),{headers:{...HEADERS,...(preview?{'X-Frame-Options':'SAMEORIGIN'}:{}),'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; frame-ancestors "+(preview?"'self'":"'none'")+"; base-uri 'none'"}});
   }
   if(path==='/contacts'||path==='/contact-export'){
    const v=listInput(input);if(path==='/contacts'&&!Array.isArray(actor.roleProfile?.branchCodes)){const size=readWorkspaceSettings(db,actor).effective.pageSize,produce=()=>projectEntitledState(db,actor,workspaceContactsPagedSource(db,actor,v,size)),ready=db.rows('SELECT complete FROM w_contact_read_sync WHERE tenant=?',actor.tenant)[0]?.complete===1;return js(ready?this.workspaceReadCache.get(db,actor,path,{v,size},produce):produce());}const state=projectEntitledState(db,actor,projectBranchState(db,actor,workspaceContactSource(db,actor)));
    if(path==='/contact-export'){if(actor.role!=='owner')return err('Permission denied',403);return new Response(contactsCSV(contactMatches(state,v)),{headers:{...HEADERS,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="NEXT-contacts.csv"'}});}
    return js(contactDirectory(state,v,readWorkspaceSettings(db,actor).effective.pageSize));
   }
   if(['/contact-detail','/contact-statement','/contact-statement-print'].includes(path)){
    const v=path==='/contact-detail'?detailInput(input):statementInput(input);if(path==='/contact-detail'){const page=workspaceContactPagedDetail(db,actor,v);if(page)return js(page);}const state=projectEntitledState(db,actor,projectBranchState(db,actor,workspaceContactSource(db,actor,{code:v.code,kind:v.kind},{includeDocuments:path==='/contact-detail'||Array.isArray(actor.roleProfile?.branchCodes)}))),party=state.parties.find(p=>p.code===v.code&&p.kind===v.kind);
    if(!party)return err('Permission denied',403);
    if(path==='/contact-detail')return js(contactDetail(state,v,workspaceContactHistory(db,actor,v),actor));
    const result=workspacePartyStatement(db,actor,v);
    if(path==='/contact-statement-print'){if(actor.roleProfile&&!actor.roleProfile.operations.includes('print'))return err('Permission denied',403);return new Response(paginateA4Document(applyCompanyLetterhead(statementHTML(party,state.company,result),companyPrintProfile(db,actor.tenant))),{headers:{...HEADERS,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'"}});}
    return js(result);
   }
   if(['/sales-export','/purchase-export','/sales-trade-export','/purchase-trade-export'].includes(path)){
    if(!['owner','accountant'].includes(actor.role)||actor.roleProfile&&!actor.roleProfile.operations.includes('export'))return err('Permission denied',403);
    const purchase=path.startsWith('/purchase'),trade=path.includes('-trade-');
    const scopedInput=scopeSalesInput(actor,input,purchase),v=trade?tradeListInput(scopedInput,purchase):salesListInput(scopedInput,purchase);
    let scoped;if(trade)scoped=tradeRegisterSource(db,actor,v,purchase,this.tradeRegisterCache);else{const source=workspaceSalesSource(db,actor,purchase,v);scoped=projectEntitledState(db,actor,projectBranchState(db,actor,source,source.documents.length<=64));}
    const page=trade?commercialTradePage(scoped,v,purchase,25,true):commercialSalesPage(scoped,v,purchase,25,true);
    return new Response(commercialListCSV(page,trade),{headers:{...HEADERS,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="NEXT-commercial.csv"','Cache-Control':'private, no-store'}});
   }
   if(path==='/sales-delivery'||path==='/purchase-delivery'){const purchase=path==='/purchase-delivery',v=salesDeliveryInput(scopeSalesInput(actor,input,purchase)),size=readWorkspaceSettings(db,actor).effective.pageSize;return js(this.workspaceReadCache.get(db,actor,path,{v,size},()=>{const source=workspaceSalesDeliverySource(db,actor,purchase);return salesDeliveryPage(projectEntitledState(db,actor,projectBranchState(db,actor,source,source.commercial.length<=64)),v,size);}));}
   if(['/sales-trade-list','/sales-trade-detail','/purchase-trade-list','/purchase-trade-detail'].includes(path)){
    const purchase=path.startsWith('/purchase'),list=path.endsWith('-list');
    if(list){const v=tradeListInput(scopeSalesInput(actor,input,purchase),purchase),size=readWorkspaceSettings(db,actor).effective.pageSize;return js(this.workspaceReadCache.get(db,actor,path,{v,size},()=>{const scoped=tradeRegisterSource(db,actor,v,purchase,this.tradeRegisterCache);return noteOtherActivities(db,actor,commercialTradePage(scoped,v,purchase,size),purchase);}));}
    if(!activityPermits(db,actor,input?.id))return err('Permission denied',403);const source=workspaceSalesTradeDetailSource(db,actor,input,purchase),scoped=projectEntitledState(db,actor,projectBranchState(db,actor,source,true));
    const selected=scoped.commercial.find(d=>d.id===input.id&&d.kind===input.kind);if(!selected)return err('Permission denied',403);
    selected.workflow=commercialWorkflow(db,actor,input.id,purchase);
    if(input.navigation){const v=tradeListInput(scopeSalesInput(actor,input.navigation,purchase),purchase);if(v.kind!==input.kind)return err('Invalid sales trade query',400);const query={...v,page:1};const ids=this.workspaceReadCache.get(db,actor,path+'/navigation',query,()=>{const nav=workspaceTradeNavigationSource(db,actor,query,purchase),authorized=projectEntitledState(db,actor,projectBranchState(db,actor,nav,nav.commercial.length<=64));return tradeNavigationIds(authorized.commercial,query);});selected.recordPosition=recordPosition(ids,input.id);}
    return js(scoped);
   }
   if(['/sales-lookup','/purchase-lookup'].includes(path))return js(this.workspaceReadCache.get(db,actor,path,input,()=>workspaceCommercialMasterLookup(db,actor,input,path==='/purchase-lookup')));
   if(['/sales-list','/sales-detail','/sales-form','/purchase-list','/purchase-detail','/purchase-form'].includes(path)){
    const purchase=path.startsWith('/purchase'),list=path.endsWith('-list'),detail=path.endsWith('-detail');
    if(list){const v=salesListInput(scopeSalesInput(actor,input,purchase),purchase),size=readWorkspaceSettings(db,actor).effective.pageSize,branch=Array.isArray(actor.roleProfile?.branchCodes);const drafts=page=>['All',(purchase?'Purchase':'Sales')+' Invoice'].includes(v.kind)?{...page,invoiceDrafts:workspaceOpenInvoiceDrafts(db,actor,purchase,id=>purchase||matchesActivity(documentActivityType(db,actor.tenant,id),v.activity))}:page;const listed=()=>{if(!branch)return noteOtherActivities(db,actor,projectEntitledState(db,actor,workspaceSalesPagedSource(db,actor,v,purchase,size)),purchase);const source=workspaceSalesSource(db,actor,purchase,v),scoped=projectEntitledState(db,actor,projectBranchState(db,actor,source,source.documents.length<=64));return commercialSalesPage(scoped,v,purchase,size);},produce=()=>drafts(withInvoiceFacts(db,actor.tenant,listed()));const ready=db.rows('SELECT complete FROM w_commercial_read_sync WHERE tenant=?',actor.tenant)[0]?.complete===1;return js(ready?this.workspaceReadCache.get(db,actor,path,{v,size},produce):produce());}
    if(detail&&invoiceDraftId(input?.id)){const r=workspaceInvoiceDraftDetail(db,actor,input.id,purchase);return js({...projectEntitledState(db,actor,projectBranchState(db,actor,r.base,true)),documents:[r.draft]});}
     if(detail&&!activityPermits(db,actor,input?.id))return err('Permission denied',403);const source=detail?workspaceSalesDetailSource(db,actor,input,purchase):workspaceSalesFormSource(db,actor,purchase,input??{}),scoped=projectEntitledState(db,actor,projectBranchState(db,actor,source,true));
    if(detail){if(!scoped.documents.length)return err('Permission denied',403);scoped.documents[0].workflow=commercialWorkflow(db,actor,input.id,purchase);if(input.navigation){const nav=salesListInput(scopeSalesInput(actor,input.navigation,purchase),purchase);const query={...nav,page:1};const ids=this.workspaceReadCache.get(db,actor,path+'/navigation',query,()=>{const indexed=workspaceSalesNavigationIds(db,actor,query,purchase);if(indexed!==undefined)return indexed;const source=workspaceSalesSource(db,actor,purchase,query),authorized=projectEntitledState(db,actor,projectBranchState(db,actor,source,source.documents.length<=64));return commercialSalesPage(authorized,query,purchase,25,true).salesPage.rows.map(x=>x.id);});scoped.documents[0].recordPosition=ids===null?workspaceSalesRecordPosition(db,actor,query,purchase,input.id):recordPosition(ids,input.id);}}
    return js(scoped);
   }
   if(path==='/home'){if(input?.launcher===true&&Object.keys(input).length===1){const state=homeProjection(projectEntitledState(db,actor,workspaceHomeSource(db,actor,input)),input);if(actor.role==='owner'&&state.company)await this.prepareSchedule(db,actor.tenant);return js(state);}const produce=()=>homeProjection(projectEntitledState(db,actor,projectBranchState(db,actor,workspaceHomeSource(db,actor,input))),input);const ready=Array.isArray(actor.roleProfile?.branchCodes)||db.rows('SELECT complete FROM w_commercial_read_sync WHERE tenant=?',actor.tenant)[0]?.complete===1;const state=input?.query===undefined&&ready?this.workspaceReadCache.get(db,actor,path,input,produce):produce();if(actor.role==='owner'&&state.company)await this.prepareSchedule(db,actor.tenant);return js(state);}
   if(path==='/state'){const state=projectEntitledState(db,actor,projectBranchState(db,actor,workspaceState(db,actor)));if(actor.role==='owner'&&state.company)await this.prepareSchedule(db,actor.tenant);return js({...state,platformAdmin:actor.platformAdmin===true});}
   if(path==='/settings-source'){const state=projectEntitledState(db,actor,projectBranchState(db,actor,workspaceSettingsSource(db,actor)));if(actor.role==='owner'&&state.company)await this.prepareSchedule(db,actor.tenant);return js({...state,platformAdmin:actor.platformAdmin===true});}
   if(path==='/fiscal-periods'){const state=readWorkspaceFiscalPeriods(db,actor);const scheduleReady=await this.prepareSchedule(db,actor.tenant);return js({...state,preparationSchedule:scheduleReady?'ready':'unavailable',preparations:preparedFiscalPeriods(db,actor)});}
   if(path==='/fiscal-close-preview')return js(previewWorkspaceFiscalClose(db,actor,input));
   if(path==='/fiscal-balance')return js(readWorkspaceFiscalBalance(db,actor,input));
   if(path==='/fiscal-close'){const result=closeWorkspaceFiscalPeriod(db,actor,input);await this.prepareSchedule(db,actor.tenant,true);return js({ok:true,result});}
   if(path==='/fiscal-activate'){const result=activateWorkspaceFiscalPeriod(db,actor,input);await this.prepareSchedule(db,actor.tenant,true);return js({ok:true,result});}
   if(path==='/capacity')return js(archiveCapacity(db,actor));
   if(path==='/company'){const company=saveCompany(db,actor,input);await this.prepareSchedule(db,actor.tenant,true);return js({ok:true,company});}
   if(path==='/warehouse')return js({ok:true,result:saveWarehouse(db,actor,input)});
   if(path==='/branch-create')return js({ok:true,result:createWorkspaceBranch(db,actor,input)});
   if(path==='/branch-revise')return js({ok:true,result:reviseWorkspaceBranch(db,actor,input)});
   if(path==='/branch-warehouse')return js({ok:true,result:createWorkspaceBranchWarehouse(db,actor,input)});
   if(path==='/branches')return js(readWorkspaceBranches(db,actor,input));
   if(path==='/branch-stock')return js(reportWorkspaceBranchStock(db,actor,input));
   if(path==='/party')return js({ok:true,result:saveParty(db,actor,input)});
   if(path==='/item')return js({ok:true,result:saveItem(db,actor,input)});
   if(path==='/invoice')return result(issueAttributedWorkspaceDocument(db,actor,'invoice',input));
   if(path==='/receipt')return result(issueReceipt(db,actor,input));
   if(path==='/supplier-payment')return result(issueSupplierPayment(db,actor,input));
   if(path==='/return')return result(issueReturn(db,actor,input));
   if(path==='/price-note')return result(issueWorkspacePriceNote(db,actor,input));
    if(path==='/invoice-draft')return js({ok:true,result:workspaceInvoiceDraft(db,actor,input)});
    if(path==='/service-progress'||path==='/purchase-progress')return result(issueServiceProgress(db,actor,input,path==='/purchase-progress'));
   if(path==='/account')return js({ok:true,result:createWorkspaceAccount(db,actor,input)});
   if(path==='/journal')return js({ok:true,result:postWorkspaceJournal(db,actor,input)});
   if(path==='/stock-entry')return result(issueStockEntry(db,actor,input));
   if(path==='/stock-count')return result(issueStockCount(db,actor,input));
   if(path==='/reservation')return js({ok:true,result:issueReservation(db,actor,input)});
   if(path==='/fulfillment')return result(issueFulfillment(db,actor,input));
   if(path==='/fulfillment-credit')return result(issueFulfillmentCredit(db,actor,input));
   if(path==='/physical-return')return result(issuePhysicalReturn(db,actor,input));
   if(path==='/allocated-payment')return result(issueAllocatedPayment(db,actor,input));
   if(path==='/credit-allocation')return result(issueCreditAllocation(db,actor,input));
   if(path==='/payment-reverse')return result(issuePaymentReversal(db,actor,input));
   if(path==='/credit-refund')return result(issueCreditRefund(db,actor,input));
   if(path==='/advance')return result(issueAttributedWorkspaceDocument(db,actor,'advance',input));
   if(path==='/expense')return js({ok:true,result:issueWorkspaceExpense(db,actor,input)});
   if(path==='/expense-lifecycle')return js({ok:true,result:workspaceExpenseLifecycle(db,actor,input)});
   if(path==='/expense-reverse')return js({ok:true,result:reverseWorkspaceExpense(db,actor,input)});
   if(path==='/expenses')return js(readWorkspaceExpenses(db,actor));
   if(path==='/hr-hire')return js({ok:true,result:hireWorkspaceEmployee(db,actor,input)});
   if(path==='/hr-profile-correct')return js({ok:true,result:correctWorkspaceEmployment(db,actor,input)});
   if(path==='/hr-profile')return js({ok:true,result:updateWorkspaceEmployment(db,actor,input)});
   if(path==='/hr-compensation-correct')return js({ok:true,result:correctWorkspaceCompensation(db,actor,input)});
   if(path==='/hr-compensation')return js({ok:true,result:setWorkspaceCompensation(db,actor,input)});
   if(path==='/hr-read')return js(readWorkspaceHR(db,actor,input));
   if(path==='/attendance')return js({ok:true,result:recordWorkspaceAttendance(db,actor,input)});
   if(path==='/attendance-batch')return js({ok:true,result:batchWorkspaceAttendance(db,actor,input)});
   if(path==='/attendance-read')return js(readWorkspaceAttendance(db,actor,input));
   if(path==='/payroll-view')return js(this.workspaceReadCache.get(db,actor,path,input,()=>projectEntitledState(db,actor,workspacePayrollView(db,actor,input))));
   if(path==='/payroll-detail')return js(workspacePayrollDetail(db,actor,input));
   if(path==='/payroll-balances')return js(workspacePayrollBalances(db,actor,input));
   if(path==='/payroll-slip')return js(workspacePayrollSlip(db,actor,input));
   if(path==='/payroll-roster')return js(this.workspaceReadCache.get(db,actor,path,input,()=>workspacePayrollRoster(db,actor,input)));
   if(path==='/payroll-accounts')return js(workspacePayrollAccounts(db,actor));
   if(path==='/payroll-prepare')return js(workspacePayrollPrepare(db,actor,input));
   if(path==='/payroll-queue')return js(workspacePayrollQueue(db,actor,input));
   if(path==='/payroll-preview-page')return js(workspacePayrollPreviewPage(db,actor,input));
   if(path==='/payroll-preview-slip')return js(workspacePayrollPreviewSlip(db,actor,input));
   if(path==='/payroll-cancel-preview')return js(workspacePayrollCancelPreview(db,actor,input));
   if(path==='/payroll-payment-detail')return js(workspacePayrollPaymentDetail(db,actor,input));
   if(['/payroll-register-print','/payroll-register-preview','/payroll-register-csv'].includes(path)||['/payroll-payment-print','/payroll-payment-preview'].includes(path)){
    const csv=path==='/payroll-register-csv',op=csv?'export':'print';
    if(actor.roleProfile&&!actor.roleProfile.operations.includes(op))return err('Permission denied',403);
    const preview=path.endsWith('-preview'),payment=path.startsWith('/payroll-payment');const v=payment?workspacePayrollPaymentDetail(db,actor,input):workspacePayrollRegister(db,actor,input,op);
    const bodyText=csv?payrollRegisterCSV(v):reportDocument(db,actor,payment?payrollPaymentPrint(v):payrollRegisterPrint(v),preview,{});
    return new Response(bodyText,{headers:{...HEADERS,...(preview?{'X-Frame-Options':'SAMEORIGIN'}:{}),'Content-Type':csv?'text/csv; charset=utf-8':'text/html; charset=utf-8',...(csv?{'Content-Disposition':'attachment; filename="payroll.csv"'}:{'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; frame-ancestors "+(preview?"'self'":"'none'")+"; base-uri 'none'"})}});
   }
   if(path==='/payroll-stage-command')return js(workspacePayrollStage(db,actor,input));
   if(path==='/payroll-execute-command')return js({ok:true,result:workspacePayrollExecute(db,actor,input)});
   if(path==='/payroll-cancel-command')return js(workspacePayrollCancelCommand(db,actor,input));
   if(path==='/payroll-confirm')return js({ok:true,result:workspacePayrollConfirm(db,actor,input)});
   if(path==='/payroll-command-status')return js(workspacePayrollCommandStatus(db,actor,input));
   if(path==='/payroll-preview')return js(previewWorkspacePayroll(db,actor,input));
   if(path==='/payroll-post')return js({ok:true,result:postWorkspacePayroll(db,actor,input)});
   if(path==='/payroll-pay')return js({ok:true,result:payWorkspacePayroll(db,actor,input)});
   if(path==='/payroll-pay-reverse')return js({ok:true,result:reverseWorkspacePayrollPayment(db,actor,input)});
   if(path==='/payroll-void')return js({ok:true,result:voidWorkspacePayroll(db,actor,input)});
   if(path==='/payroll-read')return js(readWorkspacePayroll(db,actor));
   if(path==='/claim-submit')return js({ok:true,result:submitWorkspaceClaim(db,actor,input)});
   if(path==='/claim-batch-decide')return js({ok:true,result:decideWorkspaceClaimBatch(db,actor,input)});
   if(path==='/claim-decide')return js({ok:true,result:decideWorkspaceClaim(db,actor,input)});
   if(path==='/claim-pay-reverse')return js({ok:true,result:reverseWorkspaceClaimPayment(db,actor,input)});
   if(path==='/claim-pay')return js({ok:true,result:payWorkspaceClaim(db,actor,input)});
   if(path==='/claim-void')return js({ok:true,result:voidWorkspaceClaim(db,actor,input)});
   if(path==='/claim-read')return js(readWorkspaceClaims(db,actor));
   if(path==='/assets')return js(readWorkspaceAssets(db,actor));
   if(path==='/asset-view')return js(this.workspaceReadCache.get(db,actor,path,input,()=>projectEntitledState(db,actor,workspaceAssetView(db,actor,input))));
   if(path==='/asset-detail')return js(workspaceAssetDetail(db,actor,input));
   if(path==='/asset-lookups')return js(workspaceAssetLookups(db,actor,input));
   if(['/asset-export','/asset-print'].includes(path)){
    const kind=input?.kind,v=input?.query;if(!['list','detail'].includes(kind)||!v)return err('Invalid asset report',400);
    const permission=path==='/asset-export'?'export':'print';if(actor.roleProfile&&!actor.roleProfile.operations.includes(permission)||permission==='export'&&!['owner','accountant'].includes(actor.role))return err('Permission denied',403);
    const view=kind==='list'?workspaceAssetView(db,actor,v,true):workspaceAssetDetail(db,actor,v,true),data=kind==='list'?view.assets:view,cap=data?.capabilities;
    if(!cap||!(path==='/asset-export'?cap.export:cap.print))return err('Permission denied',403);
    const c=kind==='list'?view.company:workspaceAssetView(db,actor,{query:'',status:'All',page:1}).company;
    if(path==='/asset-export')return new Response(assetCSV(data,kind),{headers:{...HEADERS,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="NEXT-assets.csv"'}});
    return new Response(reportDocument(db,actor,assetPrint(c.legal_name,data,kind),false,{}),{headers:{...HEADERS,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'"}});
   }
   if(path==='/asset-register')return js({ok:true,result:registerWorkspaceAsset(db,actor,input)});
   if(path==='/asset-profile')return js({ok:true,result:saveWorkspaceAssetProfile(db,actor,input)});
   if(path==='/asset-custodians')return js(workspaceAssetCustodians(db,actor,input));
   if(path==='/asset-depreciation-candidates')return js(workspaceAssetDepreciationCandidates(db,actor,input));
   if(path==='/asset-depreciation-batch')return js({ok:true,result:depreciateWorkspaceAssetBatch(db,actor,input)});
   if(path==='/asset-depreciate')return js({ok:true,result:depreciateWorkspaceAsset(db,actor,input)});
   if(path==='/asset-dispose')return js({ok:true,result:disposeWorkspaceAsset(db,actor,input)});
   if(['/project-export','/project-print'].includes(path)){
    const kind=input?.kind,v=input?.query;if(!['list','detail'].includes(kind)||!v)return err('Invalid project report',400);
    const permission=path==='/project-export'?'export':'print';if(actor.roleProfile&&!actor.roleProfile.operations.includes(permission)||permission==='export'&&!['owner','accountant'].includes(actor.role))return err('Permission denied',403);
    const view=kind==='list'?workspaceProjectView(db,actor,v,true):workspaceProjectDetail(db,actor,v,true),data=kind==='list'?view.projects:view,cap=data?.capabilities;
    if(!cap||!(path==='/project-export'?cap.export:cap.print))return err('Permission denied',403);
    const c=kind==='list'?view.company:workspaceProjectView(db,actor,{from:v.from,to:v.to,query:'',status:'All',page:1}).company;
    if(path==='/project-export')return new Response(projectCSV(data,kind),{headers:{...HEADERS,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="NEXT-projects.csv"'}});
    return new Response(reportDocument(db,actor,projectPrint(c.legal_name,data,kind),false,{}),{headers:{...HEADERS,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'"}});
   }
   if(path==='/project-view')return js(this.workspaceReadCache.get(db,actor,path,input,()=>projectEntitledState(db,actor,workspaceProjectView(db,actor,input))));
   if(path==='/project-detail')return js(workspaceProjectDetail(db,actor,input));
   if(path==='/project-task-board')return js(workspaceProjectTaskBoard(db,actor,input));
   if(path==='/project-candidates')return js(workspaceProjectCandidates(db,actor,input));
   if(path==='/project-lookups')return js(workspaceProjectLookups(db,actor,input));
   if(path==='/project-revise')return js({ok:true,result:reviseWorkspaceProject(db,actor,input)});
   if(path==='/task-revise')return js({ok:true,result:reviseWorkspaceTask(db,actor,input)});
   if(path==='/project-create')return js({ok:true,result:createWorkspaceProject(db,actor,input)});
   if(path==='/project-status')return js({ok:true,result:setWorkspaceProjectStatus(db,actor,input)});
   if(path==='/order-profit')return js(workspaceOrderProfit(db,actor,input));
   if(path==='/order-cost-lookup')return js(workspaceOrderCosts(db,actor,input));
   if(path==='/order-cost-assign')return js({ok:true,result:workspaceAssignOrderCost(db,actor,input)});
   if(path==='/order-cost-release')return js({ok:true,result:workspaceReleaseOrderCost(db,actor,input)});
   if(path==='/project-assign')return js({ok:true,result:assignWorkspaceProject(db,actor,input)});
   if(path==='/project-release')return js({ok:true,result:releaseWorkspaceProject(db,actor,input)});
   if(path==='/project-report')return js(reportWorkspaceProjects(db,actor,input));
   if(path==='/task-create')return js({ok:true,result:createWorkspaceTask(db,actor,input)});
   if(path==='/project-milestone')return js({ok:true,result:changeWorkspaceProjectMilestone(db,actor,input)});
   if(path==='/task-dependency')return js({ok:true,result:changeWorkspaceTaskDependency(db,actor,input)});
   if(path==='/task-status')return js({ok:true,result:setWorkspaceTaskStatus(db,actor,input)});
   if(path==='/time-record')return js({ok:true,result:recordWorkspaceTime(db,actor,input)});
   if(path==='/time-void')return js({ok:true,result:voidWorkspaceTime(db,actor,input)});
   if(path==='/task-read')return js(readWorkspaceTasks(db,actor,input));
   if(path==='/time-read')return js(readWorkspaceTime(db,actor,input));
   if(path==='/rental-identity')return js({ok:true,result:saveWorkspaceRentalIdentity(db,actor,input)});
   if(path==='/rental-unit')return js({ok:true,result:registerWorkspaceRentalUnit(db,actor,input)});
   if(path==='/rental-book')return js({ok:true,result:bookWorkspaceRental(db,actor,input)});
   if(path==='/rental-event')return js({ok:true,result:operateWorkspaceRental(db,actor,input)});
   if(path==='/rental-read')return js(readWorkspaceRentals(db,actor));
   if(path==='/rental-view')return js(this.workspaceReadCache.get(db,actor,path,input,()=>projectEntitledState(db,actor,workspaceRentalView(db,actor,input))));
   if(path==='/rental-calendar')return js(workspaceRentalCalendar(db,actor,input));
   if(['/rental-calendar-export','/rental-calendar-print'].includes(path)){const data=workspaceRentalCalendar(db,actor,input),exporting=path.endsWith('-export');if(!(exporting?data.export:data.print))return err('Permission denied',403);return new Response(exporting?rentalCalendarCSV(data):applyCompanyLetterhead(rentalCalendarPrint(data),companyPrintProfile(db,actor.tenant)),{headers:{...HEADERS,'Content-Type':exporting?'text/csv; charset=utf-8':'text/html; charset=utf-8',...(exporting?{'Content-Disposition':'attachment; filename="NEXT-rental-availability.csv"'}:{'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'"})}});}

   if(path==='/rental-detail')return js(workspaceRentalDetail(db,actor,input));
   if(path==='/rental-lookups')return js(workspaceRentalLookups(db,actor,input));
   if(['/rental-export','/rental-print'].includes(path)){
    const kind=input?.kind,v=input?.query;if(!['list','detail'].includes(kind)||!v)return err('Invalid rental report',400);
    const permission=path==='/rental-export'?'export':'print';if(actor.roleProfile&&!actor.roleProfile.operations.includes(permission)||permission==='export'&&!['owner','accountant'].includes(actor.role))return err('Permission denied',403);
    const view=kind==='list'?workspaceRentalView(db,actor,v,true):workspaceRentalDetail(db,actor,v,true),data=kind==='list'?view.rental:view,cap=data?.capabilities;
    if(!cap||!(path==='/rental-export'?cap.export:cap.print))return err('Permission denied',403);
    const c=kind==='list'?view.company:workspaceRentalView(db,actor,{tab:'contracts',query:'',status:'All',from:'1900-01-01',to:'9999-12-31',page:1}).company;
    if(path==='/rental-export')return new Response(rentalCSV(data,kind),{headers:{...HEADERS,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="NEXT-rentals.csv"'}});
    return new Response(reportDocument(db,actor,rentalPrint(c.legal_name,data,kind),false,{}),{headers:{...HEADERS,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'"}});
   }
   if(['/rental-invoice-print','/rental-invoice-preview'].includes(path)){const html=paginateA4Document(applyCompanyLetterhead(workspaceRentalInvoicePreview(db,actor,input?.id),companyPrintProfile(db,actor.tenant)),input?.id);if(!html)return err('Document not found',404);const inline=path.endsWith('-preview'),body=inline?html.replace('</head>',"<style>@media screen{html{background:#ece4d8}body{box-sizing:border-box;background:white;width:720px;max-width:100%;min-height:1018px;padding:21px;zoom:.48}}@media screen and (min-width:480px){body{zoom:.65}}@media screen and (min-width:660px){body{zoom:.89}}</style></head>"):html;return new Response(body,{headers:{...HEADERS,'Content-Type':'text/html; charset=utf-8',...(inline?{'X-Frame-Options':'SAMEORIGIN'}:{}),'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; frame-ancestors "+(inline?"'self'":"'none'")+"; base-uri 'none'"}});}
   if(path==='/rental-invoice')return js({ok:true,result:invoiceWorkspaceRental(db,actor,input)});
   if(path==='/manufacturing-bom')return js({ok:true,result:createWorkspaceBOM(db,actor,input)});
   if(path==='/manufacturing-order')return js({ok:true,result:createWorkspaceWorkOrder(db,actor,input)});
   if(path==='/manufacturing-complete')return js({ok:true,result:completeWorkspaceWorkOrder(db,actor,input)});
   if(path==='/manufacturing-cancel')return js({ok:true,result:cancelWorkspaceWorkOrder(db,actor,input)});
   if(path==='/manufacturing-read')return js(readWorkspaceManufacturing(db,actor));
   if(path==='/reports-view'){if(input&&Object.keys(input).length)return err('Invalid report directory',400);return js(projectEntitledState(db,actor,workspaceReportDirectory(db,actor)));}
   if(path==='/reports-preview')return js(this.workspaceReadCache.get(db,actor,path,input,()=>unifiedReport(db,actor,input,'preview',{readCache:this.workspaceReadCache})));
   if(path==='/reports-export')return new Response(unifiedReport(db,actor,input,'export',{readCache:this.workspaceReadCache}),{headers:{...HEADERS,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="NEXT-report.csv"','Cache-Control':'private, no-store'}});
   if(path==='/reports-document'||path==='/reports-document-preview'){
    const inline=path==='/reports-document-preview',html=reportDocument(db,actor,unifiedReport(db,actor,input,'print',{readCache:this.workspaceReadCache}),inline,input);
    return new Response(html,{headers:{...HEADERS,'Content-Type':'text/html; charset=utf-8',...(inline?{'X-Frame-Options':'SAMEORIGIN'}:{}),'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; frame-ancestors "+(inline?"'self'":"'none'")+"; base-uri 'none'",'Cache-Control':'private, no-store'}});
   }
   if(path==='/reports-print')return new Response(reportDocument(db,actor,unifiedReport(db,actor,input,'print',{readCache:this.workspaceReadCache}),false,input),{headers:{...HEADERS,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'",'Cache-Control':'private, no-store'}});
   if(path==='/documents-view')return js(this.workspaceReadCache.get(db,actor,path,input,()=>projectEntitledState(db,actor,workspaceDocumentsView(db,actor,input))));
   if(path==='/documents-print'){const x=workspaceDocumentsView(db,actor,input,'print');if(!x.documentRegister)return err('Complete company setup first',409);return new Response(reportDocument(db,actor,documentRegisterPrint(x.company.legal_name,x.documentRegister),false,{}),{headers:{...HEADERS,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'",'Cache-Control':'private, no-store'}});}
   if(path==='/documents-export'){const x=workspaceDocumentsView(db,actor,input,true);if(!x.documentRegister)return err('Complete company setup first',409);return new Response(documentRegisterCSV(x.documentRegister),{headers:{...HEADERS,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="NEXT-documents.csv"','Cache-Control':'private, no-store'}});}
   if(path==='/approvals-view')return js(projectEntitledState(db,actor,workspaceApprovalsView(db,actor,input)));
   if(path==='/manufacturing-view')return js(this.workspaceReadCache.get(db,actor,path,input,()=>projectEntitledState(db,actor,workspaceManufacturingView(db,actor,input))));
   if(path==='/manufacturing-readiness')return js(workspaceManufacturingReadiness(db,actor,input));
   if(['/manufacturing-readiness-export','/manufacturing-readiness-print'].includes(path)){const data=workspaceManufacturingReadiness(db,actor,input,true),exporting=path.endsWith('-export');if(!(exporting?data.capabilities.export:data.capabilities.print))return err('Permission denied',403);return new Response(exporting?manufacturingReadinessCSV(data):applyCompanyLetterhead(manufacturingReadinessPrint(data),companyPrintProfile(db,actor.tenant)),{headers:{...HEADERS,'Content-Type':exporting?'text/csv; charset=utf-8':'text/html; charset=utf-8',...(exporting?{'Content-Disposition':'attachment; filename="NEXT-manufacturing-readiness.csv"'}:{'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'"})}});}

   if(path==='/manufacturing-detail')return js(workspaceManufacturingDetail(db,actor,input));
   if(path==='/manufacturing-lookups')return js(workspaceManufacturingLookups(db,actor,input));
   if(path==='/manufacturing-preview')return js(workspaceManufacturingPreview(db,actor,input));
   if(path==='/manufacturing-source')return js(workspaceManufacturingSourceRecord(db,actor,input?.id));
   if(['/manufacturing-source-print','/manufacturing-source-preview'].includes(path)){if(actor.roleProfile&&!actor.roleProfile.operations.includes('print'))return err('Permission denied',403);const d=workspaceManufacturingSourceRecord(db,actor,input?.id),inline=path.endsWith('-preview'),html=paginateA4Document(applyCompanyLetterhead(renderInventoryPrint(d.company,{type:'entry'},d.record,true),companyPrintProfile(db,actor.tenant)),input?.id),data=inline?html.replace('</head>',"<style>@media screen{html{background:#ece4d8}body{box-sizing:border-box;background:white;width:720px;max-width:100%;min-height:1018px;padding:21px;zoom:.48}}@media screen and (min-width:480px){body{zoom:.65}}</style></head>"):html;return new Response(data,{headers:{...HEADERS,'Content-Type':'text/html; charset=utf-8',...(inline?{'X-Frame-Options':'SAMEORIGIN'}:{}),'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; frame-ancestors "+(inline?"'self'":"'none'")+"; base-uri 'none'"}});}
   if(['/manufacturing-export','/manufacturing-print'].includes(path)){const kind=input?.kind,v=input?.query;if(!['list','detail'].includes(kind)||!v)return err('Invalid manufacturing report',400);
    const permission=path==='/manufacturing-export'?'export':'print';if(actor.roleProfile&&!actor.roleProfile.operations.includes(permission)||permission==='export'&&!['owner','accountant'].includes(actor.role))return err('Permission denied',403);
    const view=kind==='list'?workspaceManufacturingView(db,actor,v,true):workspaceManufacturingDetail(db,actor,v,true),data=kind==='list'?view.manufacturing:view,cap=data?.capabilities;if(!cap||!(path==='/manufacturing-export'?cap.export:cap.print))return err('Permission denied',403);
    const c=kind==='list'?view.company:workspaceManufacturingView(db,actor,{tab:'orders',query:'',status:'All',from:'1900-01-01',to:'9999-12-31',page:1}).company;
    if(path==='/manufacturing-export')return new Response(manufacturingCSV(data,kind),{headers:{...HEADERS,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="NEXT-manufacturing.csv"'}});
    return new Response(reportDocument(db,actor,manufacturingPrint(c.legal_name,data,kind),false,{}),{headers:{...HEADERS,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'"}});}

   if(path==='/pos-catalog')return js({ok:true,result:saveWorkspacePOSCatalog(db,actor,input)});
   if(path==='/pos-terminal')return js({ok:true,result:createWorkspacePOSTerminal(db,actor,input)});
   if(path==='/pos-price')return js({ok:true,result:setWorkspacePOSPrice(db,actor,input)});
   if(path==='/pos-open')return js({ok:true,result:openWorkspacePOSShift(db,actor,input)});
   if(path==='/pos-sale')return js({ok:true,result:postWorkspacePOSSale(db,actor,input)});
   if(path==='/pos-refund')return js({ok:true,result:postWorkspacePOSRefund(db,actor,input)});
   if(path==='/pos-settlement')return js({ok:true,result:postWorkspacePOSSettlement(db,actor,input)});
   if(path==='/pos-drawer')return js({ok:true,result:postWorkspacePOSDrawer(db,actor,input)});
   if(path==='/pos-close')return js({ok:true,result:closeWorkspacePOSShift(db,actor,input)});
   if(path==='/pos-history-export'){if(!['owner','accountant'].includes(actor.role)||actor.roleProfile&&!actor.roleProfile.operations.includes('export'))return err('Permission denied',403);return new Response(workspacePOSHistoryCSV(db,actor,input),{headers:{...HEADERS,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="NEXT-POS-history.csv"'}});}
   if(path==='/pos-master-lookup')return js(this.workspaceReadCache.get(db,actor,path,input,()=>workspacePOSMasterLookup(db,actor,input)));
   if(path==='/pos-products')return js(this.workspaceReadCache.get(db,actor,path,input,()=>workspacePOSProductPage(db,actor,input,{readCache:this.posCatalogCache})));
   if(path==='/pos-screen'){
    const source=workspacePOSViewSource(db,actor,input);return js(projectEntitledState(db,actor,projectBranchState(db,actor,source)));
   }
   if(path==='/pos-refund-quote'){enforceBranchScope(db,actor,'pos-refund',input);return js(workspacePOSRefundQuote(db,actor,input));}
   if(path==='/pos-detail'){if(!input||Object.keys(input).length!==1||typeof input.id!=='string')return err('Invalid POS detail query',400);return js(workspacePOSDetail(db,actor,input.id));}
   if(path==='/pos-read')return js(projectBranchPOS(db,actor,readWorkspacePOS(db,actor)));
   if(path==='/pos-table')return js({ok:true,result:createWorkspacePOSTable(db,actor,input)});
   if(path==='/pos-cart')return js({ok:true,result:createWorkspacePOSCart(db,actor,input)});
   if(path==='/pos-cart-revise')return js({ok:true,result:reviseWorkspacePOSCart(db,actor,input)});
   if(path==='/pos-cart-checkout')return js({ok:true,result:checkoutWorkspacePOSCart(db,actor,input)});
   if(path==='/pos-cart-cancel')return js({ok:true,result:cancelWorkspacePOSCart(db,actor,input)});
   if(path==='/pos-kitchen')return js({ok:true,result:dispatchWorkspacePOSKitchen(db,actor,input)});
   if(path==='/pos-carts')return js(projectBranchCarts(db,actor,readWorkspacePOSCarts(db,actor)));
   if(path==='/settings-read')return js(readWorkspaceSettings(db,actor));
   if(path==='/settings-save')return js({ok:true,result:saveWorkspaceSettings(db,actor,input)});
   if(path==='/settings-history')return js(readWorkspaceSettingsHistory(db,actor,input));
   if(path==='/message-send')return js({ok:true,result:sendWorkspaceMessage(db,actor,input,verifiedRecipient)});
   if(path==='/message-mark')return js({ok:true,result:markWorkspaceMessage(db,actor,input)});
   if(path==='/messages')return js(readWorkspaceMessages(db,actor,input));
   if(path==='/note-create')return js({ok:true,result:createWorkspaceNote(db,actor,input)});
   if(path==='/note-revise')return js({ok:true,result:reviseWorkspaceNote(db,actor,input)});
   if(path==='/notes')return js(readWorkspaceNotes(db,actor,input));
   if(path==='/notifications')return js(readWorkspaceNotifications(db,actor,input));
   if(path==='/notification-mark')return js({ok:true,result:markWorkspaceNotification(db,actor,input)});
   if(path==='/bank-state')return js(readWorkspaceBank(db,actor));
   if(['/bank-print','/bank-export'].includes(path)){
    const exporting=path==='/bank-export';if(actor.roleProfile&&!actor.roleProfile.operations.includes(exporting?'export':'print')||exporting&&!['owner','accountant'].includes(actor.role))return err('Permission denied',403);
    const r=workspaceBankView(db,actor,input,true);
    if(exporting)return new Response(bankCSV(r),{headers:{...HEADERS,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="NEXT-bank-reconciliation.csv"'}});
    const company=db.rows('SELECT legal_name FROM w_company WHERE tenant=?',actor.tenant)[0]?.legal_name;
    return new Response(reportDocument(db,actor,bankPrint(company,r),false,{}),{headers:{...HEADERS,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'"}});
   }
   if(path==='/bank-view')return js(workspaceBankView(db,actor,input));
   if(path==='/bank-detail')return js(workspaceBankDetail(db,actor,input));
   if(path==='/bank-import-batch')return js({ok:true,result:importWorkspaceBankBatch(db,actor,input)});
   if(path==='/bank-import')return js({ok:true,result:importWorkspaceBank(db,actor,input)});
   if(path==='/bank-allocate')return js({ok:true,result:allocateWorkspaceBank(db,actor,input)});
   if(path==='/bank-release')return js({ok:true,result:releaseWorkspaceBank(db,actor,input)});
   if(path==='/trade')return result(issueAttributedWorkspaceDocument(db,actor,'trade',input));
   if(path==='/trade-invoice')return result(issueAttributedWorkspaceDocument(db,actor,'trade-invoice',input));
   if(path==='/print'||path==='/commercial-preview'){
    const html=paginateA4Document(workspacePrint(db,actor,input.id),input.id);
    const inline=path==='/commercial-preview';
    const thermalSize=html&&/@page\s*\{[^}]*\bsize\s*:\s*(58|80)mm\b/i.exec(html),thermal=!!thermalSize,paper=thermalSize?Number(thermalSize[1]):80;
    const body=inline&&html&&thermal?html.replace('</head>',`<style>@media screen{html{background:#ece4d8}body{box-sizing:border-box;background:white;width:${paper}mm;max-width:100%;margin:8px auto;padding:4mm;min-height:120mm}}</style></head>`):inline&&html?html.replace('</head>',`<style>@media screen{html{background:#ece4d8}body{box-sizing:border-box;background:white;width:720px;max-width:100%;min-height:1018px;margin:0 auto;padding:21px;zoom:.48}}@media screen and (max-width:330px){body{zoom:.41}}@media screen and (min-width:480px){body{zoom:.65}}@media screen and (min-width:660px){body{zoom:.89}}</style></head>`):html;
    return body?new Response(body,{headers:{...HEADERS,'Content-Type':'text/html; charset=utf-8',...(inline?{'X-Frame-Options':'SAMEORIGIN'}:{}),'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; base-uri 'none'; frame-ancestors "+(inline?"'self'":"'none'")}}):notFound();
   }
   if(path.startsWith('/stream-export-')||path.startsWith('/stream-restore-')){
    if(actor.role!=='owner')return err('Permission denied',403);
    if(path==='/stream-export-begin'){if(!input||Object.keys(input).length)return err('Invalid snapshot request',400);return js(workspaceStreamExport(db,actor,{maxBytes:STREAM_REPLAY_LIMIT,replace:true}));}
    if(path==='/stream-export-range'){const r=streamSnapshotRange(db,actor,input?.id,input?.offset);return new Response(r.bytes,{headers:{...HEADERS,'Content-Type':'application/octet-stream','X-NEXT-Snapshot-Next':r.next===null?'end':String(r.next)}});}
    if(path==='/stream-export-abort'){removeStreamSnapshot(db,actor,input?.id);return js({ok:true});}
    if(path==='/stream-restore-active')return js({stage:activeStreamRestore(db,actor)});
    if(path==='/stream-restore-begin'){const maxBytes=this.env.NEXT_RUNTIME_ARCHIVE_BUDGET??STREAM_REPLAY_LIMIT;if(Number.isSafeInteger(input?.manifest?.bytes)&&input.manifest.bytes>maxBytes)return err('Workspace archive capacity reached',409);return js(beginStreamRestore(db,actor,input,workspaceArchiveSchema(db,input?.manifest?.schemaVersion),{maxBytes,recoverVerification:!this.streamValidationRunning}));}
    if(path==='/stream-restore-chunk')return js(putStreamRestoreChunk(db,actor,input));
    if(path==='/stream-restore-abort'){const current=activeStreamRestore(db,actor);if(!current||current.phase==='restored')return js({canceled:false});if(input?.job&&input.job!==current.job)return err('Invalid restore job',409);return js(cancelStreamRestore(db,actor,current.job));}
    const status=inspectStreamRestore(db,actor,input?.job),schema=workspaceArchiveSchema(db,status.schemaVersion);
    if(path==='/stream-restore-validate'){if(this.streamValidationRunning)return err('Restore verification already underway',409);this.streamValidationRunning=true;try{return js(await validateStreamRestore(db,actor,input.job,schema,{recoverVerification:true}));}finally{this.streamValidationRunning=false;}}
    if(path==='/stream-restore-replay'){const result=await stepStreamRestore(db,actor,input.job,schema,restoreWorkspaceSteps,d=>this.initializeRuntimeWorkspace(d),this.restoreSession??={},{maxReplayBytes:this.env.NEXT_RUNTIME_ARCHIVE_BUDGET??STREAM_REPLAY_LIMIT});if(result.done)await this.prepareSchedule(db,actor.tenant,true);return js(result);}
    // Single-request replay for clients loaded before stepped replay existed.
    // One transaction near 32 MiB exceeded the storage timeout in Workerd.
    if(path==='/stream-restore-commit'){const result=await commitStreamRestore(db,actor,input.job,schema,restoreWorkspace,{maxReplayBytes:16*1024*1024});await this.prepareSchedule(db,actor.tenant,true);return js(result);}
    return notFound();
   }
   if(path==='/restore-stage-begin')return js(beginRestoreStage(db,actor,input));
   if(path==='/restore-stage-chunk')return js(putRestoreChunk(db,actor,input));
   if(path==='/restore-stage-commit'){const result=await commitRestoreStage(db,actor,input,restoreWorkspace);await this.prepareSchedule(db,actor.tenant,true);return js(result);}
   if(path==='/restore-stage-abort')return js(abortRestoreStage(db,actor,input));
   if(path==='/restore'){
    if(actor.role!=='owner')return err('Permission denied',403);
    const verified=await verifyArchivePayload(JSON.stringify(input));await verifyExpenseArchiveAttachments(verified.payload);
    const result=restoreWorkspace(db,actor,verified.payload);await this.prepareSchedule(db,actor.tenant,true);return js({ok:true,result});
   }
   if(path==='/export'){if(actor.role==='owner'&&archiveCapacity(db,actor).streamRequired)return err('Workspace archive requires streamed backup',409);
    const data=workspaceExport(db,actor),payload=JSON.stringify(data),hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload)),sha256=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
    return new Response(JSON.stringify({sha256,payload:data}),{headers:{...HEADERS,'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="NEXT-workspace-export.json"'}});
   }
   return notFound();
  }catch(e){return fail(e);}
 }
}
function internal(actor,url,body){return actor.fetch('https://internal'+url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});}
async function prepareDeveloperWorkspace(directory,env,token){
 const res=await internal(directory,'/developer/private-lab',{token,input:{}});
 if(!res.ok)return {failure:res};
 const lab=await res.json();
 const seeded=await internal(env.WORKSPACE.getByName(lab.actor.tenant),'/private-lab-seed',{actor:lab.actor,input:{}});
 if(!seeded.ok){await internal(directory,'/logout',{session:lab.session});return {failure:js({ok:false,error:'Unable to prepare private lab'},seeded.status)};}
 return {session:lab.session};
}
async function asset(env,request,path,cache=false){const u=new URL(request.url);u.pathname=path;u.search='';const r=await env.ASSETS.fetch(new Request(u,{method:'GET'}));return new Response(r.body,{status:r.status,headers:{...Object.fromEntries(r.headers),...HEADERS,...(cache?{'Cache-Control':'public, max-age=300, must-revalidate'}:{}),'Content-Security-Policy':CSP}});}
export default {async fetch(r,env){
 if(env.NEXT_APP_MODE!==MODE)return err('Workspace is not enabled',503);
 const path=new URL(r.url).pathname,method=r.method;
 if(path==='/api/version'&&method==='GET')return asset(env,r,'/version.json');
 if(method==='GET'&&(/^\/assets\/erpnext\/(?:css\/(?:next_login|next_login_transition|sumou_native_desk|next_internal_desk)\.css|js\/(?:next_login|next_login_transition)\.js|images\/next-theme\/[A-Za-z0-9_.-]+\.(?:svg|ttf))$/.test(path)||/^\/(?:bizmind-icon\.svg|my-expenses\.(?:mjs|css)|developer\.js|inventory-screen\.mjs|pos-screen\.mjs|accounting-screen\.mjs|payment-screen\.mjs|expense-screen\.mjs|hr-screen\.mjs|payroll-screen\.mjs|settings-screen\.mjs|project-screen\.mjs|asset-screen\.mjs|rental-screen\.mjs|manufacturing-screen\.mjs|approvals-screen\.mjs|documents-screen\.mjs|reports-screen\.mjs|exact-invoice-calculation\.mjs|monthly-backup-crypto\.mjs|backup-folder\.mjs|bank-screen\.mjs|workspace\.css|workspace\.js|workspace-navigation\.mjs|business-activity\.mjs|service-usage\.mjs|sales-activity\.mjs|sales-cycle-screen\.mjs|commercial-list-view\.mjs|document-workbench\.mjs|order-profit-screen\.mjs|order-document-detail\.mjs|invoice-document-detail\.mjs|print-settings\.mjs|commercial-roles\.mjs|letterhead-style\.mjs|workspace-language\.mjs|operation-feedback\.mjs|ui-catalog\.mjs|overview\.mjs|action-icons\.mjs|collaboration-panel\.mjs|access\.css|archive-crypto\.mjs|archive-stream-(?:client|crypto|file)\.mjs|restore-client\.mjs|submission-state\.mjs|login\.js|transition\.js|reference\.css|dunes\.svg|NotoSansArabic-(?:Regular|Bold)\.ttf|icon(?:[0-9]|10|11|12|13|14|15|16|17|18|19|20|21)\.svg)$/.test(path)))return asset(env,r,path,true);
 const directory=env.DIRECTORY.getByName('workspace-accounts-v1'),session=sid(r);
 try{
  if(method==='POST'&&!originOK(r))return err('Invalid origin',403);
  if(path==='/api/register')return notFound();
  // Non-destructive admission schema upgrade; no account reset is exposed.
  if(path==='/api/security-status'&&method==='GET')return internal(directory,'/security-status',{});
  const developerToken=sid(r,DEV_COOKIE);
  if(path==='/api/developer/login'&&method==='POST'){const res=await internal(directory,'/developer/login',await body(r)),o=await res.json();if(!res.ok)return js(o,res.status);const lab=await prepareDeveloperWorkspace(directory,env,o.token);if(lab.failure){await internal(directory,'/developer/logout',{token:o.token});return lab.failure;}if(session)await internal(directory,'/logout',{session});if(developerToken)await internal(directory,'/developer/logout',{token:developerToken});return authResponse({ok:true,destination:'/desk'},[devCookie(o.token),cookie(lab.session)]);}
  if(path==='/api/developer/logout'&&method==='POST'){await internal(directory,'/developer/logout',{token:developerToken});if(session)await internal(directory,'/logout',{session});return authResponse({ok:true},[devCookie(null),cookie(null)]);}
  if(path==='/developer'&&method==='GET'){const res=await internal(directory,'/developer/validate',{token:developerToken});return res.ok?asset(env,r,'/developer.html'):new Response(null,{status:302,headers:{...HEADERS,Location:'/login'}});}
  if(path==='/api/platform/private-lab'&&method==='POST'){
   if(!developerToken)return err(session?'Permission denied':'Authentication required',session?403:401);
   const request=await body(r);
   if(Object.keys(request).length!==0)return err('Invalid private lab input',400);
   const lab=await prepareDeveloperWorkspace(directory,env,developerToken);
   if(lab.failure)return lab.failure;
   // The secret-backed developer session is still required on every workspace request.
   return js({ok:true,privateLab:true},200,{'Set-Cookie':cookie(lab.session)});
  }
  if(path.startsWith('/api/platform/')){
   if(!developerToken)return err(session?'Permission denied':'Authentication required',session?403:401);
   if(method!=='POST'||!['/api/platform/owner','/api/platform/owner-key','/api/platform/catalog','/api/platform/management','/api/platform/tenant-detail','/api/platform/plan-detail','/api/platform/plan','/api/platform/activity','/api/platform/subscription'].includes(path))return notFound();
   return internal(directory,path.replace('/api/platform/','/developer/'),{token:developerToken,input:await body(r)});
  }
  if(path==='/api/login'&&method==='POST'){
   const input=await body(r);
   // One public login page/URL. The reserved platform identity is
   // authenticated only with the separately configured 256-bit secret.
   // Existing subscriber keys are nxk_ prefixed and remain distinct even
   // if a legacy customer happens to have the same login name.
   if(input.login==='platform-developer'&&typeof input.key==='string'&&!input.key.startsWith('nxk_')){
    if(Object.keys(input).length!==2)return err('Authentication required',401);
    const result=await internal(directory,'/developer/login',{key:input.key}),o=await result.json();
    if(!result.ok)return js(o,result.status);
    const lab=await prepareDeveloperWorkspace(directory,env,o.token);
    if(lab.failure){await internal(directory,'/developer/logout',{token:o.token});return lab.failure;}
    if(session)await internal(directory,'/logout',{session});
    if(developerToken)await internal(directory,'/developer/logout',{token:developerToken});
    return authResponse({ok:true,destination:'/desk'},[devCookie(o.token),cookie(lab.session)]);
   }
   const result=await internal(directory,'/login',input),o=await result.json();
   if(!result.ok)return js(o,result.status);
   if(developerToken)await internal(directory,'/developer/logout',{token:developerToken});
   if(session)await internal(directory,'/logout',{session});
   const {session:newSession,expires,...visible}=o;
   // A successful subscriber login cannot retain an earlier platform session.
   return authResponse({...visible,expires,destination:'/desk'},[cookie(newSession),devCookie(null)]);
  }
  if(path==='/api/logout'&&method==='POST'){if(session)await internal(directory,'/logout',{session});return js({ok:true},200,{'Set-Cookie':cookie(null)});}
  let actor=null;
  if(session){const v=await internal(directory,'/validate',{session,developerToken});if(v.ok)actor=(await v.json()).actor;}
  if(['/','/login','/desk'].includes(path)&&method==='GET'){
   const developerHome=!actor&&developerToken&&path!=='/desk'&&(await internal(directory,'/developer/validate',{token:developerToken})).ok;
   if(path==='/'||path==='/desk'&&!actor||path==='/login'&&(actor||developerHome))return new Response(null,{status:302,headers:{...HEADERS,Location:actor?'/desk':developerHome?'/developer':'/login'}});
   return asset(env,r,path==='/login'?'/login.html':'/desk.html');
  }
  if(path==='/my-expenses'&&method==='GET')return actor?.expenseEmployee?asset(env,r,'/my-expenses.html'):new Response(null,{status:302,headers:{...HEADERS,Location:actor?'/desk':'/login'}});
  if(!path.startsWith('/api/'))return notFound();
  if(!actor)return err('Authentication required',401);
  if(path==='/api/entitlement'&&method==='GET')return js({entitlement:actor.entitlement,platformAdmin:actor.platformAdmin,roleProfile:actor.roleProfile});
  if(path==='/api/roles/profile'&&method==='POST'){
   if(actor.role!=='owner')return err('Permission denied',403);
   const input=await body(r);let verifiedBranches=null;
   if(input.branchCodes!==undefined&&input.branchCodes!==null){const proof=await internal(env.WORKSPACE.getByName(actor.tenant),'/verify-branch-grant',{actor,input:{branchCodes:input.branchCodes}});if(!proof.ok)return proof;verifiedBranches=await proof.json();}
   return internal(directory,'/roles/profile',{session,input,verifiedBranches});
  }
  if(['/api/roles/catalog','/api/roles/assign'].includes(path)&&method==='POST')return internal(directory,path.slice(4),{session,input:await body(r)});
  if(path==='/api/members'&&method==='GET')return internal(directory,'/members',{session});
  if(['/api/member/create','/api/member/deactivate','/api/member/reset-key','/api/member/reactivate','/api/member/history'].includes(path)&&method==='POST')return internal(directory,path.slice(4),{session,input:await body(r)});
  if(path==='/api/message-recipients'&&method==='GET'){if(actor.roleProfile&&!actor.roleProfile.operations.includes('message-recipients'))return err('Permission denied',403);return internal(directory,'/message-recipients',{session});}
  const workspace=env.WORKSPACE.getByName(actor.tenant);
  if(path==='/api/expense-members'&&method==='GET')return internal(directory,'/expense-members',{session});
  if(path==='/api/expense-member-bind'&&method==='POST'){if(actor.role!=='owner')return err('Permission denied',403);const input=await body(r);let verifiedEmployee=null;if(input.active===true){const proof=await internal(workspace,'/verify-expense-member',{actor,input:{employee:input.employee}});if(!proof.ok)return proof;verifiedEmployee=(await proof.json()).employee;}return internal(directory,'/expense-member-bind',{session,input,verifiedEmployee});}
  if(['/api/my-expense-list','/api/my-expense-detail','/api/my-expense-submit','/api/my-expense-attach'].includes(path)&&method==='POST')return internal(workspace,path.slice(4),{actor,input:await body(r,path==='/api/my-expense-attach'?ATTACHMENT_REQUEST_MAX:undefined)});
  if(path==='/api/my-expense-file'&&method==='GET'){const q=new URL(r.url).searchParams;if([...q.keys()].length!==1)return err('Invalid attachment query',400);return internal(workspace,'/my-expense-file',{actor,input:{id:q.get('id')}});}
  if(path==='/api/pos-terminal'&&method==='POST'){
   const input=await body(r);if(actor.role!=='owner'||!Array.isArray(input.operators))return err('Permission denied',403);
   const list=await internal(directory,'/members',{session});if(!list.ok)return list;
   const {members}=await list.json(),eligible=new Set(members.filter(m=>m.active===1&&['owner','accountant','sales'].includes(m.role)).map(m=>m.login));
   if(input.operators.some(x=>!eligible.has(x)))return err('Invalid POS terminal operator',409);
   return internal(workspace,'/pos-terminal',{actor,input});
  }

  if(path==='/api/pos-supervised'&&method==='POST'){
   const v=await body(r);if(Object.keys(v).length!==3||!['pos-cart-cancel','pos-refund'].includes(v.action)||!v.command||!v.credential)return err('Permission denied',403);
   const permission=await internal(directory,'/pos-supervisor',{session,input:v.credential});if(!permission.ok)return err('Permission denied',403);
   const {supervisor}=await permission.json();return internal(workspace,'/pos-supervised',{actor,supervisor,input:{action:v.action,command:v.command}});
  }
  if(path==='/api/message-send'&&method==='POST'){const input=await body(r),verified=await internal(directory,'/message-recipient',{session,input:{recipient:input.recipient}});if(!verified.ok)return verified;const {recipient}=await verified.json();return internal(workspace,'/message-send',{actor,input,verifiedRecipient:recipient});}
  if(path==='/api/commercial-evidence-upload'&&method==='POST')return internal(workspace,'/commercial-evidence-upload',{actor,input:await body(r,COMMERCIAL_EVIDENCE_REQUEST_MAX)});
  if(path==='/api/commercial-evidence-download'&&method==='GET'){const q=new URL(r.url).searchParams;if([...q.keys()].length!==1||!q.get('id'))return err('Invalid commercial evidence query',400);return internal(workspace,'/commercial-evidence-download',{actor,input:{id:q.get('id')}});}
  if(path==='/api/expense-type-save'&&method==='POST')return internal(workspace,'/expense-type-save',{actor,input:await body(r)});
  if(path==='/api/expense-attach'&&method==='POST')return internal(workspace,'/expense-attach',{actor,input:await body(r,ATTACHMENT_REQUEST_MAX)});
  if(['/api/expense-attachment','/api/expense-attachment-preview'].includes(path)&&method==='GET'){const q=new URL(r.url).searchParams;if([...q.keys()].length!==1)return err('Invalid attachment query',400);return internal(workspace,path.slice(4),{actor,input:{id:q.get('id')}});}
  if(path==='/api/hr-file-save'&&method==='POST')return internal(workspace,'/hr-file-save',{actor,input:await body(r,ATTACHMENT_REQUEST_MAX)});
  if(path==='/api/hr-file-read'&&method==='GET'){const q=new URL(r.url).searchParams;if([...q.keys()].length!==1)return err('Invalid employee attachment query',400);return internal(workspace,'/hr-file-read',{actor,input:{id:q.get('id')}});}
  if(['/api/hr-directory-print','/api/hr-profile-print','/api/hr-profile-preview','/api/hr-attendance-print'].includes(path)&&method==='GET'){const q=new URL(r.url).searchParams;if(new Set(q.keys()).size!==[...q.keys()].length)return err('Invalid HR print query',400);const v=Object.fromEntries(q);if(v.page!==undefined)v.page=Number(v.page);if(v.expiryPage!==undefined)v.expiryPage=Number(v.expiryPage);if(v.employee==='')v.employee=null;return internal(workspace,path.slice(4),{actor,input:v});}
  if(['/api/hr-view','/api/hr-detail','/api/hr-command-status','/api/hr-record-save','/api/hr-org-view','/api/hr-org-save','/api/hr-leave-view','/api/leave-policy','/api/leave-policy-save','/api/leave-quota-save','/api/leave-submit','/api/leave-decide','/api/leave-revoke','/api/hr-export','/api/hr-attendance-export','/api/hr-attendance-view','/api/hr-attendance-history'].includes(path)&&method==='POST')return internal(workspace,path.slice(4),{actor,input:await body(r)});
  if(['/api/expense-view','/api/expense-detail','/api/expense-export','/api/payment-view','/api/payment-party-search','/api/payment-detail','/api/payment-export','/api/accounting-view','/api/accounting-detail','/api/accounting-export','/api/financial-budget','/api/payment-terms','/api/payment-terms-save'].includes(path)&&method==='POST')return internal(workspace,path.slice(4),{actor,input:await body(r)});
  if(['/api/manufacturing-source-print','/api/manufacturing-source-preview'].includes(path)&&method==='GET'){const q=new URL(r.url).searchParams;if(q.getAll('id').length!==1)return err('Invalid manufacturing source print query',400);return internal(workspace,path.slice(4),{actor,input:{id:q.get('id')}});}
  if(path==='/api/manufacturing-readiness-print'&&method==='GET'){const q=new URL(r.url).searchParams;if([...q.keys()].length!==new Set(q.keys()).size||[...q.keys()].some(k=>!['from','to','query','status','page'].includes(k)))return err('Invalid manufacturing readiness query',400);return internal(workspace,'/manufacturing-readiness-print',{actor,input:{from:q.get('from'),to:q.get('to'),query:q.get('query')??'',status:q.get('status')??'All',page:Number(q.get('page')??1)}});}
  if(path==='/api/manufacturing-print'&&method==='GET'){const q=new URL(r.url).searchParams;if([...q.keys()].length!==new Set(q.keys()).size)return err('Invalid manufacturing print query',400);const kind=q.get('kind'),v=kind==='list'?{tab:q.get('tab')??'orders',query:q.get('query')??'',status:q.get('status')??'All',from:q.get('from'),to:q.get('to'),page:Number(q.get('page')??1)}:{kind:q.get('recordKind'),id:q.get('id'),page:Number(q.get('page')??1)};return internal(workspace,'/manufacturing-print',{actor,input:{kind,query:v}});}
  if(path==='/api/rental-calendar-print'&&method==='GET'){const q=new URL(r.url).searchParams;if([...q.keys()].length!==new Set(q.keys()).size||[...q.keys()].some(k=>!['from','to','query','page'].includes(k)))return err('Invalid rental print query',400);return internal(workspace,'/rental-calendar-print',{actor,input:{from:q.get('from'),to:q.get('to'),query:q.get('query')??'',page:Number(q.get('page')??1)}});}
  if(path==='/api/rental-print'&&method==='GET'){const q=new URL(r.url).searchParams;if([...q.keys()].length!==new Set(q.keys()).size)return err('Invalid rental print query',400);const kind=q.get('kind'),v=kind==='list'?{tab:q.get('tab')??'contracts',query:q.get('query')??'',status:q.get('status')??'All',from:q.get('from'),to:q.get('to'),page:Number(q.get('page')??1)}:{kind:q.get('recordKind'),id:q.get('id'),page:Number(q.get('page')??1)};return internal(workspace,'/rental-print',{actor,input:{kind,query:v}});}
  if(['/api/rental-invoice-print','/api/rental-invoice-preview'].includes(path)&&method==='GET'){const q=new URL(r.url).searchParams;if(q.getAll('id').length!==1)return err('Invalid rental invoice print query',400);return internal(workspace,path.slice(4),{actor,input:{id:q.get('id')}});}
  if(path==='/api/asset-print'&&method==='GET'){const q=new URL(r.url).searchParams;if([...q.keys()].length!==new Set(q.keys()).size)return err('Invalid asset print query',400);const kind=q.get('kind'),v=kind==='list'?{query:q.get('query')??'',status:q.get('status')??'All',page:Number(q.get('page')??1)}:{asset:q.get('asset'),tab:q.get('tab')??'overview',page:Number(q.get('page')??1)};return internal(workspace,'/asset-print',{actor,input:{kind,query:v}});}
  if(path==='/api/project-print'&&method==='GET'){const q=new URL(r.url).searchParams;if([...q.keys()].length!==new Set(q.keys()).size)return err('Invalid project print query',400);const kind=q.get('kind'),v=kind==='list'?{from:q.get('from'),to:q.get('to'),query:q.get('query')??'',status:q.get('status')??'All',page:Number(q.get('page')??1)}:{project:q.get('project'),from:q.get('from'),to:q.get('to'),tab:q.get('tab')??'overview',query:q.get('query')??'',page:Number(q.get('page')??1)};return internal(workspace,'/project-print',{actor,input:{kind,query:v}});}
  if(['/api/expense-print','/api/payment-print','/api/accounting-print','/api/accounting-journal-print','/api/accounting-journal-preview','/api/bank-print'].includes(path)&&method==='GET'){
   const q=new URL(r.url).searchParams;if([...q.keys()].length!==new Set(q.keys()).size)return err('Invalid accounting query',400);const input=Object.fromEntries(q);if(input.page!==undefined)input.page=Number(input.page);if(input.legPage!==undefined)input.legPage=Number(input.legPage);return internal(workspace,path.slice(4),{actor,input});
  }
  if(path==='/api/expenses'&&method==='GET')return internal(workspace,'/expenses',{actor});
  if(path==='/api/bank-state'&&method==='GET')return internal(workspace,'/bank-state',{actor});
  if(path==='/api/fiscal-periods'&&method==='GET'){if(actor.role!=='owner')return err('Permission denied',403);return internal(workspace,'/fiscal-periods',{actor});}
  if(['/api/fiscal-activate','/api/fiscal-close-preview','/api/fiscal-close','/api/fiscal-balance'].includes(path)&&method==='POST'){if(actor.role!=='owner')return err('Permission denied',403);return internal(workspace,path.slice(4),{actor,input:await body(r,path.endsWith('/fiscal-close')?256*1024:65536)});}
  if(['/api/backup-plan','/api/backup-history'].includes(path)&&method==='GET'){if(actor.role!=='owner')return err('Permission denied',403);return internal(workspace,path.slice(4),{actor});}
  if(['/api/backup-configure','/api/backup-challenge','/api/backup-run'].includes(path)&&method==='POST'){if(actor.role!=='owner')return err('Permission denied',403);return internal(workspace,path.slice(4),{actor,input:await body(r,8192)});}
  if(path==='/api/backup-download'&&method==='GET'){if(actor.role!=='owner')return err('Permission denied',403);const slot=new URL(r.url).searchParams.get('slot');if(!slotOK(slot))return err('Invalid backup slot',400);return internal(workspace,'/backup-download',{actor,input:{slot}});}
  if(path==='/api/capacity'&&method==='GET'){if(actor.role!=='owner')return err('Permission denied',403);return internal(workspace,'/capacity',{actor});}
  if(['/api/confirmation-list','/api/confirmation-create','/api/confirmation-response'].includes(path)&&method==='POST')return internal(workspace,path.slice(4),{actor,input:await body(r)});
  if(['/api/reports-print','/api/reports-document','/api/reports-document-preview'].includes(path)&&method==='GET'){const q=new URL(r.url).searchParams;if(![8,9].includes([...q.keys()].length)||new Set(q.keys()).size!==[...q.keys()].length)return err('Invalid report query',400);return internal(workspace,path.slice(4),{actor,input:{...Object.fromEntries(q),page:Number(q.get('page'))}});}
  if(path==='/api/documents-print'&&method==='GET'){const q=new URL(r.url).searchParams;if([...q.keys()].length!==5||new Set(q.keys()).size!==5)return err('Invalid document register query',400);return internal(workspace,'/documents-print',{actor,input:{...Object.fromEntries(q),page:Number(q.get('page'))}});}
  if(['/api/confirmation-print','/api/confirmation-preview'].includes(path)&&method==='GET'){const q=new URL(r.url).searchParams;if([...q.keys()].length!==1)return err('Invalid confirmation print query',400);return internal(workspace,path.slice(4),{actor,input:{id:q.get('id')}});}
  if(['/api/inventory','/api/inventory-form','/api/inventory-detail','/api/stock-ledger','/api/inventory-export','/api/stock-ledger-export'].includes(path)&&method==='POST')return internal(workspace,path.slice(4),{actor,input:await body(r)});
  if(['/api/inventory-print','/api/inventory-preview'].includes(path)&&method==='GET'){const q=new URL(r.url).searchParams;if(new Set(q.keys()).size!==[...q.keys()].length)return err('Invalid inventory print query',400);return internal(workspace,path.slice(4),{actor,input:Object.fromEntries(q)});}
  if(['/api/contacts','/api/contact-detail','/api/contact-statement','/api/contact-export'].includes(path)&&method==='POST')return internal(workspace,path.slice(4),{actor,input:await body(r)});
  if(path==='/api/contact-statement-print'&&method==='GET'){const q=new URL(r.url).searchParams;if([...q.keys()].length!==4)return err('Invalid contact statement query',400);return internal(workspace,'/contact-statement-print',{actor,input:Object.fromEntries(q)});}
  if(['/api/sales-list','/api/sales-detail','/api/sales-form','/api/sales-lookup','/api/purchase-lookup','/api/sales-delivery','/api/purchase-delivery','/api/sales-trade-list','/api/sales-trade-detail','/api/purchase-list','/api/purchase-detail','/api/purchase-form','/api/purchase-trade-list','/api/purchase-trade-detail','/api/sales-export','/api/purchase-export','/api/sales-trade-export','/api/purchase-trade-export'].includes(path)&&method==='POST')return internal(workspace,path.slice(4),{actor,input:await body(r)});
  if(path==='/api/home'&&method==='POST')return internal(workspace,'/home',{actor,input:await body(r)});
  if(['/api/state','/api/settings-source'].includes(path)&&method==='GET')return internal(workspace,path.slice(4),{actor});
  if(['/api/stream-export-begin','/api/stream-export-range','/api/stream-export-abort','/api/stream-restore-active','/api/stream-restore-begin','/api/stream-restore-chunk','/api/stream-restore-validate','/api/stream-restore-replay','/api/stream-restore-commit','/api/stream-restore-abort'].includes(path)&&method==='POST'){if(actor.role!=='owner')return err('Permission denied',403);return internal(workspace,path.slice(4),{actor,input:await body(r,path.endsWith('-chunk')?CHUNK_REQUEST_MAX:65536)});}
  if(['/api/restore-stage-begin','/api/restore-stage-chunk','/api/restore-stage-commit','/api/restore-stage-abort'].includes(path)&&method==='POST'){if(actor.role!=='owner')return err('Permission denied',403);return internal(workspace,path.slice(4),{actor,input:await body(r,path.endsWith('-chunk')?CHUNK_REQUEST_MAX:65536)});}
  if(path==='/api/restore'&&method==='POST'){if(actor.role!=='owner')return err('Permission denied',403);return internal(workspace,'/restore',{actor,input:await body(r,RESTORE_MAX)});}
  if(path==='/api/export'&&method==='GET')return internal(workspace,'/export',{actor});
  if(path.startsWith('/api/print/')&&method==='GET')return internal(workspace,'/print',{actor,input:{id:decodeURIComponent(path.slice('/api/print/'.length))}});
  if(path.startsWith('/api/commercial-preview/')&&method==='GET')return internal(workspace,'/commercial-preview',{actor,input:{id:decodeURIComponent(path.slice('/api/commercial-preview/'.length))}});
  if(method==='GET'&&['/api/payroll-register-print','/api/payroll-register-preview','/api/payroll-register-csv','/api/payroll-payment-print','/api/payroll-payment-preview'].includes(path)){const q=new URL(r.url).searchParams;if([...q.keys()].length!==1)return err('Invalid payroll document query',400);return internal(workspace,path.slice(4),{actor,input:Object.fromEntries(q)});}
  if(method==='POST'&&['/api/payroll-view','/api/payroll-detail','/api/payroll-balances','/api/payroll-slip','/api/payroll-roster','/api/payroll-accounts','/api/payroll-preview-page','/api/payroll-confirm','/api/payroll-command-status','/api/payroll-preview-slip','/api/payroll-cancel-preview','/api/payroll-payment-detail','/api/payroll-execute-command','/api/payroll-cancel-command','/api/payroll-queue'].includes(path))return internal(workspace,path.slice(4),{actor,input:await body(r)});
  if(method==='POST'&&['/api/payroll-preview','/api/payroll-post','/api/payroll-prepare','/api/payroll-pay','/api/payroll-stage-command'].includes(path))return internal(workspace,path.slice(4),{actor,input:await body(r,PAYROLL_REQUEST_MAX+1024)});
  if(method==='POST'&&path==='/api/settings-save')return internal(workspace,'/settings-save',{actor,input:await body(r,256*1024)});
  if(method==='POST'&&['/api/company','/api/warehouse','/api/branch-create','/api/branch-revise','/api/branch-warehouse','/api/branches','/api/branch-stock','/api/party','/api/item','/api/invoice','/api/receipt','/api/supplier-payment','/api/return','/api/price-note','/api/service-progress','/api/purchase-progress','/api/invoice-draft','/api/trade','/api/trade-invoice','/api/account','/api/account-group','/api/account-assign','/api/account-reporting','/api/journal','/api/stock-entry','/api/stock-count','/api/reservation','/api/fulfillment','/api/fulfillment-credit','/api/physical-return','/api/allocated-payment','/api/credit-allocation','/api/credit-refund','/api/payment-reverse','/api/advance','/api/expense','/api/expense-reverse','/api/expense-lifecycle','/api/hr-hire','/api/hr-profile','/api/hr-profile-correct','/api/hr-compensation','/api/hr-compensation-correct','/api/hr-read','/api/attendance','/api/attendance-batch','/api/attendance-read','/api/payroll-preview','/api/payroll-post','/api/payroll-pay','/api/payroll-pay-reverse','/api/payroll-void','/api/payroll-read','/api/claim-submit','/api/claim-decide','/api/claim-batch-decide','/api/claim-pay','/api/claim-pay-reverse','/api/claim-void','/api/claim-read','/api/asset-view','/api/asset-detail','/api/asset-lookups','/api/asset-export','/api/assets','/api/asset-register','/api/asset-depreciation-batch','/api/asset-depreciation-candidates','/api/asset-profile','/api/asset-custodians','/api/asset-depreciate','/api/asset-dispose','/api/project-export','/api/project-view','/api/project-detail','/api/project-task-board','/api/project-candidates','/api/project-lookups','/api/project-revise','/api/task-revise','/api/project-create','/api/project-status','/api/project-assign','/api/order-profit','/api/order-cost-lookup','/api/order-cost-assign','/api/order-cost-release','/api/project-release','/api/project-report','/api/task-create','/api/task-status','/api/task-dependency','/api/project-milestone','/api/time-record','/api/time-void','/api/task-read','/api/time-read','/api/rental-unit','/api/rental-identity','/api/rental-book','/api/rental-event','/api/rental-view','/api/rental-detail','/api/rental-calendar','/api/rental-calendar-export','/api/rental-lookups','/api/rental-export','/api/rental-read','/api/rental-invoice','/api/manufacturing-bom','/api/manufacturing-order','/api/manufacturing-complete','/api/manufacturing-cancel','/api/reports-view','/api/reports-preview','/api/reports-export','/api/documents-view','/api/documents-export','/api/approvals-view','/api/manufacturing-view','/api/manufacturing-detail','/api/manufacturing-readiness','/api/manufacturing-readiness-export','/api/manufacturing-lookups','/api/manufacturing-preview','/api/manufacturing-source','/api/manufacturing-export','/api/manufacturing-read','/api/pos-terminal','/api/pos-price','/api/pos-open','/api/pos-sale','/api/pos-refund','/api/pos-drawer','/api/pos-settlement','/api/pos-close','/api/pos-read','/api/pos-screen','/api/pos-products','/api/pos-master-lookup','/api/pos-history-export','/api/pos-catalog','/api/pos-detail','/api/pos-refund-quote','/api/pos-table','/api/pos-cart','/api/pos-cart-revise','/api/pos-cart-checkout','/api/pos-cart-cancel','/api/pos-kitchen','/api/pos-carts','/api/settings-read','/api/settings-history','/api/message-mark','/api/messages','/api/note-create','/api/note-revise','/api/notes','/api/notifications','/api/notification-mark','/api/bank-view','/api/bank-detail','/api/bank-export','/api/bank-import-batch','/api/bank-balance','/api/bank-import','/api/bank-allocate','/api/bank-release'].includes(path))return internal(workspace,path.slice(4),{actor,input:await body(r)});
  return notFound();
 }catch(e){return fail(e);}
}};
