import {validateQuoteLayout,rentalEquipmentSnapshot,quoteEquipmentLookup} from './quote-layout.mjs';
import {initializeEquipmentIdentity,saveRentalIdentity,rentalUnitIdentity,guardSalesEquipmentHandover,guardEquipmentSupplierPeriod,equipmentSalesOrders,orderEquipmentIds,verifyEquipmentOccupancyHistory} from './equipment-identity.mjs';
import {initializeServiceOrderLifecycle,serviceOrderLifecycle,verifyServiceUsagePeriod,serviceOrderCoverage,validateServiceOrderEvent} from './service-order-lifecycle.mjs';
import {initializeOrderCosts,ORDER_COST_TABLES,orderFinancialSummary,orderCostLookup,assignOrderCost,releaseOrderCost} from './order-cost-engine.mjs';
import {initializeQuotationLifecycle,quoteEvent,quoteCancelled,quoteDeleted,activeQuoteNumber,nextVisibleQuoteNumber,storeQuoteEvent} from './quotation-lifecycle.mjs';
import {EXPENSE_TYPE_TABLE,initializeExpenseTypes,expenseTypeDirectory,guardDirectExpenseTypes,saveExpenseType,restoreExpenseTypeRows} from './expense-type-policy.mjs';
import {EXPENSE_LIFECYCLE_TABLES,expenseLifecycleState,postExpenseLifecycle,canReverseExpense,verifyExpenseLifecycleEvent} from './expense-lifecycle.mjs';
import {applyCompanyLetterhead} from '../src/company-letterhead.mjs';
import {inventoryHistoryPage} from './inventory-history-index.mjs';
import {initializeInventoryReadIndex,inventoryReadIndexReady,inventoryLatestRows,inventoryIndexedPage} from './inventory-read-index.mjs';
import {initializeContactReadIndex,contactReadIndexReady,contactDocumentIndexReady,contactHistoryCounts,historyCategory,initializeContactStatementIndex,contactStatementIndexReady} from './contact-read-index.mjs';
import {contactDirectory,contactDetail} from './contact-query.mjs';
import {commercialSalesPage} from './sales-query.mjs';
import {initializeCommercialReadIndex,commercialReadIndexReady,commercialLedgerAccounts} from './commercial-read-index.mjs';
import {normalizeSearch,sqlSearchKey,sqlUnsupportedSearch} from './search-normalize.mjs';
import {displayCommercialLine,billingUnitLabel,stripBillingUnit} from './commercial-units.mjs';
import {validatePrintDetails,companyPrintProfile,commercialPrintData,commercialPrintDefaults} from './commercial-print-data.mjs';
import {validateSalesActivity,activityUsesProgress,activityRequiresCompleteService} from './web/sales-activity.mjs';
import {ROLE_POLICY} from './web/commercial-roles.mjs';
import {reportsFor,REPORT_GROUPS} from './report-catalog.mjs';
import {documentRegister} from './document-register.mjs';
import {manufacturingDirectoryView,manufacturingDetailView,manufacturingLookups,manufacturingReadiness,manufacturingSourceRecord} from './manufacturing-view.mjs';
import {rentalDirectoryView,rentalDetailView,rentalLookups,rentalCalendar} from './rental-view.mjs';
import {initializeAssetProfiles,changeAssetProfile,assetCustodianLookup} from './asset-profile.mjs';
import {assetDirectoryView,assetDetailView,assetLookups,assetDepreciationCandidates} from './asset-view.mjs';
import {projectDirectoryView,projectDetailView,projectTaskBoard,projectCandidates,projectLookups} from './project-view.mjs';
import {initializePayrollView,payrollList,payrollDetail,payrollBalances,payrollSlip,payrollRoster,payrollAccounts,preparePayrollView,previewResult,confirmPayrollView,payrollCommandStatus,payrollPreviewSlip,cancelPayrollPreview,payrollPaymentDetail,payrollRegister,stagePayrollCommand,executePayrollCommand,cancelPayrollCommand,payrollApprovalQueue} from './payroll-view.mjs';
import {initializeLeavePolicy,saveLeaveCategory,saveLeaveQuota,leavePolicyState,configuredLeaveKinds} from './hr-leave-policy.mjs';
import {initializeLeave,submitLeave,decideLeave,revokeLeave,leaveDirectory,restoreLeaveEvidence} from './hr-leave-engine.mjs';
import {initializeHRRecords,saveHRRecord,hrPrivateRecords,prepareHRAttachment,saveHRAttachment,readHRAttachment,hrExpirySummary} from './hr-record-engine.mjs';
import {hrDirectoryView,hrActiveCount,hrAttendanceView,hrEmployeeDetail} from './hr-view.mjs';
import {initializeCommercialEvidence,prepareCommercialEvidence,storeCommercialEvidence,commercialEvidenceList,commercialEvidenceMeta,commercialEvidenceBytes,requireCommercialEvidenceProof} from './commercial-evidence.mjs';
import {initializeExpenseAttachments,expenseAttachmentList,expenseAttachmentRead,prepareExpenseAttachment,storeExpenseAttachment,requireExpenseArchiveProof,attachmentBytes} from './expense-attachments.mjs';
import {expenseDirectory,employeeCostSummary} from './expense-view.mjs';
import {initializePaymentView,paymentDirectory,paymentVisibility,paymentPartyLookup} from './payment-view.mjs';
import {initializeBankBalances,saveBankBalance} from './bank-balance.mjs';
import {initializeReportingPolicy,saveReportingEvent} from './reporting-policy.mjs';
import {initializeAccountTree,accountTreeState,reviseAccountGroup,assignAccountGroup} from './account-tree.mjs';
import {fifoExactLayer,cumulativeMinor} from "../src/fifo-exact.mjs";
import {allocateReceiptCost} from "../src/purchase-receipt-cost.mjs";
import {remainingConsideration} from '../src/allocated-consideration.mjs';
import {planServiceProgress} from './service-progress.mjs';
import {measuredServiceUnit} from './web/service-usage.mjs';
import {modulesLimited,fixedSalesActivity} from './web/business-activity.mjs';
import {activityPermits,activityRowAllowed,documentActivityType,seesOtherActivities} from './activity-scope.mjs';
import {INVOICE_DRAFT_TABLE,INVOICE_DRAFT_ACTIONS,initializeInvoiceDrafts,changeInvoiceDraft,invoiceDraftPolicy,invoiceDraftDetail,openInvoiceDrafts,verifyInvoiceDraft} from './invoice-draft.mjs';
import {overdueInvoices,invoiceDueDates} from './invoice-due.mjs';
import {CUSTOMER_PO_TABLE,CUSTOMER_PO_ACTION,initializeCustomerPO,validateCustomerPO,customerPOHistory,withSalesLinks,salesRegisterSelection,activityFilterActive,orderBillingTotals,salesCycle,salesDeliveryRows} from './sales-cycle.mjs';
import {initializeConfirmations,createBalanceConfirmation,recordBalanceResponse,listBalanceConfirmations,getBalanceConfirmation,restoreBalanceConfirmations} from './balance-confirmation.mjs';
import {initializeContactProfiles,contactProfile,reviseContactProfile,restoreContactProfiles} from './contact-profile.mjs';
import {initializeFiscalPeriods,fiscalState,activateFiscalPeriod,validateFiscalHistory,previewFiscalClose,closeFiscalPeriod,verifyFiscalClosures,fiscalOpeningBalances} from './fiscal-period-engine.mjs';
import {initializeArchiveCapacity,beginCapacityImport,endCapacityImport} from './archive-capacity.mjs';
import {captureStreamSnapshot} from './archive-stream-snapshot.mjs';
import {ARCHIVE_TABLE_ROWS,StagedRows,rowAt,keyedRows,groupedRows} from './archive-replay-rows.mjs';
import {initializeServiceBranches,postServiceBranchDocument,insertServiceBranch,serviceBranch} from './service-branch-engine.mjs';
import {scopedBranch,branchScopedReadStore,branchScopeAllows,businessDocumentBranches,warehouseAllowedByBranch,cartBranches,posDocumentBranches,branchNoticeAllowed} from './branch-scope.mjs';
import {initializeBranches,registerBranch,reviseBranch,createBranchWarehouse,branchDirectory,HARD_BRANCH_LIMIT} from './branch-engine.mjs';
import {hasModule,permittedDocument,projectEntitledState} from './entitlement-policy.mjs';
import {initializeActiveAlertIndex,activeAlertIndexReady} from './active-alert-index.mjs';
import {initializeAlerts,alertConditionKey,activeAlertEpisodes,recordAlertEvent} from './alert-engine.mjs';
// Operational workspace. The trusted actor is resolved by the server-side
// directory, never accepted from browser input. All financial mutations
// delegate to the same transactional portable engine verified against native
// ERPNext. Actor/file namespaces and row tenant keys both isolate data.
import {initializeNotifications,notificationInbox,markNotification,emitNotification,validateNotificationQuery} from './notification-engine.mjs';
import {initializeCollaboration,sendInternalMessage,markInternalMessage,internalMessages,createNote,reviseNote,notesInbox} from './collaboration-engine.mjs';
import {initializeSettings,settingsState,saveSettings,settingsHistory} from './settings-engine.mjs';
import {initializeActiveCartIndex,activeCartIndexReady,overdueCartCandidates} from './pos-active-cart-index.mjs';
import {initializePOSCarts,createPOSTable,createPOSCart,revisePOSCart,checkoutPOSCart,cancelPOSCart,dispatchPOSKitchen,POSCartState,POSKitchenRecord,POSMoveRecord} from './pos-cart-engine.mjs';
import {financialAuditPage} from './financial-audit-view.mjs';
import {initializeFinancialBudgets,saveFinancialBudget} from './financial-budget.mjs';
import {initializePaymentTerms,savePaymentTerms,termDocument,termHistory,paymentTermStatus} from './payment-terms.mjs';
import {initializeHROrganization,saveHROrganization,hrOrganizationView,organizationPerson} from './hr-organization.mjs';
import {initializeClaimBatches,saveClaimBatch,restoreClaimBatch} from './claim-batch.mjs';
import {POSScreenPage,POSHomeTotals,POSProductPage,POSHistoryCSV} from './pos-view.mjs';
import {initializePOSCatalog,POSCatalog,savePOSCatalog,catalogBarcodeEverUsed} from './pos-catalog.mjs';
import {initializePOS,createPOSTerminal,setPOSPrice,openPOSShift,postPOSSale,postPOSRefund,closePOSShift,postPOSDrawer,postPOSSettlement,POSState,POSRecord,POSRefundQuote,POSOperationalSummary} from './pos-engine.mjs';
import {initializePosting,postReferencePhysicalFulfillment,postReferencePhysicalReturn,postReferenceFulfillmentBilling,postReferenceFulfillmentCredit,postReferenceAllocatedPayment,postReferenceCreditAllocation,postReferenceCreditRefund,postReferenceAdvance,postReferencePaymentReversal,referenceAdvanceBalance,postReferenceInvoice,postReferencePriceNote,postReferenceReceipt,postReferenceSupplierPayment,postReferenceStockEntry,postReferenceReturn,invoiceOutstanding,referenceReturnBalance} from '../src/reference-posting.mjs';
import {initializeAccountingView,accountingPage,accountingDetail,protectedJournalSource} from './accounting-view.mjs';
import {initializeAccounting,ensureReceiptClearingAccount,ensureInvoiceRoundingAccount,seedAccountingChart,addAccountingAccount,postGeneralJournal,readJournal,CORE_CHART} from './accounting-engine.mjs';
import {initializeManufacturing,createManufacturingBOM,createManufacturingOrder,completeManufacturingOrder,cancelManufacturingOrder,manufacturingState,manufacturingRecord,manufacturingCommands} from './manufacturing-engine.mjs';
import {initializeRentals,registerRentalUnit,bookRental,operateRental,rentalState,rentalRecord,rentalBillEvidence,rentalInvoiceCommand,rentalInvoiceReplay,linkRentalInvoice,rentalProgressHistory,rentalProgressReplay,rentalProgressEvidence,rentalProgressCommand,linkRentalProgress} from './rental-engine.mjs';
import {initializeProjectTime,createProjectTask,reviseProjectTask,setTaskStatus,changeTaskDependency,changeProjectMilestone,recordProjectTime,voidProjectTime,projectTasks,projectTimes} from './project-time-engine.mjs';
import {initializeProjects,createProject,reviseProject,setProjectStatus,assignProjectGL,releaseProjectGL,projectReport,projectMasterRows} from './project-engine.mjs';
import {initializeAssets,registerAsset,postAssetDepreciation,disposeAsset,fixedAssets} from './asset-engine.mjs';
import {initializeClaims,submitEmployeeClaim,decideEmployeeClaim,payEmployeeClaim,reverseEmployeeClaimPayment,voidEmployeeClaim,employeeClaims} from './employee-claim-engine.mjs';
import {initializePayroll,preparePayrollPreview,postPreparedPayroll,postPayrollRun,postPayrollPayment,reversePayrollPayment,voidPayrollRun,payrollState} from './payroll-engine.mjs';
import {initializeAttendance,recordAttendance,recordAttendanceBatch,attendancePeriod} from './attendance-engine.mjs';
import {initializeHR,hireEmployee,updateEmployment,correctEmployment,setCompensation,correctCompensation,employeeDirectory,employeeAt} from './hr-engine.mjs';
import {initializeExpenses,postDirectExpense,reverseDirectExpense,expenseState,verifyExpenseArchive,EXPENSE_GROUPS} from './expense-engine.mjs';
import {bankDirectory,bankStatementDetail} from './bank-view.mjs';
import {initializeBank,importBankStatement,postBankAllocation,releaseBankAllocation,bankState} from './bank-engine.mjs';
import {planReservation,assertReservedWithdrawal,planFullReservationConsumption} from './reservation-engine.mjs';
import {planPhysicalFulfillment,planFulfillmentBilling,planDeliveryReservationConsumption} from './fulfillment-engine.mjs';
import {planStockCount,finishStockCount} from './stock-count-engine.mjs';
import {calculateReferenceInvoice} from '../src/exact-invoice-calculation.mjs';
import {applyCommercialPrintIdentity,applyOperationalPrintIdentity,renderReferencePrintPreview,renderReferenceDeliveryPreview,renderReferencePaymentVoucher,renderReferenceAllocationVoucher,renderReferenceAdvanceVoucher,renderReferencePaymentReversal,renderReferenceExpenseVoucher,renderReferencePayrollSlip,renderReferenceClaimVoucher,renderReferenceAssetVoucher,renderReferenceRentalRecord,renderReferenceRentalEventReceipt,renderReferenceManufacturingRecord,renderReferencePOSRecord,renderReferenceKitchenTicket,renderReferencePOSMoveTicket} from '../src/reference-print-preview.mjs';
const ok=(v,msg)=>{if(!v)throw Error(msg);};
const code=v=>{ok(typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v),'Invalid code');return v;};
const text=(v,max=120)=>{ok(typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(v),'Invalid text');return v.trim();};
const optional=(v,max=120)=>v===undefined||v===''?'':text(v,max);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k));
const iso=v=>{ok(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,'Invalid date');return v;};
const taxId=v=>{v=optional(v,15);ok(!v||/^3\d{13}3$/.test(v),'Invalid VAT number format');return v;};
const ACCOUNTS={receivable:'1101 - ذمم العملاء',payable:'2101 - ذمم الموردين',cash:'1102 - الصندوق',revenue:'4101 - إيرادات المبيعات',expense:'5101 - تكلفة المبيعات والمشتريات',outputTax:'2102 - ضريبة المخرجات',inputTax:'1104 - ضريبة المدخلات',inventory:'1103 - المخزون'};
const ALL=['profile','master','sales','purchasing','accounting','receipt','supplierPayment','return','chartAdmin','journal','stockPost','backup','team'];
const CAP={owner:ALL,accountant:['sales','purchasing','accounting','receipt','supplierPayment','return','journal','stockPost'],sales:['sales'],purchasing:['purchasing'],viewer:[]};
const isoNow=()=>new Date().toISOString();
const can=(a,c)=>CAP[a?.role]?.includes(c)===true;
function actor(a){ok(a&&typeof a.login==='string'&&/^WS-[a-f0-9-]{36}$/.test(a.tenant)&&Object.hasOwn(CAP,a.role),'Permission denied');return a;}
function need(a,c){actor(a);ok(can(a,c),'Permission denied');}
function financial(a){return ['owner','accountant','viewer'].includes(a.role);}
function stable(v){return Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;}
const canonical=v=>JSON.stringify(stable(v));
const QUOTE_FIELDS=['date','request_json','party_json','company_json','lines_json','calculation_json'];
const LEGACY_PROGRESS_LIMIT_DDL="CREATE TRIGGER IF NOT EXISTS w_service_progress_limit BEFORE INSERT ON w_service_progress WHEN EXISTS(SELECT 1 FROM json_each(NEW.result,'$.lines') line JOIN w_trade t ON t.tenant=NEW.tenant AND t.id=NEW.order_id WHERE json_type(line.value,'$.lineIndex') IS NOT 'integer' OR json_type(line.value,'$.netMinor') IS NOT 'integer' OR json_extract(line.value,'$.lineIndex')<0 OR json_extract(line.value,'$.netMinor')<=0 OR NOT EXISTS(SELECT 1 FROM w_item i WHERE i.tenant=t.tenant AND i.stock=0 AND i.code=json_extract(t.request_json,'$.lines['||json_extract(line.value,'$.lineIndex')||'].item')) OR json_type(t.calculation_json,'$.lines['||json_extract(line.value,'$.lineIndex')||'].netMinor') IS NOT 'integer' OR json_extract(line.value,'$.netMinor')+COALESCE((SELECT SUM(json_extract(oldline.value,'$.netMinor')) FROM w_service_progress prior,json_each(prior.result,'$.lines') oldline WHERE prior.tenant=NEW.tenant AND prior.order_id=NEW.order_id AND json_extract(oldline.value,'$.lineIndex')=json_extract(line.value,'$.lineIndex')),0)>json_extract(t.calculation_json,'$.lines['||json_extract(line.value,'$.lineIndex')||'].netMinor')) OR (SELECT COUNT(DISTINCT json_extract(l.value,'$.lineIndex')) FROM json_each(NEW.result,'$.lines') l) IS NOT json_array_length(NEW.result,'$.lines') BEGIN SELECT RAISE(ABORT,'Invalid service progress line limit'); END";
const QUOTE_UPDATE_DDL="CREATE TRIGGER IF NOT EXISTS w_trade_update BEFORE UPDATE ON w_trade WHEN OLD.kind<>'Quotation' OR NEW.tenant IS NOT OLD.tenant OR NEW.id IS NOT OLD.id OR NEW.kind IS NOT OLD.kind OR NEW.request_id IS NOT OLD.request_id OR NEW.original IS NOT OLD.original OR NEW.actor IS NOT OLD.actor OR NEW.created IS NOT OLD.created OR EXISTS(SELECT 1 FROM w_trade q WHERE q.tenant=OLD.tenant AND q.original=OLD.id) OR NOT EXISTS(SELECT 1 FROM w_quote_revision r WHERE r.tenant=OLD.tenant AND r.id=OLD.id AND r.version=(SELECT MAX(version) FROM w_quote_revision WHERE tenant=OLD.tenant AND id=OLD.id) AND "+QUOTE_FIELDS.map(k=>"OLD."+k+" IS json_extract(r.before_json,'$."+k+"') AND NEW."+k+" IS json_extract(r.after_json,'$."+k+"')").join(' AND ')+") BEGIN SELECT RAISE(ABORT,'Immutable workspace record'); END";
const s=[
 'CREATE TABLE IF NOT EXISTS w_company(tenant TEXT PRIMARY KEY,name TEXT NOT NULL,legal_name TEXT NOT NULL,vat TEXT NOT NULL,city TEXT NOT NULL,currency TEXT NOT NULL,open_from TEXT NOT NULL,open_to TEXT NOT NULL,tax_bps INTEGER NOT NULL CHECK(tax_bps IN(0,1500))) STRICT',
 'CREATE TABLE IF NOT EXISTS w_warehouse(tenant TEXT NOT NULL,code TEXT NOT NULL,name TEXT NOT NULL,PRIMARY KEY(tenant,code)) STRICT',
 'CREATE TABLE IF NOT EXISTS w_party(tenant TEXT NOT NULL,code TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN(\'Customer\',\'Supplier\')),name TEXT NOT NULL,vat TEXT NOT NULL,city TEXT NOT NULL,PRIMARY KEY(tenant,code,kind)) STRICT',
 'CREATE TABLE IF NOT EXISTS w_item(tenant TEXT NOT NULL,code TEXT NOT NULL,name TEXT NOT NULL,stock INTEGER NOT NULL CHECK(stock IN(0,1)),whole INTEGER NOT NULL CHECK(whole IN(0,1)),warehouse TEXT NOT NULL,PRIMARY KEY(tenant,code)) STRICT',
 'CREATE TABLE IF NOT EXISTS w_seq(tenant TEXT NOT NULL,series TEXT NOT NULL,n INTEGER NOT NULL CHECK(n>0),PRIMARY KEY(tenant,series)) STRICT',
 'CREATE TABLE IF NOT EXISTS w_request(tenant TEXT NOT NULL,request TEXT NOT NULL,doc TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(tenant,request),FOREIGN KEY(tenant,doc) REFERENCES p_doc(tenant,id)) STRICT',
 'CREATE INDEX IF NOT EXISTS next_workspace_request_doc ON w_request(tenant,doc)',
 'CREATE TABLE IF NOT EXISTS w_meta(tenant TEXT NOT NULL,id TEXT NOT NULL,party_code TEXT NOT NULL,party_kind TEXT NOT NULL,party_json TEXT NOT NULL,company_json TEXT NOT NULL,lines_json TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),FOREIGN KEY(tenant,id) REFERENCES p_doc(tenant,id)) STRICT',
 'CREATE TABLE IF NOT EXISTS w_audit(tenant TEXT NOT NULL,seq INTEGER NOT NULL,actor TEXT NOT NULL,action TEXT NOT NULL,entity TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,seq)) STRICT',
 'CREATE INDEX IF NOT EXISTS next_contact_meta_party ON w_meta(tenant,party_kind,party_code,id)',
 'CREATE INDEX IF NOT EXISTS next_audit_time ON w_audit(tenant,created,seq)',
 'CREATE INDEX IF NOT EXISTS next_audit_entity ON w_audit(tenant,entity,seq)',
 'CREATE TABLE IF NOT EXISTS w_trade(tenant TEXT NOT NULL,id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN(\'Quotation\',\'Sales Order\',\'Purchase Order\')),date TEXT NOT NULL,request_id TEXT NOT NULL,request_json TEXT NOT NULL,party_json TEXT NOT NULL,company_json TEXT NOT NULL,lines_json TEXT NOT NULL,calculation_json TEXT NOT NULL,original TEXT,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request_id),UNIQUE(tenant,original),FOREIGN KEY(tenant,original) REFERENCES w_trade(tenant,id)) STRICT',
 'CREATE TABLE IF NOT EXISTS w_service_progress(tenant TEXT NOT NULL,invoice TEXT NOT NULL,order_id TEXT NOT NULL,date TEXT NOT NULL,request TEXT NOT NULL,reference TEXT NOT NULL,result TEXT NOT NULL,PRIMARY KEY(tenant,invoice),UNIQUE(tenant,request),FOREIGN KEY(tenant,invoice) REFERENCES p_doc(tenant,id),FOREIGN KEY(tenant,order_id) REFERENCES w_trade(tenant,id)) STRICT',
 'CREATE INDEX IF NOT EXISTS w_service_progress_order ON w_service_progress(tenant,order_id)',
 "CREATE TRIGGER IF NOT EXISTS w_service_progress_update BEFORE UPDATE ON w_service_progress BEGIN SELECT RAISE(ABORT,'Immutable service progress'); END",
 "CREATE TRIGGER IF NOT EXISTS w_service_progress_delete BEFORE DELETE ON w_service_progress BEGIN SELECT RAISE(ABORT,'Immutable service progress'); END",
 "CREATE TRIGGER IF NOT EXISTS w_service_progress_insert BEFORE INSERT ON w_service_progress WHEN NOT EXISTS(SELECT 1 FROM p_doc d JOIN w_trade t ON t.tenant=d.tenant AND t.id=NEW.order_id WHERE d.tenant=NEW.tenant AND d.id=NEW.invoice AND d.sealed=1 AND ((d.kind='Sales Invoice' AND t.kind='Sales Order') OR (d.kind='Purchase Invoice' AND t.kind='Purchase Order')) AND d.date=NEW.date AND t.date<=NEW.date AND json_extract(d.result,'$.calculation.netMinor')=json_extract(NEW.result,'$.netMinor')) OR EXISTS(SELECT 1 FROM w_trade_link WHERE tenant=NEW.tenant AND order_id=NEW.order_id) OR COALESCE(json_array_length(NEW.result,'$.lines'),0) NOT BETWEEN 1 AND 100 OR ((SELECT COALESCE(SUM(json_extract(l.value,'$.netMinor')),0) FROM json_each(NEW.result,'$.lines') l)+(SELECT COALESCE(SUM(json_extract(ch.value,'$.netMinor')),0) FROM json_each(NEW.result,'$.charges') ch)) IS NOT json_extract(NEW.result,'$.netMinor') OR COALESCE(json_array_length(NEW.result,'$.lines'),0)+COALESCE(json_array_length(NEW.result,'$.charges'),0)>100 BEGIN SELECT RAISE(ABORT,'Invalid service progress source'); END",
 "CREATE TRIGGER IF NOT EXISTS w_service_progress_limit BEFORE INSERT ON w_service_progress WHEN EXISTS(SELECT 1 FROM json_each(NEW.result,'$.lines') line JOIN w_trade t ON t.tenant=NEW.tenant AND t.id=NEW.order_id WHERE json_type(line.value,'$.lineIndex') IS NOT 'integer' OR json_type(line.value,'$.netMinor') IS NOT 'integer' OR json_extract(line.value,'$.lineIndex')<0 OR json_extract(line.value,'$.netMinor')<=0 OR NOT EXISTS(SELECT 1 FROM w_item i WHERE i.tenant=t.tenant AND i.stock=0 AND i.code=json_extract(t.request_json,'$.lines['||json_extract(line.value,'$.lineIndex')||'].item')) OR json_type(t.calculation_json,'$.lines['||json_extract(line.value,'$.lineIndex')||'].netMinor') IS NOT 'integer' OR ((NOT (t.kind='Sales Order' AND COALESCE(json_extract(t.request_json,'$.lines['||json_extract(line.value,'$.lineIndex')||'].billingUnit'),'') IN('monthly-hours','actual-hours'))) AND (json_extract(line.value,'$.netMinor')+COALESCE((SELECT SUM(json_extract(oldline.value,'$.netMinor')) FROM w_service_progress prior,json_each(prior.result,'$.lines') oldline WHERE prior.tenant=NEW.tenant AND prior.order_id=NEW.order_id AND json_extract(oldline.value,'$.lineIndex')=json_extract(line.value,'$.lineIndex')),0)>json_extract(t.calculation_json,'$.lines['||json_extract(line.value,'$.lineIndex')||'].netMinor') OR json_type(line.value,'$.measurement') IS NOT NULL)) OR ((t.kind='Sales Order' AND COALESCE(json_extract(t.request_json,'$.lines['||json_extract(line.value,'$.lineIndex')||'].billingUnit'),'') IN('monthly-hours','actual-hours')) AND (json_type(line.value,'$.measurement') IS NOT 'object' OR json_type(line.value,'$.measurement.evidenceId') IS NOT 'text' OR json_type(line.value,'$.measurement.hours') IS NOT 'text' OR json_type(line.value,'$.measurement.from') IS NOT 'text' OR json_type(line.value,'$.measurement.to') IS NOT 'text' OR json_extract(line.value,'$.measurement.from')>json_extract(line.value,'$.measurement.to') OR json_extract(line.value,'$.measurement.to')>NEW.date OR EXISTS(SELECT 1 FROM w_service_progress prior,json_each(prior.result,'$.lines') oldline WHERE prior.tenant=NEW.tenant AND prior.order_id=NEW.order_id AND json_extract(oldline.value,'$.lineIndex')=json_extract(line.value,'$.lineIndex') AND (json_extract(oldline.value,'$.measurement.from')<=json_extract(line.value,'$.measurement.to') AND json_extract(oldline.value,'$.measurement.to')>=json_extract(line.value,'$.measurement.from') OR json_extract(oldline.value,'$.measurement.evidenceId')=json_extract(line.value,'$.measurement.evidenceId')))))) OR (SELECT COUNT(DISTINCT json_extract(l.value,'$.lineIndex')) FROM json_each(NEW.result,'$.lines') l) IS NOT json_array_length(NEW.result,'$.lines') BEGIN SELECT RAISE(ABORT,'Invalid service progress line limit'); END",
 "CREATE TRIGGER IF NOT EXISTS w_service_progress_charge_guard BEFORE INSERT ON w_service_progress WHEN json_type(NEW.result,'$.charges') IS NOT NULL AND (json_type(NEW.result,'$.charges')<>'array' OR NOT EXISTS(SELECT 1 FROM w_trade t,json_each(NEW.result,'$.lines') l WHERE t.tenant=NEW.tenant AND t.id=NEW.order_id AND t.kind='Sales Order' AND json_type(l.value,'$.measurement')='object') OR EXISTS(SELECT 1 FROM json_each(NEW.result,'$.charges') ch WHERE json_type(ch.value,'$.netMinor')<>'integer' OR json_extract(ch.value,'$.netMinor')<=0 OR NOT EXISTS(SELECT 1 FROM w_item i WHERE i.tenant=NEW.tenant AND i.stock=0 AND i.code=json_extract(ch.value,'$.item')) OR EXISTS(SELECT 1 FROM w_trade t,json_each(t.request_json,'$.lines') li WHERE t.tenant=NEW.tenant AND t.id=NEW.order_id AND json_extract(li.value,'$.item')=json_extract(ch.value,'$.item')) OR EXISTS(SELECT 1 FROM w_service_progress p,json_each(p.result,'$.charges') old WHERE p.tenant=NEW.tenant AND p.order_id=NEW.order_id AND json_extract(old.value,'$.referenceKey')=json_extract(ch.value,'$.referenceKey'))) OR (SELECT COUNT(*) FROM json_each(NEW.result,'$.charges'))<>(SELECT COUNT(DISTINCT json_extract(ch.value,'$.referenceKey')) FROM json_each(NEW.result,'$.charges') ch)) BEGIN SELECT RAISE(ABORT,'Invalid or duplicate measured service charge'); END",
 "CREATE TRIGGER IF NOT EXISTS w_service_progress_service_only BEFORE INSERT ON w_service_progress WHEN EXISTS(SELECT 1 FROM json_each(NEW.result,'$.lines') line JOIN w_trade t ON t.tenant=NEW.tenant AND t.id=NEW.order_id WHERE NOT EXISTS(SELECT 1 FROM w_item i WHERE i.tenant=t.tenant AND i.stock=0 AND i.code=json_extract(t.request_json,'$.lines['||json_extract(line.value,'$.lineIndex')||'].item'))) BEGIN SELECT RAISE(ABORT,'Milestone line is not a service'); END",
 'CREATE TABLE IF NOT EXISTS w_trade_seq(tenant TEXT NOT NULL,series TEXT NOT NULL,n INTEGER NOT NULL CHECK(n>0),PRIMARY KEY(tenant,series)) STRICT',
 'CREATE TABLE IF NOT EXISTS w_trade_link(tenant TEXT NOT NULL,order_id TEXT NOT NULL,invoice_id TEXT NOT NULL,request_id TEXT NOT NULL,PRIMARY KEY(tenant,order_id),UNIQUE(tenant,invoice_id),FOREIGN KEY(tenant,order_id) REFERENCES w_trade(tenant,id),FOREIGN KEY(tenant,invoice_id) REFERENCES p_doc(tenant,id)) STRICT',
 "CREATE TRIGGER IF NOT EXISTS w_trade_after_progress BEFORE INSERT ON w_trade_link WHEN EXISTS(SELECT 1 FROM w_service_progress WHERE tenant=NEW.tenant AND order_id=NEW.order_id) BEGIN SELECT RAISE(ABORT,'Order already has service progress'); END",
 'CREATE TABLE IF NOT EXISTS w_count(tenant TEXT NOT NULL,id TEXT NOT NULL,request_id TEXT NOT NULL,date TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,receipt_doc TEXT,issue_doc TEXT,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request_id),UNIQUE(tenant,receipt_doc),UNIQUE(tenant,issue_doc),FOREIGN KEY(tenant,receipt_doc) REFERENCES p_doc(tenant,id),FOREIGN KEY(tenant,issue_doc) REFERENCES p_doc(tenant,id)) STRICT',
 'CREATE TABLE IF NOT EXISTS w_reservation(tenant TEXT NOT NULL,id TEXT NOT NULL,request_id TEXT NOT NULL,order_id TEXT NOT NULL,date TEXT NOT NULL,event TEXT NOT NULL CHECK(event IN(\'Reserve\',\'Release\',\'Consume\')),input TEXT NOT NULL,result TEXT NOT NULL,invoice_doc TEXT,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request_id),UNIQUE(tenant,invoice_doc),FOREIGN KEY(tenant,order_id) REFERENCES w_trade(tenant,id),FOREIGN KEY(tenant,invoice_doc) REFERENCES p_doc(tenant,id)) STRICT',
 'CREATE TABLE IF NOT EXISTS w_fulfillment(tenant TEXT NOT NULL,doc TEXT NOT NULL,order_id TEXT NOT NULL,date TEXT NOT NULL,event TEXT NOT NULL CHECK(event IN(\'Deliver\',\'Receive\',\'Bill\')),result TEXT NOT NULL,PRIMARY KEY(tenant,doc),FOREIGN KEY(tenant,doc) REFERENCES p_doc(tenant,id),FOREIGN KEY(tenant,order_id) REFERENCES w_trade(tenant,id)) STRICT',
 "CREATE TRIGGER IF NOT EXISTS w_allocated_fulfillment_guard BEFORE INSERT ON w_fulfillment WHEN (json_type(NEW.result,'$.priceAllocation') IS NOT NULL OR EXISTS(SELECT 1 FROM p_doc d WHERE d.tenant=NEW.tenant AND d.id=NEW.doc AND json_extract(d.result,'$.allocatedConsideration')=1)) AND (json_type(NEW.result,'$.priceAllocation') IS NOT 'array' OR NEW.event<>'Bill' OR NOT EXISTS(SELECT 1 FROM p_doc d JOIN w_trade t ON t.tenant=d.tenant AND t.id=NEW.order_id WHERE d.tenant=NEW.tenant AND d.id=NEW.doc AND d.sealed=1 AND d.kind='Sales Invoice' AND t.kind='Sales Order' AND json_extract(d.result,'$.allocatedConsideration')=1 AND json_array_length(d.payload,'$.command.priceAllocation')=json_array_length(NEW.result,'$.priceAllocation')) OR EXISTS(SELECT 1 FROM json_each(NEW.result,'$.priceAllocation') p JOIN w_trade t ON t.tenant=NEW.tenant AND t.id=NEW.order_id JOIN p_doc current ON current.tenant=NEW.tenant AND current.id=NEW.doc WHERE json_extract(p.value,'$.ordered') IS NOT CAST(json_extract(t.request_json,'$.lines['||json_extract(NEW.result,'$.lines['||p.key||'].lineIndex')||'].quantity') AS INTEGER) OR json_extract(p.value,'$.originalNetMinor') IS NOT json_extract(t.calculation_json,'$.lines['||json_extract(NEW.result,'$.lines['||p.key||'].lineIndex')||'].netMinor') OR json_extract(p.value,'$.quantity') IS NOT json_extract(NEW.result,'$.lines['||p.key||'].quantity') OR json_extract(p.value,'$.netMinor') IS NOT json_extract(current.result,'$.calculation.lines['||p.key||'].netMinor') OR json_extract(p.value,'$.billedNetMinor') IS NOT json_extract(current.payload,'$.command.priceAllocation['||p.key||'].billedNetMinor') OR json_extract(p.value,'$.billedNetMinor') IS NOT (COALESCE((SELECT SUM(json_extract(d.result,'$.calculation.lines['||l.key||'].netMinor')) FROM w_fulfillment f JOIN p_doc d ON d.tenant=f.tenant AND d.id=f.doc,json_each(f.result,'$.lines') l WHERE f.tenant=NEW.tenant AND f.order_id=NEW.order_id AND f.event='Bill' AND d.sealed=1 AND json_extract(l.value,'$.lineIndex')=json_extract(NEW.result,'$.lines['||p.key||'].lineIndex')),0)+COALESCE((SELECT SUM(json_extract(d.result,'$.calculation.lines['||l.key||'].netMinor')) FROM w_fulfillment_credit f JOIN p_doc d ON d.tenant=f.tenant AND d.id=f.doc,json_each(f.result,'$.allocations') l WHERE f.tenant=NEW.tenant AND f.order_id=NEW.order_id AND d.sealed=1 AND json_extract(l.value,'$.orderLineIndex')=json_extract(NEW.result,'$.lines['||p.key||'].lineIndex')),0)))) BEGIN SELECT RAISE(ABORT,'Invalid allocated order consideration witness'); END",
 'CREATE INDEX IF NOT EXISTS w_fulfillment_order ON w_fulfillment(tenant,order_id)',
 'CREATE TABLE IF NOT EXISTS w_fulfillment_credit(tenant TEXT NOT NULL,doc TEXT NOT NULL,original TEXT NOT NULL,order_id TEXT NOT NULL,date TEXT NOT NULL,result TEXT NOT NULL,PRIMARY KEY(tenant,doc),FOREIGN KEY(tenant,doc) REFERENCES p_doc(tenant,id),FOREIGN KEY(tenant,original) REFERENCES w_fulfillment(tenant,doc),FOREIGN KEY(tenant,order_id) REFERENCES w_trade(tenant,id)) STRICT',
 'CREATE INDEX IF NOT EXISTS w_fulfillment_credit_order ON w_fulfillment_credit(tenant,order_id)',
 'CREATE TABLE IF NOT EXISTS w_fulfillment_return(tenant TEXT NOT NULL,doc TEXT NOT NULL,original TEXT NOT NULL,order_id TEXT NOT NULL,date TEXT NOT NULL,result TEXT NOT NULL,PRIMARY KEY(tenant,doc),FOREIGN KEY(tenant,doc) REFERENCES p_doc(tenant,id),FOREIGN KEY(tenant,original) REFERENCES w_fulfillment(tenant,doc),FOREIGN KEY(tenant,order_id) REFERENCES w_trade(tenant,id)) STRICT',
 'CREATE INDEX IF NOT EXISTS w_fulfillment_return_order ON w_fulfillment_return(tenant,order_id)',
 "CREATE TRIGGER IF NOT EXISTS w_fulfillment_return_insert BEFORE INSERT ON w_fulfillment_return WHEN NOT EXISTS(SELECT 1 FROM p_doc d JOIN w_fulfillment f ON f.tenant=d.tenant AND f.doc=NEW.original WHERE d.tenant=NEW.tenant AND d.id=NEW.doc AND d.sealed=1 AND d.date=NEW.date AND f.order_id=NEW.order_id AND ((f.event='Deliver' AND d.kind='Delivery Return') OR (f.event='Receive' AND d.kind='Purchase Receipt Return')) AND json_extract(d.payload,'$.command.returnAgainst')=NEW.original AND json_extract(d.payload,'$.command.order')=NEW.order_id) OR NOT json_valid(NEW.result) OR COALESCE(json_array_length(NEW.result,'$.lines'),0)<1 BEGIN SELECT RAISE(ABORT,'Invalid physical return link'); END",

 "CREATE TRIGGER IF NOT EXISTS w_fulfillment_credit_insert BEFORE INSERT ON w_fulfillment_credit WHEN NOT EXISTS(SELECT 1 FROM p_doc d JOIN w_fulfillment f ON f.tenant=d.tenant AND f.doc=NEW.original WHERE d.tenant=NEW.tenant AND d.id=NEW.doc AND d.sealed=1 AND d.date=NEW.date AND f.order_id=NEW.order_id AND f.event='Bill' AND d.kind IN('Sales Return','Purchase Return') AND json_extract(d.payload,'$.creditMode')='financial-cancel' AND json_extract(d.payload,'$.original')=NEW.original AND json_extract(d.payload,'$.creditOrder')=NEW.order_id) OR NOT json_valid(NEW.result) OR COALESCE(json_array_length(NEW.result,'$.allocations'),0)<1 BEGIN SELECT RAISE(ABORT,'Invalid fulfillment credit link'); END",

 "CREATE TRIGGER IF NOT EXISTS w_fulfillment_insert BEFORE INSERT ON w_fulfillment WHEN NOT EXISTS(SELECT 1 FROM p_doc d JOIN w_trade t ON t.tenant=d.tenant AND t.id=NEW.order_id WHERE d.tenant=NEW.tenant AND d.id=NEW.doc AND d.sealed=1 AND d.date=NEW.date AND ((NEW.event='Deliver' AND t.kind='Sales Order' AND d.kind='Delivery Note' AND json_extract(d.payload,'$.command.order')=t.id) OR (NEW.event='Receive' AND t.kind='Purchase Order' AND d.kind='Purchase Receipt' AND json_extract(d.payload,'$.command.order')=t.id) OR (NEW.event='Bill' AND json_extract(d.payload,'$.command.billingOrder')=t.id AND ((t.kind='Sales Order' AND d.kind='Sales Invoice') OR (t.kind='Purchase Order' AND d.kind='Purchase Invoice'))))) OR NOT json_valid(NEW.result) OR COALESCE(json_array_length(NEW.result,'$.lines'),0)<1 BEGIN SELECT RAISE(ABORT,'Invalid fulfillment link'); END",

 'CREATE TABLE IF NOT EXISTS w_quote_revision(tenant TEXT NOT NULL,id TEXT NOT NULL,version INTEGER NOT NULL CHECK(version>0),request TEXT NOT NULL,input TEXT NOT NULL,revision_no TEXT NOT NULL,before_json TEXT NOT NULL,after_json TEXT NOT NULL,audit_seq INTEGER NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id,version),UNIQUE(tenant,request),UNIQUE(tenant,audit_seq),FOREIGN KEY(tenant,id) REFERENCES w_trade(tenant,id)) STRICT',
 "CREATE TRIGGER IF NOT EXISTS w_quote_revision_guard BEFORE INSERT ON w_quote_revision WHEN NOT EXISTS(SELECT 1 FROM w_trade t WHERE t.tenant=NEW.tenant AND t.id=NEW.id AND t.kind='Quotation' AND NOT EXISTS(SELECT 1 FROM w_trade q WHERE q.tenant=t.tenant AND q.original=t.id) AND "+QUOTE_FIELDS.map(k=>"t."+k+" IS json_extract(NEW.before_json,'$."+k+"')").join(' AND ')+") OR NEW.version<>(SELECT COALESCE(MAX(version),0)+1 FROM w_quote_revision WHERE tenant=NEW.tenant AND id=NEW.id) BEGIN SELECT RAISE(ABORT,'Invalid quotation revision'); END",
 QUOTE_UPDATE_DDL,
 "CREATE TRIGGER IF NOT EXISTS w_trade_delete BEFORE DELETE ON w_trade BEGIN SELECT RAISE(ABORT,'Immutable workspace record'); END",
 ...['w_request','w_meta','w_audit','w_quote_revision','w_trade_link','w_count','w_reservation','w_fulfillment','w_fulfillment_credit','w_fulfillment_return'].flatMap(t=>[
  "CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable workspace record'); END",
  "CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable workspace record'); END"])
];
// Posting a document looks up its earlier bills, credits, returns, reversals and
// reservations. Without these keys every posting reads all documents.
function initializePostingLookups(db){
 for(const [name,column,path] of [['next_doc_billing_order','payload','$.command.billingOrder'],['next_doc_credit_order','payload','$.creditOrder'],['next_doc_return_against','payload','$.command.returnAgainst'],['next_doc_original','result','$.original']]){const key=`json_extract(${column},'${path}')`;db.run(`CREATE INDEX IF NOT EXISTS ${name} ON p_doc(tenant,${key}) WHERE ${key} IS NOT NULL`);}
 db.run('CREATE INDEX IF NOT EXISTS next_reservation_order ON w_reservation(tenant,order_id,date)');
 db.run('CREATE INDEX IF NOT EXISTS next_reservation_year ON w_reservation(tenant,substr(date,1,4))');
}
export function initializeWorkspace(db,archiveBudgetBytes){
 initializePosting(db);initializeAccounting(db);initializeAccountTree(db);initializeReportingPolicy(db);initializeBank(db);initializeBankBalances(db);initializeExpenses(db);initializeHR(db);initializeAttendance(db);initializePayroll(db);initializePayrollView(db);initializeClaims(db);initializeAssets(db);initializeAssetProfiles(db);initializeAccountingView(db);initializePaymentView(db);initializeProjects(db);initializeOrderCosts(db);initializeProjectTime(db);initializeRentals(db);initializeEquipmentIdentity(db);initializeManufacturing(db);initializePOS(db);initializePOSCarts(db);initializeSettings(db);initializeNotifications(db);initializeAlerts(db);initializeCollaboration(db);
 db.transaction(()=>{
  // Upgrade only the known original immutable progress-source trigger.
  const progressDDL=s.find(q=>q.startsWith('CREATE TRIGGER IF NOT EXISTS w_service_progress_insert'));
  const installedProgress=db.rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='w_service_progress_insert'")[0]?.sql;
  const currentProgress=progressDDL.replace('CREATE TRIGGER IF NOT EXISTS','CREATE TRIGGER');
  const previousProgress=currentProgress.replace("((SELECT COALESCE(SUM(json_extract(l.value,'$.netMinor')),0) FROM json_each(NEW.result,'$.lines') l)+(SELECT COALESCE(SUM(json_extract(ch.value,'$.netMinor')),0) FROM json_each(NEW.result,'$.charges') ch)) IS NOT json_extract(NEW.result,'$.netMinor') OR COALESCE(json_array_length(NEW.result,'$.lines'),0)+COALESCE(json_array_length(NEW.result,'$.charges'),0)>100","(SELECT COALESCE(SUM(json_extract(l.value,'$.netMinor')),0) FROM json_each(NEW.result,'$.lines') l) IS NOT json_extract(NEW.result,'$.netMinor')");
  const oldProgress=previousProgress.replace("((d.kind='Sales Invoice' AND t.kind='Sales Order') OR (d.kind='Purchase Invoice' AND t.kind='Purchase Order')) AND d.date=NEW.date AND t.date<=NEW.date","d.kind='Sales Invoice' AND d.date=NEW.date AND t.kind='Sales Order' AND t.date<=NEW.date");
  if(installedProgress===oldProgress||installedProgress===previousProgress&&previousProgress!==currentProgress)db.run('DROP TRIGGER w_service_progress_insert');
  else ok(!installedProgress||installedProgress===currentProgress,'Unknown service progress trigger');
  const quoteGuard=db.rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='w_trade_update'")[0]?.sql;
  const originalGuard="CREATE TRIGGER w_trade_update BEFORE UPDATE ON w_trade BEGIN SELECT RAISE(ABORT,'Immutable workspace record'); END";
  const newGuard=QUOTE_UPDATE_DDL.replace('CREATE TRIGGER IF NOT EXISTS','CREATE TRIGGER');
  if(quoteGuard===originalGuard)db.run('DROP TRIGGER w_trade_update');else ok(!quoteGuard||quoteGuard===newGuard,'Unknown commercial document trigger');
  const limitDDL=s.find(q=>q.startsWith('CREATE TRIGGER IF NOT EXISTS w_service_progress_limit')).replace('CREATE TRIGGER IF NOT EXISTS','CREATE TRIGGER'),installedLimit=db.rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='w_service_progress_limit'")[0]?.sql;
  if(installedLimit===LEGACY_PROGRESS_LIMIT_DDL.replace('CREATE TRIGGER IF NOT EXISTS','CREATE TRIGGER'))db.run('DROP TRIGGER w_service_progress_limit');else ok(!installedLimit||installedLimit===limitDDL,'Unknown service progress limit trigger');
  for(const q of s)db.run(q);initializeQuotationLifecycle(db);initializeServiceOrderLifecycle(db);
  // Add chart only for previously configured workspaces on migration.
  // The static source-document account labels/rows remain unmodified.
  for(const row of db.rows('SELECT tenant FROM w_company c WHERE NOT EXISTS(SELECT 1 FROM g_account g WHERE g.tenant=c.tenant)'))seedAccountingChart(nested(db),{tenant:row.tenant,login:'system-migration',capabilities:['chart:admin']});
 });initializeBranches(db);initializeServiceBranches(db);initializeFiscalPeriods(db);initializeContactProfiles(db);initializeConfirmations(db);initializeExpenseAttachments(db);initializeExpenseTypes(db);initializeCommercialEvidence(db);initializeCustomerPO(db);initializeInvoiceDrafts(db);initializeHRRecords(db);initializeLeave(db);initializeLeavePolicy(db);initializePOSCatalog(db);initializeFinancialBudgets(db);initializePaymentTerms(db);initializeHROrganization(db);initializeClaimBatches(db);initializeCommercialReadIndex(db);initializeContactReadIndex(db);initializeContactStatementIndex(db);initializeInventoryReadIndex(db);initializeActiveCartIndex(db);initializeActiveAlertIndex(db);initializePostingLookups(db);initializeArchiveCapacity(db,RESTORE_TABLES,archiveBudgetBytes);
}
function audit(db,a,action,entity){const seq=(db.rows('SELECT MAX(seq) n FROM w_audit WHERE tenant=?',a.tenant)[0]?.n??0)+1;db.run('INSERT INTO w_audit VALUES(?,?,?,?,?,?)',a.tenant,seq,a.login,action,entity,isoNow());}
function company(db,a,required=true){const c=db.rows('SELECT * FROM w_company WHERE tenant=?',a.tenant)[0];if(required)ok(c,'Complete company setup first');return c??null;}
const companyFields=['name','legalName','vat','city','openFrom','openTo','taxRateBps'];
const companySnapshot=c=>c?{name:c.name,legalName:c.legal_name,vat:c.vat,city:c.city,openFrom:c.open_from,openTo:c.open_to,taxRateBps:c.tax_bps}:null;
function companyPolicyLocked(db,a){return !!(db.rows('SELECT COUNT(*) n FROM p_doc WHERE tenant=?',a.tenant)[0].n+db.rows('SELECT COUNT(*) n FROM g_journal WHERE tenant=?',a.tenant)[0].n+db.rows('SELECT COUNT(*) n FROM w_count WHERE tenant=?',a.tenant)[0].n+db.rows('SELECT COUNT(*) n FROM w_reservation WHERE tenant=?',a.tenant)[0].n+db.rows('SELECT COUNT(*) n FROM ps_cart WHERE tenant=?',a.tenant)[0].n||db.rows('SELECT 1 FROM w_fiscal_period WHERE tenant=? LIMIT 1',a.tenant).length);}
export function saveCompany(db,a,v){
 need(a,'profile');ok(exact(v,companyFields)||exact(v,[...companyFields,'expected'])&&(v.expected===null||exact(v.expected,companyFields)),'Invalid company input');
 const name=text(v.name),legal=text(v.legalName),vat=taxId(v.vat),city=optional(v.city),from=iso(v.openFrom),to=iso(v.openTo);
 ok(from<=to&&[0,1500].includes(v.taxRateBps),'Invalid accounting policy');
 return db.transaction(()=>{
  const prior=company(db,a,false);
  if(Object.hasOwn(v,'expected')){const current=companySnapshot(prior),target={name,legalName:legal,vat,city,openFrom:from,openTo:to,taxRateBps:v.taxRateBps};if(current&&companyFields.every(k=>current[k]===target[k]))return prior;ok(current===null?v.expected===null:!!v.expected&&companyFields.every(k=>current[k]===v.expected[k]),'Company profile changed; reload before editing');}
  if(companyPolicyLocked(db,a))ok(prior&&prior.open_from===from&&prior.open_to===to&&prior.tax_bps===v.taxRateBps,'Posting period and tax policy are locked after documents');
  db.run('INSERT INTO w_company VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(tenant) DO UPDATE SET name=excluded.name,legal_name=excluded.legal_name,vat=excluded.vat,city=excluded.city,open_from=excluded.open_from,open_to=excluded.open_to,tax_bps=excluded.tax_bps',a.tenant,name,legal,vat,city,'SAR',from,to,v.taxRateBps);
  db.run("INSERT OR IGNORE INTO w_warehouse VALUES(?,'MAIN','المستودع الرئيسي')",a.tenant);seedAccountingChart(nested(db),{tenant:a.tenant,login:a.login,capabilities:['chart:admin']});audit(db,a,prior?'company.update':'company.create',name);
  return company(db,a);
 });
}
export function readWorkspaceFiscalPeriods(db,a){need(a,'profile');return fiscalState(db,a);}
export function activateWorkspaceFiscalPeriod(db,a,v){need(a,'profile');return activateFiscalPeriod(db,a,v,id=>audit(db,a,'fiscal.period',id));}
export function previewWorkspaceFiscalClose(db,a,v){need(a,'profile');return previewFiscalClose(db,a,v);}
export function readWorkspaceFiscalBalance(db,a,v){need(a,'profile');return fiscalOpeningBalances(db,a,v);}
export function closeWorkspaceFiscalPeriod(db,a,v){need(a,'profile');return closeFiscalPeriod(db,a,v,(command,p)=>{const c=company(db,a),auth=accountingAuthority(a,{...c,open_from:p.open_from,open_to:p.open_to});const j=postGeneralJournal(nested(db),{...auth,capabilities:[...auth.capabilities,'fiscal:close']},command);if(!j.replayed)audit(db,a,'journal.post',j.id);return j;},id=>audit(db,a,'fiscal.period',id));}
export function saveWarehouse(db,a,v){
 need(a,'master');company(db,a);ok(exact(v,['code','name','expected']),'Invalid warehouse input');const id=code(v.code),name=text(v.name);
 return db.transaction(()=>{const prior=db.rows('SELECT name FROM w_warehouse WHERE tenant=? AND code=?',a.tenant,id)[0];if(prior){if(v.expected===null)ok(!db.rows('SELECT 1 FROM w_branch_warehouse WHERE tenant=? AND warehouse=?',a.tenant,id).length,'Warehouse already belongs to another branch');if(prior.name===name)return {code:id,name};ok(typeof v.expected==='string'&&v.expected===prior.name,'Warehouse changed; reload before editing');}else ok(v.expected===undefined||v.expected===null,'Warehouse not found');db.run('INSERT INTO w_warehouse VALUES(?,?,?) ON CONFLICT(tenant,code) DO UPDATE SET name=excluded.name',a.tenant,id,name);audit(db,a,'warehouse.save',id);return {code:id,name};});
}
function branchAuthority(a,write=false){
 actor(a);if(write)need(a,'profile');else ok(a.role==='owner'||can(a,'accounting'),'Permission denied');
 return {...a,capabilities:['branch:read',...(write?['branch:manage']:[])],maxBranches:a.entitlement?.maxBranches??HARD_BRANCH_LIMIT};
}
export function createWorkspaceBranch(db,a,v){
 const auth=branchAuthority(a,true);company(db,a);
 return db.transaction(()=>{const r=registerBranch(nested(db),auth,v);if(!r.replayed)audit(db,a,'branch.create',r.code);return r;});
}
export function reviseWorkspaceBranch(db,a,v){
 const auth=branchAuthority(a,true);company(db,a);
 return db.transaction(()=>{const r=reviseBranch(nested(db),auth,v);if(!r.replayed)audit(db,a,'branch.revise',r.id);return r;});
}
export function createWorkspaceBranchWarehouse(db,a,v){
 const auth=branchAuthority(a,true);company(db,a);
 return db.transaction(()=>{const r=createBranchWarehouse(nested(db),auth,v,cmd=>saveWarehouse(nested(db),a,cmd));if(!r.replayed)audit(db,a,'branch.warehouse',r.id);return r;});
}
export function readWorkspaceBranches(db,a,v){
 ok(allKeys(v,[]),'Invalid branch query');const d=branchDirectory(db,branchAuthority(a));if(!scopedBranch(a))return d;const branches=d.branches.filter(b=>branchScopeAllows(a,[b.code]));return {...d,branches,activeCount:branches.filter(b=>b.active).length,warehouses:d.warehouses.filter(w=>branchScopeAllows(a,[w.branch]))};
}
export function reportWorkspaceBranchStock(db,a,v){
 ok(allKeys(v,[])&&hasModule(a,'inventory'),'Permission denied');const auth=branchAuthority(a),directory=readWorkspaceBranches(db,a,{}),costs=a.roleProfile?.costs!==false;
 const rows=db.rows("SELECT COALESCE(b.branch,'MAIN') branch,s.warehouse,s.item,s.balance_qty quantity,s.balance_value valueMinor,s.seq FROM p_stock s LEFT JOIN w_branch_warehouse b ON b.tenant=s.tenant AND b.warehouse=s.warehouse WHERE s.tenant=? AND s.seq=(SELECT MAX(x.seq) FROM p_stock x WHERE x.tenant=s.tenant AND x.item=s.item AND x.warehouse=s.warehouse) ORDER BY branch,s.warehouse,s.item",a.tenant).filter(r=>branchScopeAllows(a,[r.branch])).map(r=>({...r,valueMinor:costs?r.valueMinor:null}));
 return {rows,branches:directory.branches.map(b=>{const list=rows.filter(r=>r.branch===b.code);return {code:b.code,active:b.active,warehouseCount:directory.warehouses.filter(w=>w.branch===b.code).length,stockItemCount:new Set(list.filter(r=>r.quantity>0).map(r=>r.item)).size,valueMinor:costs?list.reduce((n,r)=>{const total=n+r.valueMinor;ok(Number.isSafeInteger(total),'Branch stock value exceeds supported range');return total;},0):null};})};
}
export function saveParty(db,a,v){
 need(a,'master');company(db,a);ok(exact(v,['code','kind','name','vat','city','expected','profile'])&&['Customer','Supplier'].includes(v.kind),'Invalid contact input');
 const id=code(v.code),name=text(v.name),vat=taxId(v.vat),city=optional(v.city),guarded=Object.hasOwn(v,'expected');
 if(guarded&&v.expected!==null)ok(exact(v.expected,['name','vat','city'])&&Object.keys(v.expected).length===3&&['name','vat','city'].every(k=>typeof v.expected[k]==='string'),'Invalid contact revision');
 return db.transaction(()=>{
  const prior=db.rows('SELECT name,vat,city FROM w_party WHERE tenant=? AND code=? AND kind=?',a.tenant,id,v.kind)[0];
  if(guarded&&v.expected!==null)ok(prior&&['name','vat','city'].every(k=>prior[k]===v.expected[k]),'Contact changed; reload before editing');else ok(!prior,'Contact code already exists');
  const existingProfile=contactProfile(db,a,id,v.kind);ok(!existingProfile||v.profile,'Contact profile revision required');
  const base={code:id,kind:v.kind,name,vat,city};db.run('INSERT INTO w_party VALUES(?,?,?,?,?,?) ON CONFLICT(tenant,code,kind) DO UPDATE SET name=excluded.name,vat=excluded.vat,city=excluded.city',a.tenant,id,v.kind,name,vat,city);audit(db,a,'party.save',v.kind+':'+id);
  if(v.profile){const r=reviseContactProfile(db,a,base,v.profile,isoNow());audit(db,a,'party.profile',v.kind+':'+id+':'+r.revision);}
  return base;
 });
}
export function saveItem(db,a,v){
 need(a,'master');company(db,a);ok(exact(v,['code','name','stock','wholeUnit','warehouse','expected'])&&typeof v.stock==='boolean'&&typeof v.wholeUnit==='boolean','Invalid item input');
 const id=code(v.code),name=text(v.name),stock=v.stock?1:0,whole=v.wholeUnit?1:0,warehouse=stock?code(v.warehouse):'';
 if(stock)ok(whole&&db.rows('SELECT 1 FROM w_warehouse WHERE tenant=? AND code=?',a.tenant,warehouse).length,'Stock item requires whole units and an authorized warehouse');
 return db.transaction(()=>{const prior=db.rows('SELECT name,stock,whole,warehouse FROM w_item WHERE tenant=? AND code=?',a.tenant,id)[0];if(prior){ok(prior.stock===stock&&prior.whole===whole&&prior.warehouse===warehouse,'Existing item stock policy is immutable');if(prior.name===name)return {code:id,name,stock:!!stock,wholeUnit:!!whole,warehouse};ok(typeof v.expected==='string'&&v.expected===prior.name,'Item changed; reload before editing');}else {ok(v.expected===undefined||v.expected===null,'Item not found');ok(!catalogBarcodeEverUsed(db,a.tenant,id),'Item code conflicts with POS barcode');}
  db.run('INSERT INTO w_item VALUES(?,?,?,?,?,?) ON CONFLICT(tenant,code) DO UPDATE SET name=excluded.name',a.tenant,id,name,stock,whole,warehouse);audit(db,a,'item.save',id);return {code:id,name,stock:!!stock,wholeUnit:!!whole,warehouse};});
}
function itemRows(db,a){return db.rows('SELECT code,name,stock,whole,warehouse FROM w_item WHERE tenant=? ORDER BY code',a.tenant);}
// Resolve exactly the requested master items for bounded operational forms.
// No policy is inferred from the caller; each row still comes from the tenant.
function selectedItemRows(db,a,lines){const ids=[...new Set(lines.map(l=>l?.item).filter(x=>typeof x==='string'))];return ids.length?db.rows('SELECT code,name,stock,whole,warehouse FROM w_item WHERE tenant=? AND code IN ('+ids.map(()=>'?').join(',')+') ORDER BY code',a.tenant,...ids):[];}
function authority(db,a,c,selected=null,warehouses=null){
 const items=Object.create(null);for(const r of selected??itemRows(db,a))items[r.code]={wholeUnit:!!r.whole,stock:!!r.stock,...(r.stock?{warehouse:r.warehouse,valuationMethod:'FIFO'}:{})};
 return {tenant:a.tenant,capabilities:['invoice:post','invoice:read','payment:post','return:post','print:preview'],currency:c.currency,taxRateBps:c.tax_bps,openFrom:c.open_from,openTo:c.open_to,accounts:ACCOUNTS,items,authorizedWarehouses:warehouses??db.rows('SELECT code FROM w_warehouse WHERE tenant=?',a.tenant).map(r=>r.code)};
}
// New sales keep the halala inside the tax. Returns of sales already posted
// with the separate rounding account still close that account.
function posRoundingAuthority(db,a,auth){return {...auth,allowInclusiveRounding:true,resolveRoundingAccount:()=>{const r=ensureInvoiceRoundingAccount(nested(db),{tenant:a.tenant,login:a.login,capabilities:['chart:admin']});if(r.created)audit(db,a,'account.rounding',r.code);else ok(db.rows("SELECT 1 FROM w_audit WHERE tenant=? AND action='account.rounding' AND entity=?",a.tenant,r.code).length,'Unverified invoice rounding account');return r.label;}};}
function meta(db,a,id){return db.rows('SELECT * FROM w_meta WHERE tenant=? AND id=?',a.tenant,id)[0];}
function nested(db){return {...db,transaction:fn=>fn()};}
function allocate(db,a,requestId,payload,series,date,allowPOS=false){
 code(requestId);ok(allowPOS||!/^pos-(sale|pay|credit|refund|credit-allocate|settlement):/.test(requestId),'Reserved POS source request');const input=canonical(payload),prior=db.rows('SELECT doc,payload FROM w_request WHERE tenant=? AND request=?',a.tenant,requestId)[0];
 if(prior){ok(prior.payload===input,'Document ID conflict');return {id:prior.doc,input,prior:true};}
 const period=series+'-'+date.slice(0,4),n=(db.rows('SELECT n FROM w_seq WHERE tenant=? AND series=?',a.tenant,period)[0]?.n??0)+1;
 ok(Number.isSafeInteger(n)&&n<=999999999,'Document number limit');
 db.run('INSERT INTO w_seq VALUES(?,?,?) ON CONFLICT(tenant,series) DO UPDATE SET n=excluded.n',a.tenant,period,n);
 return {id:period+'-'+String(n).padStart(6,'0'),input,prior:false};
}
function record(db,a,requestId,alloc,party,c,lines,kind){
 if(alloc.prior)return;
 db.run('INSERT INTO w_meta VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,alloc.id,party.code,party.kind,JSON.stringify(party),JSON.stringify(c),JSON.stringify(lines),a.login,isoNow());
 db.run('INSERT INTO w_request VALUES(?,?,?,?)',a.tenant,requestId,alloc.id,alloc.input);audit(db,a,kind,alloc.id);
}
export function issueInvoice(db,a,v,ownOrder=null,rental=false,pos=false,{legacy=false}={}){
 actor(a);ok(exact(v,['requestId','kind','date','party','lines','discount','included','printDetails'])&&['Sales Invoice','Purchase Invoice'].includes(v.kind)&&Array.isArray(v.lines)&&v.lines.length>0&&v.lines.length<=100,'Invalid invoice input');
 const sales=v.kind==='Sales Invoice';need(a,sales?'sales':'purchasing');const date=iso(v.date),partyCode=code(v.party),requestId=code(v.requestId);if(Object.hasOwn(v,'printDetails'))validatePrintDetails(v.printDetails,date,v.kind);
 ok(rental||!requestId.startsWith('rental:'),'Reserved rental request');
 ok(pos||!requestId.startsWith('pos-sale:'),'Reserved POS sale request');
 ok(v.lines.every(r=>exact(r,['item','quantity','unitPrice','warehouse','billingUnit'])),'Invalid invoice line');
 ok(!Array.isArray(v.lines)||!v.lines.some(l=>measuredServiceUnit(l.billingUnit)),'Measured services must be billed from the sales order');
 return db.transaction(()=>{
  const c=company(db,a),party=db.rows('SELECT * FROM w_party WHERE tenant=? AND code=? AND kind=?',a.tenant,partyCode,sales?'Customer':'Supplier')[0];ok(party,'Unknown contact');
  const items=legacy?itemRows(db,a):selectedItemRows(db,a,v.lines),auth=authority(db,a,c,legacy?null:items),display=v.lines.map(l=>{const item=items.find(x=>x.code===l.item);ok(item,'Unknown item');return displayCommercialLine(l,item);});
  const alloc=allocate(db,a,requestId,v,sales?'SI':'PI',date,pos);
  if(sales&&!alloc.prior)guardInvoiceWithdrawal(db,a,v.lines,ownOrder,legacy?itemRows(db,a):items);
  const result=postReferenceInvoice(nested(db),auth,{id:alloc.id,kind:v.kind,date,lines:v.lines.map(stripBillingUnit),discount:v.discount,included:v.included});
  record(db,a,requestId,alloc,party,c,display,'invoice.post');return result;
 });
}
export function issueAttributedWorkspaceDocument(db,a,path,input){
 if(path==='trade'&&Object.hasOwn(input,'serviceEvent'))return changeServiceOrderLifecycle(db,a,input);
 if(path==='trade'&&Object.hasOwn(input,'customerPO'))return recordCustomerPO(db,a,input);
 if(path==='trade'&&Object.hasOwn(input,'lifecycle'))return changeQuotationLifecycle(db,a,input);
 if(path==='trade'&&Object.hasOwn(input,'revisionOf'))return reviseQuotation(db,a,input);
 const handlers={invoice:issueInvoice,trade:issueTrade,'trade-invoice':invoiceTrade,advance:issueAdvance};
 return postServiceBranchDocument(db,a,path,input,handlers[path],(type,id,branch)=>audit(db,a,type==='Trade'?'branch.trade':'branch.document',id+':'+branch));
}
function guardCommercialSettlement(db,a,requestId,refs,message='Use POS settlement flow for POS documents'){
 // Existing historical requests remain replayable; no new ordinary voucher
 // may bypass till-specific accounting and supervisor controls.
 if(db.rows('SELECT 1 FROM w_request WHERE tenant=? AND request=?',a.tenant,requestId).length)return;
 for(const id of refs)ok(!db.rows("SELECT 1 FROM ps_sale WHERE tenant=? AND invoice=? UNION ALL SELECT 1 FROM ps_refund WHERE tenant=? AND credit=? LIMIT 1",a.tenant,id,a.tenant,id).length,message);
}
export function issueReceipt(db,a,v,{legacy=false}={}){
 need(a,'receipt');ok(exact(v,['requestId','invoice','amountMinor','date'])&&Number.isSafeInteger(v.amountMinor),'Invalid receipt');
 const date=iso(v.date),requestId=code(v.requestId),invoice=code(v.invoice);
 return db.transaction(()=>{
  const c=company(db,a),m=meta(db,a,invoice);ok(m,'Unknown invoice');guardCommercialSettlement(db,a,requestId,[invoice]);
  const alloc=allocate(db,a,requestId,v,'RC',date);
  const result=postReferenceReceipt(nested(db),authority(db,a,c,legacy?null:[]),{id:alloc.id,invoice,date,amountMinor:v.amountMinor});
  record(db,a,requestId,alloc,JSON.parse(m.party_json),JSON.parse(m.company_json),[],'receipt.post');return result;
 });
}
export function issueSupplierPayment(db,a,v,{legacy=false}={}){
 need(a,'supplierPayment');ok(exact(v,['requestId','invoice','amountMinor','date'])&&Number.isSafeInteger(v.amountMinor),'Invalid supplier payment');
 const date=iso(v.date),requestId=code(v.requestId),invoice=code(v.invoice);
 return db.transaction(()=>{
  const c=company(db,a),m=meta(db,a,invoice);ok(m,'Unknown invoice');
  const alloc=allocate(db,a,requestId,v,'PV',date);
  const result=postReferenceSupplierPayment(nested(db),authority(db,a,c,legacy?null:[]),{id:alloc.id,invoice,date,amountMinor:v.amountMinor});
  record(db,a,requestId,alloc,JSON.parse(m.party_json),JSON.parse(m.company_json),[],'supplier.payment');return result;
 });
}
// One authorized cash/bank voucher may cover multiple invoices of the
// same party. Credit allocations are zero-GL PLE settlements, not payments.
function paymentAllocationInput(v,creditMode){
 const keys=creditMode?['requestId','date','direction','party','credit','allocations']:['requestId','date','direction','party','account','amountMinor','allocations'];
 ok(allKeys(v,keys)&&['Receive','Pay'].includes(v.direction)&&Array.isArray(v.allocations)&&v.allocations.length>0&&v.allocations.length<=100&&v.allocations.every(l=>allKeys(l,['invoice','amountMinor'])&&Number.isSafeInteger(l.amountMinor)&&l.amountMinor>0),'Invalid payment allocation input');
 code(v.requestId);code(v.party);iso(v.date);if(creditMode)code(v.credit);else{code(v.account);ok(Number.isSafeInteger(v.amountMinor)&&v.amountMinor>0,'Invalid payment amount');}
}
function allocationMeta(db,a,v,creditMode){
 const chosen=creditMode?v.credit:v.allocations.map(x=>code(x.invoice)).sort()[0],m=meta(db,a,chosen);
 ok(m&&m.party_code===v.party&&m.party_kind===(v.direction==='Receive'?'Customer':'Supplier'),'Invalid allocation party');
 return m;
}
function paymentAllocationAuthority(db,a,c,v,creditMode,{legacy=false}={}){
 // Allocations only resolve fiscal references, parties and authorized cash/bank accounts.
 const auth=authority(db,a,c,legacy?null:[]),partyOf=i=>meta(db,a,i)?.party_code;
 if(creditMode)return {...auth,capabilities:[...auth.capabilities,'credit:allocate'],partyOf};
 const ac=db.rows('SELECT * FROM g_account WHERE tenant=? AND code=?',a.tenant,v.account)[0];
 ok(ac&&ac.active===1&&ac.root==='Asset'&&['cash','bank'].includes(ac.control),'Invalid authorized payment account');
 return {...auth,capabilities:[...auth.capabilities,'payment:allocate'],partyOf,accounts:{...auth.accounts,paymentAccount:ac.code+' - '+ac.name}};
}
function paymentAllocationCommand(id,v,creditMode){
 return {id,date:v.date,direction:v.direction,party:v.party,allocations:v.allocations,...(creditMode?{credit:v.credit}:{amountMinor:v.amountMinor})};
}
function issueAllocation(db,a,v,creditMode,pos=false,{legacy=false}={}){
 paymentAllocationInput(v,creditMode);need(a,creditMode?'return':v.direction==='Receive'?'receipt':'supplierPayment');
 ok(pos||!/^pos-(pay|credit-allocate|settlement):/.test(v.requestId),'Reserved POS payment request');
 return db.transaction(()=>{
  const c=company(db,a),m=allocationMeta(db,a,v,creditMode);if(!pos)guardCommercialSettlement(db,a,v.requestId,[...v.allocations.map(x=>x.invoice),...(creditMode?[v.credit]:[])]);
  const alloc=allocate(db,a,v.requestId,v,creditMode?'CA':v.direction==='Receive'?'RC':'PV',v.date,pos);
  const result=(creditMode?postReferenceCreditAllocation:postReferenceAllocatedPayment)(nested(db),paymentAllocationAuthority(db,a,c,v,creditMode,{legacy}),paymentAllocationCommand(alloc.id,v,creditMode));
  record(db,a,v.requestId,alloc,JSON.parse(m.party_json),JSON.parse(m.company_json),[],creditMode?'credit.allocate':'payment.allocate');
  return result;
 });
}
function refundInput(v){
 ok(allKeys(v,['requestId','date','direction','party','account','amountMinor','allocations'])&&['Receive','Pay'].includes(v.direction)&&Number.isSafeInteger(v.amountMinor)&&v.amountMinor>0&&Array.isArray(v.allocations)&&v.allocations.length>0&&v.allocations.length<=100&&v.allocations.every(l=>allKeys(l,['credit','amountMinor'])&&Number.isSafeInteger(l.amountMinor)&&l.amountMinor>0),'Invalid credit refund input');
 code(v.requestId);code(v.party);code(v.account);iso(v.date);v.allocations.forEach(l=>code(l.credit));
}
function refundMeta(db,a,v){
 const m=meta(db,a,v.allocations.map(x=>x.credit).sort()[0]);
 ok(m&&m.party_code===v.party&&m.party_kind===(v.direction==='Pay'?'Customer':'Supplier'),'Invalid refund party');return m;
}
function refundAuthority(db,a,c,v,options={}){const auth=paymentAllocationAuthority(db,a,c,v,false,options);return {...auth,capabilities:[...auth.capabilities,'credit:refund']};}
export function issueCreditRefund(db,a,v,pos=false,{legacy=false}={}){
 need(a,'return');refundInput(v);ok(pos||!/^pos-(refund|settlement):/.test(v.requestId),'Reserved POS refund request');
 return db.transaction(()=>{
  if(!pos)guardCommercialSettlement(db,a,v.requestId,v.allocations.map(x=>x.credit),'Use POS refund flow for POS credits');
  const c=company(db,a),m=refundMeta(db,a,v),alloc=allocate(db,a,v.requestId,v,'RF',v.date,pos);
  const result=postReferenceCreditRefund(nested(db),refundAuthority(db,a,c,v,{legacy}),paymentAllocationCommand(alloc.id,v,false));
  record(db,a,v.requestId,alloc,JSON.parse(m.party_json),JSON.parse(m.company_json),[],'credit.refund');return result;
 });
}
function advanceInput(v){
 ok(allKeys(v,['requestId','date','direction','party','account','amountMinor'])&&['Receive','Pay'].includes(v.direction)&&Number.isSafeInteger(v.amountMinor)&&v.amountMinor>0,'Invalid advance input');
 code(v.requestId);code(v.party);code(v.account);iso(v.date);
}
function advanceAuthority(db,a,c,v,options={}){const auth=paymentAllocationAuthority(db,a,c,v,false,options);return {...auth,capabilities:[...auth.capabilities,'advance:post']};}
function advanceCommand(id,v){return {id,date:v.date,direction:v.direction,party:v.party,amountMinor:v.amountMinor};}
export function issueAdvance(db,a,v,{legacy=false}={}){
 advanceInput(v);need(a,v.direction==='Receive'?'receipt':'supplierPayment');
 return db.transaction(()=>{
  const c=company(db,a),party=db.rows('SELECT * FROM w_party WHERE tenant=? AND code=? AND kind=?',a.tenant,v.party,v.direction==='Receive'?'Customer':'Supplier')[0];ok(party,'Unknown advance contact');
  const alloc=allocate(db,a,v.requestId,v,'ADV',v.date);
  const result=postReferenceAdvance(nested(db),advanceAuthority(db,a,c,v,{legacy}),advanceCommand(alloc.id,v));
  record(db,a,v.requestId,alloc,party,c,[],'advance.post');return result;
 });
}
function bankAuthority(a){return {...a,capabilities:['bank:reconcile']};}
function workspaceBankMutation(db,a,v,operation,action){
 need(a,'accounting');company(db,a);
 return db.transaction(()=>{const r=operation(nested(db),bankAuthority(a),v);if(!r.replayed)audit(db,a,action,r.id);return r;});
}
export function importWorkspaceBank(db,a,v){return workspaceBankMutation(db,a,v,importBankStatement,'bank.import');}
export function allocateWorkspaceBank(db,a,v){return workspaceBankMutation(db,a,v,postBankAllocation,'bank.allocate');}
export function releaseWorkspaceBank(db,a,v){return workspaceBankMutation(db,a,v,releaseBankAllocation,'bank.release');}
export function readWorkspaceBank(db,a){actor(a);ok(financial(a),'Permission denied');return bankState(db,bankAuthority(a));}
function bankViewAuth(a){actor(a);ok(financial(a)&&hasModule(a,'bank')&&!scopedBranch(a)&&a.roleProfile?.costs!==false,'Permission denied');}
export function workspaceBankView(db,a,v,all=false){bankViewAuth(a);return bankDirectory(db,a,company(db,a),v,all);}
export function workspaceBankDetail(db,a,v){bankViewAuth(a);return bankStatementDetail(db,a,v);}
export function importWorkspaceBankBatch(db,a,v){need(a,'accounting');company(db,a);ok(allKeys(v,['requestId','account','rows'])&&typeof v.requestId==='string'&&v.requestId.length<=96&&Array.isArray(v.rows)&&v.rows.length>0&&v.rows.length<=200,'Invalid bank import batch');return db.transaction(()=>{const ids=[];for(const [i,r] of v.rows.entries()){ok(allKeys(r,['date','direction','amountMinor','reference','description']),'Invalid bank import row');const posted=importWorkspaceBank(nested(db),a,{requestId:v.requestId+':'+(i+1),account:v.account,...r});ids.push(posted.id);}return {ids,count:ids.length};});}
const paymentReversibleKinds=['Payment Entry','Allocated Payment','Credit Allocation','Credit Refund','Customer Advance','Supplier Advance'];
function hasPOSSettlementReference(db,a,refs){return refs.some(id=>db.rows("SELECT 1 FROM ps_sale WHERE tenant=? AND invoice=? UNION ALL SELECT 1 FROM ps_refund WHERE tenant=? AND credit=? LIMIT 1",a.tenant,id,a.tenant,id).length);}
function paymentReversalInput(v){ok(allKeys(v,['requestId','original','date','reason'])&&typeof v.reason==='string'&&v.reason===v.reason.trim()&&v.reason.length>=1&&v.reason.length<=500&&!/[\u0000-\u001f\u007f]/.test(v.reason),'Invalid payment reversal command');code(v.requestId);code(v.original);iso(v.date);}
function paymentReversalAuthority(db,a,c){return {tenant:a.tenant,capabilities:['payment:reverse'],currency:c.currency,openFrom:c.open_from,openTo:c.open_to};}
function paymentReversalCommand(id,v){return {id,original:v.original,date:v.date,reason:v.reason};}
function mayReversePayment(a,partyKind){return ['owner','accountant'].includes(a.role)&&can(a,'return')&&can(a,partyKind==='Customer'?'receipt':'supplierPayment')&&hasModule(a,partyKind==='Customer'?'sales':'purchasing')&&(!a.entitlement?.managed||a.entitlement.canWrite!==false)&&(!a.roleProfile||a.roleProfile.operations.includes('payment-reverse'));}
export function issuePaymentReversal(db,a,v){
 actor(a);paymentReversalInput(v);
 return db.transaction(()=>{
  const c=company(db,a),m=meta(db,a,v.original),src=docs(db,a,c,v.original)[0];
  ok(m&&src&&src.channel==='Commercial'&&paymentReversibleKinds.includes(src.kind)&&mayReversePayment(a,m.party_kind)&&paymentVisibility(db,a).allows(src.id,m.party_kind),'Permission denied');
  const refs=db.rows('SELECT invoice FROM p_ple WHERE tenant=? AND id=?',a.tenant,src.id).map(x=>x.invoice);ok(!hasPOSSettlementReference(db,a,refs),'Use POS settlement flow for POS documents');
  const alloc=allocate(db,a,v.requestId,v,'PRV',v.date);
  const r=postReferencePaymentReversal(nested(db),paymentReversalAuthority(db,a,c),paymentReversalCommand(alloc.id,v));
  record(db,a,v.requestId,alloc,JSON.parse(m.party_json),JSON.parse(m.company_json),[],'payment.reverse');return r;
 });
}
export function issueAllocatedPayment(db,a,v,options={}){return issueAllocation(db,a,v,false,false,options);}
export function issueCreditAllocation(db,a,v,options={}){return issueAllocation(db,a,v,true,false,options);}
const PRICE_NOTES=['Sales Credit Note','Sales Debit Note','Purchase Credit Note','Purchase Debit Note'];
function priceNoteInput(v){
 ok(allKeys(v,['requestId','original','date','direction','lines','reason'])&&['Credit','Debit'].includes(v.direction)&&Array.isArray(v.lines)&&v.lines.length>0&&v.lines.length<=100&&v.lines.every(l=>allKeys(l,['originalLineIndex','netMinor'])&&Number.isInteger(l.originalLineIndex)&&l.originalLineIndex>=0&&Number.isSafeInteger(l.netMinor)&&l.netMinor>0),'Invalid price adjustment input');
 code(v.requestId);code(v.original);iso(v.date);ok(text(v.reason,256)===v.reason,'Invalid adjustment reason');
}
function priceNoteDisplay(m,v){
 const original=JSON.parse(m.lines_json);
 return v.lines.slice().sort((a,b)=>a.originalLineIndex-b.originalLineIndex).map(l=>{
  const x=original[l.originalLineIndex];ok(x,'Invalid original line reference');
  return {...x,originalLineIndex:l.originalLineIndex,adjustmentNetMinor:l.netMinor};
 });
}
function priceNoteSeries(kind,direction){return kind==='Sales Invoice'?(direction==='Credit'?'SCN':'SDN'):(direction==='Credit'?'PCN':'PDN');}
function priceNoteSource(db,a,v){
 const m=meta(db,a,v.original),src=db.rows('SELECT kind,date,payload FROM p_doc WHERE tenant=? AND id=? AND sealed=1',a.tenant,v.original)[0];
 ok(m&&src&&['Sales Invoice','Purchase Invoice'].includes(src.kind),'Unknown original invoice');
 ok(!db.rows('SELECT 1 FROM ps_sale WHERE tenant=? AND invoice=?',a.tenant,v.original).length,'Use dedicated POS correction workflow');
 return {m,src};
}
function priceNoteAuthority(db,a,c,src=null,{legacy=false}={}){const cmd=src&&JSON.parse(src.payload).command,order=src?.kind==='Purchase Invoice'&&cmd?.billingOrder;const auth=order?fulfillmentAuthority(db,a,c,tradeRow(db,a,order),false,{legacy}):authority(db,a,c,legacy||!cmd?null:selectedItemRows(db,a,Array.isArray(cmd.lines)?cmd.lines:cmd.item?[{item:cmd.item}]:[]));return {...auth,capabilities:[...auth.capabilities,'price-note:post']};}
function priceNoteCommand(id,v){return {id,date:v.date,original:v.original,direction:v.direction,lines:v.lines,reason:v.reason};}
export function issueWorkspacePriceNote(db,a,v,{legacy=false}={}){
 need(a,'return');priceNoteInput(v);
 return db.transaction(()=>{
  const {m,src}=priceNoteSource(db,a,v);
  ok(permittedDocument(db,a,v.original)&&branchScopeAllows(a,businessDocumentBranches(db,a,v.original)),'Permission denied');
  const c=company(db,a),display=priceNoteDisplay(m,v),alloc=allocate(db,a,v.requestId,v,priceNoteSeries(src.kind,v.direction),v.date);
  const policy=JSON.parse(src.payload).policy;const itemPolicies=policy.items??[policy.item];
  if(src.kind==='Purchase Invoice'&&v.lines.some(l=>itemPolicies[l.originalLineIndex]?.stock))ok(!scopedBranch(a),'Permission denied');
  const result=postReferencePriceNote(nested(db),priceNoteAuthority(db,a,c,src,{legacy}),priceNoteCommand(alloc.id,v));
  record(db,a,v.requestId,alloc,JSON.parse(m.party_json),JSON.parse(m.company_json),display,'price-note.post');
  if(!alloc.prior&&src.kind==='Sales Invoice'){
   const link=db.rows('SELECT result FROM r_invoice WHERE tenant=? AND id=? UNION ALL SELECT result FROM r_progress WHERE tenant=? AND id=?',a.tenant,v.original,a.tenant,v.original)[0],project=link&&JSON.parse(link.result).project;
   if(project){const amount=Math.abs(result.calculation.netMinor),leg=db.rows('SELECT idx FROM p_gl WHERE tenant=? AND id=? AND account=? AND ABS(debit-credit)=?',a.tenant,result.id,ACCOUNTS.revenue,amount)[0];ok(leg&&amount>0,'Missing rental price adjustment revenue GL');assignWorkspaceProject(nested(db),a,{requestId:'rental-price:'+result.id,project,leg:'P:'+result.id+':'+leg.idx,amountMinor:amount,reason:'Rental price adjustment against '+v.original});}
  }
  return result;
 });
}
export function issueReturn(db,a,v,pos=false,{legacy=false}={}){
 need(a,'return');ok(exact(v,['requestId','original','date','lines'])&&Array.isArray(v.lines)&&v.lines.length>0&&v.lines.length<=100,'Invalid return');
 const date=iso(v.date),requestId=code(v.requestId),original=code(v.original);
 return db.transaction(()=>{
  ok(pos||!v.requestId.startsWith('pos-credit:'),'Reserved POS credit request');
  if(!pos)ok(!db.rows('SELECT 1 FROM ps_sale WHERE tenant=? AND invoice=?',a.tenant,v.original).length,'Use POS refund flow for POS sales');
  const c=company(db,a),m=meta(db,a,original),src=db.rows('SELECT kind,payload FROM p_doc WHERE tenant=? AND id=? AND sealed=1',a.tenant,original)[0];ok(m&&src&&['Sales Invoice','Purchase Invoice'].includes(src.kind),'Unknown original invoice');
  ok(!JSON.parse(src.payload).command?.billingOrder,'Unsupported return of fulfillment-linked invoice');
  ok(!db.rows('SELECT 1 FROM w_service_progress WHERE tenant=? AND invoice=?',a.tenant,original).length,'Use financial notes for service progress invoices');
  ok(v.lines.every(r=>exact(r,['originalLineIndex','quantity'])&&Number.isInteger(r.originalLineIndex)),'Invalid return line');
  const originalRows=JSON.parse(m.lines_json),display=v.lines.slice().sort((x,y)=>x.originalLineIndex-y.originalLineIndex).map(l=>{const row=originalRows[l.originalLineIndex];ok(row,'Invalid original row');return {...row,quantity:l.quantity,originalLineIndex:l.originalLineIndex};});
  const alloc=allocate(db,a,requestId,v,src.kind==='Sales Invoice'?'CN':'DN',date,pos);
  if(src.kind==='Purchase Invoice'&&!alloc.prior)guardInvoiceWithdrawal(db,a,display.map(r=>({item:r.item,warehouse:r.warehouse,quantity:r.quantity})),null);
  const auth=authority(db,a,c,legacy?null:selectedItemRows(db,a,display));
  const result=postReferenceReturn(nested(db),pos?posRoundingAuthority(db,a,auth):auth,{id:alloc.id,date,original,lines:v.lines});
  record(db,a,requestId,alloc,JSON.parse(m.party_json),JSON.parse(m.company_json),display,'return.post');
  if(!alloc.prior){
   const rental=db.rows('SELECT result FROM r_invoice WHERE tenant=? AND id=? UNION ALL SELECT result FROM r_progress WHERE tenant=? AND id=?',a.tenant,original,a.tenant,original)[0],project=rental&&JSON.parse(rental.result).project;
   if(project){
    const amount=-result.calculation.netMinor,leg=db.rows('SELECT idx FROM p_gl WHERE tenant=? AND id=? AND account=? AND debit=?',a.tenant,result.id,ACCOUNTS.revenue,amount)[0];
    ok(leg&&amount>0,'Missing rental credit revenue GL');
    assignWorkspaceProject(nested(db),a,{requestId:'rental-credit:'+result.id,project,leg:'P:'+result.id+':'+leg.idx,amountMinor:amount,reason:'Rental credit against '+original});
   }
  }
  return result;
 });
}

// Commercial commitments are intentionally not financial postings. The
// existing engine is called only on conversion of an order into an invoice.
const TRADE_SERIES={'Quotation':'QT','Sales Order':'SO','Purchase Order':'PO'};
function tradeNeeds(a,kind){ok(Object.hasOwn(TRADE_SERIES,kind),'Unsupported commercial document');need(a,kind==='Purchase Order'?'purchasing':'sales');}
function tradeRow(db,a,id){return db.rows('SELECT * FROM w_trade WHERE tenant=? AND id=?',a.tenant,id)[0];}
function tradeCalc(db,a,v,c,{legacy=false,equipmentLookup=null}={}){
 ok((allKeys(v,['requestId','kind','date','party','lines','discount','included','original',...(Object.hasOwn(v,'printDetails')?['printDetails']:[]),...(Object.hasOwn(v,'quoteVersion')?['quoteVersion']:[]),...(Object.hasOwn(v,'layout')?['layout']:[]),...(Object.hasOwn(v,'activity')?['activity']:[])]))&&(!Object.hasOwn(v,'quoteVersion')||v.kind==='Sales Order'&&typeof v.original==='string'&&Number.isSafeInteger(v.quoteVersion)&&v.quoteVersion>=0)&&Object.hasOwn(TRADE_SERIES,v.kind)&&Array.isArray(v.lines)&&v.lines.length>0&&v.lines.length<=100&&typeof v.included==='boolean','Invalid commercial document input');
 code(v.requestId);code(v.party);if(Object.hasOwn(v,'printDetails'))validatePrintDetails(v.printDetails,v.date,v.kind);ok(iso(v.date)>=c.open_from&&v.date<=c.open_to,'Posting period closed');
 validateQuoteLayout(v,equipmentLookup??(id=>rentalEquipmentSnapshot(db.rows('SELECT * FROM r_unit WHERE tenant=? AND id=?',a.tenant,id)[0])));
 const items=legacy?itemRows(db,a):selectedItemRows(db,a,v.lines);
 validateSalesActivity(v.activity,v.kind,v.lines,v.layout,items);
 const lines=v.lines.map(l=>{ok(exact(l,['item','quantity','unitPrice','warehouse','billingUnit']),'Invalid commercial line');const item=items.find(x=>x.code===l.item);ok(item,'Unknown item');billingUnitLabel(l,item);
  if(item.stock)ok(typeof l.warehouse==='string'&&db.rows('SELECT 1 FROM w_warehouse WHERE tenant=? AND code=?',a.tenant,l.warehouse).length,'Invalid commercial warehouse');else ok(l.warehouse===undefined,'Invalid service warehouse');
  return {...l,wholeUnit:!!item.whole};
 });
 const calc=calculateReferenceInvoice({lines,wholeUnit:false,taxRateBps:c.tax_bps,discount:v.discount,included:v.included});ok(calc.totalMinor>0,'Zero document not supported');
 return {calc,display:v.lines.map(l=>displayCommercialLine(l,items.find(x=>x.code===l.item)))};
}
function allocateTrade(db,a,kind,date){
 const series=TRADE_SERIES[kind]+'-'+date.slice(0,4),n=(db.rows('SELECT n FROM w_trade_seq WHERE tenant=? AND series=?',a.tenant,series)[0]?.n??0)+1;
 ok(Number.isSafeInteger(n)&&n<=999999999,'Document number limit');
 db.run('INSERT INTO w_trade_seq VALUES(?,?,?) ON CONFLICT(tenant,series) DO UPDATE SET n=excluded.n',a.tenant,series,n);
 return series+'-'+String(n).padStart(6,'0');
}
function verifyTradeOrigin(db,a,v){
 if(v.original===null)return null;
 const prior=tradeRow(db,a,code(v.original));ok(v.kind==='Sales Order'&&prior?.kind==='Quotation'&&v.date>=prior.date,'Invalid original quotation');
 ok(!quoteCancelled(db,a,prior.id),'Quotation cancelled');
 ok(!db.rows('SELECT 1 FROM w_trade WHERE tenant=? AND original=?',a.tenant,prior.id).length,'Original quotation already converted');
 const p=JSON.parse(prior.request_json);
 ok((v.quoteVersion??0)===quoteVersion(db,a,prior.id).version,'Quotation has changed; reload before conversion');
 ok(same(v.layout??null,p.layout??null),'Original quotation layout differs');
 ok(same(v.activity??null,p.activity??null),'Sales order must preserve quotation activity');
 ok(v.party===p.party&&same(v.lines,p.lines)&&v.discount===p.discount&&v.included===p.included,'Original quotation values differ');
 if(v.printDetails?.rolePolicy===ROLE_POLICY){const agreed=p.printDetails??{};ok(['paymentDays','paymentTerms','deliveryTerms','conditions','invoiceAddress','deliveryAddress'].every(k=>(v.printDetails[k]??(k==='paymentDays'?null:''))===(agreed[k]??(k==='paymentDays'?null:''))),'Sales order must preserve accepted quotation terms');}
 return prior;
}
export function issueTrade(db,a,v,{legacy=false}={}){
 actor(a);tradeNeeds(a,v.kind);
 return db.transaction(()=>{
  const c=company(db,a),input=canonical(v),existing=db.rows('SELECT * FROM w_trade WHERE tenant=? AND request_id=?',a.tenant,code(v.requestId))[0];
  if(existing){const first=db.rows('SELECT before_json FROM w_quote_revision WHERE tenant=? AND id=? ORDER BY version LIMIT 1',a.tenant,existing.id)[0];ok((first?JSON.parse(first.before_json).request_json:existing.request_json)===input,'Document ID conflict');return {id:existing.id,replayed:true};}
  ok(!db.rows('SELECT 1 FROM w_quote_revision WHERE tenant=? AND request=? UNION ALL SELECT 1 FROM w_quote_event WHERE tenant=? AND request=? LIMIT 1',a.tenant,v.requestId,a.tenant,v.requestId).length,'Document ID conflict');
  if(v.kind==='Quotation'||!v.original)ok(!(Array.isArray(v.layout)&&v.layout.some(r=>r?.equipment))||hasModule(a,'rental')&&!scopedBranch(a),'Permission denied');
  const {calc,display}=tradeCalc(db,a,v,c,{legacy}),prior=verifyTradeOrigin(db,a,v),party=db.rows('SELECT * FROM w_party WHERE tenant=? AND code=? AND kind=?',a.tenant,v.party,v.kind==='Purchase Order'?'Supplier':'Customer')[0];ok(party,'Unknown contact');
  if(prior)ok(same(calc,JSON.parse(prior.calculation_json)),'Original quotation calculation differs');
  const id=allocateTrade(db,a,v.kind,v.date);
  db.run('INSERT INTO w_trade VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',a.tenant,id,v.kind,v.date,v.requestId,input,prior?prior.party_json:JSON.stringify(party),prior?prior.company_json:JSON.stringify(c),prior?prior.lines_json:JSON.stringify(display),JSON.stringify(calc),v.original,a.login,isoNow());
  audit(db,a,'trade.create',id);const number=v.kind==='Quotation'?nextVisibleQuoteNumber(db,a,id):id;if(number!==id){const e=db.rows('SELECT seq,created FROM w_audit WHERE tenant=? ORDER BY seq DESC LIMIT 1',a.tenant)[0];storeQuoteEvent(db,a,{id,event:'Number',request:v.requestId,version:0,number,audit_seq:e.seq,actor:a.login,created:e.created});}return {id,...(v.kind==='Quotation'?{number}:{}),calculation:calc};
 });
}
function quoteSnapshot(row){return Object.fromEntries(QUOTE_FIELDS.map(k=>[k,row[k]]));}
function quoteVersion(db,a,id){return db.rows('SELECT version,revision_no,audit_seq,created FROM w_quote_revision WHERE tenant=? AND id=? ORDER BY version DESC LIMIT 1',a.tenant,id)[0]??{version:0,revision_no:''};}
function quoteRevisionCommand(v,requestId){
 const {revisionOf,expectedVersion,revisionNo,requestId:editRequest,...cmd}=v;
 ok(allKeys(v,['requestId','kind','date','party','lines','discount','included','original','revisionOf','expectedVersion','revisionNo',...(Object.hasOwn(v,'printDetails')?['printDetails']:[]),...(Object.hasOwn(v,'layout')?['layout']:[]),...(Object.hasOwn(v,'activity')?['activity']:[])])&&v.kind==='Quotation'&&v.original===null&&Number.isSafeInteger(expectedVersion)&&expectedVersion>=0&&typeof revisionNo==='string'&&/^(?:[0-9]{1,4})?$/.test(revisionNo),'Invalid quotation revision');
 code(revisionOf);code(editRequest);return {...cmd,requestId};
}
function updateQuoteSnapshot(db,a,id,next){db.run('UPDATE w_trade SET '+QUOTE_FIELDS.map(k=>k+'=?').join(',')+' WHERE tenant=? AND id=?',...QUOTE_FIELDS.map(k=>next[k]),a.tenant,id);}
export function reviseQuotation(db,a,v){
 actor(a);tradeNeeds(a,'Quotation');
 return db.transaction(()=>{
  const id=code(v.revisionOf),row=tradeRow(db,a,id);ok(row?.kind==='Quotation'&&permittedDocument(db,a,id)&&branchScopeAllows(a,businessDocumentBranches(db,a,id)),'Permission denied');
  const cmd=quoteRevisionCommand(v,row.request_id),input=canonical(v),previous=db.rows('SELECT * FROM w_quote_revision WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];
  if(previous){ok(previous.id===id&&previous.input===input,'Document ID conflict');return {id,version:previous.version,replayed:true};}
  ok(!quoteCancelled(db,a,id),'Quotation cancelled');
  const previousActivity=JSON.parse(row.request_json).activity;ok(!previousActivity||cmd.activity,'Quotation activity cannot be removed');
  ok(!db.rows('SELECT 1 FROM w_trade WHERE tenant=? AND original=? LIMIT 1',a.tenant,id).length,'Quotation already converted; editing is locked');
  const latest=quoteVersion(db,a,id);ok(v.expectedVersion===latest.version,'Quotation has changed; reload before editing');
  ok(!db.rows('SELECT 1 FROM w_trade WHERE tenant=? AND request_id=? UNION ALL SELECT 1 FROM w_quote_event WHERE tenant=? AND request=? LIMIT 1',a.tenant,v.requestId,a.tenant,v.requestId).length,'Document ID conflict');
  ok(!(Array.isArray(cmd.layout)&&cmd.layout.some(r=>r?.equipment))||hasModule(a,'rental')&&!scopedBranch(a),'Permission denied');
  const c=company(db,a),{calc,display}=tradeCalc(db,a,cmd,{...c,open_from:cmd.date,open_to:cmd.date}),party=db.rows("SELECT * FROM w_party WHERE tenant=? AND code=? AND kind='Customer'",a.tenant,cmd.party)[0];ok(party,'Unknown contact');
  // Preserve service attribution; a new branch cannot be smuggled through an edit.
  const branch=serviceBranch(db,a,'Trade',id)?.branch??'MAIN';
  for(const l of cmd.lines)ok(l.warehouse?warehouseAllowedByBranch(db,a,l.warehouse):branchScopeAllows(a,[branch]),'Permission denied');
  const before=quoteSnapshot(row),after={date:cmd.date,request_json:canonical(cmd),party_json:JSON.stringify(party),company_json:JSON.stringify(c),lines_json:JSON.stringify(display),calculation_json:JSON.stringify(calc)};
  const created=isoNow(),seq=(db.rows('SELECT MAX(seq) n FROM w_audit WHERE tenant=?',a.tenant)[0]?.n??0)+1,version=latest.version+1;
  db.run('INSERT INTO w_quote_revision VALUES(?,?,?,?,?,?,?,?,?,?,?)',a.tenant,id,version,v.requestId,input,v.revisionNo,canonical(before),canonical(after),seq,a.login,created);
  updateQuoteSnapshot(db,a,id,after);audit(db,a,'trade.revise',id);return {id,version,calculation:calc};
 });
}
export function changeQuotationLifecycle(db,a,v){
 actor(a);tradeNeeds(a,'Quotation');ok(hasModule(a,'sales')&&allKeys(v,['kind','id','requestId','lifecycle','expectedVersion'])&&v.kind==='Quotation'&&['Cancel','Delete'].includes(v.lifecycle)&&Number.isSafeInteger(v.expectedVersion)&&v.expectedVersion>=0,'Invalid quotation lifecycle');const id=code(v.id);code(v.requestId);
 return db.transaction(()=>{const row=tradeRow(db,a,id);ok(row?.kind==='Quotation'&&branchScopeAllows(a,businessDocumentBranches(db,a,id)),'Permission denied');
 const old=db.rows('SELECT * FROM w_quote_event WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(old){ok(old.id===id&&old.event===v.lifecycle&&old.version===v.expectedVersion,'Document ID conflict');return {id,replayed:true,event:old.event};}
 ok(!db.rows('SELECT 1 FROM w_trade WHERE tenant=? AND request_id=? UNION ALL SELECT 1 FROM w_quote_revision WHERE tenant=? AND request=? LIMIT 1',a.tenant,v.requestId,a.tenant,v.requestId).length,'Document ID conflict');
 ok(!db.rows('SELECT 1 FROM w_trade WHERE tenant=? AND original=? LIMIT 1',a.tenant,id).length,'Quotation already converted; editing is locked');
 ok(!quoteDeleted(db,a,id)&&permittedDocument(db,a,id)&&quoteCancelled(db,a,id)===(v.lifecycle==='Delete'),'Invalid quotation lifecycle');ok(quoteVersion(db,a,id).version===v.expectedVersion,'Quotation has changed; reload before editing');
 const number=activeQuoteNumber(db,a,id);audit(db,a,v.lifecycle==='Cancel'?'trade.cancel':'trade.delete',id);const e=db.rows('SELECT * FROM w_audit WHERE tenant=? ORDER BY seq DESC LIMIT 1',a.tenant)[0];
 storeQuoteEvent(db,a,{id,event:v.lifecycle,request:v.requestId,version:v.expectedVersion,number,audit_seq:e.seq,actor:a.login,created:e.created});return {id,event:v.lifecycle,replayed:false};
 });
}
export function changeServiceOrderLifecycle(db,a,v){
 actor(a);tradeNeeds(a,'Sales Order');code(v.order);code(v.requestId);
 return db.transaction(()=>{const order=tradeRow(db,a,v.order);ok(order?.kind==='Sales Order'&&permittedDocument(db,a,v.order)&&branchScopeAllows(a,businessDocumentBranches(db,a,v.order)),'Permission denied');
 const prior=db.rows('SELECT * FROM w_service_order_event WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(prior){ok(prior.input===canonical(v),'Service order request conflict');return {id:order.id,replayed:true,event:prior.event};}
 validateServiceOrderEvent(db,a,order,v,{asOf:new Date(Date.now()+10800000).toISOString().slice(0,10),verifyEvidence:id=>validateCustomerEvidence(db,a,order,id,'CustomerTimesheet')});
 if(v.serviceEvent==='Handover')guardSalesEquipmentHandover(db,a,order,v.date);
 if(v.serviceEvent==='Close'){const d=tradeState(db,a,order.id)[0];ok(d&&(d.linkedInvoice||orderBillingComplete(order,d.fulfillment,d.progress,true)),'Other sales order lines are not fully billed');}
 const action='trade.service-'+v.serviceEvent.toLowerCase(),created=isoNow(),seq=(db.rows('SELECT MAX(seq) n FROM w_audit WHERE tenant=?',a.tenant)[0]?.n??0)+1;
 db.run('INSERT INTO w_service_order_event VALUES(?,?,?,?,?,?,?,?)',a.tenant,order.id,v.requestId,v.serviceEvent,canonical(v),a.login,created,seq);audit(db,a,action,order.id);
 return {id:order.id,event:v.serviceEvent,replayed:false};
 });
}
// The customer's purchase order usually arrives after the order was confirmed.
// It is recorded against the order at any time; a correction is a new record.
export function recordCustomerPO(db,a,v){
 actor(a);tradeNeeds(a,'Sales Order');code(v.order);code(v.requestId);
 return db.transaction(()=>{const order=tradeRow(db,a,v.order);ok(order?.kind==='Sales Order'&&permittedDocument(db,a,v.order)&&branchScopeAllows(a,businessDocumentBranches(db,a,v.order)),'Permission denied');
 const p=validateCustomerPO(order,v),prior=db.rows('SELECT * FROM w_customer_po WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(prior){ok(prior.input===canonical(v),'Customer purchase order request conflict');return {id:order.id,number:prior.number,replayed:true};}
 if(p.evidenceId)validateCustomerEvidence(db,a,order,p.evidenceId,'CustomerPO');
 const seq=(db.rows('SELECT MAX(seq) n FROM w_audit WHERE tenant=?',a.tenant)[0]?.n??0)+1;
 db.run('INSERT INTO w_customer_po VALUES(?,?,?,?,?,?,?,?,?,?)',a.tenant,order.id,v.requestId,p.number,p.date,p.evidenceId,canonical(v),a.login,isoNow(),seq);audit(db,a,CUSTOMER_PO_ACTION,order.id);
 return {id:order.id,number:p.number,replayed:false};
 });
}
function validateLinkedPrintDetails(v,kind){if(!Object.hasOwn(v,'printDetails'))return;validatePrintDetails(v.printDetails,v.date,kind);if(v.printDetails.rolePolicy===ROLE_POLICY&&kind==='Sales Invoice')ok(!v.printDetails.paymentTerms&&!Object.hasOwn(v.printDetails,'paymentDays'),'Linked sales invoice uses agreed order payment terms');}
function invoiceCommandForOrder(order,requestId,date,printDetails){
 const v=JSON.parse(order.request_json),kind=order.kind==='Sales Order'?'Sales Invoice':'Purchase Invoice',command={requestId,kind,date,party:v.party,lines:v.lines,discount:v.discount,included:v.included,...(printDetails!==undefined?{printDetails}:{})};validateLinkedPrintDetails(command,kind);return command;
}
// Commercial evidence uses the order's existing sales role, entitlement and
// branch authorization; no unrelated document, company or storage is exposed.
function permittedEvidenceOrder(db,a,id){
 salesActor(a,false);const order=tradeRow(db,a,code(id));ok(order?.kind==='Sales Order'&&permittedDocument(db,a,id)&&branchScopeAllows(a,businessDocumentBranches(db,a,id)),'Permission denied');return order;
}
export function validateCustomerEvidence(db,a,order,id,purpose){
 ok(order?.kind==='Sales Order','Invalid customer PO evidence');permittedEvidenceOrder(db,a,order.id);const e=commercialEvidenceMeta(db,a,id);ok(e.order_id===order.id&&e.purpose===purpose,purpose==='CustomerTimesheet'?'Invalid customer timesheet evidence':'Invalid customer PO evidence');return e;
}
export function validateCustomerPOEvidence(db,a,order,v){
 if(Object.hasOwn(v,'evidenceId'))validateCustomerEvidence(db,a,order,v.evidenceId,'CustomerPO');
}
export async function attachCommercialEvidence(db,a,v){
 permittedEvidenceOrder(db,a,v?.order);tradeNeeds(a,'Sales Order');
 const prepared=await prepareCommercialEvidence(v);
 return db.transaction(()=>{permittedEvidenceOrder(db,a,prepared.order);const r=storeCommercialEvidence(db,a,prepared);if(!r.replayed)audit(db,a,'commercial.evidence',r.id);return r;});
}
export async function readCommercialEvidence(db,a,id){
 const row=commercialEvidenceMeta(db,a,id);permittedEvidenceOrder(db,a,row.order_id);return {name:row.name,sha256:row.sha256,bytes:await commercialEvidenceBytes(db,a,row)};
}
export function invoiceTrade(db,a,v){
 actor(a);ok(allKeys(v,['requestId','order','date',...(Object.hasOwn(v,'printDetails')?['printDetails']:[]),...(Object.hasOwn(v,'evidenceId')?['evidenceId']:[])]),'Invalid order invoice input');
 const requestId=code(v.requestId),id=code(v.order),date=iso(v.date);
 return db.transaction(()=>{
  const order=tradeRow(db,a,id);ok(order&&['Sales Order','Purchase Order'].includes(order.kind)&&date>=order.date,'Unknown or future order');tradeNeeds(a,order.kind);
  validateCustomerPOEvidence(db,a,order,v);
  ok(!db.rows('SELECT 1 FROM w_fulfillment WHERE tenant=? AND order_id=?',a.tenant,id).length,'Order requires fulfillment-linked billing');
  ok(!db.rows('SELECT 1 FROM w_service_progress WHERE tenant=? AND order_id=?',a.tenant,id).length,'Order requires linked partial billing');
  const link=db.rows('SELECT * FROM w_trade_link WHERE tenant=? AND order_id=?',a.tenant,id)[0];
  if(link)ok(link.request_id===requestId,'Order already invoiced');
  const command=invoiceCommandForOrder(order,requestId,date,v.printDetails),orderCommand=JSON.parse(order.request_json),policy=company(db,a);

  const {calc}=tradeCalc(db,a,orderCommand,{...policy,open_from:order.date,open_to:order.date},{equipmentLookup:id=>orderCommand.layout?.find(r=>r.equipment?.id===id)?.equipment??null});
  ok(same(calc,JSON.parse(order.calculation_json)),'Original order calculation differs');
  if(!link&&order.kind==='Sales Order'){ok(!activityUsesProgress(orderCommand.activity),'Activity requires accepted progress billing');const equipmentLifecycle=serviceOrderLifecycle(db,a,order.id);if(orderEquipmentIds(order).length)ok(equipmentLifecycle.handover&&date>=equipmentLifecycle.handover.date,'Equipment order requires documented handover');ok(!equipmentLifecycle.closed,'Measured sales order is closed');ok(!orderCommand.lines.some(l=>measuredServiceUnit(l.billingUnit)),'Customer timesheet required for measured service billing');ok(!orderCommand.lines.some(l=>l.warehouse),'Sales order requires delivery before invoicing');}

  // A request previously used for any independent invoice must not be
  // attached retroactively to an order even if its content happens to match.
  if(!link)ok(!db.rows('SELECT 1 FROM w_request WHERE tenant=? AND request=?',a.tenant,requestId).length,'Document ID conflict');
  const result=issueInvoice(nested(db),a,command,order.kind==='Sales Order'?id:null);
  ok(same(result.calculation,JSON.parse(order.calculation_json)),'Original order calculation differs');
  if(link)ok(result.id===link.invoice_id,'Document ID conflict');
  else{if(order.kind==='Sales Order')consumeOrderReservation(db,a,order,date,result.id);db.run('INSERT INTO w_trade_link VALUES(?,?,?,?)',a.tenant,id,result.id,requestId);audit(db,a,'trade.invoice',id);}
  return result;
 });
}
function serviceProgressInput(v){
 ok(allKeys(v,['requestId','order','date','reference','lines',...(Object.hasOwn(v,'printDetails')?['printDetails']:[]),...(Object.hasOwn(v,'evidenceId')?['evidenceId']:[]),...(Object.hasOwn(v,'charges')?['charges']:[])])&&Array.isArray(v.lines)&&v.lines.length>0&&v.lines.length<=100&&(!Object.hasOwn(v,'charges')||Array.isArray(v.charges)&&v.charges.length>0&&v.lines.length+v.charges.length<=100),'Invalid service progress input');code(v.requestId);code(v.order);iso(v.date);ok(text(v.reference,120)===v.reference,'Invalid progress reference');
}
function serviceProgressPlan(db,a,order,v,c){
 if(order)validateLinkedPrintDetails(v,order.kind==='Sales Order'?'Sales Invoice':'Purchase Invoice');
 ok(['Sales Order','Purchase Order'].includes(order?.kind)&&v.date>=order.date&&v.date>=c.open_from&&v.date<=c.open_to,'Invalid service progress date or order');
 ok(!db.rows('SELECT 1 FROM w_trade_link WHERE tenant=? AND order_id=?',a.tenant,order.id).length,'Order has already been invoiced in full');
 const rows=db.rows('SELECT date,result FROM w_service_progress WHERE tenant=? AND order_id=? ORDER BY rowid',a.tenant,order.id);
 ok(rows.every(r=>r.date<=v.date),'Backdated progress billing');
 const original=JSON.parse(order.request_json),snapshot=JSON.parse(order.company_json);ok(snapshot.tax_bps===c.tax_bps,'Original order tax policy differs');
 const calc=JSON.parse(order.calculation_json),shown=JSON.parse(order.lines_json),items=selectedItemRows(db,a,[...original.lines,...(v.charges??[])]);
 const plan=planServiceProgress({kind:order.kind,date:order.date,invoiceDate:v.date,lines:original.lines,calculation:calc},v.lines,rows.map(r=>JSON.parse(r.result)),id=>{const i=items.find(x=>x.code===id);return i?{stock:!!i.stock}:null;});
 if(activityRequiresCompleteService(original.activity))ok(rows.length===0&&plan.remaining.every(n=>n===0),'Service completion billing requires full accepted consideration');
 const display=plan.lines.map((l,i)=>({...stripBillingUnit(shown[l.lineIndex]),quantity:'1',unitPrice:plan.invoiceLines[i].unitPrice,orderLineIndex:l.lineIndex,progressReference:v.reference,uom:'Milestone',...(l.measurement?{measurement:l.measurement}:{})}));
 if(v.charges){
  ok(order.kind==='Sales Order'&&plan.lines.some(l=>l.measurement),'Additional charges require measured sales work');
  const used=new Set(rows.flatMap(r=>(JSON.parse(r.result).charges??[]).map(x=>x.referenceKey)));
  const charges=v.charges.map(ch=>{ok(allKeys(ch,['item','netMinor','reference'])&&Number.isSafeInteger(ch.netMinor)&&ch.netMinor>0&&ch.netMinor<=1e12&&text(ch.reference,120)===ch.reference,'Invalid additional service charge');const i=items.find(x=>x.code===code(ch.item));ok(i&&!i.stock&&!original.lines.some(l=>l.item===ch.item),'Charge must use separate non-stock service item');const referenceKey=ch.reference.normalize('NFKC').toLowerCase();ok(!used.has(referenceKey),'Additional service charge reference already billed');used.add(referenceKey);return {...ch,referenceKey};});
  for(const ch of charges){const i=items.find(x=>x.code===ch.item),unitPrice=String(Math.floor(ch.netMinor/100))+'.'+String(ch.netMinor%100).padStart(2,'0');plan.invoiceLines.push({item:ch.item,quantity:'1',unitPrice});display.push({item:ch.item,name:i.name+' · '+ch.reference,quantity:'1',unitPrice,uom:'Unit'});plan.netMinor+=ch.netMinor;}
  ok(Number.isSafeInteger(plan.netMinor)&&plan.netMinor<=1e12,'Progress billing amount limit');plan.charges=charges;
 }
 return {plan,display};
}
// Bills, cancellations and milestone invoices of one order so far. Their tax is
// shared from the order, so the last bill closes the agreed total exactly.
function orderTaxBase(db,a,order){
 const calc=JSON.parse(order.calculation_json),used=db.rows("SELECT COALESCE(SUM(json_extract(d.result,'$.calculation.netMinor')),0) net,COALESCE(SUM(json_extract(d.result,'$.calculation.taxMinor')),0) tax FROM (SELECT doc id FROM w_fulfillment WHERE tenant=? AND order_id=? AND event='Bill' UNION ALL SELECT doc FROM w_fulfillment_credit WHERE tenant=? AND order_id=? UNION ALL SELECT invoice FROM w_service_progress WHERE tenant=? AND order_id=?) x JOIN p_doc d ON d.tenant=? AND d.id=x.id AND d.sealed=1",a.tenant,order.id,a.tenant,order.id,a.tenant,order.id,a.tenant)[0];
 return {baseNetMinor:calc.netMinor,baseTaxMinor:calc.taxMinor,priorNetMinor:used.net,priorTaxMinor:Math.max(0,used.tax)};
}
// Archived documents posted before exact shares keep the amounts they had.
const archivedShare=d=>!!JSON.parse(d.result).taxShare;
function saveServiceProgress(db,a,id,order,v,p){db.run('INSERT INTO w_service_progress VALUES(?,?,?,?,?,?,?)',a.tenant,id,order.id,v.date,v.requestId,v.reference,canonical({lines:p.lines,netMinor:p.netMinor,remaining:p.remaining,...(p.charges?{charges:p.charges}:{})}));}
export function issueServiceProgress(db,a,v,purchase=false){
 need(a,purchase?'purchasing':'sales');serviceProgressInput(v);
 return db.transaction(()=>{
  const order=tradeRow(db,a,v.order);ok(order?.kind===(purchase?'Purchase Order':'Sales Order')&&permittedDocument(db,a,v.order)&&branchScopeAllows(a,businessDocumentBranches(db,a,v.order)),'Permission denied');
  validateCustomerPOEvidence(db,a,order,v);const c=company(db,a),alloc=allocate(db,a,v.requestId,v,purchase?'PI':'SI',v.date);
  if(alloc.prior){const row=db.rows('SELECT g.order_id,d.result FROM w_service_progress g JOIN p_doc d ON d.tenant=g.tenant AND d.id=g.invoice WHERE g.tenant=? AND g.invoice=? AND d.sealed=1',a.tenant,alloc.id)[0];ok(row?.order_id===v.order,'Document ID conflict');return {...JSON.parse(row.result),replayed:true};}
  const equipmentLifecycle=serviceOrderLifecycle(db,a,order.id);if(orderEquipmentIds(order).length)ok(equipmentLifecycle.handover&&v.date>=equipmentLifecycle.handover.date,'Equipment order requires documented handover');ok(!equipmentLifecycle.closed,'Measured sales order is closed');
  const {plan,display}=serviceProgressPlan(db,a,order,v,c);
  for(const l of plan.lines)if(l.measurement){validateCustomerEvidence(db,a,order,l.measurement.evidenceId,'CustomerTimesheet');verifyServiceUsagePeriod(db,a,order,l.lineIndex,l.measurement);}
  const result=postReferenceInvoice(nested(db),{...authority(db,a,c,selectedItemRows(db,a,plan.invoiceLines)),taxBase:orderTaxBase(db,a,order)},{id:alloc.id,kind:purchase?'Purchase Invoice':'Sales Invoice',date:v.date,lines:plan.invoiceLines,discount:'0',included:false});
  ok(result.calculation.netMinor===plan.netMinor&&!result.stocks?.length&&!result.stock,'Invalid service progress invoice');
  record(db,a,v.requestId,alloc,JSON.parse(order.party_json),c,display,'progress.post');
  saveServiceProgress(db,a,alloc.id,order,v,plan);return result;
 });
}
// Orders prepare invoices; only a draft is posted, from the invoice register.
const draftIssuers={'trade-invoice':(db,a,v)=>issueAttributedWorkspaceDocument(db,a,'trade-invoice',v),'service-progress':(db,a,v)=>issueServiceProgress(db,a,v),'purchase-progress':(db,a,v)=>issueServiceProgress(db,a,v,true),fulfillment:(db,a,v)=>{ok(v.event==='Bill','Invalid invoice draft');return issueFulfillment(db,a,v);}};
const draftOrderAllowed=(db,a,id)=>permittedDocument(db,a,id)&&branchScopeAllows(a,businessDocumentBranches(db,a,id));
export function workspaceInvoiceDraft(db,a,v){
 actor(a);return changeInvoiceDraft(db,a,v,{issue:(store,who,path,command)=>draftIssuers[path](store,who,command),audit:(action,id)=>audit(db,a,action,id),now:isoNow,
  authorize:id=>{const order=tradeRow(db,a,code(id));ok(order&&['Sales Order','Purchase Order'].includes(order.kind)&&draftOrderAllowed(db,a,id),'Permission denied');tradeNeeds(a,order.kind);}});
}
export function workspaceInvoiceDraftPolicy(db,a,v){actor(a);return invoiceDraftPolicy(db,a.tenant,v);}
export function workspaceInvoiceDraftDetail(db,a,id,purchase=false){
 salesActor(a,purchase);const base=salesBase(db,a),d=invoiceDraftDetail(db,a.tenant,id),order=tradeRow(db,a,d.order);
 ok(order?.kind===(purchase?'Purchase Order':'Sales Order')&&draftOrderAllowed(db,a,d.order),'Permission denied');
 const due=JSON.parse(order.request_json).printDetails?.paymentDays,days=d.command.printDetails?.paymentDays??due;
 return {base,draft:{...d,orderTaxRateBps:JSON.parse(order.company_json).tax_bps,dueDate:Number.isSafeInteger(days)?new Date(Date.parse(d.date)+days*86400000).toISOString().slice(0,10):null}};
}
export function workspaceOpenInvoiceDrafts(db,a,purchase=false,matches=()=>true){salesActor(a,purchase);return openInvoiceDrafts(db,a.tenant,{purchase,allowed:id=>draftOrderAllowed(db,a,id)&&matches(id)});}
function orderBillingComplete(r,fulfillment,progress,ignoreMeasured=false){
 if(!['Sales Order','Purchase Order'].includes(r.kind))return false;if(r.invoice_id)return true;
 const original=JSON.parse(r.request_json).lines,calc=JSON.parse(r.calculation_json);
 return original.every((line,i)=>{
  if(line.warehouse){
   if(r.kind==='Purchase Order'&&calc.lines[i].netMinor===0){let received=0;for(const e of fulfillment)if(['Receive','Return'].includes(e.event))for(const l of e.lines??[])if(l.lineIndex===i)received+=(e.event==='Receive'?1:-1)*l.quantity;return received===Number(line.quantity);}
   let billed=0;for(const e of fulfillment){if(e.event==='Bill')for(const l of e.lines??[])if(l.lineIndex===i)billed+=l.quantity;if(e.event==='Credit')for(const l of e.allocations??[])if(l.orderLineIndex===i)billed-=l.quantity;}
   return billed===Number(line.quantity);
  }
  if(measuredServiceUnit(line.billingUnit))return ignoreMeasured;return progress.reduce((n,e)=>n+e.result.lines.filter(l=>l.lineIndex===i).reduce((s,l)=>s+l.netMinor,0),0)===calc.lines[i].netMinor;
 });
}
function tradeVisible(a,kind){return financial(a)||a.role==='sales'&&kind!=='Purchase Order'||a.role==='purchasing'&&kind==='Purchase Order';}
function tradeState(db,a,only=null){
 const fulfillment=new Map(),progress=new Map();
 for(const r of db.rows('SELECT order_id,invoice,date,reference,result FROM w_service_progress WHERE tenant=?'+(only?' AND order_id=?':'')+' ORDER BY rowid',a.tenant,...(only?[only]:[]))){const list=progress.get(r.order_id)??[];list.push({invoice:r.invoice,date:r.date,reference:r.reference,result:JSON.parse(r.result)});progress.set(r.order_id,list);}
 for(const f of db.rows('SELECT q.order_id,q.doc,q.date,q.event,q.result,q.original FROM (SELECT order_id,doc,date,event,result,NULL original FROM w_fulfillment WHERE tenant=? UNION ALL SELECT order_id,doc,date,\'Credit\' event,result,NULL original FROM w_fulfillment_credit WHERE tenant=? UNION ALL SELECT order_id,doc,date,\'Return\' event,result,original FROM w_fulfillment_return WHERE tenant=?) q JOIN w_audit e ON e.tenant=? AND e.entity=q.doc AND e.action IN(\'fulfillment.post\',\'fulfillment.bill\',\'fulfillment.credit\',\'fulfillment.return\')'+(only?' WHERE q.order_id=?':'')+' ORDER BY e.seq',a.tenant,a.tenant,a.tenant,a.tenant,...(only?[only]:[]))){
  const list=fulfillment.get(f.order_id)??[];list.push({doc:f.doc,date:f.date,event:f.event,...(f.original?{original:f.original}:{}),...JSON.parse(f.result)});fulfillment.set(f.order_id,list);
 }
 return db.rows('SELECT t.*,l.invoice_id,(SELECT q.id FROM w_trade q WHERE q.tenant=t.tenant AND q.original=t.id) next_order FROM w_trade_active t LEFT JOIN w_trade_link l ON l.tenant=t.tenant AND l.order_id=t.id WHERE t.tenant=?'+(only?' AND t.id=?':'')+' ORDER BY t.rowid DESC',a.tenant,...(only?[only]:[])).filter(r=>tradeVisible(a,r.kind)).map(r=>({id:r.id,...(r.kind==='Quotation'?{number:r.display_number,quoteState:r.quote_state}:{}),kind:r.kind,date:r.date,party:JSON.parse(r.party_json),lines:JSON.parse(r.lines_json),calculation:JSON.parse(r.calculation_json),original:r.original,linkedInvoice:r.invoice_id,linkedOrder:r.next_order,fulfillment:fulfillment.get(r.id)??[],progress:progress.get(r.id)??[],billingComplete:orderBillingComplete(r,fulfillment.get(r.id)??[],progress.get(r.id)??[])||r.kind==='Sales Order'&&!!db.rows("SELECT 1 FROM w_service_order_event WHERE tenant=? AND order_id=? AND event='Close'",a.tenant,r.id).length,command:JSON.parse(r.request_json),...(r.kind==='Quotation'&&only?{quoteVersion:quoteVersion(db,a,r.id).version,revisionNo:quoteVersion(db,a,r.id).revision_no,revisionHistory:db.rows('SELECT version,revision_no,actor,created FROM w_quote_revision WHERE tenant=? AND id=? ORDER BY version DESC LIMIT 50',a.tenant,r.id)}:{})}));
}

function reservationSum(db,a,where,args){
 return db.rows("SELECT COALESCE(SUM(CAST(json_extract(l.value,'$.change') AS INTEGER)),0) qty FROM w_reservation r,json_each(r.result,'$.lines') l WHERE r.tenant=? "+where,a.tenant,...args)[0].qty;
}
function totalReserved(db,a,item,warehouse,order=null){
 // The running total is written by the same transaction as each reservation event.
 if(order===null&&db.rows('SELECT complete FROM w_inventory_reserved_sync WHERE tenant=?',a.tenant)[0]?.complete)return db.rows('SELECT qty FROM w_inventory_reserved WHERE tenant=? AND item=? AND warehouse=?',a.tenant,item,warehouse)[0]?.qty??0;
 return reservationSum(db,a,"AND json_extract(l.value,'$.item')=? AND json_extract(l.value,'$.warehouse')=?"+(order===null?'':' AND r.order_id=?'),order===null?[item,warehouse]:[item,warehouse,order]);
}
function lineReserved(db,a,order,index){return reservationSum(db,a,"AND r.order_id=? AND json_extract(l.value,'$.lineIndex')=?",[order,index]);}
function liveBalance(db,a,item,warehouse){return db.rows('SELECT seq,balance_qty,balance_value,date FROM p_stock WHERE tenant=? AND item=? AND warehouse=? ORDER BY seq DESC LIMIT 1',a.tenant,item,warehouse)[0];}
function reservationBalance(db,a,item,warehouse){return {physical:liveBalance(db,a,item,warehouse)?.balance_qty??0,totalReserved:totalReserved(db,a,item,warehouse)};}
function guardInvoiceWithdrawal(db,a,lines,ownOrder,items=selectedItemRows(db,a,lines)){
 const moves=lines.flatMap(l=>{const item=items.find(x=>x.code===l.item);return item?.stock?[{item:l.item,warehouse:l.warehouse??item.warehouse,quantity:Number(l.quantity)}]:[];});
 assertReservedWithdrawal(moves,(i,w)=>reservationBalance(db,a,i,w),(i,w)=>ownOrder===null?0:totalReserved(db,a,i,w,ownOrder));
}
function guardStockWithdrawal(db,a,v){
 if(v.purpose==='Material Receipt')return;
 if(v.purpose==='Material Issue'){assertReservedWithdrawal(v.lines.map(l=>({item:l.item,warehouse:l.warehouse,quantity:Number(l.quantity)})),(i,w)=>reservationBalance(db,a,i,w));return;}
 // A transfer can withdraw stock arriving earlier in the same document.
 const running=new Map(),k=(i,w)=>i+'\0'+w;
 const state=(i,w)=>{const key=k(i,w);if(!running.has(key))running.set(key,reservationBalance(db,a,i,w));return running.get(key);};
 for(const l of v.lines){
  const q=Number(l.quantity);assertReservedWithdrawal([{item:l.item,warehouse:l.fromWarehouse,quantity:q}],state);
  state(l.item,l.fromWarehouse).physical-=q;state(l.item,l.toWarehouse).physical+=q;
 }
}
function reservationOrderLines(db,a,order){
 const lines=JSON.parse(order.request_json).lines,items=selectedItemRows(db,a,lines);return lines.map(l=>{const i=items.find(x=>x.code===l.item);return {...l,stock:!!i?.stock};});
}
function nextReservationId(db,a,date){
 const n=db.rows('SELECT COUNT(*) n FROM w_reservation WHERE tenant=? AND substr(date,1,4)=?',a.tenant,date.slice(0,4))[0].n+1;
 ok(n<=999999,'Workspace reservation limit reached');return 'RS-'+date.slice(0,4)+'-'+String(n).padStart(6,'0');
}
function reservationDate(db,a,order,date,c=company(db,a)){ok(iso(date)>=order.date&&date>=c.open_from&&date<=c.open_to,'Invalid reservation date');
 const last=db.rows('SELECT MAX(date) d FROM w_reservation WHERE tenant=? AND order_id=?',a.tenant,order.id)[0].d;ok(!last||date>=last,'Backdated reservation');
}
function insertReservation(db,a,order,v,lines,invoice=null){
 const id=nextReservationId(db,a,v.date),result={lines};
 db.run('INSERT INTO w_reservation VALUES(?,?,?,?,?,?,?,?,?,?,?)',a.tenant,id,v.requestId,order.id,v.date,v.event,canonical(v),canonical(result),invoice,a.login,isoNow());
 audit(db,a,v.event==='Consume'?'reservation.consume':'reservation.post',id);return {id,...result};
}
export function issueReservation(db,a,v){
 need(a,'sales');ok(allKeys(v,['requestId','order','date','event','lines'])&&['Reserve','Release'].includes(v.event)&&Array.isArray(v.lines),'Invalid reservation input');code(v.requestId);code(v.order);
 ok(!v.requestId.startsWith('CONSUME-'),'Invalid reserved request identifier');
 return db.transaction(()=>{
  const prior=db.rows('SELECT * FROM w_reservation WHERE tenant=? AND request_id=?',a.tenant,v.requestId)[0];
  if(prior){ok(prior.input===canonical(v),'Document ID conflict');return {id:prior.id,...JSON.parse(prior.result),replayed:true};}
  const order=tradeRow(db,a,v.order);ok(order?.kind==='Sales Order'&&!db.rows('SELECT 1 FROM w_trade_link WHERE tenant=? AND order_id=?',a.tenant,order.id).length&&!serviceOrderLifecycle(db,a,order.id).closed,'Invalid reservation order');
  reservationDate(db,a,order,v.date);
  const lines=planReservation(v.event,reservationOrderLines(db,a,order),v.lines,(i,w)=>{const b=liveBalance(db,a,i,w);ok(!b||v.date>=b.date,'Backdated reservation');return reservationBalance(db,a,i,w);},i=>lineReserved(db,a,order.id,i),i=>fulfillmentLineState(db,a,order.id,i).fulfilled);
  return insertReservation(db,a,order,v,lines);
 });
}
function consumeOrderReservation(db,a,order,date,invoiceId){
 const lines=planFullReservationConsumption(reservationOrderLines(db,a,order),i=>lineReserved(db,a,order.id,i));if(!lines.length)return;
 reservationDate(db,a,order,date);
 return insertReservation(db,a,order,{requestId:'CONSUME-'+invoiceId,order:order.id,date,event:'Consume',lines:lines.map(l=>({lineIndex:l.lineIndex,quantity:l.quantity}))},lines,invoiceId);
}
// Order completion is a physical event followed by independent fiscal
// billing. Sales stock orders require recorded delivery before billing;
// already-linked historical invoices remain replayable without stock duplication.
function fulfillmentLineState(db,a,order,index){
 const r=db.rows("SELECT COALESCE(SUM(CASE WHEN f.event<>'Bill' THEN CAST(json_extract(l.value,'$.quantity') AS INTEGER) ELSE 0 END),0) fulfilled,COALESCE(SUM(CASE WHEN f.event='Bill' THEN CAST(json_extract(l.value,'$.quantity') AS INTEGER) ELSE 0 END),0) billed FROM w_fulfillment f,json_each(f.result,'$.lines') l WHERE f.tenant=? AND f.order_id=? AND json_extract(l.value,'$.lineIndex')=?",a.tenant,order,index)[0];
 const reversed=db.rows("SELECT COALESCE(SUM(CAST(json_extract(l.value,'$.quantity') AS INTEGER)),0) qty FROM w_fulfillment_credit f,json_each(f.result,'$.allocations') l WHERE f.tenant=? AND f.order_id=? AND json_extract(l.value,'$.orderLineIndex')=?",a.tenant,order,index)[0].qty;
 const returned=db.rows("SELECT COALESCE(SUM(CAST(json_extract(l.value,'$.quantity') AS INTEGER)),0) qty FROM w_fulfillment_return f,json_each(f.result,'$.lines') l WHERE f.tenant=? AND f.order_id=? AND json_extract(l.value,'$.lineIndex')=?",a.tenant,order,index)[0].qty;
 ok(reversed>=0&&reversed<=r.billed&&returned>=0&&returned<=r.fulfilled&&r.billed-reversed<=r.fulfilled-returned,'Invalid credited or returned fulfillment balance');
 return {fulfilled:r.fulfilled-returned,billed:r.billed-reversed};
}
function fulfillmentInputs(v){
 ok(allKeys(v,['requestId','order','date','event','lines',...(v.event==='Bill'&&Object.hasOwn(v,'printDetails')?['printDetails']:[]),...(v.event==='Bill'&&Object.hasOwn(v,'evidenceId')?['evidenceId']:[])])&&['Deliver','Receive','Bill'].includes(v.event)&&Array.isArray(v.lines),'Invalid fulfillment input');code(v.requestId);code(v.order);iso(v.date);
}
function fulfillmentOrder(db,a,v){
 const order=tradeRow(db,a,v.order);
 ok(order&&['Sales Order','Purchase Order'].includes(order.kind)&&v.date>=order.date&&!db.rows('SELECT 1 FROM w_trade_link WHERE tenant=? AND order_id=?',a.tenant,order.id).length,'Invalid fulfillment order');
 ok(v.event==='Bill'||v.event===(order.kind==='Sales Order'?'Deliver':'Receive'),'Invalid fulfillment direction');
 if(v.event==='Bill')validateLinkedPrintDetails(v,order.kind==='Sales Order'?'Sales Invoice':'Purchase Invoice');
 return order;
}
// Aggregate immutable posted net by original order row including explicit
// billing cancellations. Never recompute a prior bill from its quantity.
function billedNetByOrderLine(db,a,order){
 const net=new Map();
 const add=(index,value)=>{ok(Number.isInteger(index)&&index>=0&&Number.isSafeInteger(value),'Invalid prior billed consideration');const n=(net.get(index)??0)+value;ok(Number.isSafeInteger(n),'Invalid cumulative billed consideration');net.set(index,n);};
 const bills=db.rows("SELECT f.result witness,d.result document FROM w_fulfillment f JOIN p_doc d ON d.tenant=f.tenant AND d.id=f.doc WHERE f.tenant=? AND f.order_id=? AND f.event='Bill' AND d.sealed=1",a.tenant,order);
 for(const row of bills){const w=JSON.parse(row.witness),c=JSON.parse(row.document).calculation;for(const [i,l] of w.lines.entries())add(l.lineIndex,c.lines[i].netMinor);}
 const credits=db.rows("SELECT f.result witness,d.result document FROM w_fulfillment_credit f JOIN p_doc d ON d.tenant=f.tenant AND d.id=f.doc WHERE f.tenant=? AND f.order_id=? AND d.sealed=1",a.tenant,order);
 for(const row of credits){const w=JSON.parse(row.witness),c=JSON.parse(row.document).calculation;for(const [i,l] of w.allocations.entries())add(l.orderLineIndex,c.lines[i].netMinor);}
 ok([...net.values()].every(n=>n>=0),'Invalid cumulative billed consideration');return net;
}
function fulfillmentPlan(db,a,c,order,v){
 const sales=order.kind==='Sales Order',original=JSON.parse(order.request_json),calc=JSON.parse(order.calculation_json),display=JSON.parse(order.lines_json),lines=reservationOrderLines(db,a,order);
 // Procurement receipt/billing uses the exact net cost fixed by the
 // immutable order, including document discounts and tax-exclusive value
 // of inclusive pricing. A fractional minor-unit valuation still needs
 // the native rational FIFO contract; do not round away the remainder.
 ok(lines.some(l=>l.stock),'Unsupported service fulfillment');
 if(!sales)ok(lines.every((l,i)=>!l.stock||Number.isSafeInteger(Number(l.quantity))&&calc.lines[i].netMinor>=0),'Invalid receipt valuation');
 const orderCompany=JSON.parse(order.company_json);ok(orderCompany.tax_bps===c.tax_bps,'Original order tax policy differs');
 const current=tradeCalc(db,a,original,{...c,open_from:order.date,open_to:order.date},{equipmentLookup:id=>original.layout?.find(r=>r.equipment?.id===id)?.equipment??null}).calc;
 ok(same(current,calc),'Original order calculation differs');
 ok(v.date>=c.open_from&&v.date<=c.open_to,'Posting period closed');
 const last=db.rows('SELECT MAX(date) d FROM (SELECT date FROM w_fulfillment WHERE tenant=? AND order_id=? UNION ALL SELECT date FROM w_fulfillment_credit WHERE tenant=? AND order_id=? UNION ALL SELECT date FROM w_fulfillment_return WHERE tenant=? AND order_id=?)',a.tenant,order.id,a.tenant,order.id,a.tenant,order.id)[0].d;ok(!last||v.date>=last,'Backdated fulfillment');
 const state=i=>fulfillmentLineState(db,a,order.id,i);
 const plan=v.event==='Bill'?planFulfillmentBilling(lines,v.lines,state):planPhysicalFulfillment(v.event,lines,v.lines,state);
 const shown=plan.map(x=>({...display[x.lineIndex],quantity:String(x.quantity),orderLineIndex:x.lineIndex,...(!sales&&(original.included||calc.discountMinor>0)?{unitPrice:(calc.lines[x.lineIndex].netRateMinor/100).toFixed(2)}:{})}));
 if(v.event!=='Bill'){
  const command={kind:sales?'Delivery Note':'Purchase Receipt',date:v.date,order:order.id,lines:plan.map(x=>{
   const base={lineIndex:x.lineIndex,item:x.item,warehouse:x.warehouse,quantity:String(x.quantity)};if(sales)return base;
   const ordered=Number(lines[x.lineIndex].quantity),net=calc.lines[x.lineIndex].netMinor;
   if(net%ordered===0)return {...base,rateMinor:net/ordered};
   let used=0;
   for(const f of db.rows("SELECT d.payload,d.result FROM w_fulfillment f JOIN p_doc d ON d.tenant=f.tenant AND d.id=f.doc WHERE f.tenant=? AND f.order_id=? AND f.event='Receive' AND d.sealed=1",a.tenant,order.id)){
    const p=JSON.parse(f.payload).command,r=JSON.parse(f.result);const i=p.lines.findIndex(l=>l.lineIndex===x.lineIndex);if(i>=0)used+=r.stocks[i].valueDiffMinor;
   }
   for(const f of db.rows("SELECT d.result FROM w_fulfillment_return f JOIN p_doc d ON d.tenant=f.tenant AND d.id=f.doc WHERE f.tenant=? AND f.order_id=? AND d.sealed=1",a.tenant,order.id))for(const l of JSON.parse(f.result).returnLines.filter(l=>l.lineIndex===x.lineIndex))used-=l.originalValueMinor;
   ok(Number.isSafeInteger(used)&&used>=0&&used<=net,'Invalid original receipt value history');
   const netMinor=allocateReceiptCost(ordered-state(x.lineIndex).fulfilled,net-used,x.quantity);
   return {...base,rateMinor:cumulativeMinor(netMinor,x.quantity,1),netMinor};
  })};
  return {plan,lines,shown,command,result:{lines:plan}};
 }
 // Deterministically allocate oldest unbilled physical row first. Distinct
 // order rows of the same SKU remain separate. Links are persisted exactly.
 const previous=db.rows('SELECT doc,event,result FROM w_fulfillment WHERE tenant=? AND order_id=? ORDER BY rowid',a.tenant,order.id).map(r=>({...r,result:JSON.parse(r.result)}));
 const credits=db.rows('SELECT result FROM w_fulfillment_credit WHERE tenant=? AND order_id=? ORDER BY rowid',a.tenant,order.id).flatMap(r=>JSON.parse(r.result).allocations);
 const returns=db.rows('SELECT original,result FROM w_fulfillment_return WHERE tenant=? AND order_id=? ORDER BY rowid',a.tenant,order.id).map(r=>({original:r.original,lines:JSON.parse(r.result).lines}));
 const allocations=plan.map(x=>{
  const used=new Map();for(const event of previous.filter(r=>r.event==='Bill'))for(const l of event.result.allocations??[])if(l.lineIndex===x.lineIndex)for(const k of l.links)used.set(k.doc,(used.get(k.doc)??0)+k.quantity);
  for(const c of credits)if(c.orderLineIndex===x.lineIndex)for(const k of c.links){const n=(used.get(k.doc)??0)-k.quantity;ok(n>=0,'Invalid historical billed credit quantity');used.set(k.doc,n);}
  let remaining=x.quantity;const links=[];
  for(const event of previous.filter(r=>r.event!=='Bill')){
   const source=event.result.lines.find(l=>l.lineIndex===x.lineIndex);if(!source)continue;
   const returned=returns.filter(r=>r.original===event.doc).reduce((n,r)=>n+(r.lines.find(l=>l.lineIndex===x.lineIndex)?.quantity??0),0);
   const available=source.quantity-(used.get(event.doc)??0)-returned;ok(available>=0,'Invalid fulfillment allocation history');
   const take=Math.min(available,remaining);if(take>0){links.push({doc:event.doc,quantity:take});remaining-=take;}if(!remaining)break;
  }
  ok(remaining===0,'Missing fulfillment source quantity');return {lineIndex:x.lineIndex,links};
 });
 ok(allocations.reduce((n,x)=>n+x.links.length,0)<=1000,'Workspace fulfillment billing link limit reached');
 const priced=sales&&(original.included||calc.discountMinor>0),priorNet=priced?billedNetByOrderLine(db,a,order.id):null,priceAllocation=priced?plan.map(x=>remainingConsideration({ordered:Number(lines[x.lineIndex].quantity),originalNetMinor:calc.lines[x.lineIndex].netMinor,billedQuantity:state(x.lineIndex).billed,billedNetMinor:priorNet.get(x.lineIndex)??0,quantity:x.quantity})):null;
 const command={kind:sales?'Sales Invoice':'Purchase Invoice',date:v.date,order:order.id,lines:shown.map(x=>({item:x.item,warehouse:x.warehouse,quantity:x.quantity,unitPrice:x.unitPrice})),allocations,...(priceAllocation?{priceAllocation}:{})};
 return {plan,lines,shown,command,result:{lines:plan,allocations,...(priceAllocation?{priceAllocation}:{})}};
}
function fulfillmentAuthority(db,a,c,order,create=true,{legacy=false}={}){
 const auth=authority(db,a,c,legacy?null:selectedItemRows(db,a,JSON.parse(order.request_json).lines));
 if(order.kind==='Sales Order')return {...auth,capabilities:[...auth.capabilities,'fulfillment:post','fulfillment:bill','fulfillment:credit','fulfillment:physical-return']};
 let clearing;
 if(create){
  clearing=ensureReceiptClearingAccount(nested(db),{tenant:a.tenant,login:a.login,capabilities:['chart:admin']});
  if(clearing.created)audit(db,a,'account.clearing',clearing.code);
 }else{
  const rows=db.rows("SELECT code,name FROM g_account WHERE tenant=? AND root='Liability' AND control='payable' AND code<>'2101'",a.tenant);
  ok(rows.length===1,'Missing receipt clearing account');clearing={label:rows[0].code+' - '+rows[0].name};
 }
 return {...auth,capabilities:[...auth.capabilities,'fulfillment:post','fulfillment:bill','fulfillment:credit','fulfillment:physical-return'],accounts:{...auth.accounts,stockReceivedNotBilled:clearing.label}};
}
function fulfillmentSeries(kind){return ({'Delivery Note':'DL','Purchase Receipt':'PR','Sales Invoice':'SI','Purchase Invoice':'PI'})[kind];}
function visibleFulfillmentResult(a,r){if(financial(a))return r;const {gl,stock,stocks,valueMinor,...safe}=r;return safe;}
function saveFulfillment(db,a,id,order,v,p){
 db.run('INSERT INTO w_fulfillment VALUES(?,?,?,?,?,?)',a.tenant,id,order.id,v.date,v.event,canonical(p.result));
}
export function issueFulfillment(db,a,v,{legacy=false}={}){
 actor(a);ok(can(a,'sales')||can(a,'purchasing'),'Permission denied');fulfillmentInputs(v);
 return db.transaction(()=>{
  const c=company(db,a),order=fulfillmentOrder(db,a,v);tradeNeeds(a,order.kind);validateCustomerPOEvidence(db,a,order,v);
  const kind=v.event==='Bill'?(order.kind==='Sales Order'?'Sales Invoice':'Purchase Invoice'):(v.event==='Deliver'?'Delivery Note':'Purchase Receipt');
  const alloc=allocate(db,a,v.requestId,v,fulfillmentSeries(kind),v.date);
  if(alloc.prior){
   const f=db.rows('SELECT * FROM w_fulfillment WHERE tenant=? AND doc=?',a.tenant,alloc.id)[0],d=db.rows('SELECT result,kind FROM p_doc WHERE tenant=? AND id=? AND sealed=1',a.tenant,alloc.id)[0];
   ok(f?.order_id===order.id&&f.event===v.event&&d?.kind===kind,'Document ID conflict');return visibleFulfillmentResult(a,{...JSON.parse(d.result),replayed:true});
  }
  ok(!serviceOrderLifecycle(db,a,order.id).closed,'Measured sales order is closed');
  const p=fulfillmentPlan(db,a,c,order,v),auth={...fulfillmentAuthority(db,a,c,order,true,{legacy}),...(v.event==='Bill'?{taxBase:orderTaxBase(db,a,order)}:{})};
  let consumed=[];
  if(v.event==='Deliver'){
   reservationDate(db,a,order,v.date);
   consumed=planDeliveryReservationConsumption(p.lines,p.plan,i=>lineReserved(db,a,order.id,i));
   const own=(item,w)=>consumed.filter(x=>x.item===item&&x.warehouse===w).reduce((n,x)=>n+x.quantity,0);
   assertReservedWithdrawal(p.plan,(i,w)=>reservationBalance(db,a,i,w),own);
  }
  const result=(v.event==='Bill'?postReferenceFulfillmentBilling:postReferencePhysicalFulfillment)(nested(db),auth,{id:alloc.id,...p.command});
  record(db,a,v.requestId,alloc,JSON.parse(order.party_json),JSON.parse(order.company_json),p.shown,v.event==='Bill'?'fulfillment.bill':'fulfillment.post');
  saveFulfillment(db,a,alloc.id,order,v,p);
  if(consumed.length)insertReservation(db,a,order,{requestId:'CONSUME-'+alloc.id,order:order.id,date:v.date,event:'Consume',lines:consumed.map(x=>({lineIndex:x.lineIndex,quantity:x.quantity}))},consumed,alloc.id);
  return visibleFulfillmentResult(a,result);
 });
}
// Explicit financial cancellation, not a physical goods return. This
// The operation is server-authorized and keeps the original physical stock
// document untouched; normal return endpoints remain separate.
function fulfillmentCreditInput(v){
 ok(allKeys(v,['requestId','original','date','lines','reason'])&&Array.isArray(v.lines)&&v.lines.length>0&&v.lines.length<=100&&v.lines.every(x=>allKeys(x,['originalLineIndex','quantity'])&&Number.isInteger(x.originalLineIndex)&&x.originalLineIndex>=0&&typeof x.quantity==='string'),'Invalid fulfillment credit input');
 code(v.requestId);code(v.original);iso(v.date);ok(text(v.reason,256)===v.reason,'Invalid credit reason');
}
function saveFulfillmentCredit(db,a,id,order,v,result){
 db.run('INSERT INTO w_fulfillment_credit VALUES(?,?,?,?,?,?)',a.tenant,id,v.original,order.id,v.date,canonical({allocations:result.creditAllocations,reason:v.reason}));
}
export function issueFulfillmentCredit(db,a,v,{legacy=false}={}){
 need(a,'return');fulfillmentCreditInput(v);
 return db.transaction(()=>{
  const c=company(db,a),origin=db.rows("SELECT * FROM w_fulfillment WHERE tenant=? AND doc=? AND event='Bill'",a.tenant,v.original)[0],m=meta(db,a,v.original);
  ok(origin&&m&&v.date>=origin.date,'Unknown fulfillment-linked invoice');
  const order=tradeRow(db,a,origin.order_id);ok(order&&['Sales Order','Purchase Order'].includes(order.kind),'Invalid fulfillment credit order');
  const alloc=allocate(db,a,v.requestId,v,order.kind==='Sales Order'?'CN':'DN',v.date);
  if(alloc.prior){
   const prior=db.rows('SELECT c.original,d.result FROM w_fulfillment_credit c JOIN p_doc d ON d.tenant=c.tenant AND d.id=c.doc WHERE c.tenant=? AND c.doc=? AND d.sealed=1',a.tenant,alloc.id)[0];
   ok(prior?.original===v.original,'Document ID conflict');return {...JSON.parse(prior.result),replayed:true};
  }
  const last=db.rows('SELECT MAX(date) d FROM (SELECT date FROM w_fulfillment WHERE tenant=? AND order_id=? UNION ALL SELECT date FROM w_fulfillment_credit WHERE tenant=? AND order_id=? UNION ALL SELECT date FROM w_fulfillment_return WHERE tenant=? AND order_id=?)',a.tenant,order.id,a.tenant,order.id,a.tenant,order.id)[0].d;
  ok(!last||v.date>=last,'Backdated fulfillment credit');
  const originalLines=JSON.parse(m.lines_json),shown=v.lines.slice().sort((x,y)=>x.originalLineIndex-y.originalLineIndex).map(l=>{const row=originalLines[l.originalLineIndex];ok(row,'Invalid original credit line');return {...row,quantity:l.quantity,originalLineIndex:l.originalLineIndex};});
  const result=postReferenceFulfillmentCredit(nested(db),fulfillmentAuthority(db,a,c,order,false,{legacy}),{id:alloc.id,date:v.date,original:v.original,lines:v.lines,reason:v.reason});
  record(db,a,v.requestId,alloc,JSON.parse(m.party_json),JSON.parse(m.company_json),shown,'fulfillment.credit');
  saveFulfillmentCredit(db,a,alloc.id,order,v,result);return result;
 });
}
// Physical return of available unbilled source quantities. Financial
// cancellation, physical movement, and payment allocation are distinct.
function physicalReturnInput(v){
 ok(allKeys(v,['requestId','original','date','lines','reason'])&&Array.isArray(v.lines)&&v.lines.length>0&&v.lines.length<=100&&v.lines.every(l=>allKeys(l,['lineIndex','quantity'])&&Number.isInteger(l.lineIndex)&&l.lineIndex>=0&&l.lineIndex<100&&Number.isSafeInteger(l.quantity)&&l.quantity>0),'Invalid physical return input');
 code(v.requestId);code(v.original);iso(v.date);ok(text(v.reason,256)===v.reason,'Invalid physical return reason');ok(new Set(v.lines.map(l=>l.lineIndex)).size===v.lines.length,'Duplicate physical return line');
}
function physicalReturnDisplay(m,v){
 const rows=JSON.parse(m.lines_json);
 return v.lines.slice().sort((x,y)=>x.lineIndex-y.lineIndex).map(l=>{const row=rows.find(x=>x.orderLineIndex===l.lineIndex);ok(row,'Invalid original physical return line');return {...row,quantity:String(l.quantity)};});
}
function physicalReturnWitness(result,v){return {lines:result.returnLines.map(l=>({lineIndex:l.lineIndex,quantity:l.quantity,returned:l.returned})),reason:v.reason};}
function savePhysicalReturn(db,a,id,order,v,result){
 db.run('INSERT INTO w_fulfillment_return VALUES(?,?,?,?,?,?)',a.tenant,id,v.original,order.id,v.date,canonical(physicalReturnWitness(result,v)));
}
export function issuePhysicalReturn(db,a,v,{legacy=false}={}){
 need(a,'return');physicalReturnInput(v);
 return db.transaction(()=>{
  const c=company(db,a),origin=db.rows("SELECT * FROM w_fulfillment WHERE tenant=? AND doc=? AND event IN('Deliver','Receive')",a.tenant,v.original)[0],m=meta(db,a,v.original);
  ok(origin&&m&&v.date>=origin.date,'Unknown original physical document');const order=tradeRow(db,a,origin.order_id);
  ok(order&&['Sales Order','Purchase Order'].includes(order.kind),'Invalid physical return order');
  const alloc=allocate(db,a,v.requestId,v,order.kind==='Sales Order'?'DR':'RR',v.date);
  if(alloc.prior){const row=db.rows('SELECT r.original,d.result FROM w_fulfillment_return r JOIN p_doc d ON d.tenant=r.tenant AND d.id=r.doc WHERE r.tenant=? AND r.doc=? AND d.sealed=1',a.tenant,alloc.id)[0];ok(row?.original===v.original,'Document ID conflict');return {...JSON.parse(row.result),replayed:true};}
  const last=db.rows('SELECT MAX(date) d FROM (SELECT date FROM w_fulfillment WHERE tenant=? AND order_id=? UNION ALL SELECT date FROM w_fulfillment_credit WHERE tenant=? AND order_id=? UNION ALL SELECT date FROM w_fulfillment_return WHERE tenant=? AND order_id=?)',a.tenant,order.id,a.tenant,order.id,a.tenant,order.id)[0].d;
  ok(!last||v.date>=last,'Backdated physical return');
  const shown=physicalReturnDisplay(m,v);
  // Returning supplier goods withdraws physical stock and cannot consume
  // reservations belonging to another customer's sales order.
  if(origin.event==='Receive')guardInvoiceWithdrawal(db,a,shown,null);
  const result=postReferencePhysicalReturn(nested(db),fulfillmentAuthority(db,a,c,order,false,{legacy}),{id:alloc.id,date:v.date,original:v.original,lines:v.lines,reason:v.reason});
  record(db,a,v.requestId,alloc,JSON.parse(m.party_json),JSON.parse(m.company_json),shown,'fulfillment.return');
  savePhysicalReturn(db,a,alloc.id,order,v,result);return result;
 });
}
function stockAuthority(db,a,c,differenceAccount,selected=null){
 const auth=authority(db,a,c,selected);if(differenceAccount===null)return {...auth,capabilities:[...auth.capabilities,'stock:post']};
 const id=code(differenceAccount),ac=db.rows('SELECT * FROM g_account WHERE tenant=? AND code=?',a.tenant,id)[0];
 ok(ac&&ac.active===1&&ac.root==='Expense'&&ac.control==='ordinary','Invalid stock difference account');
 return {...auth,capabilities:[...auth.capabilities,'stock:post'],accounts:{...auth.accounts,stockDifference:ac.code+' - '+ac.name}};
}
function stockInput(v){
 ok(allKeys(v,['requestId','date','purpose','differenceAccount','lines','memo'])&&['Material Receipt','Material Issue','Material Transfer'].includes(v.purpose)&&Array.isArray(v.lines)&&v.lines.length>0&&v.lines.length<=100,'Invalid stock entry input');
 code(v.requestId);iso(v.date);if(v.purpose==='Material Transfer')ok(v.differenceAccount===null,'Invalid transfer difference account');else code(v.differenceAccount);text(v.memo,256);
}
function stockDisplay(db,a,v,items=selectedItemRows(db,a,v.lines)){
 return v.lines.map(l=>{const item=items.find(x=>x.code===l.item);ok(item&&item.stock,'Unknown stock item');return {...l,name:item.name,uom:'Nos'};});
}
function internalStockParty(a){return {tenant:a.tenant,code:'INTERNAL',kind:'Internal',name:'حركة مخزون داخلية',vat:'',city:''};}
export function issueStockEntry(db,a,v,internalCount=false,{legacy=false}={}){
 need(a,'stockPost');stockInput(v);
 if(v.requestId.startsWith('MFG-')&&!internalCount)ok(!!db.rows('SELECT 1 FROM w_request WHERE tenant=? AND request=?',a.tenant,v.requestId).length,'Invalid reserved manufacturing request');
 if(v.requestId.startsWith('COUNT-')&&!internalCount)ok(!!db.rows('SELECT 1 FROM w_request WHERE tenant=? AND request=?',a.tenant,v.requestId).length,'Invalid reserved stock count request');
 return db.transaction(()=>{
  const c=company(db,a),items=legacy?null:selectedItemRows(db,a,v.lines),auth=stockAuthority(db,a,c,v.differenceAccount,items),display=stockDisplay(db,a,v,legacy?itemRows(db,a):items);
  const alloc=allocate(db,a,v.requestId,v,'SE',v.date);
  if(!alloc.prior)guardStockWithdrawal(db,a,v);
  const result=postReferenceStockEntry(nested(db),auth,{id:alloc.id,date:v.date,purpose:v.purpose,lines:v.lines});
  record(db,a,v.requestId,alloc,internalStockParty(a),c,display,'stock.post');return result;
 });
}
function stockCountInput(v){
 ok(allKeys(v,['requestId','date','differenceAccount','lines','memo'])&&Array.isArray(v.lines),'Invalid stock count input');
 code(v.requestId);iso(v.date);code(v.differenceAccount);text(v.memo,256);
}
function checkCountScope(db,a,item,warehouse){
 ok(db.rows('SELECT 1 FROM w_item WHERE tenant=? AND code=? AND stock=1 AND whole=1',a.tenant,item).length&&db.rows('SELECT 1 FROM w_warehouse WHERE tenant=? AND code=?',a.tenant,warehouse).length,'Unauthorized count stock or warehouse');
}
function countBalance(row){return row?{seq:row.seq,quantity:row.balance_qty,valueMinor:row.balance_value,date:row.date}:{seq:0,quantity:0,valueMinor:0,date:null};}
function countDocInput(v,id,purpose,lines){
 return {requestId:'COUNT-'+id+(purpose==='Material Receipt'?'-IN':'-OUT'),date:v.date,purpose,differenceAccount:v.differenceAccount,memo:'Count '+id,lines};
}
function nextCountId(db,a,date){
 const year=date.slice(0,4),n=db.rows('SELECT COUNT(*) n FROM w_count WHERE tenant=? AND substr(date,1,4)=?',a.tenant,year)[0].n+1;
 ok(n<=999999,'Workspace count document limit reached');
 return 'SC-'+year+'-'+String(n).padStart(6,'0');
}
export function issueStockCount(db,a,v,{legacy=false}={}){
 need(a,'stockPost');stockCountInput(v);
 return db.transaction(()=>{
  const input=canonical(v),prior=db.rows('SELECT * FROM w_count WHERE tenant=? AND request_id=?',a.tenant,v.requestId)[0];
  if(prior){ok(prior.input===input,'Document ID conflict');return {id:prior.id,...JSON.parse(prior.result),replayed:true};}
  const c=company(db,a);ok(v.date>=c.open_from&&v.date<=c.open_to,'Posting period closed');stockAuthority(db,a,c,v.differenceAccount,legacy?null:[]);
  const id=nextCountId(db,a,v.date);
  const plan=planStockCount(v.date,v.lines,(item,warehouse)=>{checkCountScope(db,a,item,warehouse);return countBalance(db.rows('SELECT seq,balance_qty,balance_value,date FROM p_stock WHERE tenant=? AND item=? AND warehouse=? ORDER BY seq DESC LIMIT 1',a.tenant,item,warehouse)[0]);});
  const receipt=plan.receiptLines.length?issueStockEntry(nested(db),a,countDocInput(v,id,'Material Receipt',plan.receiptLines),true,{legacy}):null;
  const issue=plan.issueLines.length?issueStockEntry(nested(db),a,countDocInput(v,id,'Material Issue',plan.issueLines),true,{legacy}):null;
  const result=finishStockCount(plan,receipt,issue);
  db.run('INSERT INTO w_count VALUES(?,?,?,?,?,?,?,?,?,?)',a.tenant,id,v.requestId,v.date,input,canonical(result),result.receiptDoc,result.issueDoc,a.login,isoNow());
  audit(db,a,'stock.count',id);return {id,...result};
 });
}
function canSee(a,kind){return financial(a)||a.role==='sales'&&['Sales Invoice','Sales Return','Sales Credit Note','Sales Debit Note','Delivery Note','Delivery Return'].includes(kind)||a.role==='purchasing'&&['Purchase Invoice','Purchase Return','Purchase Credit Note','Purchase Debit Note','Purchase Receipt','Purchase Receipt Return'].includes(kind);}
function docs(db,a,c,only=null){
 // These immutable document reads only need a scoped invoice-read grant;
 // the stock master is not part of the receivable/payable calculation.
 const auth={tenant:a.tenant,capabilities:['invoice:read']};
 return db.rows("SELECT d.id,d.kind,d.date,d.result,m.party_json,m.lines_json,m.actor,m.created,COALESCE(t.order_id,f.order_id,fc.order_id,fr.order_id,sp.order_id) order_id,sp.invoice progress_id,CASE WHEN EXISTS(SELECT 1 FROM ps_sale x WHERE x.tenant=d.tenant AND x.invoice=d.id) OR EXISTS(SELECT 1 FROM ps_refund x WHERE x.tenant=d.tenant AND x.credit=d.id) OR EXISTS(SELECT 1 FROM ps_payment x WHERE x.tenant=d.tenant AND x.id=d.id) OR EXISTS(SELECT 1 FROM ps_settlement x WHERE x.tenant=d.tenant AND x.document=d.id) OR EXISTS(SELECT 1 FROM ps_refund x,json_each(x.result,'$.payments') p WHERE x.tenant=d.tenant AND json_extract(p.value,'$.kind')='Credit' AND json_extract(p.value,'$.id')=d.id) THEN 'POS' ELSE 'Commercial' END channel FROM p_doc d JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id LEFT JOIN w_trade_link t ON t.tenant=d.tenant AND t.invoice_id=d.id LEFT JOIN w_fulfillment f ON f.tenant=d.tenant AND f.doc=d.id LEFT JOIN w_fulfillment_credit fc ON fc.tenant=d.tenant AND fc.doc=d.id LEFT JOIN w_fulfillment_return fr ON fr.tenant=d.tenant AND fr.doc=d.id LEFT JOIN w_service_progress sp ON sp.tenant=d.tenant AND sp.invoice=d.id WHERE d.tenant=? AND d.sealed=1"+(only?' AND d.id=?':'')+' ORDER BY d.rowid DESC',a.tenant,...(only?[only]:[])).filter(r=>canSee(a,r.kind)).map(r=>{
  const result=JSON.parse(r.result),note=['Sales Return','Purchase Return','Sales Credit Note','Purchase Credit Note'].includes(r.kind),invoice=['Sales Invoice','Purchase Invoice','Sales Debit Note','Purchase Debit Note'].includes(r.kind);
  return {id:r.id,kind:r.kind,date:r.date,channel:r.channel,party:JSON.parse(r.party_json),lines:JSON.parse(r.lines_json),calculation:result.calculation??null,outstanding:invoice?invoiceOutstanding(db,auth,r.id):note?referenceReturnBalance(db,auth,r.id):['Customer Advance','Supplier Advance'].includes(r.kind)?referenceAdvanceBalance(db,auth,r.id):null,original:result.original??result.ple?.invoice??null,gl:financial(a)?result.gl:[],stocks:financial(a)?result.stocks??(result.stock?[result.stock]:[]):[],amountMinor:r.kind==='Payment Entry'?Math.abs(result.ple.amountMinor):['Allocated Payment','Credit Allocation','Credit Refund','Customer Advance','Supplier Advance','Payment Reversal'].includes(r.kind)?result.amountMinor:null,paymentType:r.kind==='Payment Entry'?(result.paymentType??'Receive'):['Allocated Payment','Credit Allocation','Credit Refund','Customer Advance','Supplier Advance','Payment Reversal'].includes(r.kind)?result.direction:null,paymentAllocations:financial(a)?result.pleRows??[]:[],reversalReason:r.kind==='Payment Reversal'?result.reason:null,originalKind:r.kind==='Payment Reversal'?result.originalKind:null,commercialReference:r.order_id,fulfillmentLinked:!!result.billingOrder,progressLinked:!!r.progress_id,allocatedConsideration:!!(result.allocatedConsideration||result.purchaseConsideration),creditMode:result.creditMode??null,creditReason:result.creditMode||result.priceAdjustment?result.reason:null,priceAdjustment:!!result.priceAdjustment,stockCostAdjustment:!!result.stockCostAdjustment,costAllocation:financial(a)&&a.roleProfile?.costs!==false?result.costAllocation??[]:[],adjustmentLines:result.adjustmentLines??[],returnReason:['Delivery Return','Purchase Receipt Return'].includes(r.kind)?result.reason:null,stockPurpose:result.purpose??null,stockValueMinor:financial(a)&&['Stock Entry','Delivery Note','Purchase Receipt','Delivery Return','Purchase Receipt Return'].includes(r.kind)?result.valueMinor:null,stockMemo:r.kind==='Stock Entry'?JSON.parse(db.rows('SELECT payload FROM w_request WHERE tenant=? AND doc=?',a.tenant,r.id)[0].payload).memo:null,returnedLines:result.returnLink?.lines??[]};
 });
}
function accountingAuthority(a,c){
 return {tenant:a.tenant,login:a.login,capabilities:[...(can(a,'chartAdmin')?['chart:admin']:[]),...(can(a,'journal')?['journal:post']:[])],currency:c.currency,openFrom:c.open_from,openTo:c.open_to,hasSourcePostings:(db,t)=>!!db.rows('SELECT 1 FROM p_doc WHERE tenant=? LIMIT 1',t).length};
}
export function createWorkspaceAccount(db,a,v){
 need(a,'chartAdmin');return db.transaction(()=>{const result=addAccountingAccount(nested(db),accountingAuthority(a,company(db,a)),v);audit(db,a,'account.create',result);return result;});
}
export function postWorkspaceJournal(db,a,v,drawer=false){
 need(a,'journal');ok(drawer||!String(v?.requestId??'').startsWith('pos-drawer:'),'Reserved POS drawer journal request');return db.transaction(()=>{if(v?.kind==='Reversal')ok(!db.rows('SELECT 1 FROM ps_drawer WHERE tenant=? AND journal=?',a.tenant,v.original).length,'Use POS drawer correction for POS drawer transfers');if(v?.kind==='Reversal')ok(!db.rows('SELECT 1 FROM e_expense WHERE tenant=? AND id=?',a.tenant,v.original).length,'Expense must be reversed through its original document');if(v?.kind==='Reversal'){const protectedSource=protectedJournalSource(db,a,v.original);ok(!protectedSource,protectedSource==='fiscal close'?'Invalid reversal original: fiscal close':protectedSource?.startsWith('payroll')?'Payroll reversal must use the original payroll module':'Use the original module to correct source-linked journals');}const j=postGeneralJournal(nested(db),accountingAuthority(a,company(db,a)),v);if(!j.replayed)audit(db,a,'journal.post',j.id);return j;});
}
function accountingViewAuth(a){actor(a);ok(financial(a)&&hasModule(a,'accounting')&&!scopedBranch(a)&&a.roleProfile?.costs!==false&&a.roleProfile?.profits!==false,'Permission denied');}
export function workspaceAccountingView(db,a,v,all=false,options={}){accountingViewAuth(a);const c=company(db,a,false),base=salesBase(db,a);if(!c)return base;return {...base,accounting:{...accountingPage(db,a,c,v,all,options),...(v?.tab==='budgets'?{}:{tree:accountTreeState(db,a)})}};}
export function workspaceAccountGroup(db,a,v){need(a,'chartAdmin');return db.transaction(()=>{const r=reviseAccountGroup(nested(db),{...a,capabilities:['chart:admin']},v);if(!r.replayed)audit(db,a,'account.group',r.id);return r;});}
export function workspaceAccountAssignment(db,a,v){need(a,'chartAdmin');return db.transaction(()=>{const r=assignAccountGroup(nested(db),{...a,capabilities:['chart:admin']},v);if(!r.replayed)audit(db,a,'account.assign',r.id);return r;});}
export function workspaceBankBalance(db,a,v){accountingViewAuth(a);need(a,'accounting');ok(hasModule(a,'bank'),'Permission denied');return db.transaction(()=>{const r=saveBankBalance(nested(db),{...a,capabilities:['bank:write']},v);if(!r.replayed)audit(db,a,'bank.balance',r.id);return r;});}
export function workspaceReportingEvent(db,a,v){accountingViewAuth(a);need(a,'chartAdmin');return db.transaction(()=>{const r=saveReportingEvent(nested(db),{...a,capabilities:['chart:admin']},v);if(!r.replayed)audit(db,a,'account.reporting',r.id);return r;});}
export function saveWorkspaceFinancialBudget(db,a,v){accountingViewAuth(a);need(a,'accounting');ok(!a.roleProfile||a.roleProfile.operations.includes('journal'),'Permission denied');company(db,a);return db.transaction(()=>{const r=saveFinancialBudget(nested(db),{...a,capabilities:['budget:write']},v);if(!r.replayed)audit(db,a,'account.budget',r.id);return r;});}
export function workspaceFinancialAudit(db,a,v,all=false){accountingViewAuth(a);ok(['owner','accountant'].includes(a.role),'Permission denied');company(db,a);return financialAuditPage(db,a,v,all);}
export function workspaceAccountingDetail(db,a,v){accountingViewAuth(a);company(db,a);return accountingDetail(db,a,v);}
function expenseViewAllowed(a){actor(a);ok(financial(a)&&hasModule(a,'expenses')&&!scopedBranch(a),'Permission denied');}
const expenseOperation=(a,op)=>['owner','accountant'].includes(a.role)&&can(a,'journal')&&hasModule(a,'expenses')&&!scopedBranch(a)&&(!a.entitlement?.managed||a.entitlement.canWrite!==false)&&(!a.roleProfile||a.roleProfile.operations.includes(op));
function claimOperation(a,op){return hasModule(a,'expenses')&&!scopedBranch(a)&&['owner','accountant'].includes(a.role)&&(a.role==='owner'||!!a.roleProfile)&&(!a.roleProfile||a.roleProfile.operations.includes(op))&&(op==='claim-read'||expenseOperation(a,op));}
export function workspaceExpenseView(db,a,v,all=false){
 expenseViewAllowed(a);const base=salesBase(db,a);if(!base.company)return base;const c=base.company,claims=claimOperation(a,'claim-read'),view=expenseDirectory(db,a,c,['costs','report','types'].includes(v.tab)?{...v,tab:'direct',category:'All',type:'All',status:'All',mode:'All',query:''}:v,claims,v.tab==='report'||v.tab==='types'?false:all,v.tab==='report'||v.tab==='types');
 if(v.tab==='costs'){ok(claims&&!all,'Permission denied');view.query.tab='costs';}if(v.tab==='report'||v.tab==='types'){ok(v.tab!=='types'||!all,'Permission denied');view.query.tab=v.tab;view.rows=[];view.count=0;view.page=1;view.pages=1;}
 const capabilities={attach:expenseOperation(a,'expense-attach'),post:expenseOperation(a,'expense'),reverse:expenseOperation(a,'expense-reverse'),claims,submit:claims&&claimOperation(a,'claim-submit'),decide:claims&&claimOperation(a,'claim-decide'),pay:claims&&claimOperation(a,'claim-pay'),reversePay:claims&&claimOperation(a,'claim-pay-reverse'),void:claims&&claimOperation(a,'claim-void')};
 const accounts=(capabilities.post||capabilities.submit||capabilities.pay)?db.rows("SELECT code,name,root,control FROM g_account WHERE tenant=? AND active=1 AND ((root='Expense' AND control='ordinary' AND code<>'5101') OR (root='Asset' AND control IN('cash','bank')))",a.tenant):[];
 const control=claims?db.rows('SELECT account FROM h_claim_control WHERE tenant=?',a.tenant)[0]?.account??null:null;
 const payable=claims&&capabilities.decide?db.rows("SELECT a.code,a.name FROM g_account a WHERE a.tenant=? AND a.active=1 AND a.root='Liability' AND a.control='ordinary' AND ((? IS NOT NULL AND a.code=?) OR (? IS NULL AND NOT EXISTS(SELECT 1 FROM g_line l WHERE l.tenant=a.tenant AND l.account=a.code) AND NOT EXISTS(SELECT 1 FROM h_payroll_control h WHERE h.tenant=a.tenant AND h.account=a.code))) ORDER BY a.code",a.tenant,control,control,control):[];
 const employees=(capabilities.post||claims&&capabilities.submit||v.tab==='costs')?employeeDirectory(db,{...a,capabilities:['hr:read']},view.query.to).map(x=>({id:x.id,number:x.number,name:x.name,department:x.department,status:x.status})):[];
 const employeeCosts=v.tab==='costs'&&claims?employeeCostSummary(db,a,view.query,claims,payrollReadOperation(a)):null;
 const controls=capabilities.post?db.rows("SELECT a.code,a.name,CASE WHEN a.root='Asset' THEN 'Prepaid' ELSE 'Accrued' END kind FROM g_account a WHERE a.tenant=? AND a.active=1 AND a.control='ordinary' AND a.root IN('Asset','Liability') AND (EXISTS(SELECT 1 FROM e_expense_control c WHERE c.tenant=a.tenant AND c.account=a.code) OR (NOT EXISTS(SELECT 1 FROM g_line l WHERE l.tenant=a.tenant AND l.account=a.code) AND NOT EXISTS(SELECT 1 FROM h_payroll_control x WHERE x.tenant=a.tenant AND x.account=a.code) AND NOT EXISTS(SELECT 1 FROM h_claim_control x WHERE x.tenant=a.tenant AND x.account=a.code) AND NOT EXISTS(SELECT 1 FROM a_asset_control x WHERE x.tenant=a.tenant AND x.account=a.code))) ORDER BY a.code",a.tenant):[];
 const types=expenseTypeDirectory(db,a);
 return {...base,expenses:{...view,capabilities,accounts,payable,control,employees,employeeCosts,types,controls}};
}
export function workspaceExpenseDetail(db,a,v){
 expenseViewAllowed(a);ok(allKeys(v,['kind','id'])&&['direct','claim'].includes(v.kind),'Invalid expense detail');code(v.id);const c=company(db,a);
 const ledger=hasModule(a,'accounting')&&(!a.roleProfile||a.roleProfile.costs!==false&&a.roleProfile.profits!==false);
 if(v.kind==='direct'){const e=db.rows('SELECT * FROM e_expense WHERE tenant=? AND id=?',a.tenant,v.id)[0];ok(e,'Unknown expense');const reversal=db.rows('SELECT * FROM e_reversal WHERE tenant=? AND original=?',a.tenant,e.id)[0]??null;return {kind:'direct',id:e.id,attachments:expenseAttachmentList(db,a,'direct',e.id),canAttach:expenseOperation(a,'expense-attach'),details:JSON.parse(e.input),calculation:JSON.parse(e.result),actor:e.actor,created:e.created,reversal:reversal?{id:reversal.id,details:JSON.parse(reversal.input),actor:reversal.actor,created:reversal.created}:null,journal:ledger?readJournal(db,a,e.id):null,correctedBy:db.rows("SELECT id FROM e_expense WHERE tenant=? AND json_extract(input,'$.corrects')=?",a.tenant,e.id)[0]?.id??null,canCorrect:!!reversal&&expenseOperation(a,'expense')&&!db.rows("SELECT 1 FROM e_expense WHERE tenant=? AND json_extract(input,'$.corrects')=?",a.tenant,e.id).length,lifecycle:expenseLifecycleState(db,a,e),canLifecycle:expenseOperation(a,'expense'),canLifecycleReverse:expenseOperation(a,'expense-reverse'),canReverse:!reversal&&canReverseExpense(db,a,e)&&expenseOperation(a,'expense-reverse')};}
 ok(claimOperation(a,'claim-read'),'Permission denied');const e=db.rows('SELECT * FROM h_claim WHERE tenant=? AND id=?',a.tenant,v.id)[0];ok(e,'Unknown claim');const decision=db.rows('SELECT * FROM h_claim_decision WHERE tenant=? AND claim=?',a.tenant,e.id)[0]??null,voided=db.rows('SELECT * FROM h_claim_void WHERE tenant=? AND claim=?',a.tenant,e.id)[0]??null,payments=db.rows('SELECT p.*,r.id reversedBy,r.input correction,r.actor reversalActor,r.created reversalCreated FROM h_claim_payment p LEFT JOIN h_claim_payment_reversal r ON r.tenant=p.tenant AND r.original=p.id WHERE p.tenant=? AND p.claim=? ORDER BY p.id',a.tenant,e.id).map(p=>({id:p.id,amount:p.amount,details:JSON.parse(p.input),actor:p.actor,created:p.created,reversedBy:p.reversedBy??null,correction:p.correction?JSON.parse(p.correction):null,reversalActor:p.reversalActor??null,reversalCreated:p.reversalCreated??null}));
 const batchId=decision?.request&&/^BCL-\d{8}-\d{3}$/.test(decision.request)?db.rows('SELECT id FROM h_claim_batch WHERE tenant=? AND id=?',a.tenant,decision.request.slice(0,-4))[0]?.id??null:null;
 const remaining=decision?.kind==='Approve'&&!voided?JSON.parse(e.result).amountMinor-payments.reduce((n,p)=>n+(p.reversedBy?0:p.amount),0):null;
 return {kind:'claim',id:e.id,attachments:expenseAttachmentList(db,a,'claim',e.id),canAttach:claimOperation(a,'claim-attach'),details:JSON.parse(e.input),calculation:JSON.parse(e.result),actor:e.actor,created:e.created,decision:decision?{kind:decision.kind,journal:decision.journal,details:JSON.parse(decision.input),actor:decision.actor,created:decision.created,batchId}:null,voided:voided?{id:voided.id,details:JSON.parse(voided.input),actor:voided.actor,created:voided.created}:null,payments,journal:ledger&&decision?.kind==='Approve'&&decision.journal?readJournal(db,a,decision.journal):null,remainingMinor:remaining,canDecide:!decision&&claimOperation(a,'claim-decide'),canPay:remaining>0&&claimOperation(a,'claim-pay'),correctedBy:db.rows("SELECT id FROM h_claim WHERE tenant=? AND json_extract(input,'$.corrects')=?",a.tenant,e.id)[0]?.id??null,canCorrect:(decision?.kind==='Reject'||!!voided)&&claimOperation(a,'claim-submit')&&!db.rows("SELECT 1 FROM h_claim WHERE tenant=? AND json_extract(input,'$.corrects')=?",a.tenant,e.id).length,canReversePayment:!voided&&claimOperation(a,'claim-pay-reverse'),canVoid:remaining!==null&&payments.every(p=>p.reversedBy)&&claimOperation(a,'claim-void')};
}
export async function addWorkspaceExpenseAttachment(db,a,input){
 expenseViewAllowed(a);const prepared=await prepareExpenseAttachment(input);
 return db.transaction(()=>{ok(prepared.kind==='direct'?expenseOperation(a,'expense-attach'):claimOperation(a,'claim-attach'),'Permission denied');workspaceExpenseDetail(db,a,{kind:prepared.kind,id:prepared.source});const r=storeExpenseAttachment(db,a,prepared);if(!r.replayed)audit(db,a,'expense.attachment',r.row.id);return r;});
}
export async function readWorkspaceExpenseAttachment(db,a,idValue){
 expenseViewAllowed(a);ok(!a.roleProfile||a.roleProfile.operations.includes('expense-attachment'),'Permission denied');const r=expenseAttachmentRead(db,a,idValue);if(r.source_kind==='claim')ok(claimOperation(a,'claim-read'),'Permission denied');const bytes=await attachmentBytes(r);return {name:r.name,mime:r.mime,bytes,sha256:r.sha256};
}
function expenseAuthority(a,c){const auth=accountingAuthority(a,c);return {...auth,capabilities:[...auth.capabilities,'expense:post']};}
function workspaceExpenseMutation(db,a,v,operation,action){
 need(a,'journal');ok(expenseOperation(a,action==='expense.post'?'expense':'expense-reverse'),'Permission denied');const c=company(db,a);
 return db.transaction(()=>{if(action==='expense.post')guardDirectExpenseTypes(db,a,v);const r=operation(nested(db),expenseAuthority(a,c),v);if(!r.replayed){audit(db,a,'journal.post',r.id);audit(db,a,action,r.id);}return r;});
}
export function workspaceExpenseTypeSave(db,a,v){expenseViewAllowed(a);ok(a.role==='owner'&&(!a.entitlement?.managed||a.entitlement.canWrite),'Permission denied');return db.transaction(()=>{const r=saveExpenseType(nested(db),a,v);if(!r.replayed)audit(db,a,'expense.type',r.account+':'+r.revision);return r;});}
export function issueWorkspaceExpense(db,a,v){return workspaceExpenseMutation(db,a,v,postDirectExpense,'expense.post');}
export function workspaceExpenseLifecycle(db,a,v){need(a,'journal');ok(expenseOperation(a,v?.kind==='Reverse'?'expense-reverse':'expense'),'Permission denied');const c=company(db,a);return db.transaction(()=>{const r=postExpenseLifecycle(nested(db),expenseAuthority(a,c),v);if(!r.replayed){audit(db,a,'journal.post',r.id);audit(db,a,'expense.lifecycle',r.id);}return r;});}
export function reverseWorkspaceExpense(db,a,v){return workspaceExpenseMutation(db,a,v,reverseDirectExpense,'expense.reverse');}
export function readWorkspaceExpenses(db,a){expenseViewAllowed(a);return expenseState(db,expenseAuthority(a,company(db,a)));}
function hrAuthority(a){actor(a);ok(a.role==='owner','Permission denied');return {...a,capabilities:['hr:admin','hr:read']};}
const hrReadOperation=(a,op)=>!scopedBranch(a)&&hasModule(a,'hr')&&(a.role==='owner'||!!a.roleProfile&&['accountant','viewer'].includes(a.role))&&(!a.roleProfile||a.roleProfile.operations.includes(op));
const hrWriteOperation=(a,op)=>hrReadOperation(a,'hr-read')&&hrReadOperation(a,op)&&['owner','accountant'].includes(a.role)&&(!a.entitlement?.managed||a.entitlement.canWrite!==false);
function workspaceHRAuthority(a,op,write=false){actor(a);ok(write?hrWriteOperation(a,op):hrReadOperation(a,op)&&hrReadOperation(a,'hr-read'),'Permission denied');return {...a,capabilities:write?['hr:admin','hr:read']:['hr:read']};}
export function workspaceHRView(db,a,v,all=false){workspaceHRAuthority(a,'hr-read');const base=salesBase(db,a);if(!base.company)return base;const capabilities={hire:hrWriteOperation(a,'hr-hire'),profile:hrWriteOperation(a,'hr-profile'),profileCorrection:hrWriteOperation(a,'hr-profile-correct'),salary:hrReadOperation(a,'hr-compensation-read'),compensation:hrWriteOperation(a,'hr-compensation')&&hrReadOperation(a,'hr-compensation-read'),compensationCorrection:hrWriteOperation(a,'hr-compensation-correct')&&hrReadOperation(a,'hr-compensation-read'),attendance:hrReadOperation(a,'attendance-read'),recordAttendance:hrWriteOperation(a,'attendance'),batchAttendance:hrWriteOperation(a,'attendance-batch'),records:hrReadOperation(a,'hr-record-read'),recordWrite:hrWriteOperation(a,'hr-record-save')&&hrReadOperation(a,'hr-record-read'),files:hrReadOperation(a,'hr-file-read'),fileWrite:hrWriteOperation(a,'hr-file-save')&&hrReadOperation(a,'hr-file-read'),leave:hrReadOperation(a,'leave-read'),leavePolicy:hrReadOperation(a,'leave-read')&&hrReadOperation(a,'leave-policy-read'),leaveCategoryWrite:hrReadOperation(a,'leave-policy-read')&&hrWriteOperation(a,'leave-policy-save'),leaveQuotaWrite:hrReadOperation(a,'leave-policy-read')&&hrWriteOperation(a,'leave-quota-save'),leaveSubmit:hrWriteOperation(a,'leave-submit')&&hrReadOperation(a,'leave-read'),leaveDecide:hrWriteOperation(a,'leave-decide')&&hrReadOperation(a,'leave-read'),leaveRevoke:hrWriteOperation(a,'leave-revoke')&&hrReadOperation(a,'leave-read')};return {...base,hr:{...hrDirectoryView(db,a,v,all),capabilities,configuredLeaveKinds:configuredLeaveKinds(db,a),...(capabilities.records?{expiry:hrExpirySummary(db,a,v.date??new Date(Date.now()+10800000).toISOString().slice(0,10),v.expiryPage??1)}:{})}};}
export function workspaceHRDetail(db,a,v){workspaceHRAuthority(a,'hr-read');company(db,a);const result=hrEmployeeDetail(db,a,v,hrReadOperation(a,'hr-compensation-read'),hasModule(a,'payroll')&&(a.role==='owner'||a.roleProfile?.operations.includes('payroll-read')),claimOperation(a,'claim-read'));const privateAccess=hrReadOperation(a,'hr-record-read'),fileAccess=hrReadOperation(a,'hr-file-read'),h=privateAccess||fileAccess?hrPrivateRecords(db,a,v.id):null;return {...result,...(privateAccess?{privateHistory:h.history}:{}),...(fileAccess?{files:h.files}:{}),canRecord:privateAccess&&hrWriteOperation(a,'hr-record-save'),canFile:fileAccess&&hrWriteOperation(a,'hr-file-save')};}
export function workspaceHROrganization(db,a,v){workspaceHRAuthority(a,'hr-read');company(db,a);ok(allKeys(v,['employee','date','page']),'Invalid organization query');const person=organizationPerson(db,a,v.employee,iso(v.date));ok(person,'Unknown employee');return {...hrOrganizationView(db,a,v.employee,v.date,v.page),person,canEdit:hrWriteOperation(a,'hr-profile')&&person.status==='Active'&&v.date===new Date(Date.now()+10800000).toISOString().slice(0,10)};}
export function saveWorkspaceHROrganization(db,a,v){const auth=workspaceHRAuthority(a,'hr-profile',true);company(db,a);const today=new Date(Date.now()+10800000).toISOString().slice(0,10);return db.transaction(()=>{const old=db.rows('SELECT 1 FROM h_org_event WHERE tenant=? AND request=?',a.tenant,v?.requestId??'')[0];if(!old){ok(organizationPerson(db,a,v?.employee,today)?.status==='Active','Employee must be active');if(v?.manager)ok(organizationPerson(db,a,v.manager,today)?.status==='Active','Reporting manager must be active');}const r=saveHROrganization(nested(db),auth,v);if(!r.replayed)audit(db,a,'hr.organization',r.id);return r;});}
export function workspaceHRAttendanceView(db,a,v,all=false){workspaceHRAuthority(a,'attendance-read');company(db,a);if(v.employee)ok(db.rows('SELECT 1 FROM h_employee WHERE tenant=? AND id=?',a.tenant,v.employee).length,'Unknown employee');return hrAttendanceView(db,a,v,all);}
export function workspaceHRCommandStatus(db,a,v){workspaceHRAuthority(a,'hr-read');ok(allKeys(v,['path','requests'])&&Array.isArray(v.requests)&&v.requests.length>0&&v.requests.length<=100&&new Set(v.requests).size===v.requests.length,'Invalid HR command status');const table={'hr-hire':'h_profile','hr-profile':'h_profile','hr-profile-correct':'h_profile_correction','hr-compensation':'h_compensation','hr-compensation-correct':'h_compensation_correction','hr-record-save':'h_employee_record','hr-org-save':'h_org_event','leave-submit':'h_leave_request','leave-decide':'h_leave_decision','leave-revoke':'h_leave_revoke','leave-policy-save':'h_leave_category','leave-quota-save':'h_leave_quota',attendance:'h_day','attendance-batch':'h_day'}[v.path];ok(table&&(v.path!=='hr-record-save'||hrReadOperation(a,'hr-record-read'))&&(v.path==='attendance-batch'||v.requests.length===1),'Invalid HR command path');for(const r of v.requests)code(r);const result=v.requests.map(r=>db.rows('SELECT 1 found FROM '+table+' WHERE tenant=? AND request=? AND actor=?',a.tenant,r,a.login)[0]??null),found=result.filter(Boolean).length;ok(found===0||found===result.length,'Invalid partial HR command evidence');return {state:found?'Committed':'NotFound',count:found};}
export function workspaceLeavePolicy(db,a,v){workspaceHRAuthority(a,'leave-policy-read');ok(hrReadOperation(a,'leave-read'),'Permission denied');company(db,a);return leavePolicyState(db,{...a,capabilities:['leave:read']},v);}
function workspaceLeavePolicyMutation(db,a,v,path,op,action){workspaceHRAuthority(a,path,true);ok(hrReadOperation(a,'leave-read')&&hrReadOperation(a,'leave-policy-read'),'Permission denied');company(db,a);return db.transaction(()=>{const r=op(nested(db),{...a,capabilities:['leave:policy']},v);if(!r.replayed)audit(db,a,action,action==='hr.leave-category'?r.code+':'+r.revision:r.employee+':'+r.category+':'+r.year+':'+r.revision);return r;});}
export function saveWorkspaceLeaveCategory(db,a,v){return workspaceLeavePolicyMutation(db,a,v,'leave-policy-save',saveLeaveCategory,'hr.leave-category');}
export function saveWorkspaceLeaveQuota(db,a,v){return workspaceLeavePolicyMutation(db,a,v,'leave-quota-save',saveLeaveQuota,'hr.leave-quota');}
export function workspaceLeaveDirectory(db,a,v){workspaceHRAuthority(a,'leave-read');company(db,a);return {...leaveDirectory(db,a,v),categories:leavePolicyState(db,{...a,capabilities:['leave:read']},{employee:null,year:new Date(Date.now()+10800000).toISOString().slice(0,4)}).categories.map(c=>({code:c.code,details:{nameAr:c.details.nameAr,nameEn:c.details.nameEn,kind:c.details.kind,enabled:c.details.enabled,tracked:c.details.tracked}}))};}
function workspaceLeaveMutation(db,a,v,path,op,action){workspaceHRAuthority(a,path,true);ok(hrReadOperation(a,'leave-read'),'Permission denied');company(db,a);return db.transaction(()=>{const auth={...a,capabilities:[path==='leave-submit'?'leave:write':'leave:approve']},r=op(nested(db),auth,v);if(!r.replayed){for(const day of r.attendance??[])audit(db,a,'hr.attendance',day.employee+':'+day.date+':'+day.revision);audit(db,a,action,r.id??r.leave_id);}return r;});}
export function submitWorkspaceLeave(db,a,v){return workspaceLeaveMutation(db,a,v,'leave-submit',submitLeave,'hr.leave.submit');}
export function decideWorkspaceLeave(db,a,v){return workspaceLeaveMutation(db,a,v,'leave-decide',decideLeave,'hr.leave.decision');}
export function revokeWorkspaceLeave(db,a,v){return workspaceLeaveMutation(db,a,v,'leave-revoke',revokeLeave,'hr.leave.revoke');}
export function saveWorkspaceHRRecord(db,a,v){workspaceHRAuthority(a,'hr-record-save',true);ok(hrReadOperation(a,'hr-record-read'),'Permission denied');company(db,a);return db.transaction(()=>{const r=saveHRRecord(nested(db),a,v);if(!r.replayed)audit(db,a,'hr.record',r.employee+':'+r.revision);return r;});}
export async function addWorkspaceHRFile(db,a,v){workspaceHRAuthority(a,'hr-file-save',true);ok(hrReadOperation(a,'hr-file-read'),'Permission denied');company(db,a);const prepared=await prepareHRAttachment(v);return db.transaction(()=>{const r=saveHRAttachment(nested(db),a,prepared);if(!r.replayed)audit(db,a,'hr.attachment',r.row.id);return r;});}
export async function readWorkspaceHRFile(db,a,id){workspaceHRAuthority(a,'hr-file-read');return readHRAttachment(db,a,id);}
export function workspaceHRAttendanceHistory(db,a,v){workspaceHRAuthority(a,'attendance-read');ok(allKeys(v,['employee','date']),'Invalid attendance history');code(v.employee);iso(v.date);return db.rows('SELECT revision,input,actor,created FROM h_day WHERE tenant=? AND employee=? AND date=? ORDER BY revision DESC',a.tenant,v.employee,v.date).map(({input,...r})=>({...r,details:JSON.parse(input)}));}

function workspaceHRMutation(db,a,v,op,action){
 const auth=workspaceHRAuthority(a,{'hr.hire':'hr-hire','hr.profile':'hr-profile','hr.profile-correction':'hr-profile-correct','hr.compensation':'hr-compensation','hr.compensation-correction':'hr-compensation-correct'}[action],true);if(['hr.compensation','hr.compensation-correction'].includes(action))ok(hrReadOperation(a,'hr-compensation-read'),'Permission denied');company(db,a);
 return db.transaction(()=>{const row=op(nested(db),auth,v);if(!row.replayed)audit(db,a,action,row.employee+':'+(action==='hr.profile-correction'?row.profile_revision+':'+row.revision:action==='hr.compensation-correction'?row.effective+':'+row.revision:row.revision??row.effective));return row;});
}
export function hireWorkspaceEmployee(db,a,v){return workspaceHRMutation(db,a,v,hireEmployee,'hr.hire');}
export function updateWorkspaceEmployment(db,a,v){return workspaceHRMutation(db,a,v,updateEmployment,'hr.profile');}
export function correctWorkspaceEmployment(db,a,v){return workspaceHRMutation(db,a,v,correctEmployment,'hr.profile-correction');}
export function setWorkspaceCompensation(db,a,v){return workspaceHRMutation(db,a,v,setCompensation,'hr.compensation');}
export function correctWorkspaceCompensation(db,a,v){return workspaceHRMutation(db,a,v,correctCompensation,'hr.compensation-correction');}
export function readWorkspaceHR(db,a,v){const auth=workspaceHRAuthority(a,'hr-read');company(db,a);ok(allKeys(v,['date']),'Invalid HR query');const rows=employeeDirectory(db,auth,iso(v.date));return hrReadOperation(a,'hr-compensation-read')?rows:rows.map(({compensation,...r})=>r);}
function verifyManualAttendancePolicy(db,a,v){const old=typeof v?.requestId==='string'&&db.rows('SELECT 1 FROM h_day WHERE tenant=? AND request=?',a.tenant,v.requestId).length;if(!old){ok(typeof v?.requestId==='string'&&!/^(LVAP|LVRV):/.test(v.requestId),'Reserved leave attendance request');ok(!configuredLeaveKinds(db,a).includes(v.status),'Record configured leave through the leave request workflow');}}
export function recordWorkspaceAttendance(db,a,v){
 const auth=workspaceHRAuthority(a,'attendance',true);company(db,a);
 return db.transaction(()=>{verifyManualAttendancePolicy(db,a,v);const r=recordAttendance(nested(db),auth,v);if(!r.replayed)audit(db,a,'hr.attendance',r.employee+':'+r.date+':'+r.revision);return r;});
}
export function batchWorkspaceAttendance(db,a,v){
 const auth=workspaceHRAuthority(a,'attendance-batch',true);company(db,a);ok(allKeys(v,['entries']),'Invalid attendance batch');
 return db.transaction(()=>{ok(Array.isArray(v.entries),'Invalid attendance batch');for(const entry of v.entries)verifyManualAttendancePolicy(db,a,entry);const rows=recordAttendanceBatch(nested(db),auth,v.entries);for(const r of rows)if(!r.replayed)audit(db,a,'hr.attendance',r.employee+':'+r.date+':'+r.revision);return rows;});
}
export function readWorkspaceAttendance(db,a,v){const auth=workspaceHRAuthority(a,'attendance-read');company(db,a);ok(allKeys(v,['from','to','employee']),'Invalid attendance query');return attendancePeriod(db,auth,v.from,v.to,v.employee);}
function payrollReadOperation(a,op='payroll-read'){return !scopedBranch(a)&&hasModule(a,'payroll')&&a.roleProfile?.costs!==false&&(a.role==='owner'||!!a.roleProfile&&['accountant','viewer'].includes(a.role))&&(!a.roleProfile||a.roleProfile.operations.includes('payroll-read')&&a.roleProfile.operations.includes(op));}
function payrollWriteOperation(a,op){return payrollReadOperation(a,op)&&['owner','accountant'].includes(a.role)&&(!a.entitlement?.managed||a.entitlement.canWrite!==false);}
function workspacePayrollAuthority(a,c,op='payroll-read',write=false){actor(a);ok(write?payrollWriteOperation(a,op):payrollReadOperation(a,op),'Permission denied');const auth=accountingAuthority(a,c);return {...auth,role:a.role,payrollApprove:payrollWriteOperation(a,'payroll-post'),capabilities:[...auth.capabilities,'hr:read','payroll:post']};}
export function workspacePayrollView(db,a,v,all=false){workspacePayrollAuthority(a,company(db,a),'payroll-read');const base=salesBase(db,a);return {...base,payroll:{...payrollList(db,a,v,all),capabilities:{prepare:payrollWriteOperation(a,'payroll-preview'),post:payrollWriteOperation(a,'payroll-post'),pay:payrollWriteOperation(a,'payroll-pay'),reverse:payrollWriteOperation(a,'payroll-pay-reverse'),void:payrollWriteOperation(a,'payroll-void'),print:payrollReadOperation(a,'print')}}};}
export function workspacePayrollDetail(db,a,v){return payrollDetail(db,workspacePayrollAuthority(a,company(db,a)),v);}
export function workspacePayrollBalances(db,a,v){return payrollBalances(db,workspacePayrollAuthority(a,company(db,a),'payroll-pay',true),v);}
export function workspacePayrollSlip(db,a,v){return payrollSlip(db,workspacePayrollAuthority(a,company(db,a)),v);}
export function workspacePayrollRoster(db,a,v){return payrollRoster(db,workspacePayrollAuthority(a,company(db,a),'payroll-preview'),v);}
export function workspacePayrollAccounts(db,a){const auth=workspacePayrollAuthority(a,company(db,a));return payrollAccounts(db,auth);}
export function workspacePayrollPrepare(db,a,v){return preparePayrollView(db,workspacePayrollAuthority(a,company(db,a),'payroll-preview',true),v);}
function payrollReviewAuthority(a,c){return workspacePayrollAuthority(a,c,payrollWriteOperation(a,'payroll-post')?'payroll-post':'payroll-preview');}
export function workspacePayrollPreviewPage(db,a,v){return previewResult(db,payrollReviewAuthority(a,company(db,a)),v);}
export function workspacePayrollQueue(db,a,v){return payrollApprovalQueue(db,payrollReviewAuthority(a,company(db,a)),v);}
export function workspacePayrollConfirm(db,a,v){return workspacePayrollMutation(db,a,v,confirmPayrollView,'payroll.run');}
export function workspacePayrollPreviewSlip(db,a,v){return payrollPreviewSlip(db,payrollReviewAuthority(a,company(db,a)),v);}
export function workspacePayrollCancelPreview(db,a,v){return cancelPayrollPreview(db,workspacePayrollAuthority(a,company(db,a),payrollWriteOperation(a,'payroll-post')?'payroll-post':'payroll-preview',true),v);}
export function workspacePayrollPaymentDetail(db,a,v){return payrollPaymentDetail(db,workspacePayrollAuthority(a,company(db,a)),v);}
export function workspacePayrollRegister(db,a,v,op){return payrollRegister(db,workspacePayrollAuthority(a,company(db,a),op),v);}
function payrollStageOperation(a,path){const operation={'payroll-confirm':'payroll-post','payroll-pay':'payroll-pay','payroll-pay-reverse':'payroll-pay-reverse','payroll-void':'payroll-void'}[path];ok(operation&&payrollWriteOperation(a,operation),'Permission denied');return operation;}
export function workspacePayrollStage(db,a,v){payrollStageOperation(a,v?.path);company(db,a);return stagePayrollCommand(db,a,v);}
export function workspacePayrollExecute(db,a,v){payrollStageOperation(a,v?.path);return executePayrollCommand(db,a,v,input=>({'payroll-confirm':workspacePayrollConfirm,'payroll-pay':payWorkspacePayroll,'payroll-pay-reverse':reverseWorkspacePayrollPayment,'payroll-void':voidWorkspacePayroll}[v.path])(nested(db),a,input));}
export function workspacePayrollCancelCommand(db,a,v){payrollStageOperation(a,v?.path);return cancelPayrollCommand(db,a,v);}
export function workspacePayrollCommandStatus(db,a,v){return payrollCommandStatus(db,workspacePayrollAuthority(a,company(db,a)),v);}
export function previewWorkspacePayroll(db,a,v){return preparePayrollPreview(db,workspacePayrollAuthority(a,company(db,a),'payroll-preview',true),v);}
function workspacePayrollMutation(db,a,v,op,action){
 const auth=workspacePayrollAuthority(a,company(db,a),{'payroll.run':'payroll-post','payroll.payment':'payroll-pay','payroll.payment-reverse':'payroll-pay-reverse','payroll.void':'payroll-void'}[action],true);
 return db.transaction(()=>{const r=op(nested(db),auth,v);if(!r.replayed){audit(db,a,'journal.post',r.id);audit(db,a,action,r.id);if(action==='payroll.run'){const approval=db.rows('SELECT preparer FROM h_payroll_approval WHERE tenant=? AND run=?',a.tenant,r.id)[0];if(approval)audit(db,a,'payroll.approval',r.id+':'+approval.preparer);}}return r;});
}
export function postWorkspacePayroll(db,a,v){return workspacePayrollMutation(db,a,v,postPreparedPayroll,'payroll.run');}
export function payWorkspacePayroll(db,a,v){return workspacePayrollMutation(db,a,v,postPayrollPayment,'payroll.payment');}
export function reverseWorkspacePayrollPayment(db,a,v){return workspacePayrollMutation(db,a,v,reversePayrollPayment,'payroll.payment-reverse');}
export function voidWorkspacePayroll(db,a,v){return workspacePayrollMutation(db,a,v,voidPayrollRun,'payroll.void');}
export function readWorkspacePayroll(db,a){return payrollState(db,workspacePayrollAuthority(a,company(db,a)));}
function workspaceClaimAuthority(a,c,op='claim-read'){actor(a);ok(claimOperation(a,op),'Permission denied');const auth=accountingAuthority(a,c);return {...auth,capabilities:[...auth.capabilities,'hr:read','claim:post']};}
function workspaceClaimMutation(db,a,v,op,action){
 const auth=workspaceClaimAuthority(a,company(db,a),{'claim.submit':'claim-submit','claim.decision':'claim-decide','claim.payment':'claim-pay','claim.payment-reverse':'claim-pay-reverse','claim.void':'claim-void'}[action]);
 return db.transaction(()=>{const r=op(nested(db),auth,v);if(!r.replayed){const j=action==='claim.decision'?r.journal:['claim.payment','claim.payment-reverse','claim.void'].includes(action)?r.id:null;if(j)audit(db,a,'journal.post',j);audit(db,a,action,action==='claim.decision'?r.claim:r.id);}return r;});
}
export function submitWorkspaceClaim(db,a,v){return workspaceClaimMutation(db,a,v,submitEmployeeClaim,'claim.submit');}
export function decideWorkspaceClaimBatch(db,a,v){const auth=workspaceClaimAuthority(a,company(db,a),'claim-decide');return db.transaction(()=>{const r=saveClaimBatch(nested(db),auth,v,command=>decideWorkspaceClaim(nested(db),a,command));if(!r.replayed)audit(db,a,'claim.batch',r.id);return r;});}
export function decideWorkspaceClaim(db,a,v){return workspaceClaimMutation(db,a,v,decideEmployeeClaim,'claim.decision');}
export function payWorkspaceClaim(db,a,v){return workspaceClaimMutation(db,a,v,payEmployeeClaim,'claim.payment');}
export function reverseWorkspaceClaimPayment(db,a,v){return workspaceClaimMutation(db,a,v,reverseEmployeeClaimPayment,'claim.payment-reverse');}
export function voidWorkspaceClaim(db,a,v){return workspaceClaimMutation(db,a,v,voidEmployeeClaim,'claim.void');}
export function readWorkspaceClaims(db,a){return employeeClaims(db,workspaceClaimAuthority(a,company(db,a)));}
function workspaceAssetAuthority(a,c){assetScreenAuth(a);need(a,'journal');const auth=accountingAuthority(a,c);return {...auth,capabilities:[...auth.capabilities,'asset:post']};}
function workspaceAssetMutation(db,a,v,op,action){
 const auth=workspaceAssetAuthority(a,company(db,a));
 return db.transaction(()=>{const r=op(nested(db),auth,v);if(!r.replayed){if(r.journal&&(action!=='asset.register'||v.source!=='Existing Opening'))audit(db,a,'journal.post',r.journal);audit(db,a,action,r.id);}return r;});
}
export function registerWorkspaceAsset(db,a,v){return workspaceAssetMutation(db,a,v,registerAsset,'asset.register');}
export function depreciateWorkspaceAsset(db,a,v){ok(!String(v?.requestId??'').startsWith('asset-batch:'),'Reserved asset depreciation request');return workspaceAssetMutation(db,a,v,postAssetDepreciation,'asset.depreciate');}
export function depreciateWorkspaceAssetBatch(db,a,v){
 workspaceAssetAuthority(a,company(db,a));ok(allKeys(v,['requestId','entries'])&&typeof v.requestId==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(v.requestId)&&Array.isArray(v.entries)&&v.entries.length>=1&&v.entries.length<=25&&v.entries.every(x=>allKeys(x,['asset','period','date'])&&typeof x.date==='string'&&x.date<=new Date(Date.now()+10800000).toISOString().slice(0,10))&&new Set(v.entries.map(x=>x.asset)).size===v.entries.length,'Invalid asset depreciation batch');
 const prefix='asset-batch:'+v.requestId+':';
 return db.transaction(()=>{const old=db.rows('SELECT request FROM a_asset_event WHERE tenant=? AND substr(request,1,?)=?',a.tenant,prefix.length,prefix);ok(!old.length||old.length===v.entries.length,'Asset depreciation batch conflict');
  const results=v.entries.map((x,i)=>workspaceAssetMutation(nested(db),a,{requestId:prefix+i,...x},postAssetDepreciation,'asset.depreciate'));return {results,replayed:results.every(x=>x.replayed)};
 });
}
export function disposeWorkspaceAsset(db,a,v){return workspaceAssetMutation(db,a,v,disposeAsset,'asset.dispose');}
function assetScreenVisible(a){return financial(a)&&hasModule(a,'assets')&&!scopedBranch(a)&&a.roleProfile?.costs!==false&&a.roleProfile?.profits!==false&&(!a.roleProfile||a.roleProfile.operations.includes('assets'));}
function assetScreenAuth(a){actor(a);ok(assetScreenVisible(a),'Permission denied');}
function assetScreenCapabilities(a){assetScreenAuth(a);const op=p=>!a.roleProfile||a.roleProfile.operations.includes(p),write=a.entitlement?.canWrite!==false&&can(a,'journal');return {register:write&&op('asset-register'),profile:write&&op('asset-register'),custodian:write&&op('asset-register')&&(a.role==='owner'||hasModule(a,'hr')&&a.roleProfile?.operations.includes('hr-read')===true),depreciate:write&&op('asset-depreciate'),dispose:write&&op('asset-dispose'),print:op('print'),export:['owner','accountant'].includes(a.role)&&op('export')};}
export function readWorkspaceAssets(db,a){assetScreenAuth(a);return fixedAssets(db,{...a,capabilities:['asset:post']});}
export function workspaceAssetView(db,a,v,all=false){const cap=assetScreenCapabilities(a),base=salesBase(db,a);if(!base.company)return base;return {...base,assets:assetDirectoryView(db,a,v,cap,all)};}
export function workspaceAssetDetail(db,a,v,all=false){const cap=assetScreenCapabilities(a);company(db,a);return assetDetailView(db,a,v,cap,all);}
export function saveWorkspaceAssetProfile(db,a,v){const cap=assetScreenCapabilities(a),auth=workspaceAssetAuthority(a,company(db,a));ok(cap.profile,'Permission denied');return db.transaction(()=>{const r=changeAssetProfile(nested(db),auth,v,{allowCustodian:cap.custodian});if(!r.replayed)audit(db,a,'asset.profile',r.id);return r;});}
export function workspaceAssetCustodians(db,a,v){const cap=assetScreenCapabilities(a);company(db,a);return assetCustodianLookup(db,a,v,cap.custodian);}
export function workspaceAssetDepreciationCandidates(db,a,v){const cap=assetScreenCapabilities(a);return assetDepreciationCandidates(db,a,v,company(db,a),cap);}
export function workspaceAssetLookups(db,a,v){const cap=assetScreenCapabilities(a);company(db,a);return assetLookups(db,a,v,cap);}

function projectAuthority(a,write=false){actor(a);if(write)need(a,'accounting');else ok(financial(a),'Permission denied');return {...a,capabilities:write?['project:post','project:read']:['project:read']};}
function workspaceProjectMutation(db,a,v,op,action){
 const auth=projectAuthority(a,true);company(db,a);
 return db.transaction(()=>{const r=op(nested(db),auth,v);if(!r.replayed)audit(db,a,action,r.id);return r;});
}
export function createWorkspaceProject(db,a,v){return workspaceProjectMutation(db,a,v,createProject,'project.create');}
export function reviseWorkspaceProject(db,a,v){return workspaceProjectMutation(db,a,v,reviseProject,'project.revise');}
export function setWorkspaceProjectStatus(db,a,v){return workspaceProjectMutation(db,a,v,setProjectStatus,'project.status');}
export function assignWorkspaceProject(db,a,v){return workspaceProjectMutation(db,a,v,assignProjectGL,'project.assign');}
export function releaseWorkspaceProject(db,a,v){return workspaceProjectMutation(db,a,v,releaseProjectGL,'project.release');}
export function reportWorkspaceProjects(db,a,v){return projectReport(db,projectAuthority(a),v);}
function workspaceTimeAuthority(a){const auth=hrAuthority(a);return {...auth,capabilities:[...auth.capabilities,'project:time']};}
function workspaceTaskMutation(db,a,v,op,action){
 const auth=action.startsWith('time.')?workspaceTimeAuthority(a):projectAuthority(a,true);company(db,a);
 return db.transaction(()=>{const r=op(nested(db),auth,v);if(!r.replayed)audit(db,a,action,r.id);return r;});
}
export function createWorkspaceTask(db,a,v){return workspaceTaskMutation(db,a,v,createProjectTask,'task.create');}
export function reviseWorkspaceTask(db,a,v){return workspaceTaskMutation(db,a,v,reviseProjectTask,'task.revise');}
export function changeWorkspaceProjectMilestone(db,a,v){return workspaceTaskMutation(db,a,v,changeProjectMilestone,'project.milestone');}
export function changeWorkspaceTaskDependency(db,a,v){return workspaceTaskMutation(db,a,v,changeTaskDependency,'task.dependency');}
export function setWorkspaceTaskStatus(db,a,v){return workspaceTaskMutation(db,a,v,setTaskStatus,'task.status');}
export function recordWorkspaceTime(db,a,v){return workspaceTaskMutation(db,a,v,recordProjectTime,'time.record');}
export function voidWorkspaceTime(db,a,v){return workspaceTaskMutation(db,a,v,voidProjectTime,'time.void');}
export function readWorkspaceTasks(db,a,v){ok(allKeys(v,['project']),'Invalid task query');return projectTasks(db,projectAuthority(a),v.project);}
export function readWorkspaceTime(db,a,v){return projectTimes(db,workspaceTimeAuthority(a),v);}
function projectOperation(a,path){return !a.roleProfile||a.roleProfile.operations.includes(path);}
function projectScreenVisible(a){return financial(a)&&hasModule(a,'projects')&&!scopedBranch(a)&&(!a.roleProfile||['project-view','project-report','task-read'].some(p=>projectOperation(a,p)));}
function projectScreenCapabilities(a){
 actor(a);ok(projectScreenVisible(a),'Permission denied');const write=a.entitlement?.canWrite!==false&&can(a,'accounting'),costs=a.roleProfile?.costs!==false,finance=costs&&a.roleProfile?.profits!==false&&projectOperation(a,'project-report'),tasks=projectOperation(a,'task-read'),time=a.role==='owner'&&projectOperation(a,'time-read');
 return {finance,costs,tasks,time,create:write&&costs&&projectOperation(a,'project-create'),revise:write&&costs&&projectOperation(a,'project-revise'),status:write&&projectOperation(a,'project-status'),assign:write&&finance&&projectOperation(a,'project-assign'),release:write&&finance&&projectOperation(a,'project-release'),taskCreate:write&&tasks&&projectOperation(a,'task-create'),taskRevise:write&&tasks&&projectOperation(a,'task-revise'),taskStatus:write&&tasks&&projectOperation(a,'task-status'),timeRecord:write&&time&&tasks&&projectOperation(a,'time-record'),timeVoid:write&&time&&projectOperation(a,'time-void'),print:projectOperation(a,'print'),export:['owner','accountant'].includes(a.role)&&projectOperation(a,'export')};
}
export function workspaceProjectView(db,a,v,all=false){const cap=projectScreenCapabilities(a),base=salesBase(db,a);if(!base.company)return base;return {...base,projects:projectDirectoryView(db,a,v,cap,all)};}
export function workspaceProjectDetail(db,a,v,all=false){const cap=projectScreenCapabilities(a);company(db,a);return projectDetailView(db,a,v,cap,all);}
export function workspaceProjectTaskBoard(db,a,v){const cap=projectScreenCapabilities(a);company(db,a);return projectTaskBoard(db,a,v,cap);}
export function workspaceProjectCandidates(db,a,v){const cap=projectScreenCapabilities(a);company(db,a);return projectCandidates(db,a,v,cap);}
export function workspaceProjectLookups(db,a,v){const cap=projectScreenCapabilities(a);company(db,a);return projectLookups(db,a,v,cap);}
// Unified approval workbench. Visibility and actions are derived from the
// same domain-specific approval grants; the queue never creates a new
// authorization or bypasses the original payroll or fiscal review flows.
function approvalKinds(a){
 const writable=a.entitlement?.canWrite!==false&&!scopedBranch(a);
 return {claims:claimOperation(a,'claim-read')&&claimOperation(a,'claim-decide'),leave:hrReadOperation(a,'hr-read')&&hrReadOperation(a,'leave-read')&&hrWriteOperation(a,'leave-decide'),payroll:payrollWriteOperation(a,'payroll-post'),fiscal:writable&&a.role==='owner'&&can(a,'profile')&&hasModule(a,'accounting')};
}
function approvalCounts(db,a,cap){
 const n={};
 if(cap.claims)n.claims=db.rows("SELECT COUNT(*) n FROM h_claim c WHERE c.tenant=? AND NOT EXISTS(SELECT 1 FROM h_claim_decision d WHERE d.tenant=c.tenant AND d.claim=c.id)",a.tenant)[0].n;
 if(cap.leave)n.leave=db.rows("SELECT COUNT(*) n FROM h_leave_request l WHERE l.tenant=? AND NOT EXISTS(SELECT 1 FROM h_leave_decision d WHERE d.tenant=l.tenant AND d.leave_id=l.id)",a.tenant)[0].n;
 if(cap.payroll)n.payroll=workspacePayrollQueue(db,a,{page:1}).count;
 if(cap.fiscal)n.fiscal=fiscalState(db,a).periods.filter(p=>!p.financiallyClosed&&p.to<new Date(Date.now()+10800000).toISOString().slice(0,10)).length;
 return n;
}
export function workspaceApprovalsView(db,a,v){
 actor(a);const cap=approvalKinds(a),available=Object.keys(cap).filter(k=>cap[k]);ok(available.length>0,'Permission denied');ok(v&&Object.keys(v).every(k=>['kind','page','query','from','to'].includes(k))&&typeof v.kind==='string'&&Number.isSafeInteger(v.page)&&v.page>=1&&v.page<=100000,'Invalid approvals query');
 const query=v.query??'',from=v.from??'1900-01-01',to=v.to??'9999-12-31';ok(typeof query==='string'&&query.length<=120&&iso(from)&&iso(to)&&from<=to,'Invalid approvals filters');const search=query.trim();
 const base=salesBase(db,a);if(!base.company)return base;const kind=v.kind||available[0];ok(available.includes(kind),'Permission denied');const counts=approvalCounts(db,a,cap);let source;
 if(kind==='claims'){const x=workspaceExpenseView(db,a,{tab:'claims',query:search,from,to,status:'Pending',page:v.page}).expenses;source={rows:x.rows.map(r=>({id:r.id,employeeName:r.employeeName,date:r.date,payee:r.payee,reference:r.reference,memo:r.memo,amountMinor:r.amountMinor})),count:x.count,page:x.page,pages:x.pages,payable:x.payable,control:x.control};}
 if(kind==='leave'){const x=workspaceLeaveDirectory(db,a,{status:'Pending',employee:null,page:v.page,query:search,from,to});source={rows:x.rows.map(r=>({id:r.id,employee:r.employee,name:r.name,number:r.number,from:r.from_date,to:r.to_date,details:r.details,created:r.created})),count:x.count,page:x.page,pages:x.pages};}
 if(kind==='payroll'){const x=workspacePayrollQueue(db,a,{page:v.page,query:search,from:from.slice(0,7),to:to.slice(0,7)});source={rows:x.rows.map(r=>({token:r.token,preparer:r.preparer,month:r.month,totals:r.totals,expires:r.expires})),count:x.count,page:x.page,pages:x.pages};}
 if(kind==='fiscal'){const rows=fiscalState(db,a).periods.filter(p=>!p.financiallyClosed&&p.to<new Date(Date.now()+10800000).toISOString().slice(0,10)&&p.to>=from&&p.from<=to&&(!search||[p.id,p.from,p.to].join(' ').toLowerCase().includes(search.toLowerCase()))),count=rows.length,pages=Math.max(1,Math.ceil(count/25)),page=Math.min(v.page,pages);source={rows:rows.slice((page-1)*25,page*25),count,pages,page};}
 return {...base,approvals:{kind,available,counts,filters:{query:search,from,to},canPrint:!a.roleProfile||a.roleProfile.operations.includes('print'),...source}};
}
// The register is a virtual read-only view. Every source follows the
// original role, plan, field visibility and branch attribution.
export function workspaceDocumentsView(db,a,v,all=false){
 actor(a);const op=x=>!a.roleProfile||a.roleProfile.operations.includes(x),f=financial(a),unscoped=!scopedBranch(a),sales=(f||a.role==='sales')&&hasModule(a,'sales'),purchasing=(f||a.role==='purchasing')&&hasModule(a,'purchasing'),accounting=f&&unscoped&&hasModule(a,'accounting')&&a.roleProfile?.costs!==false&&a.roleProfile?.profits!==false;
 const cap={sales,purchasing,payments:f&&(sales||purchasing),inventory:f&&hasModule(a,'inventory'),stockCosts:f&&a.roleProfile?.costs!==false,pos:hasModule(a,'pos')&&(can(a,'sales')||can(a,'accounting'))&&op('pos-read'),posAdmin:can(a,'accounting'),accounting,confirmations:accounting&&(sales||purchasing)&&op('confirmation-list'),expenses:f&&unscoped&&hasModule(a,'expenses'),claims:claimOperation(a,'claim-read'),expenseFiles:op('expense-attachment'),payroll:payrollReadOperation(a),hr:hrReadOperation(a,'hr-read')&&hrReadOperation(a,'hr-file-read'),projects:projectScreenVisible(a),assets:assetScreenVisible(a),rental:rentalScreenVisible(a),manufacturing:manufacturingScreenVisible(a),print:op('print'),export:['owner','accountant'].includes(a.role)&&op('export')};
 if(all)ok(all==='print'?cap.print:cap.export,'Permission denied');
 const base=salesBase(db,a);if(!base.company)return base;
 const scoped=branchScopedReadStore(db,a),scope={document:id=>activityPermits(db,a,id)&&(unscoped||branchScopeAllows(a,businessDocumentBranches(scoped,a,id))),pos:id=>unscoped||branchScopeAllows(a,posDocumentBranches(scoped,a,id)),warehouse:id=>warehouseAllowedByBranch(db,a,id)};
 return {...base,documentRegister:documentRegister(db,a,v,cap,scope,all)};
}
// Virtual report hub. Explicitly derives the same access grants as source
// views; no entitlement or role is implicitly expanded by the hub.
export function workspaceEmployeeCostReport(db,a,{from,to,query=''}){
 expenseViewAllowed(a);ok(claimOperation(a,'claim-read')&&a.roleProfile?.costs!==false,'Permission denied');ok(iso(from)<=iso(to)&&typeof query==='string'&&query.length<=120,'Invalid employee cost report');
 const totals=employeeCostSummary(db,a,{from,to},true,payrollReadOperation(a)),employees=new Map(employeeDirectory(db,{...a,capabilities:['hr:read']},to).map(x=>[x.id,x]));
 const normalize=v=>String(v??'').normalize('NFKC').toLowerCase().replace(/[ً-ٰٟ]/g,'').replace(/[أإآ]/g,'ا');
 const needle=normalize(query.trim()),rows=totals.rows.map(r=>({...r,number:employees.get(r.employee)?.number??r.employee,name:employees.get(r.employee)?.name??r.employee})).filter(r=>!needle||normalize(r.number+' '+r.name).includes(needle)).sort((a,b)=>a.number.localeCompare(b.number)||a.employee.localeCompare(b.employee));
 return {payrollVisible:totals.payrollVisible,rows};
}
export function workspaceReportDirectory(db,a){
 actor(a);const op=p=>!a.roleProfile||a.roleProfile.operations.includes(p),f=financial(a),unscoped=!scopedBranch(a),costs=a.roleProfile?.costs!==false;
 const sales=(f||a.role==='sales')&&hasModule(a,'sales'),purchasing=(f||a.role==='purchasing')&&hasModule(a,'purchasing'),accounting=f&&unscoped&&hasModule(a,'accounting')&&costs&&a.roleProfile?.profits!==false;
 const caps={sales,purchasing,accounting,audit:accounting&&['owner','accountant'].includes(a.role),bank:f&&unscoped&&hasModule(a,'bank')&&costs&&op('bank-state'),payments:f&&(sales||purchasing),receivables:f&&sales,payables:f&&purchasing,inventory:hasModule(a,'inventory'),projects:projectScreenVisible(a),assets:assetScreenVisible(a),rental:rentalScreenVisible(a),manufacturing:manufacturingScreenVisible(a),pos:hasModule(a,'pos')&&(can(a,'sales')||can(a,'accounting'))&&op('pos-read'),expenses:f&&unscoped&&hasModule(a,'expenses'),claims:claimOperation(a,'claim-read'),employeeCosts:f&&unscoped&&hasModule(a,'expenses')&&costs&&claimOperation(a,'claim-read'),hr:hrReadOperation(a,'hr-read'),attendance:hrReadOperation(a,'hr-read')&&hrReadOperation(a,'attendance-read'),payroll:payrollReadOperation(a)};
 const base=salesBase(db,a),items=reportsFor(caps).map(r=>({...r,canPrint:op('print'),canExport:op('export')&&(['owner','accountant'].includes(a.role)||['hr','attendance','payroll'].includes(r.module))}));
 ok(items.length,'Permission denied');
 if(!base.company)return base;
 const accounts=accounting?db.rows("SELECT code,name FROM g_account WHERE tenant=? ORDER BY code",a.tenant):[],banks=caps.bank?db.rows("SELECT code,name FROM g_account WHERE tenant=? AND root='Asset' AND control='bank' AND active=1 ORDER BY code",a.tenant):[],warehouses=caps.inventory?db.rows('SELECT code,name FROM w_warehouse WHERE tenant=? ORDER BY code',a.tenant).filter(w=>warehouseAllowedByBranch(db,a,w.code)):[];
 const stockItems=caps.inventory?db.rows('SELECT code,name FROM w_item WHERE tenant=? AND stock=1 AND whole=1 ORDER BY code',a.tenant):[],terminals=caps.pos?reportPOSTerminals(db,a):[];
 return {...base,reportDirectory:{items,groups:REPORT_GROUPS,accounts,banks,warehouses,stockItems,terminals}};
}
function reportPOSTerminals(db,a){
 const admin=can(a,'accounting');return db.rows('SELECT id,number,input FROM ps_terminal WHERE tenant=? ORDER BY number',a.tenant).filter(t=>{const x=JSON.parse(t.input);return (admin||x.operators.includes(a.login))&&warehouseAllowedByBranch(db,a,x.warehouse);}).map(t=>({code:t.id,name:t.number+' · '+JSON.parse(t.input).name}));
}
export function workspacePOSShiftReport(db,a,v,all=false){
 const auth=posAuthority(a);ok(hasModule(a,'pos')&&(!a.roleProfile||a.roleProfile.operations.includes('pos-read')),'Permission denied');ok(allKeys(v,['from','to','query','terminal','page'])&&typeof v.query==='string'&&v.query.length<=120&&typeof v.terminal==='string'&&Number.isSafeInteger(v.page)&&v.page>=1&&v.page<=100000,'Invalid POS report query');
 const from=iso(v.from),to=iso(v.to);ok(from<=to,'Invalid POS report range');const visible=reportPOSTerminals(db,a);ok(!v.terminal||visible.some(t=>t.code===v.terminal),'Permission denied');const ids=JSON.stringify(v.terminal?[v.terminal]:visible.map(t=>t.code)),operator=can(a,'accounting')?'':a.login,q=v.query.trim();
 const base=" FROM ps_shift s JOIN ps_terminal t ON t.tenant=s.tenant AND t.id=s.terminal WHERE s.tenant=? AND s.terminal IN(SELECT value FROM json_each(?)) AND (?='' OR s.operator=?) AND s.day BETWEEN ? AND ? AND (?='' OR instr(lower(s.id),lower(?))>0 OR instr(lower(s.operator),lower(?))>0 OR instr(lower(t.number),lower(?))>0 OR instr(lower(json_extract(t.input,'$.name')),lower(?))>0)",args=[a.tenant,ids,operator,operator,from,to,q,q,q,q,q],count=db.rows('SELECT COUNT(*) n'+base,...args)[0].n,pages=Math.max(1,Math.ceil(count/30)),page=Math.min(v.page,pages);
 const rows=db.rows("SELECT s.*,t.number terminalNumber,json_extract(t.input,'$.name') terminalName"+base+' ORDER BY s.day DESC,s.id DESC'+(all?'':' LIMIT ? OFFSET ?'),...args,...(all?[]:[30,(page-1)*30])).map(s=>{const r=POSOperationalSummary(db,auth,s);return {id:s.id,day:s.day,operator:s.operator,terminal:s.terminalNumber+' · '+s.terminalName,closed:!!r.close,summary:r.summary};});
 const matched='WITH shifts AS (SELECT s.id'+base+') ',amounts=db.rows(matched+"SELECT COALESCE((SELECT SUM(json_extract(x.result,'$.totalMinor')) FROM ps_sale x JOIN shifts s ON s.id=x.shift WHERE x.tenant=?),0) salesMinor,COALESCE((SELECT SUM(json_extract(x.result,'$.totalMinor')) FROM ps_refund x JOIN shifts s ON s.id=x.shift WHERE x.tenant=?),0) refundsMinor",...args,a.tenant,a.tenant)[0];ok([amounts.salesMinor,amounts.refundsMinor,amounts.salesMinor-amounts.refundsMinor].every(Number.isSafeInteger),'POS report amount limit');return {rows,count,page,pages,summary:{...amounts,netSalesMinor:amounts.salesMinor-amounts.refundsMinor}};
}
function rentalAuthority(a){need(a,'accounting');return {...a,capabilities:['rental:post']};}
function rentalScreenVisible(a){return financial(a)&&(can(a,'accounting')||a.role==='viewer'&&!!a.roleProfile)&&hasModule(a,'rental')&&!scopedBranch(a)&&a.roleProfile?.costs!==false&&(!a.roleProfile||a.roleProfile.operations.includes('rental-read'));}
function rentalScreenAuth(a){actor(a);ok(rentalScreenVisible(a),'Permission denied');}
function rentalScreenCapabilities(a){rentalScreenAuth(a);const op=p=>!a.roleProfile||a.roleProfile.operations.includes(p),write=a.entitlement?.canWrite!==false&&can(a,'accounting');return {register:write&&op('rental-unit'),book:write&&op('rental-book')&&!fixedSalesActivity(a.entitlement),event:write&&op('rental-event'),invoice:write&&op('rental-invoice'),print:op('print'),export:['owner','accountant'].includes(a.role)&&op('export')};}
export function workspaceRentalView(db,a,v,all=false){const cap=rentalScreenCapabilities(a),base=salesBase(db,a);if(!base.company)return base;return {...base,rental:rentalDirectoryView(db,a,v,{...cap,contracts:!fixedSalesActivity(a.entitlement)||seesOtherActivities(a)&&db.rows('SELECT 1 FROM r_contract WHERE tenant=? LIMIT 1',a.tenant).length>0},all)};}
export function workspaceRentalCalendar(db,a,v){const cap=rentalScreenCapabilities(a),c=company(db,a);return {...rentalCalendar(db,a,v,cap),print:cap.print,export:cap.export,companyName:c.legal_name};}
export function workspaceRentalDetail(db,a,v,all=false){const cap=rentalScreenCapabilities(a);company(db,a);return rentalDetailView(db,a,v,cap,all);}
export function workspaceRentalLookups(db,a,v){const cap=rentalScreenCapabilities(a);company(db,a);return rentalLookups(db,a,v,cap);}
export function workspaceRentalInvoicePreview(db,a,id){const cap=rentalScreenCapabilities(a);ok(cap.print&&typeof id==='string'&&(db.rows('SELECT 1 FROM r_invoice WHERE tenant=? AND id=? UNION ALL SELECT 1 FROM r_progress WHERE tenant=? AND id=?',a.tenant,id,a.tenant,id).length||db.rows("SELECT 1 FROM p_doc d JOIN (SELECT tenant,id FROM r_invoice UNION ALL SELECT tenant,id FROM r_progress) i ON i.tenant=d.tenant AND i.id=json_extract(d.result,'$.original') WHERE d.tenant=? AND d.id=? AND d.sealed=1 AND d.kind IN('Sales Return','Sales Credit Note','Sales Debit Note')",a.tenant,id).length),'Permission denied');return workspacePrint(db,a,id);}

function workspaceRentalMutation(db,a,v,op,action){
 const auth=rentalAuthority(a);company(db,a);
 return db.transaction(()=>{const r=op(nested(db),auth,v);if(!r.replayed)audit(db,a,action,r.id);return r;});
}
export function registerWorkspaceRentalUnit(db,a,v){
 if(!Object.hasOwn(v,'identity'))return workspaceRentalMutation(db,a,v,registerRentalUnit,'rental.unit');const {identity,...base}=v;const auth=rentalAuthority(a);ok(rentalScreenCapabilities(a).register,'Permission denied');company(db,a);
 ok(identity&&allKeys(identity,['plate','unplatedReason','type','ownership','supplier','sourceFrom','sourceTo','sourceDocument']),'Invalid equipment identity');
 return db.transaction(()=>{const r=registerRentalUnit(nested(db),auth,base);if(!r.replayed)audit(db,a,'rental.unit',r.id);if(r.replayed)ok(rentalUnitIdentity(db,a,r.id),'Equipment registration already exists; complete identity separately');const info=saveRentalIdentity(nested(db),auth,{...identity,requestId:base.requestId,unit:r.id});if(!info.replayed)audit(db,a,'rental.identity',info.id);return {...r,identity:JSON.parse(info.result)};});
}
export function saveWorkspaceRentalIdentity(db,a,v){ok(rentalScreenCapabilities(a).register,'Permission denied');return workspaceRentalMutation(db,a,v,saveRentalIdentity,'rental.identity');}
export function bookWorkspaceRental(db,a,v){return workspaceRentalMutation(db,a,v,bookRental,'rental.book');}
export function operateWorkspaceRental(db,a,v){return workspaceRentalMutation(db,a,v,operateRental,'rental.event');}
export function readWorkspaceRentals(db,a){rentalScreenAuth(a);return rentalState(db,{...a,capabilities:['rental:post']});}
export function invoiceWorkspaceRental(db,a,v){
 const auth=rentalAuthority(a);company(db,a);
 return db.transaction(()=>{
  const prior=rentalProgressReplay(db,auth,v);if(prior)return prior;
  if(Object.hasOwn(v,'through')||rentalProgressHistory(db,auth,v.contract).length){
   const evidence=rentalProgressEvidence(db,auth,v),command=rentalProgressCommand(db,auth,v);
   // A credited earlier period needs an explicit correction, as the contract view
   // already reports. Checked on issue only, so older archives stay restorable.
   if(evidence.periodKind==='Final')ok(!db.rows('SELECT 1 FROM r_progress r JOIN p_return p ON p.tenant=r.tenant AND p.original=r.id JOIN p_return_line l ON l.tenant=p.tenant AND l.id=p.id WHERE r.tenant=? AND r.contract=? AND l.qty_micros>0 LIMIT 1',a.tenant,v.contract).length,'Credited rental quantity requires authorized correction');
   ok(!db.rows('SELECT 1 FROM w_request WHERE tenant=? AND request=?',a.tenant,command.requestId).length,'Rental progress invoice request already used');
   const result=issueInvoice(nested(db),a,command,null,true);
   if(evidence.project){
    const leg=db.rows("SELECT idx FROM p_gl WHERE tenant=? AND id=? AND account=? AND credit=?",a.tenant,result.id,ACCOUNTS.revenue,evidence.netMinor)[0];ok(leg,'Missing rental revenue GL');
    assignWorkspaceProject(nested(db),a,{requestId:command.requestId,project:evidence.project,leg:'P:'+result.id+':'+leg.idx,amountMinor:evidence.netMinor,reason:'Rental period '+v.contract+' '+evidence.from+' to '+evidence.to});
   }
   const r=linkRentalProgress(nested(db),auth,v,result.id);audit(db,a,'rental.progress',r.id);return r;
  }
  const command=rentalInvoiceCommand(db,auth,v),old=rentalInvoiceReplay(db,auth,v);if(old)return old;
  const e=rentalBillEvidence(db,auth,v.contract);
  ok(!db.rows('SELECT 1 FROM r_invoice WHERE tenant=? AND contract=?',a.tenant,v.contract).length,'Rental already billed');
  ok(!db.rows('SELECT 1 FROM w_request WHERE tenant=? AND request=?',a.tenant,command.requestId).length,'Rental invoice request already used');
  const result=issueInvoice(nested(db),a,command,null,true);
  if(e.project){
   const leg=db.rows("SELECT idx FROM p_gl WHERE tenant=? AND id=? AND account=? AND credit=?",a.tenant,result.id,ACCOUNTS.revenue,e.netMinor)[0];
   ok(leg,'Missing rental revenue GL');
   assignWorkspaceProject(nested(db),a,{requestId:'rental:'+v.contract,project:e.project,leg:'P:'+result.id+':'+leg.idx,amountMinor:e.netMinor,reason:'Rental contract '+v.contract});
  }
  const r=linkRentalInvoice(nested(db),auth,v,result.id);audit(db,a,'rental.invoice',r.id);return r;
 });
}
function manufacturingAuthority(a){need(a,'accounting');return {...a,capabilities:['manufacture:post']};}
function manufacturingScreenVisible(a){return financial(a)&&(can(a,'accounting')||a.role==='viewer'&&!!a.roleProfile)&&hasModule(a,'manufacturing')&&!scopedBranch(a)&&a.roleProfile?.costs!==false&&(!a.roleProfile||a.roleProfile.operations.includes('manufacturing-read'));}
function manufacturingScreenAuth(a){actor(a);ok(manufacturingScreenVisible(a),'Permission denied');}
function manufacturingScreenCapabilities(a){manufacturingScreenAuth(a);const op=p=>!a.roleProfile||a.roleProfile.operations.includes(p),write=a.entitlement?.canWrite!==false&&can(a,'accounting');return {bom:write&&op('manufacturing-bom'),order:write&&op('manufacturing-order'),complete:write&&op('manufacturing-complete'),cancel:write&&op('manufacturing-cancel'),print:op('print'),export:['owner','accountant'].includes(a.role)&&op('export')};}
export function workspaceManufacturingView(db,a,v,all=false){const cap=manufacturingScreenCapabilities(a),base=salesBase(db,a);if(!base.company)return base;return {...base,manufacturing:manufacturingDirectoryView(db,a,v,cap,all)};}
export function workspaceManufacturingReadiness(db,a,v,all=false){const cap=manufacturingScreenCapabilities(a),c=company(db,a);let totals=null;const balance=(item,warehouse)=>{if(!totals)totals=new Map(db.rows("SELECT json_extract(l.value,'$.item') item,json_extract(l.value,'$.warehouse') warehouse,COALESCE(SUM(CAST(json_extract(l.value,'$.change') AS INTEGER)),0) qty FROM w_reservation r,json_each(r.result,'$.lines') l WHERE r.tenant=? GROUP BY item,warehouse",a.tenant).map(x=>[x.item+'\0'+x.warehouse,x.qty]));return {physical:liveBalance(db,a,item,warehouse)?.balance_qty??0,totalReserved:totals.get(item+'\0'+warehouse)??0};};return {...manufacturingReadiness(db,a,v,cap,balance,all),companyName:c.legal_name};}
export function workspaceManufacturingDetail(db,a,v,all=false){const cap=manufacturingScreenCapabilities(a);company(db,a);return manufacturingDetailView(db,a,v,cap,all);}
export function workspaceManufacturingLookups(db,a,v){const cap=manufacturingScreenCapabilities(a);company(db,a);return manufacturingLookups(db,a,v,cap);}
export function workspaceManufacturingSourceRecord(db,a,id){const cap=manufacturingScreenCapabilities(a);company(db,a);return manufacturingSourceRecord(db,a,id,cap);}
export function workspaceManufacturingPreview(db,a,v){const cap=manufacturingScreenCapabilities(a),c=company(db,a);ok(cap.complete&&allKeys(v,['order','date','quantity','differenceAccount']),'Permission denied');ok(iso(v.date)>=c.open_from&&v.date<=c.open_to,'Posting period closed');stockAuthority(db,a,c,v.differenceAccount,[]);
 const command=manufacturingCommands(db,manufacturingAuthority(a),{requestId:'preview-manufacturing',...v}),materials=command.plan.lines.map(l=>{const b=reservationBalance(db,a,l.item,l.warehouse),name=db.rows('SELECT name FROM w_item WHERE tenant=? AND code=?',a.tenant,l.item)[0]?.name??l.item;return {...l,name,physical:b.physical,reserved:b.totalReserved,available:b.physical-b.totalReserved,sufficient:Number(l.quantity)<=b.physical-b.totalReserved};});return {output:command.plan.output,quantity:command.plan.quantity,progress:command.progress,materials,sufficient:materials.every(l=>l.sufficient)};}

function manufacturingMutation(db,a,v,op,action){const auth=manufacturingAuthority(a);company(db,a);return db.transaction(()=>{const r=op(nested(db),auth,v);if(!r.replayed)audit(db,a,action,r.id);return r;});}
export function createWorkspaceBOM(db,a,v){return manufacturingMutation(db,a,v,createManufacturingBOM,'manufacturing.bom');}
export function createWorkspaceWorkOrder(db,a,v){manufacturingAuthority(a);const c=company(db,a);ok(v.date>=c.open_from&&v.date<=c.open_to,'Posting period closed');return manufacturingMutation(db,a,v,createManufacturingOrder,'manufacturing.order');}
export function completeWorkspaceWorkOrder(db,a,v){
 const auth=manufacturingAuthority(a);company(db,a);
 return db.transaction(()=>{
  const r=completeManufacturingOrder(nested(db),auth,v,command=>{ok(!db.rows('SELECT 1 FROM w_request WHERE tenant=? AND request=?',a.tenant,command.requestId).length,'Manufacturing stock source already exists');return issueStockEntry(nested(db),a,command,true);});
  if(!r.replayed)audit(db,a,'manufacturing.complete',r.id);return r;
 });
}
export function cancelWorkspaceWorkOrder(db,a,v){manufacturingAuthority(a);const c=company(db,a);ok(v.date>=c.open_from&&v.date<=c.open_to,'Posting period closed');return manufacturingMutation(db,a,v,cancelManufacturingOrder,'manufacturing.cancel');}
export function readWorkspaceManufacturing(db,a){manufacturingScreenAuth(a);return manufacturingState(db,{...a,capabilities:['manufacture:post']});}
function posAuthority(a){actor(a);ok(can(a,'sales')||can(a,'accounting'),'Permission denied');return {...a,capabilities:['pos:operate',...(can(a,'accounting')?['pos:admin']:[])]};}
function posMutation(db,a,v,op,action){const auth=posAuthority(a);company(db,a);return db.transaction(()=>{const r=op(nested(db),auth,v);if(!r.replayed)audit(db,a,action,r.id);return r;});}
export function createWorkspacePOSTerminal(db,a,v){need(a,'profile');return posMutation(db,a,v,createPOSTerminal,'pos.terminal');}
export function setWorkspacePOSPrice(db,a,v){need(a,'master');return posMutation(db,a,v,setPOSPrice,'pos.price');}
export function openWorkspacePOSShift(db,a,v){posAuthority(a);const c=company(db,a);ok(v.date>=c.open_from&&v.date<=c.open_to,'Posting period closed');return posMutation(db,a,v,openPOSShift,'pos.open');}
export function postWorkspacePOSDrawer(db,a,v){need(a,'journal');const auth=posAuthority(a);company(db,a);
 return db.transaction(()=>{const r=postPOSDrawer(nested(db),auth,v,cmd=>{ok(!db.rows('SELECT 1 FROM g_journal WHERE tenant=? AND request=?',a.tenant,cmd.requestId).length,'POS drawer journal request already used');return postWorkspaceJournal(nested(db),a,cmd,true);});if(!r.replayed)audit(db,a,'pos.drawer',r.id);return r;});
}
export function postWorkspacePOSSettlement(db,a,v){
 const auth=posAuthority(a);company(db,a);const service={...a,role:'accountant'};
 return db.transaction(()=>{const safe=cmd=>ok(!db.rows('SELECT 1 FROM w_request WHERE tenant=? AND request=?',a.tenant,cmd.requestId).length,'POS settlement request already used');
  const r=postPOSSettlement(nested(db),auth,v,cmd=>{safe(cmd);return issueAllocation(nested(db),service,cmd,false,true);},cmd=>{safe(cmd);return issueCreditRefund(nested(db),service,cmd,true);});
  if(!r.replayed)audit(db,a,'pos.settlement',r.id);if(!can(a,'accounting')){const {account,...result}=JSON.parse(r.result);return {...r,result:canonical(result)};}return r;
 });
}
export function closeWorkspacePOSShift(db,a,v){return posMutation(db,a,v,closePOSShift,'pos.close');}
export function readWorkspacePOS(db,a){return POSState(db,posAuthority(a));}
export function saveWorkspacePOSCatalog(db,a,v){need(a,'profile');ok(hasModule(a,'pos'),'Permission denied');company(db,a);return db.transaction(()=>{const r=savePOSCatalog(nested(db),posAuthority(a),v);if(!r.replayed)audit(db,a,'pos.catalog',r.id);return r;});}
export function workspacePOSHistoryCSV(db,a,query){ok(hasModule(a,'pos'),'Permission denied');return POSHistoryCSV(db,posAuthority(a),query);}
export function workspacePOSViewSource(db,a,query){
 posAuthority(a);ok(hasModule(a,'pos'),'Permission denied');const base=salesBase(db,a),pos=POSScreenPage(db,posAuthority(a),query);if(!base.company)return {...base,pos};
 const admin=can(a,'profile'),mode=query.mode??'full',master=admin&&['settings','full'].includes(mode),selling=['till','full'].includes(mode),config=['settings','full'].includes(mode),priced=[...new Set(pos.prices.map(p=>p.item))];
 const rawMaster=master?(mode==='full'?itemRows(db,a):db.rows('SELECT code,name,stock,whole,warehouse FROM w_item WHERE tenant=? ORDER BY code LIMIT 101',a.tenant)):[],products=master?(mode==='full'?rawMaster:rawMaster.slice(0,100)):selling?db.rows('SELECT code,name,stock,whole,warehouse FROM w_item WHERE tenant=? AND code IN(SELECT value FROM json_each(?)) ORDER BY code',a.tenant,JSON.stringify(priced)):[],catalog=new Map((master||selling?POSCatalog(db,posAuthority(a),master?products.map(i=>i.code):priced):[]).map(r=>[r.item,r]));if(master&&mode!=='full'&&rawMaster.length>100)pos.itemLookup=true;
 base.items=products.map(i=>({code:i.code,name:i.name,stock:!!i.stock,wholeUnit:!!i.whole,warehouse:i.warehouse,category:catalog.get(i.code)?.category??'',barcode:catalog.get(i.code)?.barcode??'',catalogRevision:catalog.get(i.code)?.revision??0}));
 if(selling||config){const all=db.rows("SELECT code,kind,name FROM w_party WHERE tenant=? AND kind='Customer' ORDER BY code"+(mode==='full'?'':' LIMIT 101'),a.tenant);base.parties=mode==='full'?all:all.slice(0,100);if(mode!=='full'&&all.length>100){pos.customerLookup=true;const selected=[...new Set([...pos.terminals.map(t=>JSON.parse(t.input).customer),...pos.carts.map(c=>c.current.customer)].filter(Boolean))].filter(code=>!base.parties.some(p=>p.code===code));if(selected.length)base.parties.push(...db.rows("SELECT code,kind,name FROM w_party WHERE tenant=? AND kind='Customer' AND code IN(SELECT value FROM json_each(?)) ORDER BY code",a.tenant,JSON.stringify(selected)));}}
 if(selling||config)base.warehouses=db.rows('SELECT code,name FROM w_warehouse WHERE tenant=? ORDER BY code',a.tenant);
 base.posAccounts=(config||mode==='shifts')&&can(a,'accounting')&&!scopedBranch(a)&&a.roleProfile?.costs!==false?db.rows("SELECT code,name,control FROM g_account WHERE tenant=? AND active=1 AND root='Asset' AND control IN('cash','bank') ORDER BY code",a.tenant):[];
 return {...base,pos};
}

export function workspacePOSMasterLookup(db,a,v){
 const auth=posAuthority(a);ok(hasModule(a,'pos'),'Permission denied');ok(v?.type!=='item'||can(a,'profile')&&!scopedBranch(a),'Permission denied');
 const page=boundedMasterLookup(db,a,v,'Customer');if(v.type==='item'){const catalog=new Map(POSCatalog(db,auth,page.rows.map(r=>r.code)).map(r=>[r.item,r]));page.rows=page.rows.map(r=>({...r,category:catalog.get(r.code)?.category??'',barcode:catalog.get(r.code)?.barcode??'',catalogRevision:catalog.get(r.code)?.revision??0}));}return page;
}
export function workspacePOSProductPage(db,a,v,options={}){posAuthority(a);ok(hasModule(a,'pos'),'Permission denied');return POSProductPage(db,posAuthority(a),v,options);}
export function postWorkspacePOSSale(db,a,v,cart=false){
 ok(cart||!String(v?.requestId??'').startsWith('pos-cart:'),'Reserved POS draft checkout request');
 const auth=posAuthority(a);company(db,a);
 // Narrow trusted service delegation for this checkout only: cashier cannot
 // call the ordinary accounting endpoints, and the verified login is retained.
 const service={...a,role:'accountant'};
 return db.transaction(()=>{
  const r=postPOSSale(nested(db),auth,v,cmd=>{ok(!db.rows('SELECT 1 FROM w_request WHERE tenant=? AND request=?',a.tenant,cmd.requestId).length,'POS invoice request already used');return issueInvoice(nested(db),service,cmd,null,false,true);},
  cmd=>{ok(!db.rows('SELECT 1 FROM w_request WHERE tenant=? AND request=?',a.tenant,cmd.requestId).length,'POS payment request already used');return issueAllocation(nested(db),service,cmd,false,true);});
  if(!r.replayed)audit(db,a,'pos.sale',r.id);
  if(!can(a,'accounting')){const result=JSON.parse(r.result);return {...r,result:canonical({...result,payments:result.payments.map(({account,...p})=>p)})};}return r;
 });
}
export function postWorkspacePOSRefund(db,a,v){
 const auth=posAuthority(a);company(db,a);const service={...a,role:'accountant'};
 // Refund authorization is supervisor-only; an authorized accountant can
 // refund on the cashier's open shift without borrowing the cashier identity.
 need(a,'return');
 return db.transaction(()=>{
  const r=postPOSRefund(nested(db),auth,v,cmd=>{ok(!db.rows('SELECT 1 FROM w_request WHERE tenant=? AND request=?',a.tenant,cmd.requestId).length,'POS credit request already used');return issueReturn(nested(db),service,cmd,true);},
  cmd=>{ok(!db.rows('SELECT 1 FROM w_request WHERE tenant=? AND request=?',a.tenant,cmd.requestId).length,'POS refund request already used');return issueCreditRefund(nested(db),service,cmd,true);},undefined,cmd=>{ok(!db.rows('SELECT 1 FROM w_request WHERE tenant=? AND request=?',a.tenant,cmd.requestId).length,'POS allocation request already used');return issueAllocation(nested(db),service,cmd,true,true);});
  if(!r.replayed)audit(db,a,'pos.refund',r.id);return r;
 });
}
export function createWorkspacePOSTable(db,a,v){need(a,'profile');return posMutation(db,a,v,createPOSTable,'pos.table');}
export function createWorkspacePOSCart(db,a,v){return posMutation(db,a,v,createPOSCart,'pos.cart');}
export function reviseWorkspacePOSCart(db,a,v){return posMutation(db,a,v,revisePOSCart,'pos.cart.revise');}
export function cancelWorkspacePOSCart(db,a,v){need(a,'return');return posMutation(db,a,v,cancelPOSCart,'pos.cart.cancel');}
export function checkoutWorkspacePOSCart(db,a,v){
 const auth=posAuthority(a);company(db,a);return db.transaction(()=>{
  const r=checkoutPOSCart(nested(db),auth,v,cmd=>postWorkspacePOSSale(nested(db),a,cmd,true));
  if(!r.replayed)audit(db,a,'pos.cart.checkout',r.id);return r;
 });
}
export function dispatchWorkspacePOSKitchen(db,a,v){return posMutation(db,a,v,dispatchPOSKitchen,'pos.kitchen');}
export function readWorkspacePOSCarts(db,a){return POSCartState(db,posAuthority(a));}
export function workspacePOSDetail(db,a,id){
 ok(hasModule(a,'pos')&&branchScopeAllows(a,businessDocumentBranches(db,a,id)),'Permission denied');const auth=posAuthority(a),record=POSRecord(db,auth,id);ok(record,'Permission denied');
 if(!['Sale','Refund'].includes(record.kind))return record;
 const refs=record.kind==='Sale'?db.rows('SELECT id FROM ps_refund WHERE tenant=? AND sale=? ORDER BY id',a.tenant,id):db.rows('SELECT sale id FROM ps_refund WHERE tenant=? AND id=?',a.tenant,id),related=[];
 for(const ref of refs){if(!branchScopeAllows(a,businessDocumentBranches(db,a,ref.id)))continue;try{const r=POSRecord(db,auth,ref.id);if(r)related.push({id:r.id,kind:r.kind,date:r.date});}catch(e){if(e.message!=='Permission denied')throw e;}}
 return {...record,related};
}
export function workspacePOSRefundQuote(db,a,v){ok(hasModule(a,'pos')&&branchScopeAllows(a,businessDocumentBranches(db,a,v?.sale)),'Permission denied');return POSRefundQuote(db,posAuthority(a),v);}
function settingsAuthority(a){actor(a);return {...a,capabilities:['settings:read',...(can(a,'profile')?['settings:company']:[])]};}
export function readWorkspaceSettings(db,a){const auth=settingsAuthority(a);return {...settingsState(db,auth),fiscal:company(db,a,false),fiscalLocked:a.role==='owner'?companyPolicyLocked(db,a):undefined};}
export function readWorkspaceSettingsHistory(db,a,v){ok(allKeys(v,['scope']),'Invalid settings history');return settingsHistory(db,settingsAuthority(a),v.scope);}
export function saveWorkspaceSettings(db,a,v){const auth=settingsAuthority(a);return db.transaction(()=>{const r=saveSettings(nested(db),auth,v);if(!r.replayed)audit(db,a,'settings.save',r.id);return r;});}
function collaborationAuthority(a){actor(a);return {...a,capabilities:['collaboration:use',...(can(a,'accounting')?['collaboration:share']:[])]};}
function noticeAuthority(a){actor(a);return {...a,capabilities:['notice:read','settings:read'],allowedNoticeCategories:['messages','notes','system',...(hasModule(a,'inventory')?['inventory']:[]),...(hasModule(a,'pos')?['pos']:[])]};}
function allowedNoteDocument(db,a,id){return permittedDocument(db,a,id)&&(!scopedBranch(a)||branchScopeAllows(a,businessDocumentBranches(db,a,id)))&&!!db.rows('SELECT kind FROM p_doc WHERE tenant=? AND id=? AND sealed=1',a.tenant,id).some(r=>canSee(a,r.kind));}
export function sendWorkspaceMessage(db,a,v,verifiedRecipient){const auth=collaborationAuthority(a);return db.transaction(()=>{const r=sendInternalMessage(nested(db),auth,v,verifiedRecipient);if(!r.replayed)audit(db,a,'message.send',r.id);return r;});}
export function markWorkspaceMessage(db,a,v){const auth=collaborationAuthority(a);return db.transaction(()=>{const r=markInternalMessage(nested(db),auth,v);if(!r.replayed)audit(db,a,'message.mark',r.id);return r;});}
export function readWorkspaceMessages(db,a,v){return internalMessages(db,collaborationAuthority(a),v);}
export function createWorkspaceNote(db,a,v){const auth=collaborationAuthority(a);return db.transaction(()=>{const r=createNote(nested(db),auth,v,id=>allowedNoteDocument(db,a,id));if(!r.replayed)audit(db,a,'note.create',r.id);return r;});}
export function reviseWorkspaceNote(db,a,v){const auth=collaborationAuthority(a);return db.transaction(()=>{const r=reviseNote(nested(db),auth,v,id=>allowedNoteDocument(db,a,id));if(!r.replayed)audit(db,a,'note.revise',r.id);return r;});}
export function readWorkspaceNotes(db,a,v){const source=branchScopedReadStore(db,a);return notesInbox(db,collaborationAuthority(a),v,id=>allowedNoteDocument(source,a,id));}
function drawerVarianceNotice(id,recipient){return {recipient,category:'pos',sourceType:'POSClose',sourceId:id,eventKey:'variance',priority:'Warning',titleAr:'فرق نقدي في إقفال وردية',titleEn:'Cash variance in POS shift close'};}
export function refreshWorkspaceNotifications(db,a){
 const auth=noticeAuthority(a);if(!can(a,'accounting'))return {created:0};
 return db.transaction(()=>{let created=0;const policy=settingsState(db,settingsAuthority(a)).company.value.alerts;
  if(hasModule(a,'pos')&&policy.drawerVariance){
   for(const row of db.rows("SELECT c.id FROM ps_close c WHERE c.tenant=? AND json_extract(c.result,'$.differenceMinor')<>0 AND NOT EXISTS(SELECT 1 FROM z_notice n WHERE n.tenant=c.tenant AND n.recipient=? AND n.source_type='POSClose' AND n.source_id=c.id AND n.event_key='variance') ORDER BY c.id",a.tenant,a.login)){
    if(scopedBranch(a)&&!branchScopeAllows(a,posDocumentBranches(db,a,row.id)))continue;
    const r=emitNotification(nested(db),{...auth,capabilities:['notice:emit']},drawerVarianceNotice(row.id,a.login));if(!r.replayed){audit(db,a,'notice.emit',r.id);created++;}
   }
  }
  const observedAt=isoNow();
  const sources={
   stock:(item,warehouse)=>db.rows('SELECT id,seq,balance_qty FROM p_stock WHERE tenant=? AND item=? AND warehouse=? ORDER BY seq DESC LIMIT 1',a.tenant,item,warehouse)[0],
   cart:cart=>db.rows('SELECT c.created,f.id final FROM ps_cart c LEFT JOIN ps_cart_final f ON f.tenant=c.tenant AND f.cart=c.id WHERE c.tenant=? AND c.id=?',a.tenant,cart)[0]
  };
  const targets=new Map();
  const add=t=>{if(scopedBranch(a)&&!(t.type==='StockLow'?warehouseAllowedByBranch(db,a,t.warehouse):branchScopeAllows(a,cartBranches(db,a,t.cart))))return;targets.set(alertConditionKey(t),t);};
  for(const row of activeAlertEpisodes(db,a,activeAlertIndexReady(nested(db),a.tenant))){const target=JSON.parse(row.input).target;if(hasModule(a,target.type==='StockLow'?'inventory':'pos'))add(target);}
  if(hasModule(a,'inventory')&&policy.stockLow){
   // The transactional read index holds exactly the last physical balance per
   // item/warehouse. Fall back to the immutable stock ledger while backfill
   // is incomplete; never infer a zero balance from a missing projection.
   const complete=db.rows('SELECT complete FROM w_stock_latest_sync WHERE tenant=?',a.tenant)[0]?.complete===1;
   const candidates=complete?db.rows("SELECT item,warehouse FROM w_stock_latest WHERE tenant=? AND qty<=? ORDER BY item,warehouse",a.tenant,policy.stockThreshold):db.rows("SELECT s.item,s.warehouse FROM p_stock s WHERE s.tenant=? AND s.balance_qty<=? AND s.seq=(SELECT MAX(x.seq) FROM p_stock x WHERE x.tenant=s.tenant AND x.item=s.item AND x.warehouse=s.warehouse) ORDER BY s.item,s.warehouse",a.tenant,policy.stockThreshold);
   for(const r of candidates)add({type:'StockLow',item:r.item,warehouse:r.warehouse});
  }
  if(hasModule(a,'pos')&&policy.staleDraft){
   const complete=activeCartIndexReady(nested(db),a.tenant);
   for(const r of overdueCartCandidates(db,a.tenant,new Date(Date.parse(observedAt)-policy.staleDraftHours*3600000).toISOString(),complete))add({type:'StaleCart',cart:r.id});
  }
  for(const target of targets.values()){
   const row=recordAlertEvent(nested(db),{...auth,capabilities:['notice:emit']},target,policy,sources,observedAt);
   if(row){audit(db,a,'alert.observe',row.id);if(row.kind==='Open')created++;}
  }
  return {created};
 });
}
export function readWorkspaceNotifications(db,a,v){noticeAuthority(a);validateNotificationQuery(v);refreshWorkspaceNotifications(db,a);return notificationInbox(db,noticeAuthority(a),v);}
export function markWorkspaceNotification(db,a,v){ok(!String(v?.requestId??'').startsWith('msg-notice:'),'Reserved message notification request');const auth=noticeAuthority(a);if(modulesLimited(a.entitlement)||a.roleProfile){const row=db.rows('SELECT * FROM z_notice WHERE tenant=? AND recipient=? AND id=?',a.tenant,a.login,v?.notice??'')[0];ok(row&&auth.allowedNoticeCategories.includes(row.category)&&branchNoticeAllowed(db,a,row),'Permission denied');}return db.transaction(()=>{const r=markNotification(nested(db),auth,v);if(!r.replayed)audit(db,a,'notice.mark',r.id);return r;});}
function workspaceLedger(db,a){
 return db.rows("SELECT account,SUM(debit) debit,SUM(credit) credit FROM (SELECT account,debit,credit FROM p_gl WHERE tenant=? UNION ALL SELECT x.code||' - '||x.name account,l.debit,l.credit FROM g_line l JOIN g_account x ON x.tenant=l.tenant AND x.code=l.account JOIN g_journal j ON j.tenant=l.tenant AND j.id=l.id WHERE l.tenant=? AND j.sealed=1) GROUP BY account ORDER BY account",a.tenant,a.tenant);
}
export function workspaceState(db,a){
 actor(a);const c=company(db,a,false);
 const items=itemRows(db,a).map(r=>({code:r.code,name:r.name,stock:!!r.stock,wholeUnit:!!r.whole,warehouse:r.warehouse}));
 const parties=db.rows('SELECT code,kind,name,vat,city FROM w_party WHERE tenant=? ORDER BY kind,code',a.tenant).filter(r=>financial(a)||a.role==='sales'&&r.kind==='Customer'||a.role==='purchasing'&&r.kind==='Supplier');
 const ledger=financial(a)?workspaceLedger(db,a):[];
 const chart=financial(a)?db.rows('SELECT code,name,root,control,active FROM g_account WHERE tenant=? ORDER BY code',a.tenant):[];
 const journals=financial(a)?db.rows('SELECT id FROM g_journal WHERE tenant=? AND sealed=1 ORDER BY rowid DESC',a.tenant).map(r=>readJournal(db,a,r.id)):[];
 const stocks=db.rows('SELECT s.item,s.warehouse,s.balance_qty qty,s.balance_value value,s.rate,s.seq FROM p_stock s WHERE s.tenant=? AND s.seq=(SELECT MAX(x.seq) FROM p_stock x WHERE x.tenant=s.tenant AND x.item=s.item AND x.warehouse=s.warehouse) ORDER BY s.item,s.warehouse',a.tenant).map(r=>{const reserved=totalReserved(db,a,r.item,r.warehouse);return {...(financial(a)?r:{item:r.item,warehouse:r.warehouse,qty:r.qty,value:null,rate:null,seq:r.seq}),reserved,available:r.qty-reserved};});
 return {ok:true,user:{login:a.login,role:a.role,tenant:a.tenant,expenseSelf:!!a.expenseEmployee&&!scopedBranch(a)&&(!a.entitlement?.managed||a.entitlement.modules.includes('expenses'))},capabilities:CAP[a.role],company:c,items,parties,warehouses:db.rows('SELECT code,name FROM w_warehouse WHERE tenant=? ORDER BY code',a.tenant),documents:c?docs(db,a,c):[],commercial:c?tradeState(db,a):[],ledger,stocks,chart,journals,reservations:financial(a)||a.role==='sales'?db.rows('SELECT id,order_id,date,event,result,invoice_doc FROM w_reservation WHERE tenant=? ORDER BY rowid DESC',a.tenant).map(r=>({id:r.id,order:r.order_id,date:r.date,event:r.event,invoice:r.invoice_doc,...JSON.parse(r.result)})):[],inventoryCounts:financial(a)?db.rows('SELECT id,date,input,result FROM w_count WHERE tenant=? ORDER BY rowid DESC',a.tenant).map(r=>({id:r.id,date:r.date,memo:JSON.parse(r.input).memo,...JSON.parse(r.result)})):[],accounts:financial(a)?(chart.length?chart.map(x=>x.code+' - '+x.name):Object.values(ACCOUNTS)):[]};
}
const commercialSalesKinds=['Sales Invoice','Sales Return','Sales Credit Note','Sales Debit Note','Delivery Note','Delivery Return'];
const commercialPurchaseKinds=['Purchase Invoice','Purchase Return','Purchase Credit Note','Purchase Debit Note','Purchase Receipt','Purchase Receipt Return'];
function paymentViewAuth(a){actor(a);ok(financial(a)&&(hasModule(a,'sales')||hasModule(a,'purchasing')),'Permission denied');}
export function workspacePaymentView(db,a,v,all=false,options={}){
 paymentViewAuth(a);const base=salesBase(db,a);if(!base.company)return base;
 const w=paymentDirectory(db,a,base.company,v,all,options);
 const permitted=op=>!a.roleProfile||a.roleProfile.operations.includes(op);
 const enabled=(!a.entitlement?.managed||a.entitlement.canWrite!==false);
 const capabilities={receive:enabled&&can(a,'receipt')&&hasModule(a,'sales')&&permitted('allocated-payment'),pay:enabled&&can(a,'supplierPayment')&&hasModule(a,'purchasing')&&permitted('allocated-payment'),receiveAdvance:enabled&&can(a,'receipt')&&hasModule(a,'sales')&&permitted('advance'),payAdvance:enabled&&can(a,'supplierPayment')&&hasModule(a,'purchasing')&&permitted('advance'),settle:enabled&&can(a,'return')&&permitted('credit-allocation'),refund:enabled&&can(a,'return')&&permitted('credit-refund'),reverse:mayReversePayment(a,'Customer')||mayReversePayment(a,'Supplier')};
 const accounts=(capabilities.post||capabilities.submit||capabilities.pay)?db.rows("SELECT code,name,control FROM g_account WHERE tenant=? AND active=1 AND root='Asset' AND control IN('cash','bank') ORDER BY code",a.tenant):[];
 const branches=branchDirectory(db,{...a,capabilities:['branch:read']}).branches.filter(b=>b.active&&branchScopeAllows(a,[b.code])).map(b=>({code:b.code,name:b.nameAr||b.nameEn}));
 return {...base,payments:{...w,accounts,capabilities,branches}};
}
export function workspacePaymentPartyLookup(db,a,v){paymentViewAuth(a);return paymentPartyLookup(db,a,v);}
function mayEditTerms(a){return ['owner','accountant'].includes(a.role)&&hasModule(a,'accounting')&&!scopedBranch(a)&&a.roleProfile?.costs!==false&&a.roleProfile?.profits!==false&&(!a.roleProfile||a.roleProfile.operations.includes('journal'))&&(!a.entitlement?.managed||a.entitlement.canWrite!==false);}
export function workspacePaymentTerms(db,a,v){paymentViewAuth(a);ok(allKeys(v,['document']),'Invalid term query');const doc=termDocument(db,a,v.document);ok(doc&&paymentVisibility(db,a,true).allows(doc.id,doc.partyKind),'Permission denied');const history=termHistory(db,a,doc.id).map(({revision,installments,reference,actor,created})=>({revision,installments,reference,actor,created}));const today=new Date(Date.now()+10800000).toISOString().slice(0,10),asOf=doc.date>today?doc.date:today,balance=db.rows('SELECT COALESCE(SUM(p.amount),0) balance FROM p_ple p JOIN p_doc e ON e.tenant=p.tenant AND e.id=p.id WHERE p.tenant=? AND p.invoice=? AND e.sealed=1 AND e.date<=?',a.tenant,doc.id,asOf)[0].balance;return {document:doc,asOf,history,canEdit:mayEditTerms(a),status:paymentTermStatus(doc.totalMinor,balance,asOf,history[0]?.installments??null)};}
export function saveWorkspacePaymentTerms(db,a,v){paymentViewAuth(a);ok(mayEditTerms(a),'Permission denied');const doc=termDocument(db,a,v?.document);ok(doc&&paymentVisibility(db,a,true).allows(doc.id,doc.partyKind),'Permission denied');return db.transaction(()=>{const r=savePaymentTerms(nested(db),{...a,capabilities:['terms:write']},v);if(!r.replayed)audit(db,a,'payment.terms',r.id);return r;});}
export function workspacePaymentDetail(db,a,v){
 paymentViewAuth(a);ok(allKeys(v,['id']),'Invalid payment detail');code(v.id);company(db,a);
 // A voucher is read by its exact sealed ID and branch evidence. No full
 // item catalog, GL directory or repeated tenant-wide scope materialization.
 const row=db.rows("SELECT d.id,d.kind,d.date,d.result,m.party_json,m.actor,m.created,CASE WHEN EXISTS(SELECT 1 FROM ps_sale x WHERE x.tenant=d.tenant AND x.invoice=d.id) OR EXISTS(SELECT 1 FROM ps_refund x WHERE x.tenant=d.tenant AND x.credit=d.id) OR EXISTS(SELECT 1 FROM ps_payment x WHERE x.tenant=d.tenant AND x.id=d.id) OR EXISTS(SELECT 1 FROM ps_settlement x WHERE x.tenant=d.tenant AND x.document=d.id) OR EXISTS(SELECT 1 FROM ps_refund x,json_each(x.result,'$.payments') p WHERE x.tenant=d.tenant AND json_extract(p.value,'$.kind')='Credit' AND json_extract(p.value,'$.id')=d.id) THEN 'POS' ELSE 'Commercial' END channel FROM p_doc d JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id WHERE d.tenant=? AND d.id=? AND d.sealed=1",a.tenant,v.id)[0],scope=paymentVisibility(db,a,true);
 ok(row&&row.channel==='Commercial'&&[...paymentReversibleKinds,'Payment Reversal'].includes(row.kind),'Permission denied');const party=JSON.parse(row.party_json),r=JSON.parse(row.result);ok(scope.allows(row.id,party.kind),'Permission denied');
 const refs=db.rows('SELECT p.invoice id,p.amount,d.kind,d.date,m.party_code,m.party_kind FROM p_ple p JOIN p_doc d ON d.tenant=p.tenant AND d.id=p.invoice JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id WHERE p.tenant=? AND p.id=? AND d.sealed=1 ORDER BY p.invoice',a.tenant,row.id).filter(x=>scope.allows(x.id,x.party_kind));
 const reversedBy=db.rows("SELECT id FROM p_doc WHERE tenant=? AND kind='Payment Reversal' AND sealed=1 AND json_extract(result,'$.original')=?",a.tenant,row.id)[0]?.id??null;
 return {id:row.id,kind:row.kind,date:row.date,actor:row.actor,created:row.created,party,amountMinor:row.kind==='Payment Entry'?Math.abs(r.ple.amountMinor):r.amountMinor,direction:row.kind==='Payment Entry'?(r.paymentType??'Receive'):r.direction,outstanding:['Customer Advance','Supplier Advance'].includes(row.kind)?referenceAdvanceBalance(db,{tenant:a.tenant,capabilities:['invoice:read']},row.id):null,original:r.original??r.ple?.invoice??null,reason:r.reason??null,originalKind:r.originalKind??null,reversedBy,canReverse:paymentReversibleKinds.includes(row.kind)&&!reversedBy&&mayReversePayment(a,party.kind)&&!hasPOSSettlementReference(db,a,refs.map(x=>x.id)),refs,ledger:hasModule(a,'accounting')&&!scopedBranch(a)&&a.roleProfile?.costs!==false&&a.roleProfile?.profits!==false?r.gl:[]};
}
function salesActor(a,purchase=false){actor(a);const module=purchase?'purchasing':'sales';ok((financial(a)||a.role===module)&&hasModule(a,module),'Permission denied');}
function salesBase(db,a){
 const c=company(db,a,false);
 return {ok:true,user:{login:a.login,role:a.role,tenant:a.tenant,expenseSelf:!!a.expenseEmployee&&!scopedBranch(a)&&(!a.entitlement?.managed||a.entitlement.modules.includes('expenses'))},company:c,capabilities:CAP[a.role],items:[],parties:[],warehouses:[],documents:[],commercial:[],ledger:[],stocks:[],chart:[],journals:[],reservations:[],inventoryCounts:[],accounts:[],entitlement:a.entitlement,roleProfile:a.roleProfile??null};
}
// Administrative pages do not need invoices, ledger, stock history or employees.
 // Fiscal preview uses the chart's labels only; all posting checks remain in
 // the original fiscal service and must not depend on this read model.
export function workspaceSettingsSource(db,a){actor(a);const base=salesBase(db,a);if(base.company&&financial(a)&&can(a,'profile')&&hasModule(a,'accounting')&&!scopedBranch(a))base.chart=db.rows('SELECT code,name,root,control,active FROM g_account WHERE tenant=? ORDER BY code',a.tenant);return base;}
const nonPOS="NOT EXISTS(SELECT 1 FROM ps_sale x WHERE x.tenant=d.tenant AND x.invoice=d.id) AND NOT EXISTS(SELECT 1 FROM ps_refund x WHERE x.tenant=d.tenant AND x.credit=d.id)";
export function workspaceSalesSource(db,a,purchase=false,range={},options={}){
 const base=salesRegisterSource(db,a,purchase,range,options);
 if(range.status==='Overdue'&&base.documents){const due=invoiceDueDates(db,a.tenant,base.documents.filter(x=>x.outstanding>0));base.documents=base.documents.map(x=>due.has(x.id)?{...x,dueDate:due.get(x.id)}:x);}return base;
}
function salesRegisterSource(db,a,purchase=false,range={},{legacy=false}={}){
 salesActor(a,purchase);const kinds=purchase?commercialPurchaseKinds:commercialSalesKinds,docKinds=kinds.map(k=>"'"+k+"'").join(','),moneyKinds=kinds.slice(0,4).map(k=>"'"+k+"'").join(',');const base=salesBase(db,a);
 if(!base.company)return base;
 // The caller has already validated its report/list range. Push exact
 // date and party predicates into SQLite before correlated ledger reads.
 const bounds=[],params=[a.tenant];if(range.from){bounds.push('d.date>=?');params.push(range.from);}if(range.to){bounds.push('d.date<=?');params.push(range.to);}if(range.party){bounds.push('m.party_code=?');params.push(range.party);}
 const limited=bounds.length?' AND '+bounds.join(' AND '):'';
 if(!legacy&&commercialReadIndexReady(db,a.tenant)){
  base.documents=db.rows(`SELECT d.id,d.kind,d.date,d.created,d.party_code,d.party_kind,d.name,d.total,d.outstanding,d.original FROM w_commercial_read d WHERE d.tenant=? AND d.channel='Commercial' AND d.kind IN(${docKinds})${limited.replace('m.party_code','d.party_code')} ORDER BY d.date DESC,d.id DESC`,...params).map(x=>({id:x.id,kind:x.kind,date:x.date,created:x.created,channel:'Commercial',party:{code:x.party_code,kind:x.party_kind,name:x.name},totalMinor:x.total,outstanding:x.outstanding,original:x.original}));
  if(!purchase&&!legacy)base.documents=withSalesLinks(db,a.tenant,base.documents,true).filter(x=>activityRowAllowed(a,x.activityType));return base;
 }
 base.documents=db.rows(`SELECT d.id,d.kind,d.date,m.created,m.party_code,m.party_kind,json_extract(m.party_json,'$.name') name,json_extract(d.result,'$.calculation.totalMinor') total,CASE WHEN d.kind IN(${moneyKinds}) THEN COALESCE((SELECT SUM(p.amount) FROM p_ple p WHERE p.tenant=d.tenant AND p.invoice=d.id),0) ELSE NULL END outstanding,json_extract(d.result,'$.original') original FROM p_doc d JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id WHERE d.tenant=? AND d.sealed=1 AND d.kind IN(${docKinds}) AND ${nonPOS}${limited} ORDER BY d.date DESC,d.id DESC`,...params).map(x=>({id:x.id,kind:x.kind,date:x.date,created:x.created,channel:'Commercial',party:{code:x.party_code,kind:x.party_kind,name:x.name},totalMinor:x.total,outstanding:x.outstanding,original:x.original}));
if(!purchase)base.documents=withSalesLinks(db,a.tenant,base.documents,true).filter(x=>activityRowAllowed(a,x.activityType));return base;
}
// A filter on activity, or a search that matches an order or customer PO
// number, selects documents by ID on top of the register's own columns.
const registerStatus={Open:'outstanding>0',Unpaid:'outstanding>0 AND outstanding>=total',Partial:'outstanding>0 AND outstanding<total',Settled:'outstanding=0',Credit:'outstanding<0',Physical:'outstanding IS NULL'};
// A due date is not in the register index, so overdue invoices are selected by ID.
const overdueIds=(db,a,purchase)=>JSON.stringify(overdueInvoices(db,a.tenant,db.rows("SELECT id,date FROM w_commercial_read WHERE tenant=? AND channel='Commercial' AND kind IN(?,?) AND outstanding>0",a.tenant,...(purchase?['Purchase Invoice','Purchase Debit Note']:['Sales Invoice','Sales Debit Note']))));
function registerConditions(db,a,v,purchase,add){
 if(v.status==='Overdue')add('id IN(SELECT value FROM json_each(?))',overdueIds(db,a,purchase));else if(v.status!=='All')add('('+registerStatus[v.status]+')');
 if(Object.hasOwn(v,'min'))add('ABS(total)>=?',v.min);if(Object.hasOwn(v,'max'))add('ABS(total)<=?',v.max);
}
const registerActivitySQL=s=>'id '+(s.activity.exclude?'NOT IN':'IN')+'(SELECT value FROM json_each(?))';
// Server-side register paging for the common no-text-search path. Scope
// remains authoritative; branch-specific and normalized text matching use
// the original exact path until their indexed predicates are available.
export function workspaceSalesPagedSource(db,a,v,purchase=false,pageSize=25){
 salesActor(a,purchase);ok(!scopedBranch(a)&&typeof v.query==='string'&&Number.isSafeInteger(pageSize)&&pageSize>=1&&pageSize<=100,'Invalid paged sales query');
 const base=salesBase(db,a),prefix=purchase?'Purchase':'Sales',kinds=purchase?commercialPurchaseKinds:commercialSalesKinds;
 const zero={invoiceCount:0,invoices:0,debits:0,credits:0,open:0,availableCredits:0};
 if(!base.company)return {...base,salesPage:{page:1,pages:1,total:0,rows:[],metrics:zero}};
 if(!commercialReadIndexReady(db,a.tenant))return commercialSalesPage(workspaceSalesSource(db,a,purchase,v,{legacy:true}),v,purchase,pageSize);
 const bounds=[],params=[a.tenant],selection=purchase?{}:salesRegisterSelection(db,a.tenant,v);if(v.from){bounds.push('d.date>=?');params.push(v.from);}if(v.to){bounds.push('d.date<=?');params.push(v.to);}if(v.party){bounds.push('d.party_code=?');params.push(v.party);}if(selection.activity){bounds.push('d.'+registerActivitySQL(selection));params.push(JSON.stringify(selection.activity.ids));}
 const limited=bounds.length?' AND '+bounds.join(' AND '):'';
 const docKinds=kinds.map(x=>"'"+x+"'").join(',');
 const cte=`WITH register AS (SELECT id,kind,date,created,party_code,party_kind,name,total,outstanding,original,list_key,list_unsafe FROM w_commercial_read d WHERE d.tenant=? AND d.channel='Commercial' AND d.kind IN(${docKinds})${limited})`;
 const conditions=[],filters=[];
 if(v.kind!=='All'){const selected=v.kind==='Adjustments'?[prefix+' Credit Note',prefix+' Debit Note',prefix+' Return']:v.kind==='Physical'?kinds.slice(4):[v.kind];conditions.push('kind IN('+selected.map(()=>'?').join(',')+')');filters.push(...selected);}
  registerConditions(db,a,v,purchase,(sql,...p)=>{conditions.push(sql);filters.push(...p);});
 const q=normalizeSearch(v.query),structural=conditions.length?conditions.join(' AND '):'1';
 let fallback=false,exactSearch='',unsupported='';
 if(q){exactSearch='instr(list_key,?)>0';unsupported='list_unsafe=1';fallback=!!db.rows("SELECT 1 FROM w_commercial_read INDEXED BY next_commercial_read_unsafe WHERE tenant=? AND channel='Commercial' AND list_unsafe=1 LIMIT 1",a.tenant).length;if(!fallback){conditions.push(selection.search?'('+exactSearch+' OR id IN(SELECT value FROM json_each(?)))':exactSearch);filters.push(q,...(selection.search?[JSON.stringify(selection.search)]:[]));}}
 const predicate=conditions.length?conditions.join(' AND '):'1';
 const arow=db.rows(cte+` SELECT COUNT(CASE WHEN ${predicate} THEN 1 END) matched,COUNT(CASE WHEN kind='${prefix} Invoice' THEN 1 END) invoiceCount,COALESCE(SUM(CASE WHEN kind='${prefix} Invoice' THEN total ELSE 0 END),0) invoices,COALESCE(SUM(CASE WHEN kind='${prefix} Debit Note' THEN total ELSE 0 END),0) debits,COALESCE(SUM(CASE WHEN kind IN('${prefix} Return','${prefix} Credit Note') THEN total ELSE 0 END),0) credits,COALESCE(SUM(CASE WHEN outstanding>0 THEN outstanding ELSE 0 END),0) open,COALESCE(SUM(CASE WHEN outstanding<0 THEN outstanding ELSE 0 END),0) availableCredits FROM register`,...params,...filters)[0];
 for(const n of Object.values(arow))ok(Number.isSafeInteger(n),'Sales total exceeds exact range');
 const {matched,...metrics}=arow;
 const map=x=>({id:x.id,kind:x.kind,date:x.date,created:x.created,channel:'Commercial',party:{code:x.party_code,kind:x.party_kind,name:x.name},totalMinor:x.total,outstanding:x.outstanding,original:x.original,status:x.outstanding===null?'Physical':x.outstanding<0?'Credit':x.outstanding>0?'Open':'Settled'});
 let total=matched,rows,pages,page;
 if(fallback){
  // The SQL prefilter is a superset. Unknown Unicode is checked with the
  // original NFKD matcher, preserving accents, ligatures and uncommon scripts.
  const candidates=db.rows(cte+' SELECT * FROM register WHERE '+structural+' AND ('+exactSearch+' OR '+unsupported+(selection.search?' OR id IN(SELECT value FROM json_each(?))':'')+') ORDER BY date DESC,id DESC',...params,...filters,q,...(selection.search?[JSON.stringify(selection.search)]:[])).map(map).filter(x=>selection.search?.includes(x.id)||normalizeSearch([x.id,x.kind,x.party.name,x.party.code,x.original].join(' ')).includes(q));
  total=candidates.length;pages=Math.max(1,Math.ceil(total/pageSize));page=Math.min(v.page,pages);rows=candidates.slice((page-1)*pageSize,page*pageSize);
 }else{pages=Math.max(1,Math.ceil(total/pageSize));page=Math.min(v.page,pages);const start=(page-1)*pageSize,count=Math.min(pageSize,Math.max(0,total-start)),tail=total-start-count,reverse=tail<start,order=reverse?'ASC':'DESC';rows=db.rows(cte+' SELECT * FROM register WHERE '+predicate+' ORDER BY date '+order+',id '+order+' LIMIT ? OFFSET ?',...params,...filters,count,reverse?tail:start).map(map);if(reverse)rows.reverse();}
 if(!purchase)rows=withSalesLinks(db,a.tenant,rows);
 return {...base,salesPage:{page,pages,total,rows,metrics}};
}
// Locate adjacent records in the current authorized filtered register without
// downloading the surrounding document payloads.
function salesNavigationPredicate(db,a,v,purchase){
 salesActor(a,purchase);if(scopedBranch(a)||!commercialReadIndexReady(db,a.tenant)||(normalizeSearch(v.query)&&db.rows("SELECT 1 FROM w_commercial_read INDEXED BY next_commercial_read_unsafe WHERE tenant=? AND channel='Commercial' AND list_unsafe=1 LIMIT 1",a.tenant).length))return undefined;
 const prefix=purchase?'Purchase':'Sales',kinds=purchase?commercialPurchaseKinds:commercialSalesKinds,clauses=["tenant=?","channel='Commercial'","kind IN("+kinds.map(x=>"'"+x+"'").join(',')+")"],params=[a.tenant],add=(sql,...p)=>{clauses.push(sql);params.push(...p);};
 if(v.from)add('date>=?',v.from);if(v.to)add('date<=?',v.to);if(v.party)add('party_code=?',v.party);
 if(v.kind!=='All'){const chosen=v.kind==='Adjustments'?[prefix+' Credit Note',prefix+' Debit Note',prefix+' Return']:v.kind==='Physical'?kinds.slice(4):[v.kind];add('kind IN('+chosen.map(()=>'?').join(',')+')',...chosen);}
  registerConditions(db,a,v,purchase,add);
 const q=normalizeSearch(v.query),selection=purchase?{}:salesRegisterSelection(db,a.tenant,v);if(selection.activity)add(registerActivitySQL(selection),JSON.stringify(selection.activity.ids));if(q)selection.search?add('(instr(list_key,?)>0 OR id IN(SELECT value FROM json_each(?)))',q,JSON.stringify(selection.search)):add('instr(list_key,?)>0',q);
 return {where:' FROM w_commercial_read WHERE '+clauses.join(' AND '),params};
}
// Only indexed, provably exact predicates use the compact ID projection.
// Scoped and Unicode-unsafe records keep the established authorized matcher.
export function workspaceSalesNavigationIds(db,a,v,purchase=false){
 const predicate=salesNavigationPredicate(db,a,v,purchase);if(!predicate)return undefined;
 const {where,params}=predicate;
 // Bound the cacheable snapshot; very large registers use the original
 // indexed rank query instead of materializing an unbounded array.
 const rows=db.rows('SELECT id'+where+' ORDER BY date DESC,id DESC LIMIT 6001',...params);
 return rows.length>6000?null:rows.map(r=>r.id);
}
export function workspaceSalesRecordPosition(db,a,v,purchase,id){
 const predicate=salesNavigationPredicate(db,a,v,purchase);if(!predicate)return undefined;
 const {where,params}=predicate,current=db.rows('SELECT date,id'+where+' AND id=?',...params,id)[0];if(!current)return null;
 const before=' AND (date>? OR (date=? AND id>?))',after=' AND (date<? OR (date=? AND id<?))',args=[...params,current.date,current.date,current.id];
 const total=db.rows('SELECT COUNT(*) n'+where,...params)[0].n,position=db.rows('SELECT COUNT(*) n'+where+before,...args)[0].n+1,previous=db.rows('SELECT id'+where+before+' ORDER BY date ASC,id ASC LIMIT 1',...args)[0]?.id??null,next=db.rows('SELECT id'+where+after+' ORDER BY date DESC,id DESC LIMIT 1',...args)[0]?.id??null;
 return {position,total,previous,next};
}
function invoiceRecordHeader(db,a,doc,meta,printed,originOrder){
 const permitted=id=>permittedDocument(db,a,id)&&branchScopeAllows(a,businessDocumentBranches(db,a,id)),profile=printed.buyer.profile??{},details=printed.details??{},linked=originOrder&&permitted(originOrder.id)?JSON.parse(originOrder.request_json).printDetails??{}:{};
 const companySnapshot=JSON.parse(meta.company_json),sealed=db.rows('SELECT payload FROM p_doc WHERE tenant=? AND id=? AND sealed=1',a.tenant,doc.id)[0],posted=sealed?JSON.parse(sealed.payload):{},policy=posted.policy??{};
 const canJournal=financial(a)&&hasModule(a,'accounting')&&!scopedBranch(a)&&a.roleProfile?.costs!==false&&a.roleProfile?.profits!==false;
 const revenue=policy.accounts?.revenue,lineAccount=canJournal&&doc.kind==='Sales Invoice'&&typeof revenue==='string'&&doc.gl.some(g=>g.account===revenue&&g.credit===doc.calculation.netMinor)?revenue:null;
 if(!canJournal)doc.gl=[];
 const bill=db.rows("SELECT result FROM w_fulfillment WHERE tenant=? AND doc=? AND event='Bill'",a.tenant,doc.id)[0],allocations=bill?JSON.parse(bill.result).allocations??[]:[];
 const deliverySources=[...new Set(allocations.flatMap(l=>(l.links??[]).map(x=>x.doc)).filter(x=>typeof x==='string'))].flatMap(id=>{const r=db.rows("SELECT id,date,kind FROM p_doc WHERE tenant=? AND id=? AND sealed=1 AND kind IN('Delivery Note','Purchase Receipt')",a.tenant,id)[0];return r&&permitted(id)?[r]:[];}).sort((x,y)=>x.date.localeCompare(y.date)||x.id.localeCompare(y.id));
 // A measured service's handover is not a physical delivery note. Display
 // only an actual stored event, and only if the originating order is visible.
 const serviceHandover=originOrder&&doc.progressLinked&&permitted(originOrder.id)?db.rows("SELECT json_extract(input,'$.date') date FROM w_service_order_event WHERE tenant=? AND order_id=? AND event='Handover' ORDER BY rowid LIMIT 1",a.tenant,originOrder.id)[0]?.date??null:null;
 const termRow=db.rows('SELECT input FROM p_terms_event WHERE tenant=? AND document=? ORDER BY revision DESC LIMIT 1',a.tenant,doc.id)[0],installments=termRow?JSON.parse(termRow.input).installments??null:null;
 return {posted:true,currency:companySnapshot.currency??policy.currency??null,created:meta.created,actor:meta.actor,legalAddress:[profile.building,profile.street,profile.district,printed.buyer.city,profile.region,profile.postal,profile.additional,profile.country].filter(Boolean).join(' · '),invoiceAddress:details.invoiceAddress||null,deliveryAddress:details.deliveryAddress||linked.deliveryAddress||null,linkedConditions:linked.conditions||null,vat:doc.party.vat||null,taxRateBps:Number.isSafeInteger(policy.taxRate)?policy.taxRate:null,taxInclusive:posted.command?.included===true,installments,lineAccount,canJournal,dueDate:['Sales Invoice','Purchase Invoice'].includes(doc.kind)?invoiceDueDates(db,a.tenant,[{id:doc.id,date:doc.date}]).get(doc.id)??null:null,paymentStatus:doc.outstanding===0?'Settled':doc.outstanding>0&&doc.outstanding<doc.calculation.totalMinor?'Partial':doc.outstanding>0?'Open':null,deliverySources,serviceHandover};
}
export function workspaceSalesDetailSource(db,a,v,purchase=false,{legacy=false}={}){
 salesActor(a,purchase);const kinds=purchase?commercialPurchaseKinds:commercialSalesKinds,partyKind=purchase?'Supplier':'Customer',settleKinds=[...kinds.slice(0,4),partyKind+' Advance'].map(k=>"'"+k+"'").join(',');ok(allKeys(v,['id'])||allKeys(v,['id','navigation']),'Invalid sales detail');code(v.id);
 const base=salesBase(db,a);if(!base.company)return base;
 base.documents=docs(db,a,base.company,v.id).filter(d=>d.channel==='Commercial'&&kinds.includes(d.kind));
 ok(base.documents.length===1,'Unknown commercial sales document');
 const doc=base.documents[0];
 if(!legacy&&scopedBranch(a))ok(branchScopeAllows(a,businessDocumentBranches(db,a,doc.id)),'Permission denied');
 const fiscalMeta=meta(db,a,doc.id),printRequest=db.rows('SELECT payload FROM w_request WHERE tenant=? AND doc=?',a.tenant,doc.id)[0],originOrder=doc.commercialReference?tradeRow(db,a,doc.commercialReference):null;
 if(doc.kind==='Sales Invoice'&&doc.commercialReference&&permittedDocument(db,a,doc.commercialReference)&&branchScopeAllows(a,businessDocumentBranches(db,a,doc.commercialReference))){doc.customerPOEvidence=commercialEvidenceList(db,a,doc.commercialReference);const allTimesheets=commercialEvidenceList(db,a,doc.commercialReference,'CustomerTimesheet'),measured=(printRequest?JSON.parse(printRequest.payload).lines??[]:[]).filter(l=>l.measurement).map(l=>l.measurement.evidenceId);doc.customerTimesheetEvidence=measured.length?allTimesheets.filter(x=>measured.includes(x.id)):allTimesheets;}
 if(fiscalMeta&&printRequest){const printed=commercialPrintData(db,a.tenant,{id:doc.id,kind:doc.kind,company:JSON.parse(fiscalMeta.company_json),party:JSON.parse(fiscalMeta.party_json),created:fiscalMeta.created,command:JSON.parse(printRequest.payload),sourceOrder:originOrder});doc.printDetails=printed.details;if(printed.activity)doc.activity=printed.activity;if(['Sales Invoice','Purchase Invoice'].includes(doc.kind))doc.invoiceHeader=invoiceRecordHeader(db,a,doc,fiscalMeta,printed,originOrder);}
 const linkFields=`d.id,d.kind,d.date,json_extract(m.party_json,'$.name') name,COALESCE(json_extract(d.result,'$.calculation.totalMinor'),json_extract(d.result,'$.amountMinor'),ABS(json_extract(d.result,'$.ple.amountMinor'))) total`;
 const links=legacy?db.rows(`SELECT DISTINCT ${linkFields} FROM p_doc d JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id WHERE d.tenant=? AND d.sealed=1 AND d.id<>? AND (d.id=? OR json_extract(d.result,'$.original')=? OR EXISTS(SELECT 1 FROM p_ple p WHERE p.tenant=d.tenant AND p.id=d.id AND p.invoice=?)) AND ${nonPOS} ORDER BY d.date DESC,d.id DESC`,a.tenant,doc.id,doc.original??'',doc.id,doc.id):db.rows(`WITH refs(id) AS (SELECT id FROM p_doc WHERE tenant=? AND id=? AND sealed=1 UNION SELECT id FROM p_doc WHERE tenant=? AND sealed=1 AND json_extract(result,'$.original')=? UNION SELECT id FROM p_ple WHERE tenant=? AND invoice=?) SELECT ${linkFields} FROM refs CROSS JOIN p_doc d ON d.tenant=? AND d.id=refs.id JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id WHERE d.sealed=1 AND d.id<>? AND ${nonPOS} ORDER BY d.date DESC,d.id DESC`,a.tenant,doc.original??'',a.tenant,doc.id,a.tenant,doc.id,a.tenant,doc.id);
 const scoped=legacy?branchScopedReadStore(db,a):db;
 const branchAllowed=id=>(!legacy&&!scopedBranch(a))||branchScopeAllows(a,businessDocumentBranches(scoped,a,id));
 doc.related=links.filter(l=>permittedDocument(db,a,l.id)&&branchAllowed(l.id)).map(l=>({id:l.id,kind:l.kind,date:l.date,party:l.name,totalMinor:l.total}));
 // Shared receivable settlement sources are explicitly linked to the same
 // customer. POS documents never become commercial-screen candidates.
 const permitted=id=>permittedDocument(db,a,id)&&branchAllowed(id);
 if(Number.isSafeInteger(doc.outstanding)&&can(a,'return')&&(!a.roleProfile||a.roleProfile.operations.includes('credit-allocation'))){
  const query=`SELECT d.id,d.kind,d.date,COALESCE((SELECT SUM(p.amount) FROM p_ple p WHERE p.tenant=d.tenant AND p.invoice=d.id),0) outstanding FROM p_doc d JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id WHERE d.tenant=? AND d.id<>? AND d.sealed=1 AND m.party_code=? AND m.party_kind=? AND d.kind IN(${settleKinds}) AND ${nonPOS}`;
  const args=[a.tenant,doc.id,doc.party.code,partyKind],opposite=r=>doc.outstanding>0?r.outstanding<0:doc.outstanding<0&&r.outstanding>0;
  // A settled record has no allocation candidates. Never materialize or
  // resolve branch rights for same-sign balances that cannot be selected.
  const candidates=legacy?db.rows(query+' ORDER BY d.date,d.id',...args):doc.outstanding===0?[]:db.rows('SELECT * FROM ('+query+') WHERE outstanding '+(doc.outstanding>0?'<':'>')+' 0 ORDER BY date,id',...args);
  doc.settlementCandidates=legacy?candidates.filter(r=>permitted(r.id)&&opposite(r)):candidates.filter(r=>opposite(r)&&permitted(r.id));
 }
 if((can(a,purchase?'supplierPayment':'receipt')||can(a,'return'))&&(!a.roleProfile||a.roleProfile.operations.some(x=>['allocated-payment','credit-refund'].includes(x))))doc.paymentAccounts=db.rows("SELECT code,name,control FROM g_account WHERE tenant=? AND active=1 AND root='Asset' AND control IN('cash','bank') ORDER BY code",a.tenant);

 return base;
}
export function workspaceSalesTradeSource(db,a,kind,purchase=false,range={}){
 salesActor(a,purchase);ok((purchase?['Purchase Order']:['Quotation','Sales Order']).includes(kind),'Invalid commercial sales type');
 const base=salesBase(db,a);if(!base.company)return base;
 const bounds=[],args=[a.tenant,kind];if(range.from){bounds.push('t.date>=?');args.push(range.from);}if(range.to){bounds.push('t.date<=?');args.push(range.to);}
 base.commercial=db.rows("SELECT t.id,t.display_number,t.quote_state,json_extract(t.request_json,'$.activity.type') activity_type,(SELECT z.event FROM w_service_order_event z WHERE z.tenant=t.tenant AND z.order_id=t.id AND z.event IN('Handover','Return','Close') ORDER BY z.audit_seq DESC LIMIT 1) service_state,t.kind,t.date,t.created,t.actor,(SELECT COUNT(*) FROM w_fulfillment f WHERE f.tenant=t.tenant AND f.order_id=t.id AND f.event='Bill') bill_count,t.original,json_extract(t.party_json,'$.name') party_name,json_extract(t.party_json,'$.code') party_code,json_extract(t.calculation_json,'$.totalMinor') total,(SELECT q.id FROM w_trade q WHERE q.tenant=t.tenant AND q.original=t.id) linked_order,l.invoice_id,(SELECT COUNT(*) FROM w_fulfillment f WHERE f.tenant=t.tenant AND f.order_id=t.id) fulfillment_count,(SELECT result FROM w_service_progress g WHERE g.tenant=t.tenant AND g.order_id=t.id ORDER BY rowid DESC LIMIT 1) progress_result,EXISTS(SELECT 1 FROM json_each(t.request_json,'$.lines') li WHERE json_type(li.value,'$.warehouse')='text') has_stock,CASE WHEN EXISTS(SELECT 1 FROM w_service_order_event z WHERE z.tenant=t.tenant AND z.order_id=t.id AND z.event='Close') THEN 1 WHEN t.kind IN('Sales Order','Purchase Order') AND NOT EXISTS(SELECT 1 FROM json_each(t.request_json,'$.lines') li WHERE json_extract(li.value,'$.billingUnit') IN('monthly-hours','actual-hours') OR (json_type(li.value,'$.warehouse')='text' AND (CASE WHEN t.kind='Purchase Order' AND json_extract(t.calculation_json,'$.lines['||li.key||'].netMinor')=0 THEN COALESCE((SELECT SUM(json_extract(l.value,'$.quantity')) FROM w_fulfillment f,json_each(f.result,'$.lines') l WHERE f.tenant=t.tenant AND f.order_id=t.id AND f.event='Receive' AND json_extract(l.value,'$.lineIndex')=CAST(li.key AS INTEGER)),0)-COALESCE((SELECT SUM(json_extract(l.value,'$.quantity')) FROM w_fulfillment_return f,json_each(f.result,'$.lines') l WHERE f.tenant=t.tenant AND f.order_id=t.id AND json_extract(l.value,'$.lineIndex')=CAST(li.key AS INTEGER)),0) ELSE (COALESCE((SELECT SUM(json_extract(l.value,'$.quantity')) FROM w_fulfillment f,json_each(f.result,'$.lines') l WHERE f.tenant=t.tenant AND f.order_id=t.id AND f.event='Bill' AND json_extract(l.value,'$.lineIndex')=CAST(li.key AS INTEGER)),0)-COALESCE((SELECT SUM(json_extract(l.value,'$.quantity')) FROM w_fulfillment_credit f,json_each(f.result,'$.allocations') l WHERE f.tenant=t.tenant AND f.order_id=t.id AND json_extract(l.value,'$.orderLineIndex')=CAST(li.key AS INTEGER)),0)) END)<>CAST(json_extract(li.value,'$.quantity') AS INTEGER)) OR (json_type(li.value,'$.warehouse') IS NULL AND COALESCE((SELECT SUM(json_extract(l.value,'$.netMinor')) FROM w_service_progress p,json_each(p.result,'$.lines') l WHERE p.tenant=t.tenant AND p.order_id=t.id AND json_extract(l.value,'$.lineIndex')=CAST(li.key AS INTEGER)),0)<>json_extract(t.calculation_json,'$.lines['||li.key||'].netMinor'))) THEN 1 ELSE 0 END billing_complete FROM w_trade_active t LEFT JOIN w_trade_link l ON l.tenant=t.tenant AND l.order_id=t.id WHERE t.tenant=? AND t.kind=?"+(bounds.length?' AND '+bounds.join(' AND '):'')+' ORDER BY t.date DESC,t.id DESC',...args).map(r=>({id:r.id,...(r.kind==='Quotation'?{number:r.display_number,quoteState:r.quote_state}:{}),kind:r.kind,date:r.date,created:r.created,actor:r.actor,billCount:r.bill_count,...(r.activity_type?{activityType:r.activity_type}:{}),original:r.original,linkedOrder:r.linked_order,linkedInvoice:r.invoice_id,serviceState:r.service_state??null,party:{kind:purchase?'Supplier':'Customer',code:r.party_code,name:r.party_name},calculation:{totalMinor:r.total},fulfillment:[],fulfillmentCount:r.fulfillment_count,billingComplete:!!r.billing_complete||!!r.invoice_id,progressStatus:r.progress_result?(JSON.parse(r.progress_result).remaining.every(n=>n===0)?(r.has_stock?'ServiceComplete':'Complete'):'Partial'):null}));
 if(!purchase)base.commercial=base.commercial.filter(x=>activityRowAllowed(a,x.activityType));
  if(!purchase&&base.commercial.length){
   const orders=base.commercial.length<=200?[...new Set(base.commercial.map(d=>d.kind==='Quotation'?d.linkedOrder:d.id).filter(Boolean))]:null,list=orders?JSON.stringify(orders):null;
  // Amounts are left out while the register index is still being prepared.
  const totals=commercialReadIndexReady(db,a.tenant)?orderBillingTotals(db,a.tenant,orders):null,numbers=new Map(db.rows("SELECT t.id,COALESCE((SELECT p.number FROM w_customer_po p WHERE p.tenant=t.tenant AND p.order_id=t.id ORDER BY p.audit_seq DESC LIMIT 1),NULLIF(json_extract(t.request_json,'$.printDetails.reference'),'')) number FROM w_trade t WHERE t.tenant=? AND t.kind='Sales Order'"+(list?' AND t.id IN(SELECT value FROM json_each(?))':''),a.tenant,...(list?[list]:[])).map(r=>[r.id,r.number]));
  base.commercial=base.commercial.map(d=>{const order=d.kind==='Quotation'?d.linkedOrder:d.id,t=order&&totals?totals.get(order)??{billedMinor:0,outstandingMinor:0}:null,number=order?numbers.get(order):null;return {...d,...(number?{customerPO:number}:{}),...(t?{billedMinor:t.billedMinor,outstandingMinor:t.outstandingMinor}:{})};});
 }
 return base;
}
// Navigation uses only the filterable index fields; no amounts, history or line arrays.
export function workspaceTradeNavigationSource(db,a,v,purchase=false){
 salesActor(a,purchase);const base=salesBase(db,a);const args=[a.tenant,v.kind],bounds=[];if(v.from){bounds.push('t.date>=?');args.push(v.from);}if(v.to){bounds.push('t.date<=?');args.push(v.to);}
 base.commercial=db.rows("SELECT t.id,t.kind,t.date,t.display_number,json_extract(t.request_json,'$.activity.type') activity_type,json_extract(t.party_json,'$.name') party_name,json_extract(t.party_json,'$.code') party_code,(SELECT q.id FROM w_trade q WHERE q.tenant=t.tenant AND q.original=t.id) linked_order,l.invoice_id FROM w_trade_active t LEFT JOIN w_trade_link l ON l.tenant=t.tenant AND l.order_id=t.id WHERE t.tenant=? AND t.kind=?"+(bounds.length?' AND '+bounds.join(' AND '):'')+' ORDER BY t.date DESC,t.id DESC',...args).map(r=>({id:r.id,kind:r.kind,date:r.date,...(r.activity_type?{activityType:r.activity_type}:{}),...(r.kind==='Quotation'?{number:r.display_number}:{}),party:{kind:purchase?'Supplier':'Customer',name:r.party_name,code:r.party_code},linkedOrder:r.linked_order,linkedInvoice:r.invoice_id,fulfillment:[]}));
if(!purchase)base.commercial=base.commercial.filter(x=>activityRowAllowed(a,x.activityType));
  if(v.status&&base.commercial.length){const full=new Map(workspaceSalesTradeSource(db,a,v.kind,purchase,v).commercial.map(x=>[x.id,x]));base.commercial=base.commercial.map(x=>({...full.get(x.id),...x}));}
   if(!purchase&&v.query&&base.commercial.length){const numbers=new Map(workspaceSalesTradeSource(db,a,v.kind,false,v).commercial.map(x=>[x.id,x.customerPO]));base.commercial=base.commercial.map(x=>numbers.get(x.id)?{...x,customerPO:numbers.get(x.id)}:x);}
 return base;
}
// Delivery and return follow-up over authorized sales orders only.
export function workspaceSalesDeliverySource(db,a,purchase=false){
 salesActor(a,purchase);const base=salesBase(db,a);if(base.company)base.commercial=salesDeliveryRows(db,a.tenant,purchase).filter(x=>purchase||activityRowAllowed(a,x.activityType));return base;
}
function canReadOrderProfit(a){return financial(a)&&hasModule(a,'sales')&&hasModule(a,'accounting')&&!scopedBranch(a)&&a.roleProfile?.costs!==false&&a.roleProfile?.profits!==false&&(!a.roleProfile||a.roleProfile.operations.includes('state'));}
function canWriteOrderProfit(a){return canReadOrderProfit(a)&&['owner','accountant'].includes(a.role)&&can(a,'journal')&&(!a.entitlement?.managed||a.entitlement.canWrite!==false)&&(!a.roleProfile||a.roleProfile.operations.includes('journal'));}
function orderCostAuthority(a,write=false){actor(a);ok(write?canWriteOrderProfit(a):canReadOrderProfit(a),'Permission denied');return {...a,capabilities:['order-cost:read',...(write?['order-cost:write']:[])]};}
export function workspaceOrderProfit(db,a,v){const auth=orderCostAuthority(a);ok(allKeys(v,['order']),'Invalid order profitability query');return {...orderFinancialSummary(db,auth,v.order),canAssign:canWriteOrderProfit(a),canRelease:canWriteOrderProfit(a)};}
export function workspaceOrderCosts(db,a,v){const auth=orderCostAuthority(a,v?.mode==='available');return orderCostLookup(db,auth,v);}
export function workspaceAssignOrderCost(db,a,v){const auth=orderCostAuthority(a,true);return db.transaction(()=>{const r=assignOrderCost(nested(db),auth,v);if(!r.replayed)audit(db,a,'order.cost.assign',r.id);return r;});}
export function workspaceReleaseOrderCost(db,a,v){const auth=orderCostAuthority(a,true);return db.transaction(()=>{const r=releaseOrderCost(nested(db),auth,v);if(!r.replayed)audit(db,a,'order.cost.release',r.id);return r;});}
export function workspaceSalesTradeDetailSource(db,a,v,purchase=false,{legacy=false}={}){
 salesActor(a,purchase);ok(allKeys(v,['id','kind',...(Object.hasOwn(v,'navigation')?['navigation']:[])])&&(purchase?['Purchase Order']:['Quotation','Sales Order']).includes(v.kind),'Invalid trade detail');code(v.id);
 const base=salesBase(db,a);if(!base.company)return base;
 const d=tradeState(db,a,v.id).find(x=>x.kind===v.kind);ok(d,'Unknown commercial sales document');
 if(!legacy&&scopedBranch(a))ok(branchScopeAllows(a,businessDocumentBranches(db,a,d.id)),'Permission denied');
 if(canReadOrderProfit(a)){if(d.kind==='Sales Order')d.orderProfit=workspaceOrderProfit(db,a,{order:d.id});else if(d.kind==='Quotation'&&d.linkedOrder){const linked=tradeRow(db,a,d.linkedOrder);if(linked?.kind==='Sales Order')d.orderProfit={...workspaceOrderProfit(db,a,{order:d.linkedOrder}),canAssign:false,canRelease:false,linkedQuotation:true};}}
 if(d.kind==='Sales Order'&&permittedDocument(db,a,d.id)&&branchScopeAllows(a,businessDocumentBranches(db,a,d.id))){d.customerPOEvidence=commercialEvidenceList(db,a,d.id);d.customerTimesheetEvidence=commercialEvidenceList(db,a,d.id,'CustomerTimesheet');}
 if(!purchase){const order=d.kind==='Sales Order'?d.id:d.linkedOrder;if(order&&permittedDocument(db,a,order)&&branchScopeAllows(a,businessDocumentBranches(db,a,order))){d.cycle=salesCycle(db,a.tenant,order,id=>permittedDocument(db,a,id)&&branchScopeAllows(a,businessDocumentBranches(db,a,id)));if(d.kind==='Sales Order')d.customerPOHistory=customerPOHistory(db,a.tenant,order);}}
  if(d.kind!=='Quotation')d.invoiceDraft=openInvoiceDrafts(db,a.tenant,{order:d.id})[0]??null;
  const tr=tradeRow(db,a,d.id),revision=d.kind==='Quotation'?quoteVersion(db,a,d.id):null;if(d.kind==='Sales Order'&&(d.lines.some(l=>measuredServiceUnit(l.billingUnit))||orderEquipmentIds(tr).length)){d.serviceLifecycle=serviceOrderLifecycle(db,a,d.id);d.serviceCoverage=serviceOrderCoverage(db,a,tr);}if(d.kind==='Sales Order'){d.equipmentUnits=orderEquipmentIds(tr).map(id=>{const u=db.rows("SELECT number,input FROM r_unit WHERE tenant=? AND id=?",a.tenant,id)[0];if(!u)return null;const x=rentalUnitIdentity(db,a,id);return {id,number:u.number,name:JSON.parse(u.input).name,plate:x?.plate??null,type:x?.type??null,...(rentalScreenVisible(a)?{supplier:x?.supplier??null,supplierName:x?.supplierName??null}: {})};}).filter(Boolean);}const printSnapshot=commercialPrintData(db,a.tenant,{id:d.id,kind:d.kind,company:JSON.parse(tr.company_json),party:JSON.parse(tr.party_json),created:revision?.created??tr.created,revisionSeq:revision?.audit_seq??null,command:d.command,sourceOrder:tr.original?tradeRow(db,a,tr.original):null});d.printDetails=printSnapshot.details;if(d.kind==='Sales Order'){const {profile:p,...customer}=printSnapshot.buyer;d.orderCustomer={...customer,profile:p?Object.fromEntries(['nameAr','nameEn','contactPerson','phone','email','commercialId','street','building','district','postal','additional','region','country'].map(k=>[k,p[k]])):null};d.orderTaxRateBps=JSON.parse(tr.company_json).tax_bps;}
 base.commercial=[d,...[d.original,d.linkedOrder].filter(Boolean).map(id=>tradeRow(db,a,id)).filter(Boolean).map(r=>({id:r.id,kind:r.kind,date:r.date,party:JSON.parse(r.party_json),fulfillment:[]}))];
 if(d.linkedInvoice)base.documents=docs(db,a,base.company,d.linkedInvoice);
 const ids=new Set(d.lines.map(l=>l.item));const selected=legacy?itemRows(db,a).filter(r=>ids.has(r.code)):selectedItemRows(db,a,d.lines);base.items=selected.map(r=>({code:r.code,name:r.name,stock:!!r.stock,wholeUnit:!!r.whole,warehouse:r.warehouse}));
 base.warehouses=db.rows('SELECT code,name FROM w_warehouse WHERE tenant=? ORDER BY code',a.tenant);
 base.reservations=db.rows('SELECT id,order_id,date,event,result,invoice_doc FROM w_reservation WHERE tenant=? AND order_id=? ORDER BY rowid DESC',a.tenant,d.id).map(r=>({id:r.id,order:r.order_id,date:r.date,event:r.event,invoice:r.invoice_doc,...JSON.parse(r.result)}));
 return base;
}
export function workspaceSalesFormSource(db,a,purchase=false,selection={}){
 salesActor(a,purchase);ok(selection&&typeof selection==='object'&&!Array.isArray(selection)&&Object.keys(selection).every(k=>['items','party'].includes(k))&&(!Object.hasOwn(selection,'items')||Array.isArray(selection.items)&&selection.items.length<=100&&selection.items.every(x=>typeof x==='string'&&x.length<=96&&x.length>0))&&(!Object.hasOwn(selection,'party')||typeof selection.party==='string'&&selection.party.length<=96),'Invalid commercial form selection');
 const base=salesBase(db,a);if(!base.company)return base;
 const rawItems=db.rows('SELECT code,name,stock,whole,warehouse FROM w_item WHERE tenant=? ORDER BY code LIMIT 101',a.tenant),kind=purchase?'Supplier':'Customer',rawParties=db.rows('SELECT code,kind,name,vat,city FROM w_party WHERE tenant=? AND kind=? ORDER BY code LIMIT 101',a.tenant,kind),itemLookup=rawItems.length>100,partyLookup=rawParties.length>100;
 const items=itemLookup?rawItems.slice(0,100):rawItems,parties=partyLookup?rawParties.slice(0,100):rawParties;
 const missing=[...new Set(selection.items??[])].filter(code=>!items.some(x=>x.code===code));if(missing.length)items.push(...db.rows('SELECT code,name,stock,whole,warehouse FROM w_item WHERE tenant=? AND code IN ('+missing.map(()=>'?').join(',')+') ORDER BY code',a.tenant,...missing));
 if(selection.party&&!parties.some(x=>x.code===selection.party))parties.push(...db.rows('SELECT code,kind,name,vat,city FROM w_party WHERE tenant=? AND kind=? AND code=?',a.tenant,kind,selection.party));
 base.items=items.map(r=>({code:r.code,name:r.name,stock:!!r.stock,wholeUnit:!!r.whole,warehouse:r.warehouse}));base.parties=parties;
 if(itemLookup)base.itemLookup=true;if(partyLookup)base.partyLookup=true;
 base.warehouses=db.rows('SELECT code,name FROM w_warehouse WHERE tenant=? ORDER BY code',a.tenant);
 if(!purchase&&hasModule(a,'rental')&&!scopedBranch(a)){base.quoteEquipmentEnabled=true;const equipment=quoteEquipmentLookup(db,a,'',1);base.quoteEquipment=equipment.rows;base.quoteEquipmentLookup=equipment.total>50;}
 base.salesBranches=branchDirectory(db,{...a,capabilities:['branch:read']}).branches.filter(b=>b.active&&branchScopeAllows(a,[b.code])).map(b=>({code:b.code,name:b.nameAr||b.nameEn}));
 const printed=companyPrintProfile(db,a.tenant);base.printDefaults=commercialPrintDefaults(printed);
 return base;
}
export function workspaceCommercialMasterLookup(db,a,v,purchase=false){salesActor(a,purchase);if(v?.type==='equipment'){ok(!purchase&&hasModule(a,'rental')&&!scopedBranch(a)&&allKeys(v,['type','query','page'])&&typeof v.query==='string'&&v.query.length<=120&&Number.isSafeInteger(v.page)&&v.page>=1&&v.page<=100000,'Permission denied');return quoteEquipmentLookup(db,a,v.query,v.page);}return boundedMasterLookup(db,a,v,purchase?'Supplier':'Customer');}
function boundedMasterLookup(db,a,v,kind){
 ok(allKeys(v,['type','query','page',...(Object.hasOwn(v,'stock')?['stock']:[])])&&(!Object.hasOwn(v,'stock')||v.type==='item'&&typeof v.stock==='boolean')&&['item','party'].includes(v.type)&&typeof v.query==='string'&&v.query.length<=120&&Number.isSafeInteger(v.page)&&v.page>=1&&v.page<=100000,'Invalid commercial master lookup');
 const item=v.type==='item',params=item?[a.tenant,...(Object.hasOwn(v,'stock')?[v.stock?1:0]:[])]:[a.tenant,kind],fields=item?'code,name,stock,whole,warehouse':'code,kind,name,vat,city',from=item?' FROM w_item WHERE tenant=?'+(Object.hasOwn(v,'stock')?' AND stock=?':''):' FROM w_party WHERE tenant=? AND kind=?',raw="code||' '||name",q=normalizeSearch(v.query),size=50,sort=' ORDER BY code';
 const map=list=>item?list.map(r=>({code:r.code,name:r.name,stock:!!r.stock,wholeUnit:!!r.whole,warehouse:scopedBranch(a)&&r.warehouse&&!warehouseAllowedByBranch(db,a,r.warehouse)?'':r.warehouse})):list;
 let rows,total,page,pages;const unsafe=q&&db.rows('SELECT 1'+from+' AND '+sqlUnsupportedSearch(raw)+' LIMIT 1',...params).length;
 if(unsafe){const candidates=db.rows('SELECT '+fields+from+' AND (instr('+sqlSearchKey(raw)+',?)>0 OR '+sqlUnsupportedSearch(raw)+')'+sort,...params,q).filter(r=>normalizeSearch(r.code+' '+r.name).includes(q));total=candidates.length;pages=Math.max(1,Math.ceil(total/size));page=Math.min(v.page,pages);rows=candidates.slice((page-1)*size,page*size);}
 else{const where=from+(q?' AND instr('+sqlSearchKey(raw)+',?)>0':''),bound=q?[...params,q]:params,probe=q?db.rows('SELECT '+fields+where+sort+' LIMIT ?',...bound,size+1):null;if(probe&&probe.length<=size){total=probe.length;page=pages=1;rows=probe;}else{total=db.rows('SELECT COUNT(*) n'+where,...bound)[0].n;pages=Math.max(1,Math.ceil(total/size));page=Math.min(v.page,pages);rows=probe&&page===1?probe.slice(0,size):db.rows('SELECT '+fields+where+sort+' LIMIT ? OFFSET ?',...bound,size,(page-1)*size);}}
 return {rows:map(rows),total,page,pages};
}
// Minimal records for the launcher; never hydrate invoice lines, journal
// detail, outstanding balances, stock queues or fulfillment history here.
// The same trusted branch and entitlement projection runs before aggregation.
export function workspaceHomeSource(db,a,input={},now=Date.now(),{legacy=false}={}){
 actor(a);const c=company(db,a,false);
 const base={ok:true,user:{login:a.login,role:a.role,tenant:a.tenant,expenseSelf:!!a.expenseEmployee&&!scopedBranch(a)&&(!a.entitlement?.managed||a.entitlement.modules.includes('expenses'))},company:c,capabilities:CAP[a.role],items:[],parties:[],warehouses:[],documents:[],commercial:[],ledger:[],stocks:[],chart:[],journals:[],reservations:[],inventoryCounts:[],accounts:[]};if(!c)return base;
 if(input.launcher===true&&Object.keys(input).length===1)return base;
 const ready=!legacy&&!scopedBranch(a)&&(input.query!==undefined||['period','today','month','all'].includes(input.scope))&&commercialReadIndexReady(db,a.tenant);
 const compact=ready&&input.query===undefined&&['period','today','month','all'].includes(input.scope);
 const quickSearch=ready&&input.query!==undefined;
  // The home page shows the work of this activity only.
  const own=fixedSalesActivity(a.entitlement),ownDocs=own?JSON.stringify(salesRegisterSelection(db,a.tenant,{query:'',activity:own}).activity.ids):null,docSQL=own?" AND (d.kind NOT IN('Sales Invoice','Sales Return','Sales Credit Note','Sales Debit Note') OR d.id IN(SELECT value FROM json_each(?)))":'',docArgs=own?[ownDocs]:[],tradeSQL=own?" AND (t.kind='Purchase Order' OR json_extract(t.request_json,'$.activity.type')=?)":'',tradeArgs=own?[own]:[];
  if(quickSearch){
  ok(typeof input.query==='string'&&input.query.trim().length>=2&&input.query.length<=80,'Invalid home query');
  const q=normalizeSearch(input.query);ok(q.length>=2,'Invalid home query');
  const sale=hasModule(a,'sales')&&(financial(a)||a.role==='sales'),purchase=hasModule(a,'purchasing')&&(financial(a)||a.role==='purchasing');
  const collect=(sql,params,raw,map,stored=false)=>{
   const candidate=' AND (instr('+(stored?'d.home_key':sqlSearchKey(raw))+',?)>0 OR '+(stored?'d.home_unsafe=1':sqlUnsupportedSearch(raw))+') ORDER BY created DESC,id DESC';
   const accept=rows=>rows.map(map).filter(r=>normalizeSearch([r.id,r.party.name,r.kind,r.date].join(' ')).includes(q));
   const batch=db.rows(sql+candidate+' LIMIT 32',...params,q),first=accept(batch);
   return (first.length>=12||batch.length<32?first:accept(db.rows(sql+candidate,...params,q))).slice(0,12);
  };
  const kinds=[...(sale?['Sales Invoice','Sales Return','Sales Credit Note','Sales Debit Note']:[]),...(purchase?['Purchase Invoice','Purchase Return','Purchase Credit Note','Purchase Debit Note']:[])];
  if(kinds.length)base.documents=collect("SELECT d.id id,d.kind kind,d.date date,d.created created,d.party_kind party_kind,d.name party_name,d.total total FROM w_commercial_read d WHERE d.tenant=? AND d.channel='Commercial' AND d.kind IN("+kinds.map(()=>'?').join(',')+")"+docSQL,[a.tenant,...kinds,...docArgs],"d.id||' '||COALESCE(d.name,'')||' '||d.kind||' '||d.date",r=>({id:r.id,kind:r.kind,date:r.date,created:r.created,channel:'Commercial',party:{kind:r.party_kind,name:r.party_name},totalMinor:r.total}),true);
  const tradeKinds=[...(sale?['Quotation','Sales Order']:[]),...(purchase?['Purchase Order']:[])];
  if(tradeKinds.length)base.commercial=collect("SELECT t.id id,t.display_number,t.quote_state,t.kind kind,t.date date,t.created created,json_extract(t.party_json,'$.name') party_name,json_extract(t.calculation_json,'$.totalMinor') total FROM w_trade_active t WHERE t.tenant=? AND t.kind IN("+tradeKinds.map(()=>'?').join(',')+")"+tradeSQL,[a.tenant,...tradeKinds,...tradeArgs],"t.display_number||' '||COALESCE(json_extract(t.party_json,'$.name'),'')||' '||t.kind||' '||t.date",r=>({id:r.id,...(r.kind==='Quotation'?{number:r.display_number,quoteState:r.quote_state}:{}),kind:r.kind,date:r.date,created:r.created,party:{name:r.party_name},totalMinor:r.total,fulfillment:[]}));
 }else if(compact){
  // The home screen has no use for full invoice, item or contact registers.
  // Aggregate the selected period in SQLite; hydrate at most six recent
  // documents per permitted family. Scope and module checks are identical
  // to the original authoritative projection.
  const today=new Date(now+10800000).toISOString().slice(0,10),scope=input.scope,from=scope==='period'?c.open_from:scope==='today'?today:scope==='month'?today.slice(0,7)+'-01':'0001-01-01',to=scope==='period'?c.open_to:scope==='all'?'9999-12-31':today;
  const sale=hasModule(a,'sales')&&(financial(a)||a.role==='sales'),purchase=hasModule(a,'purchasing')&&(financial(a)||a.role==='purchasing');
  const counts={scope,sales:0,salesAmount:0,purchases:0,purchasesAmount:0,quotes:0,items:0,parties:0};
  const aggregate=k=>{const r=db.rows("SELECT COUNT(*) count,COALESCE(SUM(d.total),0) amount FROM w_commercial_read d WHERE d.tenant=? AND d.channel='Commercial' AND d.kind=? AND d.date BETWEEN ? AND ?"+docSQL,a.tenant,k,from,to,...docArgs)[0];return {count:r.count,amount:Number.isSafeInteger(r.amount)?r.amount:null};};
  if(sale){const r=aggregate('Sales Invoice');counts.sales=r.count;counts.salesAmount=r.amount;counts.quotes=db.rows("SELECT COUNT(*) n FROM w_trade_active t WHERE t.tenant=? AND t.kind='Quotation' AND t.quote_state='Active' AND t.date BETWEEN ? AND ? AND NOT EXISTS(SELECT 1 FROM w_trade q WHERE q.tenant=t.tenant AND q.original=t.id)"+tradeSQL,a.tenant,from,to,...tradeArgs)[0].n;}
  if(purchase){const r=aggregate('Purchase Invoice');counts.purchases=r.count;counts.purchasesAmount=r.amount;}
  if(hasModule(a,'inventory'))counts.items=db.rows('SELECT COUNT(*) n FROM w_item WHERE tenant=?',a.tenant)[0].n;
  const projected=!!(modulesLimited(a.entitlement)||a.roleProfile),customer=(financial(a)||a.role==='sales')&&(!projected||['sales','pos','rental'].some(m=>hasModule(a,m))),supplier=(financial(a)||a.role==='purchasing')&&(!projected||['purchasing','inventory','manufacturing','expenses'].some(m=>hasModule(a,m)));
  if(customer||supplier){const allowed=[...(customer?['Customer']:[]),...(supplier?['Supplier']:[])];counts.parties=db.rows('SELECT COUNT(*) n FROM w_party WHERE tenant=? AND kind IN('+allowed.map(()=>'?').join(',')+')',a.tenant,...allowed)[0].n;}
  const recentKinds=[...(sale?['Sales Invoice','Sales Return','Sales Credit Note','Sales Debit Note']:[]),...(purchase?['Purchase Invoice','Purchase Return','Purchase Credit Note','Purchase Debit Note']:[])];
  if(recentKinds.length)base.documents=db.rows("SELECT d.id,d.kind,d.date,d.created,d.party_kind,d.name party_name,d.total total FROM w_commercial_read d WHERE d.tenant=? AND d.channel='Commercial' AND d.kind IN("+recentKinds.map(()=>'?').join(',')+") AND d.date BETWEEN ? AND ?"+docSQL+" ORDER BY d.created DESC,d.id DESC LIMIT 6",a.tenant,...recentKinds,from,to,...docArgs).map(r=>({id:r.id,kind:r.kind,date:r.date,created:r.created,channel:'Commercial',party:{kind:r.party_kind,name:r.party_name},totalMinor:r.total}));
  const tradeKinds=[...(sale?['Quotation','Sales Order']:[]),...(purchase?['Purchase Order']:[])];
  if(tradeKinds.length)base.commercial=db.rows("SELECT t.id,t.display_number,t.quote_state,t.kind,t.date,t.created,json_extract(t.party_json,'$.name') party_name,json_extract(t.calculation_json,'$.totalMinor') total FROM w_trade_active t WHERE t.tenant=? AND t.kind IN("+tradeKinds.map(()=>'?').join(',')+") AND t.date BETWEEN ? AND ?"+tradeSQL+" ORDER BY t.created DESC,t.id DESC LIMIT 6",a.tenant,...tradeKinds,from,to,...tradeArgs).map(r=>({id:r.id,...(r.kind==='Quotation'?{number:r.display_number,quoteState:r.quote_state}:{}),kind:r.kind,date:r.date,created:r.created,party:{name:r.party_name},totalMinor:r.total,fulfillment:[]}));
  base.homeCompact=counts;
 }else{
 base.items=itemRows(db,a).map(r=>({code:r.code,name:r.name,stock:!!r.stock,warehouse:r.warehouse}));
 base.parties=db.rows('SELECT code,kind,name FROM w_party WHERE tenant=? ORDER BY kind,code',a.tenant).filter(r=>financial(a)||a.role==='sales'&&r.kind==='Customer'||a.role==='purchasing'&&r.kind==='Supplier');
 base.warehouses=db.rows('SELECT code,name FROM w_warehouse WHERE tenant=? ORDER BY code',a.tenant);
 base.documents=db.rows("SELECT d.id,d.kind,d.date,m.created,m.party_kind,json_extract(m.party_json,'$.name') party_name,json_extract(d.result,'$.calculation.totalMinor') total,CASE WHEN EXISTS(SELECT 1 FROM ps_sale x WHERE x.tenant=d.tenant AND x.invoice=d.id) OR EXISTS(SELECT 1 FROM ps_refund x WHERE x.tenant=d.tenant AND x.credit=d.id) THEN 'POS' ELSE 'Commercial' END channel FROM p_doc d JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id WHERE d.tenant=? AND d.sealed=1 AND d.kind IN('Sales Invoice','Purchase Invoice','Sales Return','Purchase Return','Sales Credit Note','Sales Debit Note','Purchase Credit Note','Purchase Debit Note') ORDER BY m.created DESC,d.id DESC",a.tenant).filter(r=>canSee(a,r.kind)&&(!own||(documentActivityType(db,a.tenant,r.id)??own)===own)).map(r=>({id:r.id,kind:r.kind,date:r.date,created:r.created,channel:r.channel,party:{kind:r.party_kind,name:r.party_name},totalMinor:r.total}));
 base.commercial=db.rows("SELECT t.id,t.display_number,t.quote_state,t.kind,t.date,t.created,json_extract(t.party_json,'$.name') party_name,json_extract(t.calculation_json,'$.totalMinor') total,(SELECT q.id FROM w_trade q WHERE q.tenant=t.tenant AND q.original=t.id) linkedOrder FROM w_trade_active t WHERE t.tenant=?"+tradeSQL+" ORDER BY t.created DESC,t.id DESC",a.tenant,...tradeArgs).filter(r=>tradeVisible(a,r.kind)).map(r=>({id:r.id,...(r.kind==='Quotation'?{number:r.display_number,quoteState:r.quote_state}:{}),kind:r.kind,date:r.date,created:r.created,party:{name:r.party_name},totalMinor:r.total,linkedOrder:r.linkedOrder,fulfillment:[]}));

 }
 if(financial(a)&&!quickSearch)base.ledger=compact?commercialLedgerAccounts(db,a.tenant):workspaceLedger(db,a).map(r=>({account:r.account}));
 if(!quickSearch&&hasModule(a,'pos')&&(can(a,'sales')||can(a,'accounting')))base.posHome=POSHomeTotals(db,posAuthority(a));
 if(hrReadOperation(a,'hr-read')&&input.query===undefined){base.hrHome={active:hrActiveCount(db,a,new Date(now+10800000).toISOString().slice(0,10))};}
 if(payrollReadOperation(a)&&input.query===undefined){const today=new Date(now+10800000).toISOString().slice(0,10),scope=input.scope??'period';if(['period','today','month','all'].includes(scope)){const from=scope==='period'?c.open_from:scope==='today'?today:scope==='month'?today.slice(0,7)+'-01':'0001-01-01',to=scope==='period'?c.open_to:scope==='all'?'9999-12-31':today;const r=db.rows("SELECT COUNT(*) count,COALESCE(SUM(json_extract(r.result,'$.totals.netMinor')),0) amountMinor FROM h_payroll_run r JOIN g_journal j ON j.tenant=r.tenant AND j.id=r.id WHERE r.tenant=? AND j.date BETWEEN ? AND ? AND NOT EXISTS(SELECT 1 FROM h_payroll_void x JOIN g_journal q ON q.tenant=x.tenant AND q.id=x.id WHERE x.tenant=r.tenant AND x.original=r.id AND q.date<=?)",a.tenant,from,to,to)[0];base.payrollHome={scope,...r};}}
 if(manufacturingScreenVisible(a)&&input.query!==undefined)base.manufacturingSearch=[...db.rows("SELECT o.id,o.created,json_extract(o.input,'$.date') date,b.number||' · '||json_extract(b.input,'$.name')||' · '||json_extract(o.result,'$.output') name FROM m_order o JOIN m_bom b ON b.tenant=o.tenant AND b.id=o.bom WHERE o.tenant=? ORDER BY o.id DESC",a.tenant).map(r=>({id:r.id,kind:'Manufacturing',date:r.date,created:r.created,party:{name:r.name},totalMinor:null,view:'manufacturing'})),...db.rows("SELECT id,number,created,json_extract(input,'$.name') name FROM m_bom WHERE tenant=? ORDER BY number",a.tenant).map(r=>({id:r.id,kind:'BOM',date:r.created.slice(0,10),created:r.created,party:{name:r.number+' · '+r.name},totalMinor:null,view:'manufacturing'}))];
 if(manufacturingScreenVisible(a)&&input.query===undefined){const r=db.rows("SELECT COUNT(*) n FROM m_order o WHERE o.tenant=? AND NOT EXISTS(SELECT 1 FROM m_cancel c WHERE c.tenant=o.tenant AND c.work_order=o.id) AND COALESCE((SELECT SUM(json_extract(c.result,'$.quantity')) FROM m_completion c WHERE c.tenant=o.tenant AND c.work_order=o.id),0)<json_extract(o.result,'$.quantity')",a.tenant)[0];base.manufacturingHome={active:r.n};}
 if(input.query===undefined){const ac=approvalKinds(a);if(Object.values(ac).some(Boolean))base.approvalsHome={count:Object.values(approvalCounts(db,a,ac)).reduce((n,x)=>n+x,0)};}
 if(rentalScreenVisible(a)&&input.query!==undefined)base.rentalSearch=[...db.rows("SELECT c.id,c.created,json_extract(c.input,'$.from') date,u.number||' · '||json_extract(u.input,'$.name')||' · '||COALESCE(p.name,'') name FROM r_contract c JOIN r_unit u ON u.tenant=c.tenant AND u.id=c.unit LEFT JOIN w_party p ON p.tenant=c.tenant AND p.code=json_extract(c.input,'$.customer') AND p.kind='Customer' WHERE c.tenant=? ORDER BY c.id DESC",a.tenant).map(r=>({id:r.id,kind:'Rental',date:r.date,created:r.created,party:{name:r.name},totalMinor:null,view:'rental'})),...db.rows("SELECT id,number,created,json_extract(input,'$.name') name FROM r_unit WHERE tenant=? ORDER BY number",a.tenant).map(r=>({id:r.id,kind:'RentalUnit',date:r.created.slice(0,10),created:r.created,party:{name:r.number+' · '+r.name},totalMinor:null,view:'rental'}))];
 if(rentalScreenVisible(a)&&input.query===undefined){const r=db.rows("SELECT COUNT(*) n FROM r_contract c WHERE c.tenant=? AND NOT EXISTS(SELECT 1 FROM r_event e WHERE e.tenant=c.tenant AND e.contract=c.id AND e.kind IN('Return','Cancel'))",a.tenant)[0];base.rentalHome={active:r.n};}
 if(assetScreenVisible(a)&&input.query!==undefined)base.assetSearch=db.rows("SELECT id,number,created,json_extract(input,'$.name') name,json_extract(input,'$.date') date FROM a_asset WHERE tenant=? ORDER BY number",a.tenant).map(x=>({id:x.id,kind:'Asset',date:x.date,created:x.created,party:{name:x.number+' · '+x.name},totalMinor:null,view:'assets'}));
 if(assetScreenVisible(a)&&input.query===undefined){const r=db.rows("SELECT COUNT(*) n FROM a_asset a WHERE a.tenant=? AND NOT EXISTS(SELECT 1 FROM a_asset_event e WHERE e.tenant=a.tenant AND e.asset=a.id AND e.kind='Dispose')",a.tenant)[0];base.assetHome={active:r.n};}
 if(projectScreenVisible(a)&&input.query!==undefined)base.projectSearch=projectMasterRows(db,projectAuthority(a)).map(p=>({id:p.id,kind:'Project',date:p.details.start,created:p.created,party:{name:p.number+' · '+p.details.name},totalMinor:null,view:'projects'}));
 if(projectScreenVisible(a)&&input.query===undefined){const r=db.rows("SELECT COUNT(*) n FROM x_project p WHERE p.tenant=? AND COALESCE((SELECT json_extract(s.input,'$.status') FROM x_project_status s WHERE s.tenant=p.tenant AND s.project=p.id ORDER BY s.id DESC LIMIT 1),'Open')='Open'",a.tenant)[0];base.projectHome={open:r.n};}
 if(financial(a)&&hasModule(a,'expenses')&&!scopedBranch(a)&&input.query===undefined){
  const today=new Date(now+10800000).toISOString().slice(0,10),scope=input.scope??'period';
  if(['period','today','month','all'].includes(scope)){
   const from=scope==='period'?c.open_from:scope==='today'?today:scope==='month'?today.slice(0,7)+'-01':'0001-01-01',to=scope==='period'?c.open_to:scope==='all'?'9999-12-31':today;
   const claims=claimOperation(a,'claim-read'),r=expenseDirectory(db,a,c,{tab:'direct',from,to},claims);
   base.expenseHome={scope,amountMinor:r.summary.expenseNet,count:r.count,claimsVisible:claims};
  }
 }
 return base;
}
export function workspaceContactSource(db,a,contact=null,{includeDocuments=true}={}){
 actor(a);const c=company(db,a,false),base={ok:true,user:{login:a.login,role:a.role,tenant:a.tenant,expenseSelf:!!a.expenseEmployee&&!scopedBranch(a)&&(!a.entitlement?.managed||a.entitlement.modules.includes('expenses'))},capabilities:CAP[a.role],company:c,items:[],parties:[],warehouses:[],documents:[],commercial:[],ledger:[],stocks:[],chart:[],journals:[],reservations:[],inventoryCounts:[],accounts:[]};
 if(!c)return base;
 base.parties=db.rows('SELECT p.code,p.kind,p.name,p.vat,p.city,(SELECT fields FROM w_party_profile x WHERE x.tenant=p.tenant AND x.code=p.code AND x.kind=p.kind ORDER BY revision DESC LIMIT 1) profile FROM w_party p WHERE p.tenant=?'+(contact?' AND p.code=? AND p.kind=?':'')+' ORDER BY p.kind,p.code',a.tenant,...(contact?[contact.code,contact.kind]:[])).filter(r=>financial(a)||a.role==='sales'&&r.kind==='Customer'||a.role==='purchasing'&&r.kind==='Supplier').map(r=>({...r,profile:r.profile?JSON.parse(r.profile):null}));
 if(contact&&base.parties.length&&includeDocuments){
  // Set-based party-specific projection: no hydration of unrelated invoice
  // lines, stock movement, GL or fulfillment. PLE sums are exact minor units.
  const rows=db.rows("SELECT d.id,d.kind,d.date,m.party_code,m.party_kind,json_extract(m.party_json,'$.name') name,json_extract(d.result,'$.calculation.totalMinor') total,CASE WHEN d.kind='Payment Entry' THEN ABS(json_extract(d.result,'$.ple.amountMinor')) ELSE json_extract(d.result,'$.amountMinor') END amount,CASE WHEN d.kind IN('Sales Invoice','Purchase Invoice','Sales Return','Purchase Return','Sales Credit Note','Sales Debit Note','Purchase Credit Note','Purchase Debit Note','Customer Advance','Supplier Advance') THEN COALESCE((SELECT SUM(p.amount) FROM p_ple p WHERE p.tenant=d.tenant AND p.invoice=d.id),0) ELSE NULL END balance,CASE WHEN EXISTS(SELECT 1 FROM ps_sale x WHERE x.tenant=d.tenant AND x.invoice=d.id) OR EXISTS(SELECT 1 FROM ps_refund x WHERE x.tenant=d.tenant AND x.credit=d.id) OR EXISTS(SELECT 1 FROM ps_payment x WHERE x.tenant=d.tenant AND x.id=d.id) OR EXISTS(SELECT 1 FROM ps_settlement x WHERE x.tenant=d.tenant AND x.document=d.id) OR EXISTS(SELECT 1 FROM ps_refund x,json_each(x.result,'$.payments') p WHERE x.tenant=d.tenant AND json_extract(p.value,'$.kind')='Credit' AND json_extract(p.value,'$.id')=d.id) THEN 'POS' ELSE 'Commercial' END channel FROM p_doc d JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id WHERE d.tenant=? AND d.sealed=1 AND m.party_code=? AND m.party_kind=? ORDER BY d.date DESC,d.id DESC",a.tenant,contact.code,contact.kind);
  base.documents=rows.filter(r=>canSee(a,r.kind)&&activityPermits(db,a,r.id)).map(r=>({id:r.id,kind:r.kind,date:r.date,channel:r.channel,party:{code:r.party_code,kind:r.party_kind,name:r.name},calculation:r.total===null?null:{totalMinor:r.total},amountMinor:r.amount,outstanding:r.balance,stocks:[],gl:[],paymentAllocations:[]}));
  base.commercial=db.rows("SELECT id,display_number,quote_state,kind,date,json_extract(party_json,'$.code') code,json_extract(party_json,'$.kind') party_kind,json_extract(party_json,'$.name') name,json_extract(calculation_json,'$.totalMinor') total FROM w_trade_active WHERE tenant=? AND json_extract(party_json,'$.code')=? AND json_extract(party_json,'$.kind')=? ORDER BY date DESC,id DESC",a.tenant,contact.code,contact.kind).filter(r=>tradeVisible(a,r.kind)&&activityPermits(db,a,r.id)).map(r=>({id:r.id,...(r.kind==='Quotation'?{number:r.display_number,quoteState:r.quote_state}:{}),kind:r.kind,date:r.date,party:{code:r.code,kind:r.party_kind,name:r.name},calculation:{totalMinor:r.total},fulfillment:[]}));
 }
 return base;
}
// A directory page reads only selected rows. Scope and module visibility
// remain authoritative; scoped users retain the original branch projection.
export function workspaceContactsPagedSource(db,a,v,size=25){
 actor(a);ok(!scopedBranch(a)&&Number.isSafeInteger(size)&&size>=1&&size<=100,'Invalid contact page');
 const {entitlement,roleProfile,...base}=salesBase(db,a);if(!base.company)return {...base,contactDirectory:{counts:{All:0,Customer:0,Supplier:0},total:0,pages:1,page:1}};
 if(!contactReadIndexReady(db,a.tenant))return contactDirectory(projectEntitledState(db,a,workspaceContactSource(db,a)),v,size);
 const projected=!!(modulesLimited(a.entitlement)||a.roleProfile),customer=(financial(a)||a.role==='sales')&&(!projected||['sales','pos','rental'].some(m=>hasModule(a,m))),supplier=(financial(a)||a.role==='purchasing')&&(!projected||['purchasing','inventory','manufacturing','expenses'].some(m=>hasModule(a,m)));
 const kinds=[...(customer?['Customer']:[]),...(supplier?['Supplier']:[])],counts={All:0,Customer:0,Supplier:0};
 if(!kinds.length)return {...base,contactDirectory:{counts,total:0,pages:1,page:1}};
 const where='tenant=? AND kind IN('+kinds.map(()=>'?').join(',')+')',params=[a.tenant,...kinds];
 for(const r of db.rows('SELECT kind,n FROM w_contact_read_count WHERE '+where,...params)){counts[r.kind]=r.n;counts.All+=r.n;}
 if(v.kind!=='All'&&!kinds.includes(v.kind))return {...base,contactDirectory:{counts,total:0,pages:1,page:1}};
 const selected=where+(v.kind==='All'?'':' AND kind=?'),args=v.kind==='All'?params:[...params,v.kind],q=normalizeSearch(v.query),filter=q?' AND instr(search_key,?)>0':'',mapper=r=>({...r,profile:r.profile?JSON.parse(r.profile):null});
 let total,page,pages,parties;
 const unsupported=q&&db.rows('SELECT 1 FROM w_contact_read INDEXED BY next_contact_read_unsafe WHERE tenant=? AND unsafe=1 AND kind IN('+kinds.map(()=>'?').join(',')+') LIMIT 1',...params).length;
 if(unsupported){const rows=db.rows('SELECT code,kind,name,vat,city,profile FROM w_contact_read WHERE '+selected+' AND (instr(search_key,?)>0 OR unsafe=1) ORDER BY kind,code',...args,q).map(mapper).filter(p=>normalizeSearch([p.code,p.name,p.vat,p.city,p.profile?.nameAr,p.profile?.nameEn,p.profile?.contactPerson,p.profile?.phone,p.profile?.email].join(' ')).includes(q));total=rows.length;pages=Math.max(1,Math.ceil(total/size));page=Math.min(v.page,pages);parties=rows.slice((page-1)*size,page*size);}
 else{const selectArgs=q?[...args,q]:args;
  // Most interactive searches select only a handful of contacts. A bounded
  // probe establishes their exact count and page without a second scan.
  const probe=q?db.rows('SELECT code,kind,name,vat,city,profile FROM w_contact_read WHERE '+selected+filter+' ORDER BY kind,code LIMIT ?',...selectArgs,size+1):null;
  if(probe&&probe.length<=size){total=probe.length;pages=1;page=1;parties=probe.map(mapper);}
  else{total=q?db.rows('SELECT COUNT(*) n FROM w_contact_read WHERE '+selected+filter,...selectArgs)[0].n:v.kind==='All'?counts.All:counts[v.kind];pages=Math.max(1,Math.ceil(total/size));page=Math.min(v.page,pages);const start=(page-1)*size,count=Math.min(size,Math.max(0,total-start)),tail=total-start-count,reverse=tail<start,order=reverse?'DESC':'ASC';parties=q&&page===1?probe.slice(0,size).map(mapper):db.rows('SELECT code,kind,name,vat,city,profile FROM w_contact_read WHERE '+selected+filter+' ORDER BY kind '+order+',code '+order+' LIMIT ? OFFSET ?',...selectArgs,count,reverse?tail:start).map(mapper);if(reverse)parties.reverse();}
 }
 return {...base,parties,contactDirectory:{counts,total,pages,page}};
}
// Ordinary financial users see the same full contact history, but only the
// requested page is hydrated. Restricted branch/plan/role profiles retain the
// original authoritative projection until their row predicates are proven.
export function workspaceContactPagedDetail(db,a,v){
 if(scopedBranch(a)||a.roleProfile||modulesLimited(a.entitlement)||!financial(a)||!commercialReadIndexReady(db,a.tenant)||!contactDocumentIndexReady(db,a.tenant))return null;
 const state=workspaceContactSource(db,a,{code:v.code,kind:v.kind},{includeDocuments:false});
 if(!state.parties.length)return null;
 const params=[a.tenant,v.code,v.kind],sources=[
  "SELECT r.id,r.kind,r.date,r.party_code,r.party_kind,r.name,r.total,NULL amount,r.outstanding balance,r.channel FROM w_commercial_read r WHERE r.tenant=? AND r.party_code=? AND r.party_kind=?",
  "SELECT r.id,r.kind,r.date,r.party_code,r.party_kind,r.name,r.total,r.amount,r.balance,r.channel FROM w_contact_doc_read r WHERE r.tenant=? AND r.party_code=? AND r.party_kind=?",
  "SELECT t.id,t.kind,t.date,json_extract(t.party_json,'$.code') party_code,json_extract(t.party_json,'$.kind') party_kind,json_extract(t.party_json,'$.name') name,json_extract(t.calculation_json,'$.totalMinor') total,NULL amount,NULL balance,'Commercial' channel FROM w_trade_active t WHERE t.tenant=? AND json_extract(t.party_json,'$.code')=? AND json_extract(t.party_json,'$.kind')=?"
 ],counts={All:0,Orders:0,Invoices:0,Payments:0,Stock:0,POS:0,Other:0};
 for(const row of contactHistoryCounts(db,a.tenant,v.kind,v.code)){counts[row.category]=row.n;counts.All+=row.n;}
 const conditions=[],filters=[];if(v.category!=='All'){conditions.push(historyCategory('r')+'=?');filters.push(v.category);}
 const q=normalizeSearch(v.query);if(q){conditions.push("instr(lower(r.id||' '||r.kind||' '||r.date),?)>0");filters.push(q);}
 const where=conditions.length?' WHERE '+conditions.join(' AND '):'';
 const sorted=(source,limit,order)=>db.rows('SELECT * FROM ('+source+') r'+where+' ORDER BY date '+order+',id '+order+' LIMIT ?',...params,...filters,limit);
 const cmp=(a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id);
 const probe=q?sources.map(x=>sorted(x,21,'DESC')):null;
 let total,page,pages,rs;
 if(probe&&probe.every(x=>x.length<21)){
  const all=probe.flat().sort(cmp);total=all.length;pages=Math.max(1,Math.ceil(total/20));page=Math.min(v.page,pages);rs=all.slice((page-1)*20,page*20);
 }else{
  total=q?sources.reduce((n,x)=>n+db.rows('SELECT COUNT(*) n FROM ('+x+') r'+where,...params,...filters)[0].n,0):counts[v.category];
  pages=Math.max(1,Math.ceil(total/20));page=Math.min(v.page,pages);const start=(page-1)*20,count=Math.min(20,Math.max(0,total-start)),tail=total-start-count,reverse=tail<start,offset=reverse?tail:start,order=reverse?'ASC':'DESC';
  if(count===0)rs=[];else{const rows=(q&&page===1?probe:sources.map(x=>sorted(x,offset+count,order))).flat().sort(reverse?(a,b)=>-cmp(a,b):cmp);rs=rows.slice(offset,offset+count);if(reverse)rs.reverse();}
 }
 state.documents=rs.map(r=>({id:r.id,...(r.kind==='Quotation'?{number:activeQuoteNumber(db,a,r.id)}:{}),kind:r.kind,date:r.date,channel:r.channel,party:{code:r.party_code,kind:r.party_kind,name:r.name},calculation:r.total===null?null:{totalMinor:r.total},amountMinor:r.amount,outstanding:r.balance,stocks:[],gl:[],paymentAllocations:[]}));
 const detail=contactDetail(state,{...v,page:1},workspaceContactHistory(db,a,v),a);
 return {...detail,documentCount:counts.All,filteredCount:total,counts,pages,page};
}
export function workspaceContactHistory(db,a,v){
 actor(a);const p=contactProfile(db,a,v.code,v.kind);return {revision:p?.revision??0,fields:p?JSON.parse(p.fields):null,history:a.role==='owner'?db.rows('SELECT revision,base,fields,actor,created FROM w_party_profile WHERE tenant=? AND code=? AND kind=? ORDER BY revision DESC',a.tenant,v.code,v.kind).map(r=>({...r,base:JSON.parse(r.base),fields:JSON.parse(r.fields)})):[]};
}
export function workspacePartyStatement(db,a,v,auditCutoff=null,{legacy=false}={}){
 actor(a);ok(financial(a)&&!Array.isArray(a.roleProfile?.branchCodes)&&hasModule(a,'accounting')&&hasModule(a,v.kind==='Customer'?'sales':'purchasing')&&a.roleProfile?.profits!==false&&a.roleProfile?.costs!==false,'Permission denied');const from=iso(v.from),to=iso(v.to);ok(from<=to,'Invalid statement range');const account=v.kind==='Customer'?ACCOUNTS.receivable:ACCOUNTS.payable;
 if(!legacy&&auditCutoff===null&&contactStatementIndexReady(db,a.tenant)){
  const p=[a.tenant,v.kind,v.code,account],opening=db.rows('SELECT COALESCE(SUM(increase-decrease),0) n FROM w_party_ledger_read WHERE tenant=? AND party_kind=? AND party_code=? AND account=? AND date<?',...p,from)[0].n;
  ok(Number.isSafeInteger(opening),'Invalid statement balance');let closing=opening,increase=0,decrease=0;
  const rows=db.rows('SELECT id,date,kind,increase,decrease FROM w_party_ledger_read WHERE tenant=? AND party_kind=? AND party_code=? AND account=? AND date BETWEEN ? AND ? ORDER BY date,created,id',...p,from,to).map(r=>{const change=r.increase-r.decrease;ok(Number.isSafeInteger(change)&&Number.isSafeInteger(closing+change),'Invalid statement balance');closing+=change;increase+=r.increase;decrease+=r.decrease;ok(Number.isSafeInteger(increase)&&Number.isSafeInteger(decrease),'Invalid statement total');return {...r,balance:closing};});
  return {from,to,opening,increase,decrease,closing,rows};
 }
 const all=db.rows('SELECT d.id,d.date,d.kind,m.created,SUM(CASE WHEN p.amount>0 THEN p.amount ELSE 0 END) increase,SUM(CASE WHEN p.amount<0 THEN -p.amount ELSE 0 END) decrease FROM p_ple p JOIN p_doc d ON d.tenant=p.tenant AND d.id=p.id JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id JOIN w_meta original ON original.tenant=p.tenant AND original.id=p.invoice WHERE p.tenant=? AND original.party_code=? AND original.party_kind=? AND p.account=? AND d.sealed=1 AND d.date<=? AND (? IS NULL OR EXISTS(SELECT 1 FROM w_audit e WHERE e.tenant=d.tenant AND e.entity=d.id AND e.seq<=? AND e.action IN(\'invoice.post\',\'receipt.post\',\'supplier.payment\',\'return.post\',\'price-note.post\',\'progress.post\',\'fulfillment.post\',\'fulfillment.bill\',\'fulfillment.credit\',\'fulfillment.return\',\'payment.allocate\',\'credit.allocate\',\'credit.refund\',\'advance.post\',\'payment.reverse\'))) GROUP BY d.id,d.date,d.kind,m.created ORDER BY d.date,m.created,d.id',a.tenant,v.code,v.kind,account,to,auditCutoff,auditCutoff);
 let opening=0,closing=0,increase=0,decrease=0;const rows=[];for(const r of all){const change=r.increase-r.decrease;ok(Number.isSafeInteger(change)&&Number.isSafeInteger(closing+change),'Invalid statement balance');closing+=change;if(r.date<from){opening=closing;continue;}increase+=r.increase;decrease+=r.decrease;ok(Number.isSafeInteger(increase)&&Number.isSafeInteger(decrease),'Invalid statement total');rows.push({id:r.id,date:r.date,kind:r.kind,increase:r.increase,decrease:r.decrease,balance:closing});}
 return {from,to,opening,increase,decrease,closing,rows};
}
function confirmationStatement(db,a){const cache=new Map();return(code,kind,asOf,cutoff=null)=>{const id=JSON.stringify([code,kind,asOf,cutoff]);if(!cache.has(id))cache.set(id,workspacePartyStatement(db,a,{code,kind,from:'0001-01-01',to:asOf},cutoff));return cache.get(id);};}
export function workspaceCreateConfirmation(db,a,v){
 actor(a);const c=company(db,a),party=db.rows('SELECT code,kind,name,vat,city FROM w_party WHERE tenant=? AND code=? AND kind=?',a.tenant,v?.code??'',v?.kind??'')[0];ok(party,'Permission denied');
 const statement=confirmationStatement(db,a);statement(party.code,party.kind,v.asOf);const stored=contactProfile(db,a,party.code,party.kind),f=stored?JSON.parse(stored.fields):{};const recipient={...party,legalNameAr:f.nameAr??'',legalNameEn:f.nameEn??'',commercialId:f.commercialId??'',address:[f.street,f.building,f.district,f.postal,f.additional,f.region,f.country].filter(Boolean).join(' · ')};return createBalanceConfirmation(db,a,v,{name:c.name,legal_name:c.legal_name,vat:c.vat,city:c.city},recipient,statement,(action,id)=>audit(db,a,action,id));
}
export function workspaceListConfirmations(db,a,v){actor(a);ok(db.rows('SELECT 1 FROM w_party WHERE tenant=? AND code=? AND kind=?',a.tenant,v?.code??'',v?.kind??'').length,'Permission denied');const statement=confirmationStatement(db,a);statement(v.code,v.kind,company(db,a).open_to);return listBalanceConfirmations(db,a,v,statement);}
export function workspaceReadConfirmation(db,a,id){actor(a);return getBalanceConfirmation(db,a,id,confirmationStatement(db,a));}
export function workspaceRecordConfirmation(db,a,v){actor(a);workspaceReadConfirmation(db,a,v.id);return recordBalanceResponse(db,a,v,confirmationStatement(db,a),(action,id)=>audit(db,a,action,id));}
// Stock screen reads only inventory evidence; no unrelated sales invoices,
// payable allocations, HR or general-journal rows are hydrated.
export function workspaceInventorySource(db,a,selection={},{legacy=false}={}){
 actor(a);ok(hasModule(a,'inventory'),'Permission denied');const c=company(db,a,false),base={ok:true,user:{login:a.login,role:a.role,tenant:a.tenant,expenseSelf:!!a.expenseEmployee&&!scopedBranch(a)&&(!a.entitlement?.managed||a.entitlement.modules.includes('expenses'))},company:c,capabilities:CAP[a.role],items:[],parties:[],warehouses:[],documents:[],commercial:[],ledger:[],stocks:[],chart:[],journals:[],reservations:[],inventoryCounts:[],accounts:[]};if(!c)return base;
 const costs=financial(a)&&a.roleProfile?.costs!==false;
 const tab=selection.tab??'all',exact=selection.id??null,detail=!!exact,wants=k=>tab==='all'||tab===k;
 if(!detail){

 base.items=itemRows(db,a).map(r=>({code:r.code,name:r.name,stock:!!r.stock,wholeUnit:!!r.whole,warehouse:r.warehouse}));
 base.warehouses=db.rows("SELECT w.code,w.name,COALESCE(b.branch,'MAIN') branch FROM w_warehouse w LEFT JOIN w_branch_warehouse b ON b.tenant=w.tenant AND b.warehouse=w.code WHERE w.tenant=? ORDER BY w.code",a.tenant);
 if(!legacy&&inventoryReadIndexReady(db,a.tenant))base.stocks=inventoryLatestRows(db,a.tenant,costs);else{
 const reserved=new Map(db.rows("SELECT json_extract(l.value,'$.item') item,json_extract(l.value,'$.warehouse') warehouse,SUM(CAST(json_extract(l.value,'$.change') AS INTEGER)) qty FROM w_reservation r,json_each(r.result,'$.lines') l WHERE r.tenant=? GROUP BY item,warehouse",a.tenant).map(r=>[JSON.stringify([r.item,r.warehouse]),r.qty]));
 base.stocks=db.rows('SELECT s.item,s.warehouse,s.balance_qty qty,s.balance_value value,s.rate,s.seq,s.date FROM p_stock s WHERE s.tenant=? AND s.seq=(SELECT MAX(x.seq) FROM p_stock x WHERE x.tenant=s.tenant AND x.item=s.item AND x.warehouse=s.warehouse) ORDER BY s.item,s.warehouse',a.tenant).map(r=>{const n=reserved.get(JSON.stringify([r.item,r.warehouse]))??0;return {...r,value:costs?r.value:null,rate:costs?r.rate:null,reserved:n,available:r.qty-n};});
 }
 }
 if(financial(a)&&wants('entries'))base.documents=db.rows("SELECT d.id,d.kind,d.date,d.result,m.lines_json,m.actor,m.created,r.payload FROM p_doc d JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id JOIN w_request r ON r.tenant=d.tenant AND r.doc=d.id WHERE d.tenant=? AND d.sealed=1 AND d.kind='Stock Entry'"+(exact?' AND d.id=?':'')+" ORDER BY d.date DESC,d.id DESC",a.tenant,...(exact?[exact]:[])).map(r=>{const x=JSON.parse(r.result);return {id:r.id,kind:r.kind,date:r.date,actor:r.actor,created:r.created,party:{kind:'Internal'},lines:JSON.parse(r.lines_json),stockPurpose:x.purpose,stockMemo:JSON.parse(r.payload).memo,stockValueMinor:costs?x.valueMinor:null,stocks:x.stocks??[],gl:[],paymentAllocations:[]};});
 if(financial(a)&&wants('counts'))base.inventoryCounts=db.rows('SELECT id,date,input,result,actor,created FROM w_count WHERE tenant=?'+(exact?' AND id=?':'')+' ORDER BY date DESC,id DESC',a.tenant,...(exact?[exact]:[])).map(r=>({id:r.id,date:r.date,actor:r.actor,created:r.created,memo:JSON.parse(r.input).memo,...JSON.parse(r.result)}));
 if(hasModule(a,'sales')&&(financial(a)||a.role==='sales')){
  if(wants('reservations'))base.reservations=db.rows('SELECT id,order_id,date,event,result,invoice_doc FROM w_reservation WHERE tenant=? ORDER BY date DESC,id DESC',a.tenant).map(r=>({id:r.id,order:r.order_id,date:r.date,event:r.event,invoice:r.invoice_doc,...JSON.parse(r.result)}));
  if(wants('form'))base.commercial=db.rows("SELECT t.id,t.kind,t.date,t.party_json,t.lines_json FROM w_trade t WHERE t.tenant=? AND t.kind='Sales Order' AND NOT EXISTS(SELECT 1 FROM w_trade_link l WHERE l.tenant=t.tenant AND l.order_id=t.id) ORDER BY t.date DESC,t.id DESC",a.tenant).map(r=>({id:r.id,kind:r.kind,date:r.date,party:JSON.parse(r.party_json),lines:JSON.parse(r.lines_json),fulfillment:[]}));
 }
 return base;
}
export function workspaceInventoryPagedSource(db,a,v,controls,size){
 actor(a);ok(hasModule(a,'inventory')&&!scopedBranch(a),'Permission denied');
 if(!inventoryReadIndexReady(db,a.tenant))return null;
 const {entitlement,roleProfile,...base}=salesBase(db,a);if(!base.company)return null;
 if(['catalog','balances'].includes(v.tab))return inventoryIndexedPage(db,a.tenant,base,controls,v,size);
 // Restricted roles and managed-package projections retain the established
 // path, which applies the complete child-record visibility and cost policy.
 if(a.roleProfile||modulesLimited(a.entitlement)||!financial(a)||!controls.costs||v.tab==='reservations'&&!hasModule(a,'sales'))return null;
 const shell=inventoryIndexedPage(db,a.tenant,base,controls,{...v,tab:'catalog',query:'',status:'All',page:1},1);
 return inventoryHistoryPage(db,a.tenant,shell,v,controls,size);
}
export function workspaceInventoryControls(db,a){
 actor(a);ok(hasModule(a,'inventory'),'Permission denied');const permitted=can(a,'stockPost')&&(!a.roleProfile||a.roleProfile.operations.some(x=>['stock-entry','stock-count'].includes(x))),differenceAccounts=permitted?db.rows("SELECT code,name FROM g_account WHERE tenant=? AND active=1 AND root='Expense' AND control='ordinary' ORDER BY code",a.tenant):[];
 const branches=can(a,'profile')?branchDirectory(db,branchAuthority(a)).branches:[],alerts=settingsState(db,settingsAuthority(a)).company.value.alerts;return {differenceAccounts,branches,costs:financial(a)&&a.roleProfile?.costs!==false,stockThreshold:alerts.stockLow?alerts.stockThreshold:null};
}
export function workspaceStockLedger(db,a,v,{legacy=false}={}){
 actor(a);ok(hasModule(a,'inventory')&&(allKeys(v,['item','warehouse','from','to'])||allKeys(v,['item','warehouse','from','to','page'])&&Number.isSafeInteger(v.page)&&v.page>=1&&v.page<=100000)&&warehouseAllowedByBranch(db,a,v.warehouse),'Permission denied');const from=iso(v.from),to=iso(v.to);ok(from<=to,'Invalid stock ledger range');checkCountScope(db,a,code(v.item),code(v.warehouse));
 const costs=financial(a)&&a.roleProfile?.costs!==false;
 const select="SELECT s.id,s.seq,s.line_idx,s.date,s.quantity,s.balance_qty,s.value_diff,s.balance_value,s.rate,d.kind,json_extract(d.result,'$.purpose') purpose FROM p_stock s JOIN p_doc d ON d.tenant=s.tenant AND d.id=s.id WHERE s.tenant=? AND s.item=? AND s.warehouse=? AND d.sealed=1",prefix=[a.tenant,v.item,v.warehouse];
 let opening,closing,source,total,pages,page;
 if(legacy){
  const historical=db.rows(select+' AND s.date<=? ORDER BY s.seq',...prefix,to);
  opening=historical.filter(r=>r.date<from).at(-1);closing=historical.at(-1);const range=historical.filter(r=>r.date>=from);total=range.length;pages=Math.max(1,Math.ceil(total/50));page=Math.min(v.page??1,pages);source=v.page?range.slice((page-1)*50,page*50):range;
 }else{
  opening=db.rows(select+' AND s.date<? ORDER BY s.seq DESC LIMIT 1',...prefix,from)[0];closing=db.rows(select+' AND s.date<=? ORDER BY s.seq DESC LIMIT 1',...prefix,to)[0];
  const bounds=[...prefix,from,to],predicate=' AND s.date>=? AND s.date<=?';
  if(v.page){total=db.rows('SELECT COUNT(*) n FROM p_stock s JOIN p_doc d ON d.tenant=s.tenant AND d.id=s.id WHERE s.tenant=? AND s.item=? AND s.warehouse=? AND d.sealed=1'+predicate,...bounds)[0].n;pages=Math.max(1,Math.ceil(total/50));page=Math.min(v.page,pages);const start=(page-1)*50,count=Math.min(50,Math.max(0,total-start)),tail=total-start-count,reverse=tail<start;source=db.rows(select+predicate+' ORDER BY s.seq '+(reverse?'DESC':'ASC')+' LIMIT ? OFFSET ?',...bounds,count,reverse?tail:start);if(reverse)source.reverse();}
  else{source=db.rows(select+predicate+' ORDER BY s.seq',...bounds);total=source.length;pages=Math.max(1,Math.ceil(total/50));page=1;}
 }
 const rows=source.map(r=>({id:r.id,seq:r.seq,date:r.date,quantity:r.quantity,balance:r.balance_qty,kind:r.kind,purpose:r.purpose,valueDiff:costs?r.value_diff:null,value:costs?r.balance_value:null,rate:costs?r.rate:null,printable:r.kind==='Stock Entry'&&(!scopedBranch(a)||branchScopeAllows(a,businessDocumentBranches(db,a,r.id)))}));
 let layers=[];if(closing){const fifo=db.rows('SELECT queue FROM p_fifo WHERE tenant=? AND id=? AND item=? AND warehouse=? AND line_idx=?',a.tenant,closing.id,v.item,v.warehouse,closing.line_idx)[0];if(fifo)layers=JSON.parse(fifo.queue).map(layer=>{const x=fifoExactLayer(layer);return {quantity:x.quantity,rate:costs?Number((2n*BigInt(x.value)+BigInt(x.quantity))/(2n*BigInt(x.quantity))):null,value:costs?x.value:null};});}
 const displayRows=v.page?rows.map(r=>{
  const target=r.kind.startsWith('Purchase')?'purchases':['Delivery Note','Delivery Return','Sales Invoice','Sales Return'].includes(r.kind)?'sales':null;
  const pos=target==='sales'&&db.rows('SELECT 1 FROM ps_sale WHERE tenant=? AND invoice=? UNION ALL SELECT 1 FROM ps_refund WHERE tenant=? AND credit=? LIMIT 1',a.tenant,r.id,a.tenant,r.id).length;
  const linkedView=target&&!pos&&canSee(a,r.kind)&&permittedDocument(db,a,r.id)&&(!scopedBranch(a)||branchScopeAllows(a,businessDocumentBranches(db,a,r.id)))?target:null;return {...r,linkedView};
 }):rows;return {item:v.item,warehouse:v.warehouse,from,to,opening:opening?.balance_qty??0,closing:closing?.balance_qty??0,openingValue:costs?opening?.balance_value??0:null,closingValue:costs?closing?.balance_value??0:null,rows:displayRows,total,page,pages,layers,costs};
}
export function workspaceReservationCandidates(db,a,orders){
 actor(a);if(!can(a,'sales')||!hasModule(a,'sales')||a.roleProfile&&!a.roleProfile.operations.includes('reservation'))return [];
 return orders.map(order=>{const r=tradeRow(db,a,order.id);return {id:r.id,party:order.party.name,date:order.date,lines:reservationOrderLines(db,a,r).map((line,i)=>{const reserved=lineReserved(db,a,r.id,i),fulfilled=fulfillmentLineState(db,a,r.id,i).fulfilled;const stock=line.item&&line.warehouse?reservationBalance(db,a,line.item,line.warehouse):null;return {lineIndex:i,item:line.item,warehouse:line.warehouse,quantity:line.quantity,stock:line.stock,reserved,fulfilled,available:stock?stock.physical-stock.totalReserved:0};}).filter(x=>x.stock&&x.item&&x.warehouse&&Number.isSafeInteger(Number(x.quantity)))};});
}
export function workspacePrint(db,a,id){
 // Use the same sheet contract for POS copies, kitchen slips and transfers.
 const raw=workspacePrintRaw(db,a,id);
 const html=typeof raw==='string'?raw.replace(/@page\s*\{size:(?:58|80)mm 200mm;margin:4mm\}/i,'@page{size:A4 portrait;margin:10mm}'):raw;
 if(typeof html!=='string'||html.includes('data-next-a4-letterhead')||html.includes('commercial-unit-items')||html.includes('class="related-letterhead"')||!/@page\s*\{[^}]*\bsize\s*:\s*A4\b/i.test(html))return html;
 const seq=db.rows('SELECT MIN(seq) n FROM w_audit WHERE tenant=? AND entity=?',a.tenant,id)[0]?.n??null;
 return applyCompanyLetterhead(html,companyPrintProfile(db,a.tenant,null,seq));
}
function workspacePrintRaw(db,a,id){
 actor(a);code(id);
 const operational=(html,legalName=null,thermal=false)=>{const co=db.rows('SELECT legal_name FROM w_company WHERE tenant=?',a.tenant)[0];if(!co)return html;const p=companyPrintProfile(db,a.tenant);return applyOperationalPrintIdentity(html,{legalName:legalName??co.legal_name,profile:p,thermal});};
 if(id.startsWith('POS-DV-')){if(!can(a,'sales')&&!can(a,'accounting'))return null;try{const record=POSMoveRecord(db,posAuthority(a),id);return record?operational(renderReferencePOSMoveTicket({...record,tenant:a.tenant},{tenant:a.tenant,capabilities:['print:preview']}),null,true):null;}catch(e){if(e.message==='Permission denied')return null;throw e;}}
 if(id.startsWith('POS-K-')){
  if(!can(a,'sales')&&!can(a,'accounting'))return null;
  try{const record=POSKitchenRecord(db,posAuthority(a),id);return record?operational(renderReferenceKitchenTicket({...record,tenant:a.tenant},{tenant:a.tenant,capabilities:['print:preview']}),null,true):null;}
  catch(e){if(e.message==='Permission denied')return null;throw e;}
 }
 if(/^POS-[XRCMA]-/.test(id)){
  if(!can(a,'sales')&&!can(a,'accounting'))return null;
  try{const record=POSRecord(db,posAuthority(a),id);if(!record)return null;const rendered=renderReferencePOSRecord({...record,tenant:a.tenant},{tenant:a.tenant,capabilities:['print:preview']});if(record.kind==='Sale'||record.kind==='Refund'){const historical=meta(db,a,record.document);const seq=db.rows('SELECT MIN(seq) n FROM w_audit WHERE tenant=? AND entity=?',a.tenant,record.document)[0]?.n??null;return applyOperationalPrintIdentity(rendered,{legalName:record.company,profile:historical?.created||seq!==null?companyPrintProfile(db,a.tenant,historical?.created??null,seq):null,thermal:true});}return operational(rendered);}
  catch(e){if(e.message==='Permission denied')return null;throw e;}
 }
 if(id.startsWith('BOM-')||id.startsWith('WO-')){
  try{manufacturingScreenAuth(a);}catch{return null;}
  const record=manufacturingRecord(db,{...a,capabilities:['manufacture:post']},id);return record?operational(renderReferenceManufacturingRecord({...record,tenant:a.tenant},{tenant:a.tenant,capabilities:['print:preview']})):null;
 }
 if(id.startsWith('RE-')){
  try{rentalScreenAuth(a);}catch{return null;}
  const r=db.rows('SELECT * FROM r_event WHERE tenant=? AND id=?',a.tenant,id)[0];if(!r)return null;const c=db.rows('SELECT * FROM r_contract WHERE tenant=? AND id=?',a.tenant,r.contract)[0];ok(c,'Unknown rental contract');const v=JSON.parse(c.input),u=db.rows('SELECT * FROM r_unit WHERE tenant=? AND id=?',a.tenant,c.unit)[0],p=db.rows("SELECT name,vat FROM w_party WHERE tenant=? AND code=? AND kind='Customer'",a.tenant,v.customer)[0],co=db.rows('SELECT legal_name,vat FROM w_company WHERE tenant=?',a.tenant)[0],input=JSON.parse(r.input),result=JSON.parse(r.result);ok(u&&p&&co,'Invalid rental receipt evidence');
  return renderReferenceRentalEventReceipt({tenant:a.tenant,id,contract:c.id,unit:u.id,number:u.number,name:JSON.parse(u.input).name,company:co.legal_name,companyVAT:co.vat,customer:v.customer,customerName:p.name,customerVAT:p.vat,kind:r.kind,date:input.date,from:v.from,to:v.to,actualDays:result.days,billingUnit:result.billingUnit,actualQuantity:result.quantity},{tenant:a.tenant,capabilities:['print:preview']});
 }
 if(id.startsWith('RCN-')){
  try{rentalScreenAuth(a);}catch{return null;}
  const record=rentalRecord(db,{...a,capabilities:['rental:post']},id);return record?operational(renderReferenceRentalRecord(record,{tenant:a.tenant,capabilities:['print:preview']})):null;
 }
 const assetEvent=db.rows('SELECT * FROM a_asset_event WHERE tenant=? AND id=?',a.tenant,id)[0],asset=db.rows('SELECT * FROM a_asset WHERE tenant=? AND id=?',a.tenant,assetEvent?.asset??id)[0];
 if(asset){
  try{assetScreenAuth(a);}catch{return null;}
  const v=JSON.parse(asset.input),p=JSON.parse(asset.result),ev=assetEvent?JSON.parse(assetEvent.result):null,q=assetEvent?JSON.parse(assetEvent.input):null;
  const kind=!assetEvent?'Acquisition':assetEvent.kind==='Dispose'?'Disposal':'Depreciation';
  return renderReferenceAssetVoucher({tenant:a.tenant,id,asset:asset.id,number:asset.number,name:v.name,company:p.companyName,currency:'SAR',kind,date:q?.date??v.date,journal:assetEvent?(assetEvent.journal??'No journal — zero depreciation'):asset.journal,costMinor:v.costMinor,residualMinor:v.residualMinor,accumulatedMinor:ev?.accumulatedMinor??v.openingAccumulatedMinor,bookMinor:ev?.bookMinor??p.openingBookMinor,...(kind==='Acquisition'?{source:v.source,receipt:v.reference,sourceJournal:v.sourceJournal}:kind==='Depreciation'?{depreciationMinor:ev.depreciationMinor}:{proceedsMinor:ev.proceedsMinor,gainMinor:ev.gainMinor,lossMinor:ev.lossMinor,reason:q.reason})},{tenant:a.tenant,capabilities:['print:preview']});
 }
 const claimCorrection=db.rows('SELECT * FROM h_claim_payment_reversal WHERE tenant=? AND id=?',a.tenant,id)[0],claimPay=db.rows('SELECT * FROM h_claim_payment WHERE tenant=? AND id=?',a.tenant,id)[0],claimVoid=db.rows('SELECT * FROM h_claim_void WHERE tenant=? AND id=?',a.tenant,id)[0],claim=db.rows('SELECT * FROM h_claim WHERE tenant=? AND id=?',a.tenant,claimCorrection?.claim??claimPay?.claim??claimVoid?.claim??id)[0];
 if(claim){
  if(!claimOperation(a,'claim-read'))return null;
  const v=JSON.parse(claim.input),p=JSON.parse(claim.result),decision=db.rows('SELECT kind FROM h_claim_decision WHERE tenant=? AND claim=?',a.tenant,claim.id)[0],voided=db.rows('SELECT 1 FROM h_claim_void WHERE tenant=? AND claim=?',a.tenant,claim.id).length;
  return operational(renderReferenceClaimVoucher({tenant:a.tenant,id,claim:claim.id,employee:claim.employee,employeeName:p.employeeName,payee:v.payee,reference:v.reference,memo:v.memo,date:claimCorrection?JSON.parse(claimCorrection.input).date:claimPay?JSON.parse(claimPay.input).date:claimVoid?JSON.parse(claimVoid.input).date:v.date,kind:claimCorrection?'Reimbursement Reversal':claimPay?'Reimbursement':claimVoid?'Claim Void':'Claim',status:claimCorrection?'Reversed':claimPay?(db.rows('SELECT 1 FROM h_claim_payment_reversal WHERE tenant=? AND original=?',a.tenant,id).length?'Reversed':'Paid'):voided?'Voided':decision?.kind??'Submitted',currency:'SAR',claimMinor:p.amountMinor,amountMinor:claimCorrection?.amount??claimPay?.amount??p.amountMinor,...(claimCorrection?{original:claimCorrection.original,reason:JSON.parse(claimCorrection.input).reason}:{}),...(v.corrects?{corrects:v.corrects}:{})},{tenant:a.tenant,capabilities:['claim:print']}));
 }
 if(id.startsWith('SLIP:')){
  if(!payrollReadOperation(a,'print'))return null;
  const parts=id.split(':');if(parts.length!==3)return null;
  const row=db.rows('SELECT s.result,r.result run_result FROM h_payroll_slip s JOIN h_payroll_run r ON r.tenant=s.tenant AND r.id=s.run WHERE s.tenant=? AND s.run=? AND s.employee=?',a.tenant,parts[1],parts[2])[0];
  if(!row)return null;const data=JSON.parse(row.result),run=JSON.parse(row.run_result);
  return renderReferencePayrollSlip({...data,tenant:a.tenant,company:run.companyName,run:parts[1],currency:'SAR',voided:!!db.rows('SELECT 1 FROM h_payroll_void WHERE tenant=? AND original=?',a.tenant,parts[1]).length},{tenant:a.tenant,capabilities:['payroll:print']});
 }
 const expenseEvent=db.rows('SELECT * FROM e_expense_event WHERE tenant=? AND id=?',a.tenant,id)[0];
 if(expenseEvent){if(!financial(a))return null;const source=db.rows('SELECT * FROM e_expense WHERE tenant=? AND id=?',a.tenant,expenseEvent.expense)[0],doc=JSON.parse(source.input),event=JSON.parse(expenseEvent.input),j=readJournal(db,a,id),label=code=>code+' - '+(db.rows('SELECT name FROM g_account WHERE tenant=? AND code=?',a.tenant,code)[0]?.name??code),kind=expenseEvent.kind==='Pay'?'Expense Settlement':expenseEvent.kind==='Recognize'?'Prepaid Recognition':'Expense Event Reversal';return renderReferenceExpenseVoucher({tenant:a.tenant,id,kind,company:source.company_name,date:j.date,payee:doc.payee,reference:doc.reference,memo:event.reason,related:source.id,account:j.lines.filter(l=>l.credit>0).length===1?label(j.lines.find(l=>l.credit>0).account):'Multiple credited accounts / حسابات دائنة متعددة',amountMinor:JSON.parse(expenseEvent.result).amountMinor,currency:'SAR',lines:j.lines.filter(l=>l.debit>0).map(l=>({account:label(l.account),amountMinor:l.debit})),reversed:!!db.rows('SELECT 1 FROM e_expense_event WHERE tenant=? AND original=?',a.tenant,id).length},{tenant:a.tenant,capabilities:['print:preview']});}
 const expenseReverse=db.rows('SELECT * FROM e_reversal WHERE tenant=? AND id=?',a.tenant,id)[0],expense=db.rows('SELECT * FROM e_expense WHERE tenant=? AND id=?',a.tenant,expenseReverse?.original??id)[0];
 if(expense){
  if(!financial(a))return null;
  const v=JSON.parse(expense.input),p=JSON.parse(expense.result),r=expenseReverse?JSON.parse(expenseReverse.input):null;
  const label=code=>{const row=db.rows('SELECT name FROM g_account WHERE tenant=? AND code=?',a.tenant,code)[0];ok(row,'Missing expense account');return code+' - '+row.name;};
  return renderReferenceExpenseVoucher({tenant:a.tenant,id,kind:r?'Expense Reversal':v.mode==='Accrued'?'Accrued Expense':v.mode==='Prepaid'?'Prepaid Expense':'Paid Expense',company:expense.company_name,date:r?.date??v.date,payee:v.payee,reference:v.reference,memo:v.memo,...(v.category?{category:v.category,categoryName:EXPENSE_GROUPS[v.category]}:{}),...(v.mode==='Prepaid'?{coverage:v.startMonth+' · '+v.months+' months'}:{}),account:label(v.account),amountMinor:p.total,currency:'SAR',lines:p.lines.filter(l=>l.debit>0).map(l=>({account:label(l.account),amountMinor:l.debit})),...(r?{original:expense.id,reason:r.reason}:{}),...(v.corrects?{corrects:v.corrects}:{}),reversed:!r&&!!db.rows('SELECT 1 FROM e_reversal WHERE tenant=? AND original=?',a.tenant,id).length},{tenant:a.tenant,capabilities:['print:preview']});
 }
 const trade=tradeRow(db,a,id);
 if(trade){
  if(!tradeVisible(a,trade.kind)||trade.kind==='Quotation'&&quoteCancelled(db,a,id))return null;
  const c=JSON.parse(trade.calculation_json),company=JSON.parse(trade.company_json),party=JSON.parse(trade.party_json),lines=JSON.parse(trade.lines_json),cmd=JSON.parse(trade.request_json),revision=trade.kind==='Quotation'?quoteVersion(db,a,id):null;
  return renderReferencePrintPreview({commercial:commercialPrintData(db,a.tenant,{id,kind:trade.kind,company,party,created:revision?.created??trade.created,revisionSeq:revision?.audit_seq??null,command:cmd,sourceOrder:trade.original?tradeRow(db,a,trade.original):null}),operationalWorkspace:true,tenant:a.tenant,id:trade.kind==='Quotation'?activeQuoteNumber(db,a,id):id,date:trade.date,type:trade.kind,...(trade.kind==='Quotation'?{revisionNo:revision.revision_no}:{}),currency:'SAR',company:company.legal_name,party:party.name,subtotalMinor:c.subtotalMinor,discountMinor:c.discountMinor,netMinor:c.netMinor,taxMinor:c.taxMinor,totalMinor:c.totalMinor,taxInclusive:cmd.included===true,...(cmd.layout?{layout:cmd.layout}:{}),lines:lines.map((l,i)=>({code:l.item,name:l.name,uom:l.uom,qty:l.quantity,unitMinor:c.lines[i].unitMinor,amountMinor:c.lines[i].amountMinor,netMinor:c.lines[i].netMinor}))},{tenant:a.tenant,capabilities:['print:preview']});
 }
 const d=db.rows('SELECT kind,date,result FROM p_doc WHERE tenant=? AND id=? AND sealed=1',a.tenant,id)[0],m=meta(db,a,id);
 if(!d||!m||!canSee(a,d.kind)||d.kind==='Stock Entry')return null;
 const r=JSON.parse(d.result),c=r.calculation,party=JSON.parse(m.party_json),company=JSON.parse(m.company_json),lines=JSON.parse(m.lines_json);
 const ownRequest=db.rows('SELECT payload FROM w_request WHERE tenant=? AND doc=?',a.tenant,id)[0],printCommand=ownRequest?JSON.parse(ownRequest.payload):null;
 const orderRef=db.rows("SELECT order_id FROM w_trade_link WHERE tenant=? AND invoice_id=? UNION ALL SELECT order_id FROM w_fulfillment WHERE tenant=? AND doc=? UNION ALL SELECT order_id FROM w_service_progress WHERE tenant=? AND invoice=? LIMIT 1",a.tenant,id,a.tenant,id,a.tenant,id)[0];
 const commercial= commercialPrintData(db,a.tenant,{id,kind:d.kind,company,party,created:m.created,command:printCommand,sourceOrder:orderRef?tradeRow(db,a,orderRef.order_id):null});
 const letterhead=html=>applyCommercialPrintIdentity(html,commercial);
 if(['Delivery Note','Delivery Return','Purchase Receipt','Purchase Receipt Return'].includes(d.kind))return letterhead(renderReferenceDeliveryPreview({tenant:a.tenant,id,date:d.date,type:d.kind,company:company.legal_name,party:party.name,order:r.order,original:r.original,reason:r.reason,lines},{tenant:a.tenant,capabilities:['print:preview']}));
 if(['Customer Advance','Supplier Advance'].includes(d.kind)){
  const payload=JSON.parse(db.rows('SELECT payload FROM p_doc WHERE tenant=? AND id=?',a.tenant,id)[0].payload);
  return letterhead(renderReferenceAdvanceVoucher({tenant:a.tenant,id,date:d.date,kind:d.kind,company:company.legal_name,party:party.name,direction:r.direction,currency:'SAR',amountMinor:r.amountMinor,account:payload.policy.paymentAccount},{tenant:a.tenant,capabilities:['print:preview']}));
 }
 if(d.kind==='Payment Reversal')return letterhead(renderReferencePaymentReversal({tenant:a.tenant,id,date:d.date,company:company.legal_name,party:party.name,original:r.original,originalKind:r.originalKind,reason:r.reason,direction:r.direction,amountMinor:r.amountMinor,pleRows:r.pleRows,currency:'SAR'},{tenant:a.tenant,capabilities:['print:preview']}));
 if(['Allocated Payment','Credit Allocation','Credit Refund'].includes(d.kind)){
  const credit=d.kind==='Credit Allocation',refund=d.kind==='Credit Refund',allocations=r.pleRows.filter(x=>refund?x.amountMinor>0:x.amountMinor<0).map(x=>({invoice:x.invoice,amountMinor:Math.abs(x.amountMinor)}));
  const payload=JSON.parse(db.rows('SELECT payload FROM p_doc WHERE tenant=? AND id=?',a.tenant,id)[0].payload);
  const isAdvance=ref=>['Customer Advance','Supplier Advance'].includes(db.rows('SELECT kind FROM p_doc WHERE tenant=? AND id=? AND sealed=1',a.tenant,ref)[0]?.kind);
  const advanceSource=credit?isAdvance(r.credit):refund&&allocations.some(x=>isAdvance(x.invoice));
  return letterhead(renderReferenceAllocationVoucher({tenant:a.tenant,id,date:d.date,kind:d.kind,company:company.legal_name,party:party.name,direction:r.direction,currency:'SAR',amountMinor:r.amountMinor,allocations,advanceSource,...(credit?{credit:r.credit}:{account:payload.policy.paymentAccount})},{tenant:a.tenant,capabilities:['print:preview']}));
 }
 if(d.kind==='Payment Entry')return letterhead(renderReferencePaymentVoucher({tenant:a.tenant,id,date:d.date,company:company.legal_name,party:party.name,invoice:r.ple.invoice,amountMinor:Math.abs(r.ple.amountMinor),direction:r.paymentType??'Receive',currency:'SAR'},{tenant:a.tenant,capabilities:['print:preview']}));
 if(r.priceAdjustment)return renderReferencePrintPreview({commercial,operationalWorkspace:true,tenant:a.tenant,id,date:d.date,type:d.kind,currency:'SAR',company:company.legal_name,party:party.name,original:r.original,reason:r.reason,subtotalMinor:c.subtotalMinor,discountMinor:c.discountMinor,netMinor:c.netMinor,taxMinor:c.taxMinor,totalMinor:c.totalMinor,taxInclusive:false,stockCostAdjustment:!!r.stockCostAdjustment,lines:lines.map((l,i)=>({code:l.item,name:l.name,uom:'',qty:'1',unitMinor:c.lines[i].unitMinor,amountMinor:c.lines[i].amountMinor,netMinor:c.lines[i].netMinor})).map(l=>({...l,uom:'Adj.'}))},{tenant:a.tenant,capabilities:['print:preview']});
 const source=db.rows('SELECT payload FROM p_doc WHERE tenant=? AND id=?',a.tenant,r.original??id)[0],p=JSON.parse(source.payload);
 const invoice=['Sales Invoice','Purchase Invoice'].includes(d.kind);
 const order=invoice&&orderRef&&permittedDocument(db,a,orderRef.order_id)&&branchScopeAllows(a,businessDocumentBranches(db,a,orderRef.order_id))?tradeRow(db,a,orderRef.order_id):null;
 const info=invoice?invoiceRecordHeader(db,a,{id,date:d.date,kind:d.kind,gl:[],party,calculation:c},m,commercial,order):null;
 const printFacts=info?{taxRateBps:info.taxRateBps??company.tax_bps,deliverySources:info.deliverySources,dueDate:info.dueDate,orderNumber:order?.id,linkedConditions:info.linkedConditions,deliveryAddress:info.deliveryAddress}:{};
 return renderReferencePrintPreview({commercial,...printFacts,operationalWorkspace:true,tenant:a.tenant,id,date:d.date,type:d.kind,currency:'SAR',company:company.legal_name,party:party.name,original:r.original,subtotalMinor:c.subtotalMinor,discountMinor:c.discountMinor,netMinor:c.netMinor,taxMinor:c.taxMinor,totalMinor:c.totalMinor,...(c.roundingMinor?{roundingMinor:c.roundingMinor}:{}),taxInclusive:p.command.included===true,allocatedConsideration:!!(r.allocatedConsideration||r.purchaseConsideration),commercialReference:db.rows('SELECT order_id,reference FROM w_service_progress WHERE tenant=? AND invoice=?',a.tenant,id)[0]??null,lines:lines.map((l,i)=>({code:l.item,name:l.name,uom:l.measurement?'Hr':l.uom,qty:l.measurement?.hours??l.quantity,...(l.measurement?{unitRateText:l.measurement.hourlyRate,measurementPeriod:l.measurement.from+' / '+l.measurement.to}:{}),taxMinor:c.lines[i].taxMinor,unitMinor:c.lines[i].unitMinor,amountMinor:c.lines[i].amountMinor,netMinor:c.lines[i].netMinor}))},{tenant:a.tenant,capabilities:['print:preview']});
}
function archiveExportSpec(db,a){
 const mixed=db.rows("SELECT 1 FROM w_trade t WHERE t.tenant=? AND t.kind='Sales Order' AND EXISTS(SELECT 1 FROM json_each(t.request_json,'$.lines') l WHERE json_type(l.value,'$.warehouse')='text') AND EXISTS(SELECT 1 FROM json_each(t.request_json,'$.lines') l WHERE json_type(l.value,'$.warehouse') IS NULL) AND (EXISTS(SELECT 1 FROM w_service_progress g WHERE g.tenant=t.tenant AND g.order_id=t.id) OR EXISTS(SELECT 1 FROM w_fulfillment f WHERE f.tenant=t.tenant AND f.order_id=t.id)) LIMIT 1",a.tenant).length;const priced=db.rows("SELECT 1 FROM w_trade t WHERE t.tenant=? AND t.kind='Sales Order' AND (json_extract(t.request_json,'$.included')=1 OR json_extract(t.calculation_json,'$.discountMinor')>0) AND EXISTS(SELECT 1 FROM w_fulfillment f WHERE f.tenant=t.tenant AND f.order_id=t.id) LIMIT 1",a.tenant).length;const purchaseV40=db.rows("SELECT 1 FROM w_trade t WHERE t.tenant=? AND t.kind='Purchase Order' AND (EXISTS(SELECT 1 FROM w_service_progress g WHERE g.tenant=t.tenant AND g.order_id=t.id) OR ((json_extract(t.request_json,'$.included')=1 OR json_extract(t.calculation_json,'$.discountMinor')>0) AND EXISTS(SELECT 1 FROM w_fulfillment f WHERE f.tenant=t.tenant AND f.order_id=t.id))) LIMIT 1",a.tenant).length;const exactV41=db.rows("SELECT 1 FROM p_fifo f,json_each(f.queue) l WHERE f.tenant=? AND json_array_length(l.value)=5 LIMIT 1",a.tenant).length||db.rows("SELECT 1 FROM p_doc d,json_each(d.payload,'$.command.lines') l WHERE d.tenant=? AND d.kind='Purchase Receipt' AND json_type(l.value,'$.netMinor')='integer' LIMIT 1",a.tenant).length||db.rows("SELECT 1 FROM p_doc d WHERE d.tenant=? AND d.kind='Purchase Invoice' AND json_type(d.payload,'$.command.lines')='array' AND json_type(d.payload,'$.command.billingOrder') IS NULL AND (json_extract(d.payload,'$.command.included')=1 OR json_extract(d.result,'$.calculation.discountMinor')>0) AND EXISTS(SELECT 1 FROM p_stock s WHERE s.tenant=d.tenant AND s.id=d.id) LIMIT 1",a.tenant).length;const costV42=db.rows("SELECT 1 FROM p_doc WHERE tenant=? AND json_extract(result,'$.stockCostAdjustment')=1 LIMIT 1",a.tenant).length||db.rows('SELECT 1 FROM p_stock WHERE tenant=? AND (rate=0 OR value_diff=0) LIMIT 1',a.tenant).length;const creditV43=db.rows("SELECT 1 FROM ps_terminal t,json_each(t.input,'$.methods') m WHERE t.tenant=? AND json_extract(m.value,'$.kind')='Credit' LIMIT 1",a.tenant).length;const settlementV44=db.rows('SELECT 1 FROM ps_settlement WHERE tenant=? LIMIT 1',a.tenant).length;const widthV45=db.rows("SELECT 1 FROM ps_terminal WHERE tenant=? AND json_type(input,'$.receiptWidthMm')='integer' LIMIT 1",a.tenant).length;const hierarchyV46=db.rows('SELECT 1 FROM g_group_event WHERE tenant=? LIMIT 1',a.tenant).length||db.rows('SELECT 1 FROM g_group_assignment WHERE tenant=? LIMIT 1',a.tenant).length;const reportingV47=db.rows('SELECT 1 FROM g_report_event WHERE tenant=? LIMIT 1',a.tenant).length;const bankV48=db.rows('SELECT 1 FROM b_balance_event WHERE tenant=? LIMIT 1',a.tenant).length;const reverseV49=db.rows("SELECT 1 FROM p_doc WHERE tenant=? AND kind='Payment Reversal' LIMIT 1",a.tenant).length;const printV61=db.rows("SELECT 1 FROM z_setting WHERE tenant=? AND json_type(input,'$.value.printing') IS NOT NULL UNION ALL SELECT 1 FROM w_trade WHERE tenant=? AND json_type(request_json,'$.printDetails') IS NOT NULL UNION ALL SELECT 1 FROM w_request WHERE tenant=? AND json_type(payload,'$.printDetails') IS NOT NULL LIMIT 1",a.tenant,a.tenant,a.tenant).length;const unitV62=db.rows("SELECT 1 FROM w_trade t,json_each(t.request_json,'$.lines') l WHERE t.tenant=? AND json_type(l.value,'$.billingUnit') IS NOT NULL UNION ALL SELECT 1 FROM w_request t,json_each(t.payload,'$.lines') l WHERE t.tenant=? AND json_type(l.value,'$.billingUnit') IS NOT NULL UNION ALL SELECT 1 FROM w_trade WHERE tenant=? AND json_type(request_json,'$.printDetails.paymentDays') IS NOT NULL UNION ALL SELECT 1 FROM w_request WHERE tenant=? AND json_type(payload,'$.printDetails.paymentDays') IS NOT NULL UNION ALL SELECT 1 FROM z_setting WHERE tenant=? AND (json_type(input,'$.value.printing.quotation.paymentDays') IS NOT NULL OR json_type(input,'$.value.printing.salesOrder.paymentDays') IS NOT NULL OR json_type(input,'$.value.printing.purchaseOrder.paymentDays') IS NOT NULL OR json_type(input,'$.value.printing.invoice.paymentDays') IS NOT NULL) LIMIT 1",a.tenant,a.tenant,a.tenant,a.tenant,a.tenant).length;const roleV76=db.rows("SELECT 1 FROM w_trade WHERE tenant=? AND json_extract(request_json,'$.printDetails.rolePolicy') IS NOT NULL UNION ALL SELECT 1 FROM w_request WHERE tenant=? AND json_extract(payload,'$.printDetails.rolePolicy') IS NOT NULL UNION ALL SELECT 1 FROM w_quote_revision WHERE tenant=? AND json_extract(input,'$.printDetails.rolePolicy') IS NOT NULL LIMIT 1",a.tenant,a.tenant,a.tenant).length;const letterheadV77=db.rows("SELECT 1 FROM z_setting WHERE tenant=? AND json_type(input,'$.value.printing.letterhead')='object' LIMIT 1",a.tenant).length;const employeeCostV78=db.rows("SELECT 1 FROM e_expense WHERE tenant=? AND json_type(input,'$.employee')='text' LIMIT 1",a.tenant).length>0;
 const expenseCategoryV81=db.rows("SELECT 1 FROM e_expense WHERE tenant=? AND json_type(input,'$.category')='text' LIMIT 1",a.tenant).length>0;
 const expenseLifecycleV82=db.rows('SELECT 1 FROM e_expense_control WHERE tenant=? LIMIT 1',a.tenant).length>0;
 const orderCostV84=db.rows('SELECT 1 FROM o_cost_alloc WHERE tenant=? LIMIT 1',a.tenant).length>0;
 const measuredV83=db.rows("SELECT 1 FROM w_service_order_event WHERE tenant=? UNION ALL SELECT 1 FROM w_trade t,json_each(t.request_json,'$.lines') l WHERE t.tenant=? AND json_extract(l.value,'$.billingUnit') IN('monthly-hours','actual-hours') LIMIT 1",a.tenant,a.tenant).length>0;
 const expenseTypeV85=db.rows('SELECT 1 FROM e_expense_type_event WHERE tenant=? LIMIT 1',a.tenant).length>0;
 const equipmentV88=db.rows('SELECT 1 FROM r_unit_identity WHERE tenant=? LIMIT 1',a.tenant).length>0;
 const quoteLayoutV87=db.rows("SELECT 1 FROM w_trade WHERE tenant=? AND json_type(request_json,'$.layout')='array' UNION ALL SELECT 1 FROM w_quote_revision WHERE tenant=? AND json_type(input,'$.layout')='array' LIMIT 1",a.tenant,a.tenant).length>0;
 const orderDocumentV86=db.rows("SELECT 1 FROM w_trade WHERE tenant=? AND (json_type(request_json,'$.printDetails.invoiceAddress') IS NOT NULL OR json_type(request_json,'$.printDetails.deliveryAddress') IS NOT NULL) UNION ALL SELECT 1 FROM w_request WHERE tenant=? AND (json_type(payload,'$.printDetails.invoiceAddress') IS NOT NULL OR json_type(payload,'$.charges') IS NOT NULL) UNION ALL SELECT 1 FROM w_quote_revision WHERE tenant=? AND (json_type(json_extract(before_json,'$.request_json'),'$.printDetails.invoiceAddress') IS NOT NULL OR json_type(json_extract(before_json,'$.request_json'),'$.printDetails.deliveryAddress') IS NOT NULL OR json_type(json_extract(after_json,'$.request_json'),'$.printDetails.invoiceAddress') IS NOT NULL OR json_type(json_extract(after_json,'$.request_json'),'$.printDetails.deliveryAddress') IS NOT NULL) LIMIT 1",a.tenant,a.tenant,a.tenant).length>0;
 const activityV89=db.rows("SELECT 1 FROM w_trade WHERE tenant=? AND json_type(request_json,'$.activity') IS NOT NULL UNION ALL SELECT 1 FROM w_quote_revision WHERE tenant=? AND json_type(input,'$.activity') IS NOT NULL LIMIT 1",a.tenant,a.tenant).length>0;
 // Tax that carries a rounding halala itself (agreed tax-inclusive totals and
 // exact shares). Releases before v90 cannot reproduce these amounts.
 // Native rounding takes an exact half down on a negative document; that is not
 // a carried halala.
 const exactTaxV90=db.rows("SELECT 1 FROM p_doc WHERE tenant=? AND (json_type(result,'$.taxShare') IS NOT NULL OR ((json_extract(payload,'$.command.included')=1 OR kind IN ('Sales Return','Purchase Return')) AND json_type(payload,'$.inclusiveReturnAllocation') IS NULL AND json_type(result,'$.calculation.roundingMinor') IS NULL AND ABS(json_extract(result,'$.calculation.taxMinor'))<>(ABS(json_extract(result,'$.calculation.netMinor'))*json_extract(payload,'$.policy.taxRate')+5000)/10000 AND NOT(kind IN ('Sales Return','Purchase Return') AND ABS(json_extract(result,'$.calculation.taxMinor'))=(ABS(json_extract(result,'$.calculation.netMinor'))*json_extract(payload,'$.policy.taxRate')+4999)/10000))) UNION ALL SELECT 1 FROM w_trade WHERE tenant=? AND json_extract(request_json,'$.included')=1 AND json_extract(calculation_json,'$.taxMinor')<>(json_extract(calculation_json,'$.netMinor')*(SELECT tax_bps FROM w_company WHERE tenant=w_trade.tenant)+5000)/10000 LIMIT 1",a.tenant,a.tenant).length>0;
 const invoiceDraftV92=db.rows('SELECT 1 FROM w_invoice_draft WHERE tenant=? LIMIT 1',a.tenant).length>0;
  const customerPOV91=db.rows('SELECT 1 FROM w_customer_po WHERE tenant=? LIMIT 1',a.tenant).length>0;
 const version=invoiceDraftV92?92:customerPOV91?91:exactTaxV90?90:activityV89?89:equipmentV88?88:quoteLayoutV87?87:orderDocumentV86?86:expenseTypeV85?85:orderCostV84?84:measuredV83?83:expenseLifecycleV82?82:expenseCategoryV81?81:db.rows("SELECT 1 FROM w_commercial_evidence WHERE tenant=? LIMIT 1",a.tenant).length?80:db.rows("SELECT 1 FROM w_quote_event WHERE tenant=? LIMIT 1",a.tenant).length?79:employeeCostV78?78:letterheadV77?77:roleV76?76:db.rows("SELECT 1 FROM w_quote_revision WHERE tenant=? LIMIT 1",a.tenant).length?75:db.rows("SELECT 1 FROM w_audit WHERE tenant=? AND action='account.rounding' UNION ALL SELECT 1 FROM p_doc WHERE tenant=? AND json_extract(payload,'$.inclusiveReturnAllocation')=1 LIMIT 1",a.tenant,a.tenant).length?74:db.rows('SELECT 1 FROM r_progress WHERE tenant=? LIMIT 1',a.tenant).length?73:db.rows("SELECT 1 FROM r_contract WHERE tenant=? AND json_type(input,'$.billingUnit')='text' LIMIT 1",a.tenant).length?72:db.rows('SELECT 1 FROM a_asset_profile WHERE tenant=? LIMIT 1',a.tenant).length?71:db.rows('SELECT 1 FROM x_project_milestone WHERE tenant=? LIMIT 1',a.tenant).length?70:db.rows('SELECT 1 FROM x_task_dependency WHERE tenant=? LIMIT 1',a.tenant).length?69:db.rows('SELECT 1 FROM h_claim_batch WHERE tenant=? LIMIT 1',a.tenant).length?68:db.rows('SELECT 1 FROM h_org_event WHERE tenant=? LIMIT 1',a.tenant).length?67:db.rows('SELECT 1 FROM p_terms_event WHERE tenant=? LIMIT 1',a.tenant).length?66:db.rows('SELECT 1 FROM g_budget_event WHERE tenant=? LIMIT 1',a.tenant).length?65:db.rows("SELECT 1 FROM ps_cart_rev WHERE tenant=? AND json_type(input,'$.table') IS NOT NULL LIMIT 1",a.tenant).length?64:db.rows('SELECT 1 FROM ps_catalog_event WHERE tenant=? LIMIT 1',a.tenant).length?63:unitV62?62:printV61?61:db.rows('SELECT 1 FROM x_project_revision WHERE tenant=? UNION ALL SELECT 1 FROM x_task_revision WHERE tenant=? LIMIT 1',a.tenant,a.tenant).length?60:db.rows('SELECT 1 FROM h_payroll_approval WHERE tenant=? LIMIT 1',a.tenant).length?59:db.rows('SELECT 1 FROM h_payroll_payment_reversal WHERE tenant=? LIMIT 1',a.tenant).length?58:db.rows('SELECT 1 FROM h_leave_category WHERE tenant=? UNION ALL SELECT 1 FROM h_leave_quota WHERE tenant=? LIMIT 1',a.tenant,a.tenant).length?57:db.rows("SELECT 1 FROM h_profile WHERE tenant=? AND json_extract(input,'$.rehire')=1 LIMIT 1",a.tenant).length?56:db.rows('SELECT 1 FROM h_compensation_correction WHERE tenant=? LIMIT 1',a.tenant).length?55:db.rows("SELECT 1 FROM h_leave_request WHERE tenant=? UNION ALL SELECT 1 FROM h_day WHERE tenant=? AND json_extract(input,'$.status')='Unrecorded' LIMIT 1",a.tenant,a.tenant).length?54:db.rows('SELECT 1 FROM h_profile_correction WHERE tenant=? LIMIT 1',a.tenant).length?53:db.rows('SELECT 1 FROM h_employee_record WHERE tenant=? UNION ALL SELECT 1 FROM h_employee_attachment WHERE tenant=? LIMIT 1',a.tenant,a.tenant).length?52:db.rows('SELECT 1 FROM e_attachment WHERE tenant=? LIMIT 1',a.tenant).length?51:db.rows("SELECT 1 FROM h_claim_payment_reversal WHERE tenant=? UNION ALL SELECT 1 FROM e_expense WHERE tenant=? AND json_type(input,'$.corrects')='text' UNION ALL SELECT 1 FROM h_claim WHERE tenant=? AND json_type(input,'$.corrects')='text' LIMIT 1",a.tenant,a.tenant,a.tenant).length?50:reverseV49?49:bankV48?48:reportingV47?47:hierarchyV46?46:widthV45?45:settlementV44?44:creditV43?43:costV42?42:exactV41?41:purchaseV40?40:priced?39:mixed?38:db.rows('SELECT 1 FROM w_service_progress WHERE tenant=? LIMIT 1',a.tenant).length?37:db.rows("SELECT 1 FROM w_audit WHERE tenant=? AND action='price-note.post' LIMIT 1",a.tenant).length?36:db.rows('SELECT 1 FROM w_confirmation WHERE tenant=? LIMIT 1',a.tenant).length?35:db.rows('SELECT 1 FROM w_party_profile WHERE tenant=? LIMIT 1',a.tenant).length?34:db.rows('SELECT 1 FROM w_fiscal_event WHERE tenant=? LIMIT 1',a.tenant).length?33:32,tables=version>=92?RESTORE_TABLES:version>=91?V91_RESTORE_TABLES:version>=88?V90_RESTORE_TABLES:version>=85?V85_RESTORE_TABLES:version>=84?V84_RESTORE_TABLES:version>=83?V83_RESTORE_TABLES:version>=82?V82_RESTORE_TABLES:version>=80?V81_RESTORE_TABLES:version>=79?V79_RESTORE_TABLES:version>=75?V78_RESTORE_TABLES:version>=73?V74_RESTORE_TABLES:version>=71?V72_RESTORE_TABLES:version===70?V70_RESTORE_TABLES:version===69?V69_RESTORE_TABLES:version===68?V68_RESTORE_TABLES:version===67?V67_RESTORE_TABLES:version===66?V66_RESTORE_TABLES:version===65?V65_RESTORE_TABLES:version>=63?V64_RESTORE_TABLES:version>=60?V60_RESTORE_TABLES:version===59?V59_RESTORE_TABLES:version===58?V58_RESTORE_TABLES:version===57?V57_RESTORE_TABLES:version>=55?V56_RESTORE_TABLES:version===54?V54_RESTORE_TABLES:version===53?V53_RESTORE_TABLES:version===52?V52_RESTORE_TABLES:version===51?V51_RESTORE_TABLES:version===50?V50_RESTORE_TABLES:version>=48?V49_RESTORE_TABLES:version===47?V47_RESTORE_TABLES:version>=46?V46_RESTORE_TABLES:version>=44?V45_RESTORE_TABLES:version>=37?V43_RESTORE_TABLES:version>=35?V36_RESTORE_TABLES:version===34?V34_RESTORE_TABLES:version===33?V33_RESTORE_TABLES:V32_RESTORE_TABLES;return {version,tables};
}
export function workspaceExport(db,a){
 need(a,'backup');
 return db.transaction(()=>{const {version,tables}=archiveExportSpec(db,a);return {format:'NEXT-workspace-export-v1',schemaVersion:version,tenant:a.tenant,exportedAt:isoNow(),data:Object.fromEntries(tables.map(t=>[t,db.rows('SELECT * FROM '+t+' WHERE tenant=?',a.tenant)]))};});
}
export function workspaceStreamExport(db,a,options={}){
 need(a,'backup');return db.transaction(()=>{const {version,tables}=archiveExportSpec(db,a);return captureStreamSnapshot(nested(db),a,tables,version,options);});
}

// Restore only into a completely empty, independently authenticated owner
// workspace. Rebuild the financial tables from the immutable request log
// using the native-parity engine; never trust imported ledger/stock totals.
const BASE_RESTORE_TABLES=['w_company','w_warehouse','w_party','w_item','p_doc','p_gl','p_ple','p_stock','p_fifo','p_return','p_return_line','w_request','w_meta','w_seq','w_audit'];
const TRADE_TABLES=['w_trade','w_trade_seq','w_trade_link'];
const ACCOUNTING_TABLES=['g_account','g_journal','g_line','g_sequence'];
const V4_RESTORE_TABLES=[...BASE_RESTORE_TABLES,...TRADE_TABLES];
const V7_RESTORE_TABLES=[...V4_RESTORE_TABLES,...ACCOUNTING_TABLES];
const V8_RESTORE_TABLES=[...V7_RESTORE_TABLES,'w_count'];
const V9_RESTORE_TABLES=[...V8_RESTORE_TABLES,'w_reservation'];
const V10_RESTORE_TABLES=[...V9_RESTORE_TABLES,'w_fulfillment'];
const V11_RESTORE_TABLES=[...V10_RESTORE_TABLES,'w_fulfillment_credit'];
const V13_RESTORE_TABLES=[...V11_RESTORE_TABLES,'w_fulfillment_return'];
const BANK_TABLES=['b_statement','b_event','b_line'];
const V16_RESTORE_TABLES=[...V13_RESTORE_TABLES,...BANK_TABLES];
const EXPENSE_TABLES=['e_expense','e_reversal'];
const V17_RESTORE_TABLES=[...V16_RESTORE_TABLES,...EXPENSE_TABLES];
const V18_HR_TABLES=['h_employee','h_profile','h_compensation'];
const V19_HR_TABLES=[...V18_HR_TABLES,'h_day'];
const PAYROLL_TABLES=['h_payroll_control','h_payroll_intent','h_payroll_run','h_payroll_slip','h_payroll_payment','h_payroll_allocation','h_payroll_void'];
const CLAIM_TABLES=['h_claim_control','h_claim_intent','h_claim','h_claim_decision','h_claim_payment','h_claim_void'];
const V20_HR_TABLES=[...V19_HR_TABLES,...PAYROLL_TABLES];
const HR_TABLES=[...V20_HR_TABLES,...CLAIM_TABLES];
const V18_RESTORE_TABLES=[...V17_RESTORE_TABLES,...V18_HR_TABLES];
const V19_RESTORE_TABLES=[...V17_RESTORE_TABLES,...V19_HR_TABLES];
const V20_RESTORE_TABLES=[...V17_RESTORE_TABLES,...V20_HR_TABLES];
const V21_RESTORE_TABLES=[...V17_RESTORE_TABLES,...HR_TABLES];
const ASSET_TABLES=['a_asset_control','a_asset_intent','a_asset','a_asset_event'];
const V22_RESTORE_TABLES=[...V21_RESTORE_TABLES,...ASSET_TABLES];
const PROJECT_TABLES=['x_project','x_project_status','x_project_alloc','x_project_release'];
const V23_RESTORE_TABLES=[...V22_RESTORE_TABLES,...PROJECT_TABLES];
const TIME_TABLES=['x_task','x_task_status','x_time','x_time_void'];
const V24_RESTORE_TABLES=[...V23_RESTORE_TABLES,...TIME_TABLES];
const RENTAL_TABLES=['r_unit','r_contract','r_event','r_invoice'];
const V25_RESTORE_TABLES=[...V24_RESTORE_TABLES,...RENTAL_TABLES];
const MANUFACTURING_TABLES=['m_bom','m_order','m_completion','m_cancel'];
const V26_RESTORE_TABLES=[...V25_RESTORE_TABLES,...MANUFACTURING_TABLES];
const POS_TABLES=['ps_terminal','ps_price','ps_shift','ps_sale','ps_refund','ps_payment','ps_close'];
const V27_RESTORE_TABLES=[...V26_RESTORE_TABLES,...POS_TABLES];
const CART_TABLES=['ps_table','ps_cart','ps_cart_rev','ps_cart_final','ps_kitchen'];
const V28_RESTORE_TABLES=[...V27_RESTORE_TABLES,...CART_TABLES];
const DRAWER_TABLES=['ps_drawer'];
const V29_RESTORE_TABLES=[...V28_RESTORE_TABLES,...DRAWER_TABLES];
const COLLAB_TABLES=['z_setting','z_message','z_message_state','z_note','z_note_rev','z_notice','z_notice_state','z_alert'];
const V30_RESTORE_TABLES=[...V29_RESTORE_TABLES,...COLLAB_TABLES];
const BRANCH_TABLES=['w_branch','w_branch_rev','w_branch_warehouse'];
const V31_RESTORE_TABLES=[...V30_RESTORE_TABLES,...BRANCH_TABLES];
const SERVICE_BRANCH_TABLES=['w_service_branch'];
const V32_RESTORE_TABLES=[...V31_RESTORE_TABLES,...SERVICE_BRANCH_TABLES];
const FISCAL_TABLES=['w_fiscal_period','w_fiscal_event'];
const V33_RESTORE_TABLES=[...V32_RESTORE_TABLES,...FISCAL_TABLES];
const V34_RESTORE_TABLES=[...V33_RESTORE_TABLES,'w_party_profile'];
const V36_RESTORE_TABLES=[...V34_RESTORE_TABLES,'w_confirmation','w_confirmation_response'];
const V43_RESTORE_TABLES=[...V36_RESTORE_TABLES,'w_service_progress'];
const V45_RESTORE_TABLES=[...V43_RESTORE_TABLES,'ps_settlement'];
const V46_RESTORE_TABLES=[...V45_RESTORE_TABLES,'g_group_event','g_group_assignment'];
const V47_RESTORE_TABLES=[...V46_RESTORE_TABLES,'g_report_event'];
const V49_RESTORE_TABLES=[...V47_RESTORE_TABLES,'b_balance_event'];
const V50_RESTORE_TABLES=[...V49_RESTORE_TABLES,'h_claim_payment_reversal'];
const V51_RESTORE_TABLES=[...V50_RESTORE_TABLES,'e_attachment'];
const V52_RESTORE_TABLES=[...V51_RESTORE_TABLES,'h_employee_record','h_employee_attachment'];
const V53_RESTORE_TABLES=[...V52_RESTORE_TABLES,'h_profile_correction'];
const V54_RESTORE_TABLES=[...V53_RESTORE_TABLES,'h_leave_request','h_leave_decision','h_leave_day','h_leave_revoke'];
const V56_RESTORE_TABLES=[...V54_RESTORE_TABLES,'h_compensation_correction'];
const V57_RESTORE_TABLES=[...V56_RESTORE_TABLES,'h_leave_category','h_leave_quota'];
const V58_RESTORE_TABLES=[...V57_RESTORE_TABLES,'h_payroll_payment_reversal'];
const V59_RESTORE_TABLES=[...V58_RESTORE_TABLES,'h_payroll_approval'];
const PROJECT_REVISION_TABLES=['x_project_revision','x_task_revision'];
const V60_RESTORE_TABLES=[...V59_RESTORE_TABLES,...PROJECT_REVISION_TABLES];
const V64_RESTORE_TABLES=[...V60_RESTORE_TABLES,'ps_catalog_event'];
const V65_RESTORE_TABLES=[...V64_RESTORE_TABLES,'g_budget_event'];
const V66_RESTORE_TABLES=[...V65_RESTORE_TABLES,'p_terms_event'];
const V67_RESTORE_TABLES=[...V66_RESTORE_TABLES,'h_org_event'];
const V68_RESTORE_TABLES=[...V67_RESTORE_TABLES,'h_claim_batch'];
const V69_RESTORE_TABLES=[...V68_RESTORE_TABLES,'x_task_dependency'];
const V70_RESTORE_TABLES=[...V69_RESTORE_TABLES,'x_project_milestone'];
const V72_RESTORE_TABLES=[...V70_RESTORE_TABLES,'a_asset_profile'];
const V74_RESTORE_TABLES=[...V72_RESTORE_TABLES,'r_progress'];
const V78_RESTORE_TABLES=[...V74_RESTORE_TABLES,'w_quote_revision'];
const V79_RESTORE_TABLES=[...V78_RESTORE_TABLES,'w_quote_event'];
const V81_RESTORE_TABLES=[...V79_RESTORE_TABLES,'w_commercial_evidence','w_commercial_evidence_chunk','w_commercial_evidence_request'];
const V82_RESTORE_TABLES=[...V81_RESTORE_TABLES,...EXPENSE_LIFECYCLE_TABLES];
const V83_RESTORE_TABLES=[...V82_RESTORE_TABLES,'w_service_order_event'];
const V84_RESTORE_TABLES=[...V83_RESTORE_TABLES,...ORDER_COST_TABLES];
const V85_RESTORE_TABLES=[...V84_RESTORE_TABLES,EXPENSE_TYPE_TABLE];
const V90_RESTORE_TABLES=[...V85_RESTORE_TABLES,'r_unit_identity'];
const V91_RESTORE_TABLES=[...V90_RESTORE_TABLES,CUSTOMER_PO_TABLE];
const RESTORE_TABLES=[...V91_RESTORE_TABLES,INVOICE_DRAFT_TABLE];
function archiveRestoreTables(version){return version===3?BASE_RESTORE_TABLES:version===4?V4_RESTORE_TABLES:version<=7?V7_RESTORE_TABLES:version===8?V8_RESTORE_TABLES:version===9?V9_RESTORE_TABLES:version===10?V10_RESTORE_TABLES:version===11?V11_RESTORE_TABLES:version<=13?V13_RESTORE_TABLES:version<=16?V16_RESTORE_TABLES:version===17?V17_RESTORE_TABLES:version===18?V18_RESTORE_TABLES:version===19?V19_RESTORE_TABLES:version===20?V20_RESTORE_TABLES:version===21?V21_RESTORE_TABLES:version===22?V22_RESTORE_TABLES:version===23?V23_RESTORE_TABLES:version===24?V24_RESTORE_TABLES:version===25?V25_RESTORE_TABLES:version===26?V26_RESTORE_TABLES:version===27?V27_RESTORE_TABLES:version===28?V28_RESTORE_TABLES:version===29?V29_RESTORE_TABLES:version===30?V30_RESTORE_TABLES:version===31?V31_RESTORE_TABLES:version===32?V32_RESTORE_TABLES:version===33?V33_RESTORE_TABLES:version===34?V34_RESTORE_TABLES:version<=36?V36_RESTORE_TABLES:version<=43?V43_RESTORE_TABLES:version<=45?V45_RESTORE_TABLES:version===46?V46_RESTORE_TABLES:version===47?V47_RESTORE_TABLES:version<=49?V49_RESTORE_TABLES:version===50?V50_RESTORE_TABLES:version===51?V51_RESTORE_TABLES:version===52?V52_RESTORE_TABLES:version===53?V53_RESTORE_TABLES:version===54?V54_RESTORE_TABLES:version<=56?V56_RESTORE_TABLES:version===57?V57_RESTORE_TABLES:version===58?V58_RESTORE_TABLES:version===59?V59_RESTORE_TABLES:version<=62?V60_RESTORE_TABLES:version<=64?V64_RESTORE_TABLES:version===65?V65_RESTORE_TABLES:version===66?V66_RESTORE_TABLES:version===67?V67_RESTORE_TABLES:version===68?V68_RESTORE_TABLES:version===69?V69_RESTORE_TABLES:version===70?V70_RESTORE_TABLES:version<=72?V72_RESTORE_TABLES:version<=74?V74_RESTORE_TABLES:version<=78?V78_RESTORE_TABLES:version===79?V79_RESTORE_TABLES:version<=81?V81_RESTORE_TABLES:version===82?V82_RESTORE_TABLES:version===83?V83_RESTORE_TABLES:version===84?V84_RESTORE_TABLES:version<88?V85_RESTORE_TABLES:version<91?V90_RESTORE_TABLES:version<92?V91_RESTORE_TABLES:RESTORE_TABLES;}
export function workspaceArchiveSchema(db,version){
 ok(Number.isSafeInteger(version)&&version>=3&&version<=92,'Invalid archive schema version');
 return archiveRestoreTables(version).map(table=>{const columns=db.rows('PRAGMA table_info('+table+')');return {table,columns:columns.map(r=>r.name),primaryKey:columns.filter(r=>r.pk>0).sort((a,b)=>a.pk-b.pk).map(r=>r.name)};});
}
const FINANCIAL_TABLES=['p_doc','p_gl','p_ple','p_stock','p_fifo','p_return','p_return_line','w_seq'];
const same=(a,b)=>canonical(a)===canonical(b);
const allKeys=(v,keys)=>exact(v,keys)&&Object.keys(v).length===keys.length;
const sortedRows=rows=>rows.map(canonical).sort();
const sameRows=(a,b)=>a.length===b.length&&same(sortedRows(a),sortedRows(b));
// Compare large private evidence one row at a time, avoiding full duplicate
// JSON strings. Each attachment has already passed cryptographic verification.
function attachmentParity(db,tenant,table,expected,mapped){
 if(db.rows('SELECT COUNT(*) n FROM '+table+' WHERE tenant=?',tenant)[0].n!==expected.length)return false;
 return expected.every(r=>{const actual=db.rows('SELECT * FROM '+table+' WHERE tenant=? AND id=?',tenant,r.id)[0],want=mapped(r);return actual&&Object.keys(actual).length===Object.keys(want).length&&Object.keys(want).every(k=>Object.hasOwn(actual,k)&&actual[k]===want[k]);});
}

const validTime=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
function assertCompanySnapshot(r,tenant){
 ok(allKeys(r,['tenant','name','legal_name','vat','city','currency','open_from','open_to','tax_bps'])&&r.tenant===tenant&&r.currency==='SAR'&&[0,1500].includes(r.tax_bps),'Invalid company snapshot');
 text(r.name);text(r.legal_name);taxId(r.vat);optional(r.city);ok(iso(r.open_from)<=iso(r.open_to),'Invalid accounting period');
}
function assertPartySnapshot(r,tenant){
 ok(allKeys(r,['tenant','code','kind','name','vat','city'])&&r.tenant===tenant&&['Customer','Supplier'].includes(r.kind),'Invalid contact snapshot');
 code(r.code);text(r.name);taxId(r.vat);optional(r.city);
}
function insertRow(db,table,row,validatedColumns=null){
 const cols=validatedColumns??db.rows('PRAGMA table_info('+table+')').map(r=>r.name);
 ok(allKeys(row,cols),'Invalid archive table columns');
 db.run('INSERT INTO '+table+' ('+cols.join(',')+') VALUES ('+cols.map(()=>'?').join(',')+')',...cols.map(k=>row[k]));
}
const restoreAllocate=(db,a,req,v,series,date)=>allocate(db,a,req,v,series,date,true);
// The replay is one ordered sequence of checks and postings. Each yield is a
// point where a caller may pause it; the yielded number is an approximate
// work weight. Nothing is usable until the sequence returns its result.
export function restoreWorkspace(db,a,archive,options){
 return db.transaction(()=>{const steps=restoreWorkspaceSteps(db,a,archive,options);for(;;){const r=steps.next();if(r.done)return r.value;}});
}
export function* restoreWorkspaceSteps(db,a,archive,{legacy=false}={}){
 need(a,'backup');
 ok(allKeys(archive,['format','schemaVersion','tenant','exportedAt','data'])&&archive.format==='NEXT-workspace-export-v1'&&[3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92].includes(archive.schemaVersion)&&/^WS-[a-f0-9-]{36}$/.test(archive.tenant)&&validTime(archive.exportedAt)&&allKeys(archive.data,archiveRestoreTables(archive.schemaVersion)),'Invalid workspace archive');
 requireExpenseArchiveProof(archive);requireCommercialEvidenceProof(archive);
 const src=archive.tenant,data={...(archive.schemaVersion<92?{w_invoice_draft:[]}:{}),...(archive.schemaVersion<91?{w_customer_po:[]}:{}),...(archive.schemaVersion<88?{r_unit_identity:[]}:{}),...(archive.schemaVersion<85?{e_expense_type_event:[]}:{}),...(archive.schemaVersion<84?{o_cost_alloc:[],o_cost_release:[]}:{}),...(archive.schemaVersion<83?{w_service_order_event:[]}:{}),...(archive.schemaVersion<82?{e_expense_control:[],e_expense_intent:[],e_expense_event:[]}:{}),...(archive.schemaVersion<80?{w_commercial_evidence:[],w_commercial_evidence_chunk:[],w_commercial_evidence_request:[]}:{}),...(archive.schemaVersion<79?{w_quote_event:[]}:{}),...(archive.schemaVersion<75?{w_quote_revision:[]}:{}),...(archive.schemaVersion<73?{r_progress:[]}:{}),...(archive.schemaVersion<71?{a_asset_profile:[]}:{}),...(archive.schemaVersion<70?{x_project_milestone:[]}:{}),...(archive.schemaVersion<69?{x_task_dependency:[]}:{}),...(archive.schemaVersion<68?{h_claim_batch:[]}:{}),...(archive.schemaVersion<67?{h_org_event:[]}:{}),...(archive.schemaVersion<66?{p_terms_event:[]}:{}),...(archive.schemaVersion<65?{g_budget_event:[]}:{}),...(archive.schemaVersion<63?{ps_catalog_event:[]}:{}),...(archive.schemaVersion<60?{x_project_revision:[],x_task_revision:[]}:{}),...(archive.schemaVersion<59?{h_payroll_approval:[]}:{}),...(archive.schemaVersion<58?{h_payroll_payment_reversal:[]}:{}),...(archive.schemaVersion<57?{h_leave_category:[],h_leave_quota:[]}:{}),...(archive.schemaVersion<55?{h_compensation_correction:[]}:{}),...(archive.schemaVersion<54?{h_leave_request:[],h_leave_decision:[],h_leave_day:[],h_leave_revoke:[]}:{}),...(archive.schemaVersion<53?{h_profile_correction:[]}:{}),...(archive.schemaVersion<52?{h_employee_record:[],h_employee_attachment:[]}:{}),...(archive.schemaVersion<51?{e_attachment:[]}:{}),...(archive.schemaVersion<50?{h_claim_payment_reversal:[]}:{}),...(archive.schemaVersion<48?{b_balance_event:[]}:{}),...(archive.schemaVersion<47?{g_report_event:[]}:{}),...(archive.schemaVersion<46?{g_group_event:[],g_group_assignment:[]}:{}),...(archive.schemaVersion<44?{ps_settlement:[]}:{}),...(archive.schemaVersion<37?{w_service_progress:[]}:{}),...(archive.schemaVersion<35?{w_confirmation:[],w_confirmation_response:[]}:{}),...(archive.schemaVersion<34?{w_party_profile:[]}:{}),...(archive.schemaVersion<33?{w_fiscal_period:[],w_fiscal_event:[]}:{}),...(archive.schemaVersion<32?{w_service_branch:[]}:{}),...(archive.schemaVersion<31?Object.fromEntries(BRANCH_TABLES.map(t=>[t,[]])):{}),...(archive.schemaVersion<30?Object.fromEntries(COLLAB_TABLES.map(t=>[t,[]])):{}),...(archive.schemaVersion<29?{ps_drawer:[]}:{}),...(archive.schemaVersion<28?Object.fromEntries(CART_TABLES.map(t=>[t,[]])):{}),...(archive.schemaVersion<27?Object.fromEntries(POS_TABLES.map(t=>[t,[]])):{}),...(archive.schemaVersion<26?Object.fromEntries(MANUFACTURING_TABLES.map(t=>[t,[]])):{}),...(archive.schemaVersion<25?Object.fromEntries(RENTAL_TABLES.map(t=>[t,[]])):{}),...(archive.schemaVersion<24?Object.fromEntries(TIME_TABLES.map(t=>[t,[]])):{}),...(archive.schemaVersion<23?Object.fromEntries(PROJECT_TABLES.map(t=>[t,[]])):{}),...(archive.schemaVersion<22?Object.fromEntries(ASSET_TABLES.map(t=>[t,[]])):{}),...(archive.schemaVersion<21?Object.fromEntries(CLAIM_TABLES.map(t=>[t,[]])):{}),...(archive.schemaVersion<20?Object.fromEntries(PAYROLL_TABLES.map(t=>[t,[]])):{}),...(archive.schemaVersion<19?{h_day:[]}:{}),...(archive.schemaVersion<18?{h_employee:[],h_profile:[],h_compensation:[]}:{}),...(archive.schemaVersion<17?{e_expense:[],e_reversal:[]}:{}),...(archive.schemaVersion<14?{b_statement:[],b_event:[],b_line:[]}:{}),...(archive.schemaVersion<12?{w_fulfillment_return:[]}:{}),...(archive.schemaVersion<11?{w_fulfillment_credit:[]}:{}),...(archive.schemaVersion<10?{w_fulfillment:[]}:{}),...(archive.schemaVersion<9?{w_reservation:[]}:{}),...(archive.schemaVersion<8?{w_count:[]}:{}),...(archive.schemaVersion<5?{g_account:[],g_journal:[],g_line:[],g_sequence:[]}:{}),...(archive.schemaVersion===3?{w_trade:[],w_trade_seq:[],w_trade_link:[]}:{}),...archive.data};
 ok(data.w_company.length===1,'Invalid archive workspace size');
 for(const t of RESTORE_TABLES){
  const rows=data[t];if(rows instanceof StagedRows){ok(rows.table===t&&rows.length<=ARCHIVE_TABLE_ROWS,'Invalid archive tenant or table');continue;}ok(Array.isArray(rows)&&rows.length<=ARCHIVE_TABLE_ROWS&&rows.every(r=>r&&typeof r==='object'&&!Array.isArray(r)&&r.tenant===src),'Invalid archive tenant or table');
 }
 if(archive.schemaVersion<86)ok(!data.w_trade.some(r=>['invoiceAddress','deliveryAddress'].some(k=>Object.hasOwn(JSON.parse(r.request_json).printDetails??{},k)))&&!data.w_quote_revision.some(r=>[r.before_json,r.after_json].some(x=>['invoiceAddress','deliveryAddress'].some(k=>Object.hasOwn(JSON.parse(JSON.parse(x).request_json).printDetails??{},k))))&&!data.w_request.some(r=>{const v=JSON.parse(r.payload);return Object.hasOwn(v,'charges')||Object.hasOwn(v.printDetails??{},'invoiceAddress');}),'Order commercial details require archive v86');
 if(archive.schemaVersion<82)ok(!data.e_expense.some(r=>Object.hasOwn(JSON.parse(r.input),'mode')),'Expense lifecycle requires archive v82');
 if(archive.schemaVersion<81)ok(!data.e_expense.some(r=>Object.hasOwn(JSON.parse(r.input),'category')),'Expense classification requires archive v81');
 if(archive.schemaVersion<83)ok(!data.w_trade.some(r=>JSON.parse(r.request_json).lines?.some(l=>measuredServiceUnit(l.billingUnit)))&&!data.w_service_progress.some(r=>JSON.parse(r.result).lines.some(l=>l.measurement)),'Measured service requires archive v83');
 if(archive.schemaVersion<78)ok(!data.e_expense.some(r=>Object.hasOwn(JSON.parse(r.input),'employee')),'Employee attribution requires archive v78');
 if(archive.schemaVersion<77)ok(!data.z_setting.some(r=>Object.hasOwn(JSON.parse(r.input).value.printing??{},'letterhead')),'Company letterhead requires archive v77');
 if(archive.schemaVersion<76)ok(!data.w_trade.some(r=>JSON.parse(r.request_json).printDetails?.rolePolicy)&&!data.w_request.some(r=>JSON.parse(r.payload).printDetails?.rolePolicy)&&!data.w_quote_revision.some(r=>JSON.parse(r.input).printDetails?.rolePolicy),'Document role policy requires archive v76');
 if(archive.schemaVersion<72)ok(!data.r_contract.some(r=>Object.hasOwn(JSON.parse(r.input),'billingUnit'))&&!data.r_event.some(r=>Object.hasOwn(JSON.parse(r.input),'actualQuantity'))&&!data.r_invoice.some(r=>Object.hasOwn(JSON.parse(r.result),'billingUnit')),'Measured rentals require archive v72');
 if(archive.schemaVersion<64)ok(data.ps_cart_rev.every(r=>!Object.hasOwn(JSON.parse(r.input),'table')),'POS table moves require archive v64');
 if(archive.schemaVersion<62){const newer=v=>Array.isArray(v.lines)&&v.lines.some(l=>Object.hasOwn(l,'billingUnit'))||v.printDetails&&Object.hasOwn(v.printDetails,'paymentDays');ok(!data.w_trade.some(r=>newer(JSON.parse(r.request_json)))&&!data.w_request.some(r=>newer(JSON.parse(r.payload)))&&!data.z_setting.some(r=>{const p=JSON.parse(r.input).value.printing;return p&&['quotation','salesOrder','purchaseOrder','invoice'].some(k=>Object.hasOwn(p[k],'paymentDays'));}),'Billing units or payment days require archive v62');}
 if(archive.schemaVersion<61)ok(!data.z_setting.some(r=>Object.hasOwn(JSON.parse(r.input).value,'printing'))&&!data.w_trade.some(r=>Object.hasOwn(JSON.parse(r.request_json),'printDetails'))&&!data.w_request.some(r=>Object.hasOwn(JSON.parse(r.payload),'printDetails')),'Print metadata requires archive v61');
 if(archive.schemaVersion<57)ok(data.h_leave_request.every(r=>!Object.hasOwn(JSON.parse(r.input),'category')),'Leave policy requires archive v57');
 if(archive.schemaVersion<56)ok(data.h_profile.every(r=>!JSON.parse(r.input).rehire),'Rehire requires archive v56');
 if(archive.schemaVersion<54)ok(data.h_day.every(r=>JSON.parse(r.input).status!=='Unrecorded'),'Unrecorded attendance requires archive v54');
 if(archive.schemaVersion<50)ok([...data.e_expense,...data.h_claim].every(r=>!Object.hasOwn(JSON.parse(r.input),'corrects')),'Linked expense correction requires archive v50');
 if(archive.schemaVersion<45)ok(data.ps_terminal.every(t=>!Object.hasOwn(JSON.parse(t.input),'receiptWidthMm')),'POS receipt width requires archive v45');
 if(archive.schemaVersion<43)ok(data.ps_terminal.every(t=>JSON.parse(t.input).methods.every(m=>m.kind!=='Credit')),'POS credit requires archive v43');
 if(archive.schemaVersion<42)ok(data.p_doc.every(d=>!JSON.parse(d.result).stockCostAdjustment)&&data.p_stock.every(s=>s.rate>0&&s.value_diff!==0),'Stock cost adjustment requires archive v42');
 if(archive.schemaVersion<41){
  ok(data.p_fifo.every(r=>JSON.parse(r.queue).every(l=>Array.isArray(l)&&l.length===2))&&data.p_doc.every(d=>d.kind!=='Purchase Receipt'||JSON.parse(d.payload).command.lines.every(l=>l.netMinor===undefined)),'Exact FIFO valuation requires archive v41');
  const stockDocs=new Set(data.p_stock.map(r=>r.id));
  ok(data.p_doc.every(d=>{if(d.kind!=='Purchase Invoice'||!stockDocs.has(d.id))return true;const c=JSON.parse(d.payload).command;return !Array.isArray(c.lines)||(!c.included&&JSON.parse(d.result).calculation.discountMinor===0);}), 'Priced direct procurement requires archive v41');
 }
 const mapped=(r)=>({...r,tenant:a.tenant});
 const c=[...data.w_company][0];assertCompanySnapshot(c,src);
 // Lookups by key instead of scanning a table for every replayed event.
 const indexes=new Map(),index=(name,make)=>{if(!indexes.has(name))indexes.set(name,make());return indexes.get(name);};
 const byId=t=>index(t+'.id',()=>keyedRows(data[t],r=>r.id)),byKey=(t,k)=>index(t+'.'+k,()=>keyedRows(data[t],r=>r[k])),byRow=(t,name,key)=>index(t+'~'+name,()=>keyedRows(data[t],key)),rowsBy=(t,k)=>index(t+'*'+k,()=>groupedRows(data[t],r=>r[k])),keySet=(t,k)=>index(t+'#'+k,()=>new Set(data[t].map(r=>r[k])));
 // Policy and evidence helpers of other modules take complete plain arrays.
 const whole=t=>data[t] instanceof StagedRows?[...data[t]]:data[t];
 // Staged tables are compared one primary key at a time. Stage uniqueness plus
 // equal counts makes this the same complete equality as comparing all rows.
 function* parity(t,message){
  if(!(data[t] instanceof StagedRows)){ok(sameRows(db.rows('SELECT * FROM '+t+' WHERE tenant=?',a.tenant),data[t].map(mapped)),message);yield data[t].length/50;return;}
  ok(db.rows('SELECT COUNT(*) n FROM '+t+' WHERE tenant=?',a.tenant)[0].n===data[t].length,message);
  const pk=db.rows('PRAGMA table_info('+t+')').filter(r=>r.pk>0).sort((x,y)=>x.pk-y.pk).map(r=>r.name),sql='SELECT * FROM '+t+' WHERE '+pk.map(k=>k+'=?').join(' AND ');
  for(const r of data[t]){const want=mapped(r),actual=db.rows(sql,...pk.map(k=>want[k]))[0];ok(actual&&same(actual,want),message);yield .05;}
 }
  for(const t of RESTORE_TABLES)ok(!db.rows('SELECT 1 FROM '+t+' WHERE tenant=? LIMIT 1',a.tenant).length,'Workspace must be empty for recovery');
  // Every row still undergoes exact column validation and database constraints.
  // The schema is stable until the replay ends; do not repeat PRAGMA
  // table_info for each of tens of thousands of already-validated rows.
  const archiveColumns=new Map();for(const t of RESTORE_TABLES){const cols=db.rows('PRAGMA table_info('+t+')').map(r=>r.name);ok(data[t] instanceof StagedRows||data[t].every(r=>allKeys(r,cols)),'Invalid archive table columns');if(!legacy)archiveColumns.set(t,cols);}
  const writeRow=(table,row)=>insertRow(db,table,row,archiveColumns.get(table));
  beginCapacityImport(db,a);writeRow('w_company',mapped(c));
  for(const r of data.w_warehouse){code(r.code);text(r.name);writeRow('w_warehouse',mapped(r));}
  ok(data.w_warehouse.some(r=>r.code==='MAIN'),'Missing primary warehouse');
  for(const r of data.w_party){assertPartySnapshot(r,src);writeRow('w_party',mapped(r));}
  for(const r of data.w_item){
   code(r.code);text(r.name);ok([0,1].includes(r.stock)&&[0,1].includes(r.whole),'Invalid item policy');
   ok(r.stock?r.whole===1&&data.w_warehouse.some(w=>w.code===r.warehouse):r.warehouse==='','Invalid item warehouse');
   writeRow('w_item',mapped(r));
  }
  // Uniqueness was enforced by the preceding tenant-local inserts. Index
  // immutable archived masters once rather than linearly rescanning them.
  const itemMaster=new Map(data.w_item.map(r=>[r.code,r])),partyMaster=new Set(data.w_party.map(r=>r.code+'\0'+r.kind));
  const hasParty=party=>legacy?data.w_party.some(p=>p.code===party.code&&p.kind===party.kind):partyMaster.has(party.code+'\0'+party.kind);
  // These policies are the rows just validated and inserted into this same
  // isolated tenant. They cannot change during the synchronous replay.
  const trustedItems=legacy?null:new Map(itemRows(db,a).map(r=>[r.code,r]));
  const trustedWarehouses=legacy?null:db.rows('SELECT code FROM w_warehouse WHERE tenant=?',a.tenant).map(r=>r.code);
  const replayItems=display=>legacy?null:[...new Set((Array.isArray(display)?display:[]).map(l=>l?.item).filter(x=>typeof x==='string'))].sort().map(id=>trustedItems.get(id)).filter(Boolean);
  const auditRows=data.w_audit.slice().sort((x,y)=>x.seq-y.seq);
  const actions=['company.create','company.update','warehouse.save','party.save','party.profile','confirmation.create','confirmation.response','item.save','invoice.post','receipt.post','supplier.payment','return.post','price-note.post','progress.post','backup.restore','trade.create','trade.revise','trade.cancel','trade.delete','trade.service-handover','trade.service-return','trade.service-close','trade.service-nocharge','trade.customer-po','trade.invoice',...Object.values(INVOICE_DRAFT_ACTIONS),'commercial.evidence','account.create','account.group','account.assign','account.reporting','account.budget','payment.terms','journal.post','stock.post','stock.count','reservation.post','reservation.consume','account.clearing','account.rounding','fulfillment.post','fulfillment.bill','fulfillment.credit','fulfillment.return','payment.allocate','credit.allocate','credit.refund','advance.post','payment.reverse','bank.import','bank.allocate','bank.release','bank.balance','expense.post','expense.lifecycle','expense.reverse','expense.attachment','expense.type','hr.hire','hr.profile','hr.profile-correction','hr.compensation','hr.compensation-correction','hr.attendance','hr.record','hr.organization','hr.attachment','hr.leave.submit','hr.leave.decision','hr.leave.revoke','hr.leave-category','hr.leave-quota','payroll.run','payroll.approval','payroll.payment','payroll.payment-reverse','payroll.void','claim.submit','claim.decision','claim.batch','claim.payment','claim.payment-reverse','claim.void','asset.register','asset.depreciate','asset.dispose','asset.profile','project.create','project.revise','project.status','project.milestone','project.assign','project.release','order.cost.assign','order.cost.release','task.create','task.revise','task.status','task.dependency','time.record','time.void','rental.unit','rental.identity','rental.book','rental.event','rental.invoice','rental.progress','manufacturing.bom','manufacturing.order','manufacturing.complete','manufacturing.cancel','pos.catalog','pos.terminal','pos.price','pos.open','pos.sale','pos.refund','pos.close','pos.table','pos.cart','pos.cart.revise','pos.cart.cancel','pos.cart.checkout','pos.kitchen','pos.drawer','pos.settlement','settings.save','message.send','message.mark','note.create','note.revise','notice.mark','notice.emit','alert.observe','branch.create','branch.revise','branch.warehouse','branch.trade','branch.document','fiscal.period'];
  ok(auditRows.length>0&&auditRows[0].action==='company.create','Invalid archive audit history');
  for(let i=0;i<auditRows.length;i++){const r=auditRows[i];ok(r.seq===i+1&&actions.includes(r.action)&&typeof r.actor==='string'&&r.actor.length>0&&r.actor.length<=120&&typeof r.entity==='string'&&r.entity.length>0&&r.entity.length<=256&&validTime(r.created),'Invalid archive audit sequence');}
  const eventIndex=new Map();for(const e of auditRows){const k=e.action+'\0'+e.entity;if(!eventIndex.has(k))eventIndex.set(k,e);}
  const eventFor=(action,id)=>eventIndex.get(action+'\0'+id);
  const partyKeys=new Set(data.w_party.map(p=>p.kind+'\0'+p.code));
  yield 1;
  restoreContactProfiles(db,a,whole('w_party_profile'),whole('w_party'),auditRows,src);
  const fiscal=validateFiscalHistory(whole('w_fiscal_period'),whole('w_fiscal_event'),auditRows,c,src);
  const periodCompany=(date,seq=null)=>{if(!fiscal.registered)return mapped(c);const p=fiscal.periodFor(date,seq);return {...mapped(c),open_from:p.open_from,open_to:p.open_to};};
  for(const t of FISCAL_TABLES){for(const row of data[t])writeRow(t,mapped(row));}
  const events=auditRows.filter(r=>['invoice.post','receipt.post','supplier.payment','return.post','price-note.post','progress.post','stock.post','fulfillment.post','fulfillment.bill','fulfillment.credit','fulfillment.return','payment.allocate','credit.allocate','credit.refund','advance.post','payment.reverse'].includes(r.action));
  ok(events.length===data.p_doc.length&&data.w_meta.length===events.length&&data.w_request.length===events.length&&new Set(events.map(r=>r.entity)).size===events.length,'Invalid archive document history');
  const chartAuthority={...accountingAuthority(a,mapped(c)),capabilities:['chart:admin','journal:post']};
  seedAccountingChart(nested(db),chartAuthority);
  const customEvents=auditRows.filter(r=>['account.create','account.clearing','account.rounding'].includes(r.action)),journalEvents=auditRows.filter(r=>r.action==='journal.post');
  const coreCodes=new Set(CORE_CHART.map(x=>x[0]));
  const custom=data.g_account.filter(r=>!coreCodes.has(r.code));
  ok(customEvents.length===custom.length&&new Set(customEvents.map(e=>e.entity)).size===custom.length,'Invalid account archive audit history');
  for(const e of customEvents){yield 1;
   const row=custom.find(r=>r.code===e.entity);ok(row&&row.active===1,'Invalid custom account archive');
   if(e.action==='account.clearing'){const clearing=ensureReceiptClearingAccount(nested(db),chartAuthority);ok(clearing.created&&clearing.code===row.code,'Invalid archived receipt clearing account');}
   else if(e.action==='account.rounding'){ok(archive.schemaVersion>=74,'Inclusive rounding requires archive v74');const rounding=ensureInvoiceRoundingAccount(nested(db),chartAuthority);ok(rounding.created&&rounding.code===row.code,'Invalid archived rounding account');}
   else addAccountingAccount(nested(db),chartAuthority,{code:row.code,name:row.name,root:row.root,control:row.control});
  }
  if(archive.schemaVersion>=5)yield* parity('g_account','Invalid archived chart');
  ok(journalEvents.length===data.g_journal.length&&new Set(journalEvents.map(e=>e.entity)).size===journalEvents.length,'Invalid journal archive audit history');
  for(const e of journalEvents){yield 1;
   const row=byId('g_journal').get(e.entity);ok(row&&row.sealed===1&&row.actor===e.actor&&validTime(row.created),'Invalid archived journal');
   const v=JSON.parse(row.payload);
   if(v.kind==='Opening Balance')ok(!events.some(x=>x.seq<e.seq),'Invalid archived opening chronology');
   const isClosing=fiscal.closingJournalIds.has(row.id);const j=postGeneralJournal(nested(db),{...chartAuthority,...accountingAuthority(a,periodCompany(v.date,isClosing?null:e.seq)),capabilities:[...chartAuthority.capabilities,...(isClosing?['fiscal:close']:[])],login:row.actor},v,row.created);
   ok(j.id===row.id&&!j.replayed,'Invalid archived journal number');
   for(const l of j.lines){const customEvent=customEvents.find(x=>x.entity===l.account);ok(!customEvent||customEvent.seq<e.seq,'Invalid archived account chronology');}
  }
  for(const t of ['g_journal','g_line','g_sequence'])yield* parity(t,'Invalid accounting archive parity: '+t);
  const commercialEvents=auditRows.filter(r=>r.action==='trade.create');
  ok(commercialEvents.length===data.w_trade.length&&new Set(commercialEvents.map(r=>r.entity)).size===commercialEvents.length,'Invalid commercial audit history');
  const tradeMap=byId('w_trade');ok(tradeMap.size===commercialEvents.length,'Invalid commercial archive rows');
  const quoteRevisions=byKey('w_quote_revision','audit_seq');
  const reviseEvents=auditRows.filter(e=>e.action==='trade.revise');
 const quoteEvents=new Map(data.w_quote_event.map(r=>[r.audit_seq,r]));ok(quoteEvents.size===data.w_quote_event.length,'Invalid quotation lifecycle archive');
  ok(quoteRevisions.size===data.w_quote_revision.length&&reviseEvents.length===quoteRevisions.size,'Invalid quotation revision audit history');
  const initialQuotes=new Map(),firstRevision=new Map();for(const r of data.w_quote_revision)if(!(firstRevision.get(r.id)<=r.version)){firstRevision.set(r.id,r.version);initialQuotes.set(r.id,JSON.parse(r.before_json));}
  const historicalEquipment=(id,seq)=>{const source=byId('r_unit').get(id),event=eventFor('rental.unit',id);return source&&event&&event.seq<seq?rentalEquipmentSnapshot(source):null;};
  const mappedQuoteSnapshot=x=>({...x,party_json:JSON.stringify(mapped(JSON.parse(x.party_json))),company_json:JSON.stringify(mapped(JSON.parse(x.company_json)))});
  for(const e of auditRows.filter(r=>['trade.create','trade.revise','trade.cancel','trade.delete'].includes(r.action))){yield 1;
   if(['trade.cancel','trade.delete'].includes(e.action)){const row=tradeRow(db,a,e.entity),x=quoteEvents.get(e.seq);ok(row?.kind==='Quotation'&&x?.id===row.id&&x.event===(e.action==='trade.cancel'?'Cancel':'Delete')&&x.actor===e.actor&&x.created===e.created&&x.version===quoteVersion(db,a,row.id).version&&x.number===activeQuoteNumber(db,a,row.id),'Invalid quotation lifecycle evidence');code(x.request);storeQuoteEvent(db,a,x);quoteEvents.delete(e.seq);continue;}
   if(e.action==='trade.revise'){
    const rev=quoteRevisions.get(e.seq),row=tradeRow(db,a,e.entity);ok(rev&&row?.kind==='Quotation'&&rev.id===row.id&&rev.actor===e.actor&&validTime(rev.created)&&rev.version===quoteVersion(db,a,row.id).version+1,'Invalid quotation revision history');
    const before=JSON.parse(rev.before_json),after=JSON.parse(rev.after_json),input=JSON.parse(rev.input);
    ok(allKeys(before,QUOTE_FIELDS)&&allKeys(after,QUOTE_FIELDS)&&rev.before_json===canonical(before)&&rev.after_json===canonical(after)&&rev.input===canonical(input)&&same(quoteSnapshot(row),mappedQuoteSnapshot(before))&&input.revisionOf===row.id&&input.expectedVersion===rev.version-1&&input.revisionNo===rev.revision_no&&input.requestId===rev.request,'Invalid quotation revision evidence');
    const cmd=quoteRevisionCommand(input,row.request_id),party=JSON.parse(after.party_json),snapshot=JSON.parse(after.company_json),shown=JSON.parse(after.lines_json);
    assertCompanySnapshot(snapshot,src);assertPartySnapshot(party,src);ok(hasParty(party)&&party.kind==='Customer'&&party.code===cmd.party&&after.date===cmd.date&&after.request_json===canonical(cmd),'Invalid quotation revision snapshot');
    const {calc,display}=tradeCalc(db,a,cmd,{...snapshot,open_from:cmd.date,open_to:cmd.date},{equipmentLookup:id=>historicalEquipment(id,e.seq)});if(cmd.layout)ok(archive.schemaVersion>=87,'Invalid quotation layout archive version');if(cmd.activity)ok(archive.schemaVersion>=89,'Invalid sales activity archive version');const priorActivity=JSON.parse(row.request_json).activity;ok(!priorActivity||cmd.activity,'Quotation activity cannot be removed');
    ok(same(calc,JSON.parse(after.calculation_json))&&Array.isArray(shown)&&shown.length===display.length&&shown.every((l,i)=>same({...display[i],name:text(l.name)},l)),'Invalid quotation revision calculation');
    writeRow('w_quote_revision',{...mapped(rev),before_json:canonical(mappedQuoteSnapshot(before)),after_json:canonical(mappedQuoteSnapshot(after))});updateQuoteSnapshot(db,a,row.id,mappedQuoteSnapshot(after));continue;
   }
   const current=tradeMap.get(e.entity),row=current&&{...current,...(initialQuotes.get(e.entity)??{})};ok(row&&row.actor===e.actor&&validTime(row.created),'Invalid commercial record');
   const v=JSON.parse(row.request_json),party=JSON.parse(row.party_json),snapshot=JSON.parse(row.company_json),display=JSON.parse(row.lines_json);
   ok(row.request_json===canonical(v)&&row.request_id===v.requestId&&row.kind===v.kind&&row.date===v.date&&row.original===v.original,'Invalid commercial request');
   assertCompanySnapshot(snapshot,src);assertPartySnapshot(party,src);
   ok(party.code===v.party&&party.kind===(v.kind==='Purchase Order'?'Supplier':'Customer')&&hasParty(party),'Invalid commercial party snapshot');
   // Commercial records may predate a policy change before the first
   // invoice, so re-evaluate using their own historical tax/period snapshot.
   const tradePeriod=fiscal.registered&&!fiscal.beforeRegistry(e.seq)?periodCompany(v.date,e.seq):snapshot;
   const {calc,display:expected}=tradeCalc(db,a,v,{...snapshot,open_from:tradePeriod.open_from,open_to:tradePeriod.open_to},{equipmentLookup:id=>historicalEquipment(id,e.seq)}),prior=verifyTradeOrigin(db,a,v);
   if(v.layout)ok(archive.schemaVersion>=87,'Invalid quotation layout archive version');if(v.activity)ok(archive.schemaVersion>=89,'Invalid sales activity archive version');
   ok(same(calc,JSON.parse(row.calculation_json))&&Array.isArray(display)&&display.length===expected.length,'Invalid commercial calculation');
   for(let i=0;i<display.length;i++){text(display[i].name);ok(same({...expected[i],name:display[i].name},display[i]),'Invalid commercial line snapshot');}
   if(prior)ok(same(JSON.parse(prior.calculation_json),calc)&&same(JSON.parse(prior.party_json),mapped(party))&&same(JSON.parse(prior.company_json),mapped(snapshot))&&same(JSON.parse(prior.lines_json),display),'Invalid converted quotation snapshot');
   ok(allocateTrade(db,a,v.kind,v.date)===row.id,'Invalid commercial number');
   writeRow('w_trade',{...mapped(row),party_json:JSON.stringify(mapped(party)),company_json:JSON.stringify(mapped(snapshot))});
   if(row.kind==='Quotation'){const number=nextVisibleQuoteNumber(db,a,row.id),x=quoteEvents.get(e.seq);if(number!==row.id){ok(x?.event==='Number'&&x.id===row.id&&x.request===row.request_id&&x.version===0&&x.number===number&&x.actor===e.actor&&x.created===e.created,'Invalid reassigned quotation number');storeQuoteEvent(db,a,x);quoteEvents.delete(e.seq);}else ok(!x,'Unexpected quotation number event');}
  }
  ok(quoteEvents.size===0&&db.rows('SELECT COUNT(*) n FROM w_quote_event WHERE tenant=?',a.tenant)[0].n===data.w_quote_event.length,'Invalid quotation lifecycle replay');yield* parity('w_quote_event','Invalid quotation lifecycle replay');
  yield* parity('w_trade_seq','Invalid commercial sequence');
  if(quoteRevisions.size){ok(db.rows('SELECT COUNT(*) n FROM w_trade WHERE tenant=?',a.tenant)[0].n===data.w_trade.length,'Invalid quotation revision final parity');for(const r of data.w_trade){const actual=db.rows('SELECT * FROM w_trade WHERE tenant=? AND id=?',a.tenant,r.id)[0];ok(actual&&same(actual,{...mapped(r),...mappedQuoteSnapshot(quoteSnapshot(r))}),'Invalid quotation revision final parity');yield .05;}}
  const sourceDocs=byId('p_doc'),requests=byKey('w_request','doc'),metas=byId('w_meta');
  ok(sourceDocs.size===events.length&&requests.size===events.length&&metas.size===events.length,'Duplicate archive document metadata');
  const fulfillmentMap=byKey('w_fulfillment','doc'),fulfillmentEvents=events.filter(e=>['fulfillment.post','fulfillment.bill'].includes(e.action));
  ok(fulfillmentMap.size===data.w_fulfillment.length&&fulfillmentEvents.length===fulfillmentMap.size,'Invalid fulfillment audit history');
  const creditMap=new Map(data.w_fulfillment_credit.map(r=>[r.doc,r])),creditEvents=events.filter(e=>e.action==='fulfillment.credit');
  ok(creditMap.size===data.w_fulfillment_credit.length&&creditMap.size===creditEvents.length,'Invalid fulfillment credit audit history');
  const physicalReturnMap=new Map(data.w_fulfillment_return.map(r=>[r.doc,r])),physicalReturnEvents=events.filter(e=>e.action==='fulfillment.return');
  ok(physicalReturnMap.size===data.w_fulfillment_return.length&&physicalReturnMap.size===physicalReturnEvents.length,'Invalid physical return audit history');
  const fullOrders=new Set(data.w_trade_link.map(l=>l.order_id));
  for(const e of events){yield 1;
   const d=sourceDocs.get(e.entity),req=requests.get(e.entity),m=metas.get(e.entity);
   ok(d&&req&&m&&d.sealed===1&&e.actor===m.actor&&validTime(m.created),'Missing archive document metadata');
   yield d.result.length/4096;
   const v=JSON.parse(req.payload);ok(req.payload===canonical(v)&&v.requestId===req.request,'Invalid archive request');
   const party=JSON.parse(m.party_json),snapshot=JSON.parse(m.company_json),display=JSON.parse(m.lines_json),periodC=periodCompany(d.date,e.seq),auth=authority(db,a,periodC,replayItems(display),trustedWarehouses);
   const posRounding=archive.schemaVersion>=74&&(req.request.startsWith('pos-sale:')||req.request.startsWith('pos-credit:'))&&(JSON.parse(d.payload).roundingAccount||JSON.parse(d.payload).inclusiveReturnAllocation===true)?{...auth,allowInclusiveRounding:true,resolveRoundingAccount:()=>{const rounding=customEvents.find(x=>x.action==='account.rounding');ok(rounding&&rounding.seq<e.seq,'Invalid archived invoice rounding chronology');const row=db.rows('SELECT code,name FROM g_account WHERE tenant=? AND code=?',a.tenant,rounding.entity)[0];ok(row,'Missing archived rounding account');return row.code+' - '+row.name;}}:auth;
   if(e.action==='stock.post')ok(same(party,internalStockParty({tenant:src})),'Invalid archived internal stock party');else assertPartySnapshot(party,src);assertCompanySnapshot(snapshot,src);
   ok(party.code===m.party_code&&party.kind===m.party_kind&&(e.action==='stock.post'||hasParty(party))&&fiscal.knownSnapshot(snapshot)&&snapshot.tax_bps===c.tax_bps&&Array.isArray(display),'Invalid historical document snapshot');
   if(['invoice.post','stock.post','advance.post'].includes(e.action))ok(snapshot.open_from===periodC.open_from&&snapshot.open_to===periodC.open_to,'Invalid fiscal issuance snapshot');
   let alloc,result;
   if(e.action==='stock.post'){
    stockInput(v);ok(d.kind==='Stock Entry','Invalid archive stock entry');
    const expected=stockDisplay(db,a,v);ok(Array.isArray(display)&&display.length===expected.length,'Invalid stock entry snapshot');
    for(let i=0;i<display.length;i++){text(display[i].name);ok(same({...expected[i],name:display[i].name},display[i]),'Invalid stock entry line snapshot');}
    const customEvent=customEvents.find(x=>x.entity===v.differenceAccount);ok(!customEvent||customEvent.seq<e.seq,'Invalid archived stock account chronology');
    alloc=restoreAllocate(db,a,req.request,v,'SE',iso(v.date));
    result=postReferenceStockEntry(nested(db),stockAuthority(db,a,periodC,v.differenceAccount,selectedItemRows(db,a,v.lines)),{id:alloc.id,date:v.date,purpose:v.purpose,lines:v.lines});
   }else if(e.action==='fulfillment.return'){
    physicalReturnInput(v);const row=physicalReturnMap.get(d.id),origin=db.rows("SELECT * FROM w_fulfillment WHERE tenant=? AND doc=? AND event IN('Deliver','Receive')",a.tenant,v.original)[0],prior=meta(db,a,v.original);
    ok(row&&origin&&prior&&row.original===v.original&&row.order_id===origin.order_id&&row.date===v.date&&v.date>=origin.date,'Invalid archived physical return reference');
    const order=tradeRow(db,a,origin.order_id);ok(order&&d.kind===(order.kind==='Sales Order'?'Delivery Return':'Purchase Receipt Return')&&same(JSON.parse(prior.company_json),mapped(snapshot))&&same(JSON.parse(prior.party_json),mapped(party)),'Invalid archived physical return snapshot');
    const last=db.rows('SELECT MAX(date) d FROM (SELECT date FROM w_fulfillment WHERE tenant=? AND order_id=? UNION ALL SELECT date FROM w_fulfillment_credit WHERE tenant=? AND order_id=? UNION ALL SELECT date FROM w_fulfillment_return WHERE tenant=? AND order_id=?)',a.tenant,order.id,a.tenant,order.id,a.tenant,order.id)[0].d;
    ok(!last||v.date>=last,'Backdated physical return');
    ok(same(physicalReturnDisplay(prior,v),display),'Invalid archived physical return lines');
    alloc=restoreAllocate(db,a,req.request,v,order.kind==='Sales Order'?'DR':'RR',iso(v.date));
    result=postReferencePhysicalReturn(nested(db),fulfillmentAuthority(db,a,periodC,order,false,{legacy}),{id:alloc.id,date:v.date,original:v.original,lines:v.lines,reason:v.reason});
    ok(row.result===canonical(physicalReturnWitness(result,v)),'Invalid archived physical return parity');
    savePhysicalReturn(db,a,alloc.id,order,v,result);
   }else if(e.action==='fulfillment.credit'){
    fulfillmentCreditInput(v);const row=creditMap.get(d.id),origin=db.rows("SELECT * FROM w_fulfillment WHERE tenant=? AND doc=? AND event='Bill'",a.tenant,v.original)[0],prior=meta(db,a,v.original);
    ok(row&&origin&&prior&&row.original===v.original&&row.order_id===origin.order_id&&row.date===v.date&&v.date>=origin.date,'Invalid archived fulfillment credit reference');
    const order=tradeRow(db,a,origin.order_id);ok(order&&d.kind===(order.kind==='Sales Order'?'Sales Return':'Purchase Return')&&same(JSON.parse(prior.company_json),mapped(snapshot))&&same(JSON.parse(prior.party_json),mapped(party)),'Invalid archived credit snapshot');
    const last=db.rows('SELECT MAX(date) d FROM (SELECT date FROM w_fulfillment WHERE tenant=? AND order_id=? UNION ALL SELECT date FROM w_fulfillment_credit WHERE tenant=? AND order_id=? UNION ALL SELECT date FROM w_fulfillment_return WHERE tenant=? AND order_id=?)',a.tenant,order.id,a.tenant,order.id,a.tenant,order.id)[0].d;
    ok(!last||v.date>=last,'Backdated fulfillment credit');
    const original=JSON.parse(prior.lines_json),derived=v.lines.slice().sort((x,y)=>x.originalLineIndex-y.originalLineIndex).map(l=>{const x=original[l.originalLineIndex];ok(x,'Invalid archived credit line');return {...x,quantity:l.quantity,originalLineIndex:l.originalLineIndex};});
    ok(same(derived,display),'Invalid archived credit lines');
    alloc=restoreAllocate(db,a,req.request,v,order.kind==='Sales Order'?'CN':'DN',iso(v.date));
    result=postReferenceFulfillmentCredit(nested(db),{...fulfillmentAuthority(db,a,periodC,order,false,{legacy}),legacyRounding:!archivedShare(d)},{id:alloc.id,date:v.date,original:v.original,lines:v.lines,reason:v.reason});
    ok(row.result===canonical({allocations:result.creditAllocations,reason:v.reason}),'Invalid archived fulfillment credit parity');
    saveFulfillmentCredit(db,a,alloc.id,order,v,result);
   }else if(['fulfillment.post','fulfillment.bill'].includes(e.action)){
    fulfillmentInputs(v);const row=fulfillmentMap.get(d.id),order=fulfillmentOrder(db,a,v),birth=eventFor('trade.create',order.id);
    ok(row&&birth&&birth.seq<e.seq&&!fullOrders.has(order.id)&&row.order_id===order.id&&row.event===v.event&&row.date===v.date&&(v.event==='Bill')===(e.action==='fulfillment.bill'),'Invalid archived fulfillment reference');
    ok(same(JSON.parse(order.party_json),mapped(party))&&same(JSON.parse(order.company_json),mapped(snapshot)),'Invalid archived fulfillment snapshots');
    ok(archive.schemaVersion>=38||JSON.parse(order.lines_json).every(l=>l.warehouse),'Mixed physical fulfillment requires archive v38');
    ok(archive.schemaVersion>=39||order.kind!=='Sales Order'||(!JSON.parse(order.request_json).included&&JSON.parse(order.calculation_json).discountMinor===0),'Allocated price fulfillment requires archive v39');
    ok(archive.schemaVersion>=40||order.kind!=='Purchase Order'||(!JSON.parse(order.request_json).included&&JSON.parse(order.calculation_json).discountMinor===0),'Allocated purchase receipt requires archive v40');
    const p=fulfillmentPlan(db,a,periodC,order,v);
    ok(same(p.shown,display)&&row.result===canonical(p.result)&&d.kind===p.command.kind,'Invalid archived fulfillment allocation');
    const clearing=customEvents.find(x=>x.action==='account.clearing');
    if(order.kind==='Purchase Order')ok(clearing&&clearing.seq<e.seq,'Invalid archived receipt clearing chronology');
    alloc=restoreAllocate(db,a,req.request,v,fulfillmentSeries(p.command.kind),v.date);
    result=(v.event==='Bill'?postReferenceFulfillmentBilling:postReferencePhysicalFulfillment)(nested(db),{...fulfillmentAuthority(db,a,periodC,order,false,{legacy}),...(v.event==='Bill'&&archivedShare(d)?{taxBase:orderTaxBase(db,a,order)}:{})},{id:alloc.id,...p.command});
    saveFulfillment(db,a,alloc.id,order,v,p);
   }else if(e.action==='invoice.post'){
    ok((allKeys(v,['requestId','kind','date','party','lines','discount','included'])||allKeys(v,['requestId','kind','date','party','lines','discount','included','printDetails']))&&['Sales Invoice','Purchase Invoice'].includes(v.kind)&&d.kind===v.kind&&v.party===party.code&&party.kind===(v.kind==='Sales Invoice'?'Customer':'Supplier')&&Array.isArray(v.lines)&&v.lines.length>0&&v.lines.length<=100,'Invalid archive invoice');
    if(Object.hasOwn(v,'printDetails'))validatePrintDetails(v.printDetails,v.date,v.kind);
    ok(display.length===v.lines.length,'Invalid archived invoice lines');
    for(let i=0;i<display.length;i++){
     const row=v.lines[i],shown=display[i],item=legacy?data.w_item.find(x=>x.code===row.item):itemMaster.get(row.item);
     ok(item&&exact(row,['item','quantity','unitPrice','warehouse','billingUnit'])&&same({...displayCommercialLine(row,{...item,name:shown.name})},shown),'Invalid archived invoice line snapshot');text(shown.name);
    }
    alloc=restoreAllocate(db,a,req.request,v,d.kind==='Sales Invoice'?'SI':'PI',iso(v.date));
    result=postReferenceInvoice(nested(db),posRounding,{id:alloc.id,kind:v.kind,date:v.date,lines:v.lines.map(stripBillingUnit),discount:v.discount,included:v.included});
   }else if(e.action==='progress.post'){
    ok(archive.schemaVersion>=37&&d.kind==='Sales Invoice'||archive.schemaVersion>=40&&d.kind==='Purchase Invoice','Invalid service progress archive version');serviceProgressInput(v);
    const order=tradeRow(db,a,v.order),birth=eventFor('trade.create',v.order),row=byKey('w_service_progress','invoice').get(d.id);
    ok(order&&d.kind===(order.kind==='Purchase Order'?'Purchase Invoice':'Sales Invoice')&&birth&&birth.seq<e.seq&&row&&row.order_id===order.id&&row.date===v.date&&row.request===v.requestId&&row.reference===v.reference&&!fullOrders.has(order.id)&&same(JSON.parse(order.party_json),mapped(party)),'Invalid archived progress source');
    ok(archive.schemaVersion>=38||JSON.parse(order.lines_json).every(l=>!l.warehouse),'Mixed service progress requires archive v38');
    const {plan,display:derived}=serviceProgressPlan(db,a,order,v,periodC);ok(same(derived,display),'Invalid archived progress display');
    alloc=restoreAllocate(db,a,req.request,v,d.kind==='Purchase Invoice'?'PI':'SI',iso(v.date));
    result=postReferenceInvoice(nested(db),archivedShare(d)?{...auth,taxBase:orderTaxBase(db,a,order)}:auth,{id:alloc.id,kind:d.kind,date:v.date,lines:plan.invoiceLines,discount:'0',included:false});
    ok(result.calculation.netMinor===plan.netMinor,'Invalid archive progress calculation');
    saveServiceProgress(db,a,alloc.id,order,v,plan);
    ok(sameRows(db.rows('SELECT * FROM w_service_progress WHERE tenant=? AND invoice=?',a.tenant,alloc.id),[mapped(row)]),'Invalid progress archive witness');
   }else if(e.action==='price-note.post'){
    ok(archive.schemaVersion>=36,'Price note requires archive v36');priceNoteInput(v);
    const prior=meta(db,a,v.original),origin=sourceDocs.get(v.original);
    ok(prior&&origin&&['Sales Invoice','Purchase Invoice'].includes(origin.kind)&&PRICE_NOTES.includes(d.kind)&&same(JSON.parse(prior.party_json),mapped(party))&&same(JSON.parse(prior.company_json),mapped(snapshot))&&same(priceNoteDisplay(prior,v),display),'Invalid archived price note source');
    ok(!keySet('ps_sale','invoice').has(v.original),'Invalid archived price note source workflow');
    alloc=restoreAllocate(db,a,req.request,v,priceNoteSeries(origin.kind,v.direction),iso(v.date));
    result=postReferencePriceNote(nested(db),{...priceNoteAuthority(db,a,periodC,origin,{legacy}),legacyRounding:!archivedShare(d)},priceNoteCommand(alloc.id,v));
    ok(result.kind===d.kind,'Invalid archived note direction');
   }else if(e.action==='payment.reverse'){
    ok(archive.schemaVersion>=49&&d.kind==='Payment Reversal'&&display.length===0,'Payment reversal requires archive v49');paymentReversalInput(v);
    const original=meta(db,a,v.original);ok(original&&same(JSON.parse(original.party_json),mapped(party))&&same(JSON.parse(original.company_json),mapped(snapshot)),'Invalid archived reversal source');
    const reversalRefs=db.rows('SELECT invoice FROM p_ple WHERE tenant=? AND id=?',a.tenant,v.original).map(x=>x.invoice);
    ok(!reversalRefs.some(x=>keySet('ps_sale','invoice').has(x)||keySet('ps_refund','credit').has(x))&&!keySet('ps_payment','id').has(v.original)&&!keySet('ps_settlement','document').has(v.original)&&!index('refundPayments',()=>new Set(data.ps_refund.flatMap(x=>JSON.parse(x.result).payments.map(p=>p.id)))).has(v.original),'Invalid archived reversal POS source');
    alloc=restoreAllocate(db,a,req.request,v,'PRV',iso(v.date));
    result=postReferencePaymentReversal(nested(db),paymentReversalAuthority(db,a,periodC),paymentReversalCommand(alloc.id,v));
   }else if(e.action==='advance.post'){
    ok(archive.schemaVersion>=16,'Advance requires archive v16');advanceInput(v);
    ok(d.kind===(v.direction==='Receive'?'Customer Advance':'Supplier Advance')&&display.length===0&&party.code===v.party&&party.kind===(v.direction==='Receive'?'Customer':'Supplier')&&hasParty(party),'Invalid archived advance snapshot');
    const customEvent=customEvents.find(x=>x.entity===v.account);ok(!customEvent||customEvent.seq<e.seq,'Invalid archived advance account chronology');
    alloc=restoreAllocate(db,a,req.request,v,'ADV',iso(v.date));
    result=postReferenceAdvance(nested(db),advanceAuthority(db,a,periodC,v),advanceCommand(alloc.id,v));
   }else if(e.action==='credit.refund'){
    ok(archive.schemaVersion>=15,'Refund requires archive v15');refundInput(v);const original=refundMeta(db,a,v);
    ok(d.kind==='Credit Refund'&&display.length===0&&same(JSON.parse(original.party_json),mapped(party))&&same(JSON.parse(original.company_json),mapped(snapshot)),'Invalid archived refund snapshot');
    const customEvent=customEvents.find(x=>x.entity===v.account);ok(!customEvent||customEvent.seq<e.seq,'Invalid archived refund account chronology');
    alloc=restoreAllocate(db,a,req.request,v,'RF',iso(v.date));
    result=postReferenceCreditRefund(nested(db),refundAuthority(db,a,periodC,v),paymentAllocationCommand(alloc.id,v,false));
   }else if(['payment.allocate','credit.allocate'].includes(e.action)){
    const creditMode=e.action==='credit.allocate';paymentAllocationInput(v,creditMode);
    const original=allocationMeta(db,a,v,creditMode);
    ok(d.kind===(creditMode?'Credit Allocation':'Allocated Payment')&&display.length===0&&same(JSON.parse(original.party_json),mapped(party))&&same(JSON.parse(original.company_json),mapped(snapshot)),'Invalid archived payment allocation snapshot');
    const customEvent=customEvents.find(x=>x.entity===v.account);ok(!customEvent||customEvent.seq<e.seq,'Invalid archived payment account chronology');
    alloc=restoreAllocate(db,a,req.request,v,creditMode?'CA':v.direction==='Receive'?'RC':'PV',iso(v.date));
    result=(creditMode?postReferenceCreditAllocation:postReferenceAllocatedPayment)(nested(db),paymentAllocationAuthority(db,a,periodC,v,creditMode),paymentAllocationCommand(alloc.id,v,creditMode));
   }else if(e.action==='receipt.post'||e.action==='supplier.payment'){
    const supplier=e.action==='supplier.payment';
    ok(allKeys(v,['requestId','invoice','amountMinor','date'])&&d.kind==='Payment Entry'&&Number.isSafeInteger(v.amountMinor)&&display.length===0,'Invalid archive receipt');
    const prior=meta(db,a,code(v.invoice));ok(prior&&same(JSON.parse(prior.party_json),mapped(party))&&same(JSON.parse(prior.company_json),mapped(snapshot)),'Invalid archived receipt reference');
    alloc=restoreAllocate(db,a,req.request,v,supplier?'PV':'RC',iso(v.date));
    result=(supplier?postReferenceSupplierPayment:postReferenceReceipt)(nested(db),auth,{id:alloc.id,invoice:v.invoice,date:v.date,amountMinor:v.amountMinor});
   }else{
    ok(allKeys(v,['requestId','original','date','lines'])&&['Sales Return','Purchase Return'].includes(d.kind)&&Array.isArray(v.lines)&&v.lines.length>0&&v.lines.length<=100,'Invalid archive return');
    const prior=meta(db,a,code(v.original)),origin=sourceDocs.get(v.original);
    ok(prior&&origin&&origin.kind===(d.kind==='Sales Return'?'Sales Invoice':'Purchase Invoice')&&same(JSON.parse(prior.party_json),mapped(party))&&same(JSON.parse(prior.company_json),mapped(snapshot)),'Invalid archived return reference');
    const original=JSON.parse(prior.lines_json),derived=v.lines.slice().sort((x,y)=>x.originalLineIndex-y.originalLineIndex).map(l=>{ok(allKeys(l,['originalLineIndex','quantity'])&&Number.isInteger(l.originalLineIndex)&&original[l.originalLineIndex],'Invalid archived return row');return {...original[l.originalLineIndex],quantity:l.quantity,originalLineIndex:l.originalLineIndex};});
    ok(same(derived,display),'Invalid archived return snapshot');
    alloc=restoreAllocate(db,a,req.request,v,d.kind==='Sales Return'?'CN':'DN',iso(v.date));
    result=postReferenceReturn(nested(db),{...posRounding,legacyRounding:!archivedShare(d)},{id:alloc.id,date:v.date,original:v.original,lines:v.lines});
   }
   ok(!alloc.prior&&alloc.id===d.id&&d.date===v.date&&result.id===d.id,'Invalid archive document number');
   writeRow('w_meta',{...mapped(m),party_json:JSON.stringify(mapped(party)),company_json:JSON.stringify(mapped(snapshot))});
   writeRow('w_request',mapped(req));
  }
  // Count movements were already replayed in source audit order. Rebuild
  // every historical count witness against the exact pre-adjustment stock
  // state and the linked receipt/issue commands, including zero-diff counts.
  for(const e of customEvents.filter(e=>e.action==='account.clearing')){
   const next=auditRows[e.seq],source=next&&sourceDocs.get(next.entity);
   ok(next?.action==='fulfillment.post'&&source?.kind==='Purchase Receipt'&&next.actor===e.actor,'Invalid archived receipt clearing creation');
  }
  const countEvents=auditRows.filter(e=>e.action==='stock.count');
  ok(countEvents.length===data.w_count.length&&new Set(countEvents.map(e=>e.entity)).size===countEvents.length,'Invalid count archive audit history');
  const countMap=new Map(data.w_count.map(r=>[r.id,r])),sourceEvents=new Map(events.map(e=>[e.entity,e]));
  const claimed=new Set();
  // Newest first per item and warehouse: [movement sequence, audit sequence, row].
  const stockHistory=()=>index('stock',()=>{const m=new Map();let i=0;for(const s of data.p_stock){const at=sourceEvents.get(s.id)?.seq;if(at!==undefined){const k=s.item+'\0'+s.warehouse;if(!m.has(k))m.set(k,[]);m.get(k).push([s.seq,at,i]);}i++;}for(const l of m.values()){l.sort((x,y)=>y[0]-x[0]);l.ordered=l.every((x,n)=>n===0||l[n-1][1]>=x[1]);}return m;});
  const stockAt=(item,warehouse,before)=>{const l=stockHistory().get(item+'\0'+warehouse);if(!l)return undefined;let n=0;if(l.ordered){let high=l.length;while(n<high){const mid=(n+high)>>1;if(l[mid][1]<before)high=mid;else n=mid+1;}}else while(n<l.length&&!(l[n][1]<before))n++;return n<l.length?rowAt(data.p_stock,l[n][2]):undefined;};
  const warehouseUsedBefore=(warehouse,before)=>{for(const [k,l] of stockHistory())if(k.slice(k.indexOf('\0')+1)===warehouse&&l.some(x=>x[1]<before))return true;return false;};
  for(const e of countEvents){yield 1;
   const row=countMap.get(e.entity);ok(row&&row.actor===e.actor&&validTime(row.created),'Invalid archived count row');
   const v=JSON.parse(row.input),periodC=periodCompany(v.date,e.seq);stockCountInput(v);ok(v.requestId===row.request_id&&v.date===row.date&&row.input===canonical(v)&&v.date>=periodC.open_from&&v.date<=periodC.open_to,'Invalid archived count input');stockAuthority(db,a,periodC,v.differenceAccount,[]);
   const customEvent=customEvents.find(x=>x.entity===v.differenceAccount);ok(!customEvent||customEvent.seq<e.seq,'Invalid archived count account chronology');
   const id=nextCountId(db,a,v.date);ok(id===row.id,'Invalid archived count number');
   const links=[row.receipt_doc,row.issue_doc].filter(x=>x!==null),linkedEvents=links.map(x=>sourceEvents.get(x));
   ok(linkedEvents.every((x,i)=>x&&x.action==='stock.post'&&x.actor===e.actor&&x.seq===e.seq-links.length+i&&!claimed.has(x.entity)),'Invalid archived count adjustment chronology');
   const cutoff=e.seq-links.length;
   const plan=planStockCount(v.date,v.lines,(item,warehouse)=>{
    checkCountScope(db,a,item,warehouse);
    const previous=stockAt(item,warehouse,cutoff);
    return countBalance(previous);
   });
   function linkedCount(doc,purpose,lines){
    if(!lines.length){ok(doc===null,'Unexpected archived count adjustment');return null;}
    const req=requests.get(doc),source=sourceDocs.get(doc);
    ok(req&&source&&req.payload===canonical(countDocInput(v,id,purpose,lines)),'Invalid archived count adjustment request');
    return JSON.parse(source.result);
   }
   const receipt=linkedCount(row.receipt_doc,'Material Receipt',plan.receiptLines),issue=linkedCount(row.issue_doc,'Material Issue',plan.issueLines);
   const result=finishStockCount(plan,receipt,issue);
   ok(row.result===canonical(result),'Invalid archived count parity');
   for(const id of links)claimed.add(id);
   writeRow('w_count',mapped(row));
  }
  const linkEvents=auditRows.filter(r=>r.action==='trade.invoice');ok(linkEvents.length===data.w_trade_link.length&&new Set(linkEvents.map(r=>r.entity)).size===linkEvents.length,'Invalid commercial invoice history');
  for(const l of data.w_trade_link){
   const e=eventFor('trade.invoice',l.order_id),order=tradeRow(db,a,l.order_id),req=requests.get(l.invoice_id),doc=sourceDocs.get(l.invoice_id);
   ok(e&&order&&['Sales Order','Purchase Order'].includes(order.kind)&&req&&doc&&req.request===l.request_id&&doc.date>=order.date&&req.payload===canonical(invoiceCommandForOrder(order,l.request_id,doc.date,JSON.parse(req.payload).printDetails))&&same(JSON.parse(doc.result).calculation,JSON.parse(order.calculation_json))&&!db.rows('SELECT 1 FROM w_fulfillment WHERE tenant=? AND order_id=?',a.tenant,order.id).length,'Invalid archived order invoice link');
   ok(!activityUsesProgress(JSON.parse(order.request_json).activity),'Activity requires accepted progress billing');
   writeRow('w_trade_link',mapped(l));
  }
  // Reconstruct reservation history at its true source audit positions.
  // Source postings were replayed above; every historic outbound movement
  // is then checked against the reservations that existed immediately
  // before it, allowing only a matching linked order's own consumption.
  const reservationEvents=auditRows.filter(e=>['reservation.post','reservation.consume'].includes(e.action));
  ok(reservationEvents.length===data.w_reservation.length&&new Set(reservationEvents.map(e=>e.entity)).size===reservationEvents.length,'Invalid reservation archive history');
  const resMap=byId('w_reservation'),auditBySeq=new Map(auditRows.map(e=>[e.seq,e]));
  const linkedByInvoice=byKey('w_trade_link','invoice_id');
  const orderRows=t=>index(t+'.orders',()=>groupedRows(data[t],r=>r.order_id)),moveRows=index('moves',()=>groupedRows(reservationEvents.length?data.p_stock:[],r=>r.id));
  const historicalBalance=(i,w,before)=>({physical:stockAt(i,w,before)?.balance_qty??0,totalReserved:totalReserved(db,a,i,w)});
  const fulfilledAt=(order,index,before)=>orderRows('w_fulfillment').get(order).filter(f=>f.event!=='Bill'&&sourceEvents.get(f.doc)?.seq<before).reduce((n,f)=>n+(JSON.parse(f.result).lines.find(l=>l.lineIndex===index)?.quantity??0),0)-orderRows('w_fulfillment_return').get(order).filter(f=>sourceEvents.get(f.doc)?.seq<before).reduce((n,f)=>n+(JSON.parse(f.result).lines.find(l=>l.lineIndex===index)?.quantity??0),0);

  if(reservationEvents.length)for(const e of auditRows){yield .5;
   if(e.action==='reservation.post'||e.action==='reservation.consume'){
    const row=resMap.get(e.entity);ok(row&&row.actor===e.actor&&validTime(row.created),'Invalid archived reservation');
    const v=JSON.parse(row.input),order=tradeRow(db,a,row.order_id),created=eventFor('trade.create',row.order_id),linkEvent=eventFor('trade.invoice',row.order_id);
    ok(allKeys(v,['requestId','order','date','event','lines'])&&v.requestId===row.request_id&&v.order===row.order_id&&v.date===row.date&&v.event===row.event&&row.input===canonical(v)&&order?.kind==='Sales Order'&&created&&created.seq<e.seq&&(!linkEvent||linkEvent.seq>e.seq),'Invalid archived reservation input');
    code(v.requestId);reservationDate(db,a,order,v.date,periodCompany(v.date,e.seq));
    const orderLines=reservationOrderLines(db,a,order);let lines;
    if(e.action==='reservation.post'){
     ok(['Reserve','Release'].includes(v.event)&&row.invoice_doc===null&&!v.requestId.startsWith('CONSUME-'),'Invalid archived reservation event');
     lines=planReservation(v.event,orderLines,v.lines,(i,w)=>{const before=stockAt(i,w,e.seq);ok(!before||v.date>=before.date,'Backdated reservation');return historicalBalance(i,w,e.seq);},i=>lineReserved(db,a,order.id,i),i=>fulfilledAt(order.id,i,e.seq));
    }else{
     const linked=linkedByInvoice.get(row.invoice_doc),physical=fulfillmentMap.get(row.invoice_doc),prev=auditBySeq.get(e.seq-1),next=auditBySeq.get(e.seq+1);
     ok(v.event==='Consume'&&v.requestId==='CONSUME-'+row.invoice_doc&&prev?.entity===row.invoice_doc&&prev.actor===row.actor&&sourceDocs.get(row.invoice_doc)?.date===v.date,'Invalid archived reservation consumption');
     if(physical){ok(physical.order_id===order.id&&physical.event==='Deliver'&&prev.action==='fulfillment.post','Invalid archived delivery consumption');lines=planDeliveryReservationConsumption(orderLines,JSON.parse(physical.result).lines,i=>lineReserved(db,a,order.id,i));}
     else{ok(linked?.order_id===order.id&&prev.action==='invoice.post'&&next?.action==='trade.invoice'&&next.entity===order.id,'Invalid archived invoice consumption');lines=planFullReservationConsumption(orderLines,i=>lineReserved(db,a,order.id,i));}
     ok(lines.length>0&&same(v.lines,lines.map(l=>({lineIndex:l.lineIndex,quantity:l.quantity}))),'Invalid archived consumed reservation quantity');
    }
    ok(nextReservationId(db,a,v.date)===row.id&&row.result===canonical({lines}),'Invalid archived reservation parity');
    writeRow('w_reservation',mapped(row));
   }else if(sourceEvents.has(e.entity)&&sourceEvents.get(e.entity).seq===e.seq){
    const moves=moveRows.get(e.entity).sort((x,y)=>x.line_idx-y.line_idx);
    if(!moves.some(x=>x.quantity<0))continue;
    const linked=linkedByInvoice.get(e.entity),physical=fulfillmentMap.get(e.entity),order=linked||physical?.event==='Deliver'?tradeRow(db,a,(linked??physical).order_id):null;
    const ownOrder=order?.kind==='Sales Order'?order.id:null;let outstanding=[];
    if(ownOrder){
     const orderLines=reservationOrderLines(db,a,order);
     outstanding=physical?planDeliveryReservationConsumption(orderLines,JSON.parse(physical.result).lines,i=>lineReserved(db,a,order.id,i)):planFullReservationConsumption(orderLines,i=>lineReserved(db,a,order.id,i));
     if(outstanding.length){const next=auditBySeq.get(e.seq+1),rr=next&&resMap.get(next.entity);ok(next?.action==='reservation.consume'&&rr?.invoice_doc===e.entity,'Missing archived reservation consumption');}
    }
    const d=sourceDocs.get(e.entity),isTransfer=d.kind==='Stock Entry'&&JSON.parse(d.result).purpose==='Material Transfer';
    if(isTransfer){
     const state=new Map(),balanceNow=(i,w)=>{const k=i+'\0'+w;if(!state.has(k))state.set(k,historicalBalance(i,w,e.seq));return state.get(k);};
     for(const m of moves){const b=balanceNow(m.item,m.warehouse);if(m.quantity<0)assertReservedWithdrawal([{item:m.item,warehouse:m.warehouse,quantity:-m.quantity}],balanceNow);b.physical+=m.quantity;}
    }else assertReservedWithdrawal(moves.filter(x=>x.quantity<0).map(x=>({item:x.item,warehouse:x.warehouse,quantity:-x.quantity})),(i,w)=>historicalBalance(i,w,e.seq),(i,w)=>outstanding.filter(l=>l.item===i&&l.warehouse===w).reduce((n,l)=>n+l.quantity,0));
   }
  }
  // No invoiced order can retain outstanding reservations, and no current
  // physical stock can be overcommitted by the restored event history.
  for(const l of data.w_trade_link)ok(planFullReservationConsumption(reservationOrderLines(db,a,tradeRow(db,a,l.order_id)),i=>lineReserved(db,a,l.order_id,i)).length===0,'Invalid archived outstanding order reservation');
  for(const r of db.rows("SELECT DISTINCT order_id FROM w_reservation WHERE tenant=?",a.tenant)){
   const order=tradeRow(db,a,r.order_id),lines=reservationOrderLines(db,a,order);
   for(const [idx,l] of lines.entries())if(l.stock)ok(fulfillmentLineState(db,a,r.order_id,idx).fulfilled+lineReserved(db,a,r.order_id,idx)<=Number(l.quantity),'Invalid restored order reservation balance');
  }
  for(const row of db.rows("SELECT DISTINCT json_extract(l.value,'$.item') item,json_extract(l.value,'$.warehouse') warehouse FROM w_reservation r,json_each(r.result,'$.lines') l WHERE r.tenant=?",a.tenant)){
   const b=reservationBalance(db,a,row.item,row.warehouse);ok(b.totalReserved>=0&&b.totalReserved<=b.physical,'Invalid restored reservation balance');
  }
  yield* parity('w_fulfillment_return','Invalid archived physical return parity');
  yield* parity('w_fulfillment_credit','Invalid archived fulfillment credit parity');
  yield* parity('w_fulfillment','Invalid archived fulfillment parity');
  yield* parity('w_service_progress','Invalid service progress history');
  for(const t of FINANCIAL_TABLES)yield* parity(t,'Invalid archive financial parity: '+t);
  // Rebuild bank evidence in its original audit order, never trust imported
  // allocation totals. All referenced GL legs must have existed at that point.
  const bankEvents=auditRows.filter(e=>['bank.import','bank.allocate','bank.release'].includes(e.action));
  ok(bankEvents.length===data.b_statement.length+data.b_event.length&&new Set(bankEvents.map(e=>e.entity)).size===bankEvents.length,'Invalid archived bank history');
  const bankStatements=new Map(data.b_statement.map(r=>[r.id,r])),bankRecords=new Map(data.b_event.map(r=>[r.id,r]));
  const journalById=new Map(journalEvents.map(e=>[e.entity,e]));
  for(const e of bankEvents){yield 1;
   const row=(e.action==='bank.import'?bankStatements:bankRecords).get(e.entity);
   ok(row&&row.actor===e.actor&&validTime(row.created),'Invalid bank archive event');
   const ba=bankAuthority({...a,login:row.actor});let result;
   if(e.action==='bank.import'){
    const [requestId,account,date,direction,amountMinor,reference,description]=JSON.parse(row.input);
    const accountEvent=customEvents.find(x=>x.entity===account);
    ok(!accountEvent||accountEvent.seq<e.seq,'Bank account did not exist at import');
    result=importBankStatement(nested(db),ba,{requestId,account,date,direction,amountMinor,reference,description},row.created);
   }else if(e.action==='bank.allocate'){
    const input=JSON.parse(row.input);
    for(const r of input.allocations){
     const [source,doc]=r.leg.split(':');const posted=source==='P'?sourceEvents.get(doc):source==='G'?journalById.get(doc):null;
     ok(posted&&posted.seq<e.seq,'Bank GL leg did not exist when allocated');
    }
    result=postBankAllocation(nested(db),ba,{requestId:row.request,...input},row.created);
   }else{result=releaseBankAllocation(nested(db),ba,{requestId:row.request,...JSON.parse(row.input)},row.created);}
   const {replayed,...produced}=result;ok(!replayed&&same(produced,mapped(row)),'Invalid archived bank event parity');
  }
  for(const t of BANK_TABLES)yield* parity(t,'Invalid bank archive parity '+t);
  const expenseEvents=auditRows.filter(e=>['expense.post','expense.reverse','expense.lifecycle'].includes(e.action));
  ok(expenseEvents.length===data.e_expense.length+data.e_reversal.length+data.e_expense_event.length&&new Set(expenseEvents.map(e=>e.entity)).size===expenseEvents.length,'Invalid expense archive history');
  for(const e of expenseEvents){yield 1;
   const posting=journalById.get(e.entity),row=byId(e.action==='expense.post'?'e_expense':e.action==='expense.lifecycle'?'e_expense_event':'e_reversal').get(e.entity);
   ok(row&&posting&&posting.seq===e.seq-1&&row.actor===posting.actor&&validTime(row.created),'Invalid expense journal chronology');
   if(e.action==='expense.lifecycle'){verifyExpenseLifecycleEvent(db,{...expenseAuthority(a,periodCompany(JSON.parse(row.input).date,posting.seq)),login:row.actor},row,e);writeRow('e_expense_event',mapped(row));continue;}
   const original=e.action==='expense.reverse'?db.rows('SELECT * FROM e_expense WHERE tenant=? AND id=?',a.tenant,row.original)[0]:null;
   ok(e.action!=='expense.reverse'||original,'Missing archived expense original');
   verifyExpenseArchive(db,{...expenseAuthority(a,periodCompany(JSON.parse(row.input).date,posting.seq)),login:row.actor},row,e,original);
   writeRow(e.action==='expense.post'?'e_expense':'e_reversal',mapped(row));
  }
  for(const expense of data.e_expense){const reversal=index('reversals',()=>keyedRows(data.g_journal,j=>j.kind==='Reversal'?j.original:undefined)).get(expense.id);ok(!reversal||byId('e_reversal').get(reversal.id)?.original===expense.id,'Missing expense reversal evidence');}
  for(const t of [...EXPENSE_TABLES,...EXPENSE_LIFECYCLE_TABLES])yield* parity(t,'Invalid expense archive parity '+t);
  restoreExpenseTypeRows(db,a,whole('e_expense_type_event'),auditRows,mapped);yield* parity('e_expense_type_event','Invalid expense type archive parity');
  const originalReceipts=[...data.e_expense,...data.h_claim,...data.a_asset].filter(r=>r.receipt_key&&!Object.hasOwn(JSON.parse(r.input),'corrects')).map(r=>r.receipt_key);
  ok(new Set(originalReceipts).size===originalReceipts.length,'Duplicate archived expense or asset receipt');
  // HR snapshots are private and replay effective-dated events exactly.
  const hrEvents=auditRows.filter(e=>['hr.hire','hr.profile','hr.profile-correction','hr.compensation','hr.compensation-correction','hr.attendance','payroll.run','payroll.approval','payroll.payment','payroll.payment-reverse','payroll.void','claim.submit','claim.decision','claim.payment','claim.payment-reverse','claim.void'].includes(e.action));
  ok(hrEvents.length===data.h_profile.length+data.h_profile_correction.length+data.h_compensation.length+data.h_compensation_correction.length+data.h_day.length+data.h_payroll_run.length+data.h_payroll_approval.length+data.h_payroll_payment.length+data.h_payroll_payment_reversal.length+data.h_payroll_void.length+data.h_claim.length+data.h_claim_decision.length+data.h_claim_payment.length+data.h_claim_payment_reversal.length+data.h_claim_void.length&&new Set(hrEvents.map(e=>e.action+':'+e.entity)).size===hrEvents.length,'Invalid HR audit history');
  const hp=new Map(data.h_profile.map(r=>[r.employee+':'+r.revision,r])),hc=new Map(data.h_compensation.map(r=>[r.employee+':'+r.effective,r])),hd=new Map(data.h_day.map(r=>[r.employee+':'+r.date+':'+r.revision,r]));
  for(const e of hrEvents){yield 1;
   if(e.action==='hr.compensation-correction'){const row=byRow('h_compensation_correction','entity',r=>r.employee+':'+r.effective+':'+r.revision).get(e.entity);ok(row&&row.actor===e.actor&&validTime(row.created),'Invalid archived compensation correction');const {replayed,...produced}=correctCompensation(nested(db),{...hrAuthority(a),login:row.actor},JSON.parse(row.input),row.created);ok(!replayed&&same(produced,mapped(row)),'Invalid compensation correction archive parity');continue;}
   if(e.action==='hr.profile-correction'){const row=byRow('h_profile_correction','entity',r=>r.employee+':'+r.profile_revision+':'+r.revision).get(e.entity);ok(row&&row.actor===e.actor&&validTime(row.created),'Invalid archived employment correction');const {replayed,...produced}=correctEmployment(nested(db),{...hrAuthority(a),login:row.actor},JSON.parse(row.input),row.created);ok(!replayed&&same(produced,mapped(row)),'Invalid employment correction archive parity');continue;}
   if(['claim.submit','claim.decision','claim.payment','claim.payment-reverse','claim.void'].includes(e.action)){
    const submit=e.action==='claim.submit',decision=e.action==='claim.decision',pay=e.action==='claim.payment',correction=e.action==='claim.payment-reverse';
    const row=byKey(submit?'h_claim':decision?'h_claim_decision':pay?'h_claim_payment':correction?'h_claim_payment_reversal':'h_claim_void',decision?'claim':'id').get(e.entity);
    ok(row&&row.actor===e.actor&&validTime(row.created),'Invalid claim archive event');
    const j=submit?null:decision?row.journal:row.id,posting=j?journalById.get(j):null;
    ok(j?posting&&posting.seq===e.seq-1&&posting.actor===e.actor:submit||row.kind==='Reject','Invalid claim journal chronology');
    const v=JSON.parse(row.input),auth={...workspaceClaimAuthority({...a,entitlement:null,roleProfile:null},posting?periodCompany(v.date,posting.seq):mapped(c)),login:row.actor};
    if(decision&&row.kind==='Approve'&&!db.rows('SELECT 1 FROM h_claim_control WHERE tenant=?',a.tenant).length){
     const created=customEvents.find(x=>x.entity===v.payableAccount);ok(!created||created.seq<e.seq,'Claim account did not exist');
     ok(!data.g_line.some(l=>l.account===v.payableAccount&&journalById.get(l.id)?.seq<posting.seq),'Claim payable had historical use');
    }
    const result=submit?submitEmployeeClaim(nested(db),auth,v,row.created):(decision?decideEmployeeClaim:pay?payEmployeeClaim:correction?reverseEmployeeClaimPayment:voidEmployeeClaim)(nested(db),auth,v,{journal:j,created:row.created});
    const {replayed,...produced}=result;ok(!replayed&&same(produced,mapped(row)),'Invalid claim archive event parity');continue;
   }
   if(e.action==='payroll.approval'){const row=byRow('h_payroll_approval','entity',r=>r.run+':'+r.preparer).get(e.entity),run=row&&byId('h_payroll_run').get(row.run),event=run&&hrEvents.find(x=>x.action==='payroll.run'&&x.entity===run.id);ok(row&&run&&event&&event.seq===e.seq-1&&event.actor===e.actor&&row.approver===e.actor&&run.actor===row.approver&&row.request===run.request&&row.created===run.created&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(row.preparer),'Invalid payroll approval evidence');db.run('INSERT INTO h_payroll_approval VALUES(?,?,?,?,?,?)',a.tenant,row.run,row.preparer,row.approver,row.request,row.created);continue;}
   if(['payroll.run','payroll.payment','payroll.payment-reverse','payroll.void'].includes(e.action)){
    const run=e.action==='payroll.run',row=byId(run?'h_payroll_run':e.action==='payroll.void'?'h_payroll_void':e.action==='payroll.payment-reverse'?'h_payroll_payment_reversal':'h_payroll_payment').get(e.entity),posting=journalById.get(e.entity);
    ok(row&&posting&&posting.seq===e.seq-1&&posting.actor===e.actor&&row.actor===e.actor&&validTime(row.created),'Invalid payroll archive journal chronology');
    const v=JSON.parse(row.input),auth={...workspacePayrollAuthority({...a,entitlement:null,roleProfile:null},periodCompany(v.date,posting.seq)),login:row.actor};
    if(run){
     const accountEvent=customEvents.find(x=>x.entity===v.payableAccount);ok(!accountEvent||accountEvent.seq<e.seq,'Payroll control did not exist');
     if(!db.rows('SELECT 1 FROM h_payroll_control WHERE tenant=?',a.tenant).length)
      ok(!data.g_line.some(l=>l.account===v.payableAccount&&journalById.get(l.id)?.seq<posting.seq),'Payroll payable had historical use');
    }
    const result=(run?postPayrollRun:e.action==='payroll.void'?voidPayrollRun:e.action==='payroll.payment-reverse'?reversePayrollPayment:postPayrollPayment)(nested(db),auth,v,{id:row.id,...(run?{companyName:JSON.parse(row.result).companyName}:{})});
    const {replayed,...produced}=result;ok(!replayed&&same(produced,mapped(row)),'Invalid payroll archive event parity');continue;
   }
   const row=(e.action==='hr.compensation'?hc:e.action==='hr.attendance'?hd:hp).get(e.entity);
   ok(row&&row.actor===e.actor&&validTime(row.created)&&(e.action==='hr.hire'?row.kind==='Hire':e.action==='hr.profile'?['Update','End'].includes(row.kind):true),'Invalid HR archive row');
   const auth={...hrAuthority(a),login:row.actor},v=JSON.parse(row.input);
   const result=(e.action==='hr.hire'?hireEmployee:e.action==='hr.profile'?updateEmployment:e.action==='hr.attendance'?recordAttendance:setCompensation)(nested(db),auth,v,row.created);
   const {replayed,...produced}=result;ok(!replayed&&same(produced,mapped(row)),'Invalid HR archive event parity');
  }
  const pc=db.rows('SELECT account FROM h_payroll_control WHERE tenant=?',a.tenant)[0];
  if(pc){
   const intents=new Map(data.h_payroll_intent.map(r=>[r.request,r.payload])),payrollJournals=new Set([...data.h_payroll_run,...data.h_payroll_payment,...data.h_payroll_payment_reversal,...data.h_payroll_void].map(r=>r.id));
   for(const l of data.g_line)if(l.account===pc.account){const j=byId('g_journal').get(l.id);ok(j&&payrollJournals.has(j.id)&&intents.get(j.request)===j.payload,'Unauthorized archived payroll control posting');}
   ok(!data.g_journal.some(j=>j.kind==='Reversal'&&payrollJournals.has(j.original)&&![...data.h_payroll_void,...data.h_payroll_payment_reversal].some(v=>v.id===j.id&&v.original===j.original)),'Unauthorized archived payroll reversal');
  }
  const cc=db.rows('SELECT account FROM h_claim_control WHERE tenant=?',a.tenant)[0];
  if(cc){
   const intents=new Map(data.h_claim_intent.map(r=>[r.request,r.payload])),claimJournals=new Set([...data.h_claim_decision.map(r=>r.journal).filter(Boolean),...data.h_claim_payment.map(r=>r.id),...data.h_claim_payment_reversal.map(r=>r.id),...data.h_claim_void.map(r=>r.id)]);
   for(const l of data.g_line)if(l.account===cc.account){const j=byId('g_journal').get(l.id);ok(j&&claimJournals.has(j.id)&&intents.get(j.request)===j.payload,'Unauthorized archived reimbursement posting');}
   ok(!data.g_journal.some(j=>j.kind==='Reversal'&&claimJournals.has(j.original)&&!data.h_claim_void.some(v=>v.id===j.id)&&!data.h_claim_payment_reversal.some(v=>v.id===j.id&&v.original===j.original)),'Unauthorized archived claim reversal');
  }
  const recordEvents=auditRows.filter(e=>e.action==='hr.record'),fileEvents=auditRows.filter(e=>e.action==='hr.attachment');
  ok(recordEvents.length===data.h_employee_record.length&&fileEvents.length===data.h_employee_attachment.length&&new Set(recordEvents.map(e=>e.entity)).size===recordEvents.length&&new Set(fileEvents.map(e=>e.entity)).size===fileEvents.length,'Invalid private HR audit history');
  for(const e of recordEvents){yield 1;const r=byRow('h_employee_record','entity',x=>x.employee+':'+x.revision).get(e.entity),hire=r&&eventFor('hr.hire',r.employee+':1');ok(r&&hire&&hire.seq<e.seq&&r.actor===e.actor&&validTime(r.created),'Invalid employee record archive chronology');const {replayed,...produced}=saveHRRecord(nested(db),{...a,login:r.actor},JSON.parse(r.input),r.created);ok(!replayed&&same(produced,mapped(r)),'Invalid employee record archive parity');}
  for(const e of fileEvents){yield 1;const r=byId('h_employee_attachment').get(e.entity),hire=r&&eventFor('hr.hire',r.employee+':1');ok(r&&hire&&hire.seq<e.seq&&r.actor===e.actor&&validTime(r.created)&&/^HA-[a-f0-9-]{36}$/.test(r.id)&&/^[a-f0-9]{64}$/.test(r.sha256),'Invalid employee file archive chronology');writeRow('h_employee_attachment',mapped(r));}
  yield* parity('h_employee_record','Invalid private HR archive parity');ok(attachmentParity(db,a.tenant,'h_employee_attachment',data.h_employee_attachment,mapped),'Invalid private HR archive parity');
  restoreLeaveEvidence(db,a,{h_leave_request:whole('h_leave_request'),h_leave_decision:whole('h_leave_decision'),h_leave_day:whole('h_leave_day'),h_leave_revoke:whole('h_leave_revoke'),h_leave_category:whole('h_leave_category'),h_leave_quota:whole('h_leave_quota'),h_day:whole('h_day'),h_payroll_run:whole('h_payroll_run')},auditRows,src);
  for(const row of data.e_expense){yield .05;const v=JSON.parse(row.input);if(v.employee)ok(employeeAt(db,{...a,capabilities:['hr:read']},v.employee,v.date)?.status==='Active','Invalid archived employee cost attribution');}
  for(const ctl of data.e_expense_control){const controlAccount=data.g_account.find(x=>x.code===ctl.account);ok(controlAccount&&!data.p_gl.some(l=>l.account===controlAccount.code+' - '+controlAccount.name),'Unauthorized archived expense control posting');ok(![...data.h_claim_control,...data.h_payroll_control,...data.a_asset_control].some(x=>x.account===ctl.account),'Archived expense control overlaps another subledger');const intents=new Map(data.e_expense_intent.map(r=>[r.request,r.payload])),valid=new Set([...data.e_expense.filter(r=>JSON.parse(r.input).mode),...data.e_reversal.filter(r=>JSON.parse(byId('e_expense').get(r.original)?.input??'{}').mode),...data.e_expense_event].map(r=>r.id));for(const l of data.g_line.filter(l=>l.account===ctl.account)){yield .05;const j=byId('g_journal').get(l.id);ok(j&&valid.has(j.id)&&intents.get(j.request)===j.payload,'Unauthorized archived expense control posting');}ok(!data.g_journal.some(j=>j.kind==='Reversal'&&valid.has(j.original)&&!valid.has(j.id)),'Unauthorized archived expense reversal');}
  for(const t of [...HR_TABLES,'h_claim_payment_reversal','h_profile_correction','h_compensation_correction','h_payroll_payment_reversal','h_payroll_approval'])yield* parity(t,'Invalid HR archive parity '+t);
  const assetEvents=auditRows.filter(e=>['asset.register','asset.depreciate','asset.dispose','asset.profile'].includes(e.action));
  ok(assetEvents.length===data.a_asset.length+data.a_asset_event.length+data.a_asset_profile.length&&new Set(assetEvents.map(e=>e.entity)).size===assetEvents.length,'Invalid asset archive history');
  for(const e of assetEvents){yield 1;
   if(e.action==='asset.profile'){const row=byId('a_asset_profile').get(e.entity);ok(row&&row.actor===e.actor&&validTime(row.created),'Invalid asset profile archive event');const v=JSON.parse(row.input),day=new Date(Date.parse(row.created)+10800000).toISOString().slice(0,10),prior=v.custodian?rowsBy('h_profile','employee').get(v.custodian).filter(p=>p.effective<=day&&hrEvents.some(h=>h.entity===p.employee+':'+p.revision&&h.seq<e.seq&&['hr.hire','hr.profile'].includes(h.action))).sort((x,y)=>y.revision-x.revision)[0]:null;
    const r=changeAssetProfile(nested(db),{...workspaceAssetAuthority(a,company(db,a)),login:row.actor},v,{created:row.created,allowCustodian:true,historicalActive:!!prior&&prior.kind!=='End'}),{replayed,...produced}=r;ok(!replayed&&same(produced,mapped(row)),'Invalid asset profile archive parity');continue;}
   const create=e.action==='asset.register',row=byId(create?'a_asset':'a_asset_event').get(e.entity);
   ok(row&&row.actor===e.actor&&validTime(row.created),'Invalid asset archive event');
   const v=JSON.parse(row.input),posting=row.journal?journalById.get(row.journal):null,opening=create&&v.source==='Existing Opening';
   ok(row.journal?(posting&&(opening?posting.seq<e.seq:posting.seq===e.seq-1&&posting.actor===e.actor)):e.action==='asset.depreciate','Invalid asset journal chronology');
   if(create)for(const account of [v.costAccount,v.accumulatedAccount,v.expenseAccount]){
    const acct=customEvents.find(x=>x.entity===account);ok(!acct||acct.seq<e.seq,'Asset account did not exist');
    if(account!==v.expenseAccount&&!db.rows('SELECT 1 FROM a_asset_control WHERE tenant=? AND account=?',a.tenant,account).length)
     ok(!data.g_line.some(l=>l.account===account&&journalById.get(l.id)?.seq<(posting?.seq??e.seq)),'Asset control had unmatched prior journals');
   }
   const auth={...workspaceAssetAuthority(a,periodCompany(v.date,opening?null:posting?.seq??e.seq)),login:row.actor};
   const r=(create?registerAsset:e.action==='asset.depreciate'?postAssetDepreciation:disposeAsset)(nested(db),auth,v,{journal:row.journal,created:row.created,...(create?{companyName:JSON.parse(row.result).companyName}:{})});
   const {replayed,...produced}=r;ok(!replayed&&same(produced,mapped(row)),'Invalid asset archive event parity');
  }
  const assetControls=new Set(data.a_asset_control.map(r=>r.account)),assetJournals=new Set([...data.a_asset,...data.a_asset_event].map(r=>r.journal).filter(Boolean));
  for(const l of data.g_line)if(assetControls.has(l.account))ok(assetJournals.has(l.id),'Unauthorized archived asset control posting');
  ok(!data.g_journal.some(j=>j.kind==='Reversal'&&assetJournals.has(j.original)),'Unauthorized archived asset reversal');
  for(const t of [...ASSET_TABLES,'a_asset_profile'])yield* parity(t,'Invalid asset archive parity '+t);
  const projectEvents=auditRows.filter(e=>['project.create','project.revise','project.status','project.milestone','project.assign','project.release','order.cost.assign','order.cost.release','task.create','task.revise','task.status','task.dependency','time.record','time.void'].includes(e.action));
  ok(projectEvents.length===[...PROJECT_TABLES,...TIME_TABLES,...PROJECT_REVISION_TABLES,'x_task_dependency','x_project_milestone',...ORDER_COST_TABLES].reduce((n,t)=>n+data[t].length,0)&&new Set(projectEvents.map(e=>e.entity)).size===projectEvents.length,'Invalid project archive history');
  for(const e of projectEvents){yield 1;
   const [table,op]=e.action==='project.create'?['x_project',createProject]:e.action==='project.revise'?['x_project_revision',reviseProject]:e.action==='project.status'?['x_project_status',setProjectStatus]:e.action==='project.milestone'?['x_project_milestone',changeProjectMilestone]:e.action==='project.assign'?['x_project_alloc',assignProjectGL]:e.action==='project.release'?['x_project_release',releaseProjectGL]:e.action==='order.cost.assign'?['o_cost_alloc',assignOrderCost]:e.action==='order.cost.release'?['o_cost_release',releaseOrderCost]:e.action==='task.create'?['x_task',createProjectTask]:e.action==='task.revise'?['x_task_revision',reviseProjectTask]:e.action==='task.status'?['x_task_status',setTaskStatus]:e.action==='task.dependency'?['x_task_dependency',changeTaskDependency]:e.action==='time.record'?['x_time',recordProjectTime]:['x_time_void',voidProjectTime];
   const row=byId(table).get(e.entity);ok(row&&row.actor===e.actor&&validTime(row.created),'Invalid project archive event');
   const v=JSON.parse(row.input);
   if(e.action==='order.cost.assign'){const [source,doc]=v.leg.split(':'),posting=source==='G'?journalById.get(doc):null,orderEvent=eventFor('trade.create',v.order),reversal=index('reversals',()=>keyedRows(data.g_journal,j=>j.kind==='Reversal'?j.original:undefined)).get(doc);ok(posting&&posting.seq<e.seq&&orderEvent&&orderEvent.seq<e.seq&&(!reversal||journalById.get(reversal.id)?.seq>e.seq),'Order expense source did not exist or was reversed when allocated');}
   if(e.action==='project.assign'){const [source,doc]=v.leg.split(':'),posting=source==='P'?sourceEvents.get(doc):source==='G'?journalById.get(doc):null;ok(posting&&posting.seq<e.seq,'Project GL leg did not exist when allocated');}
   let historicalActive=null;
   if(e.action==='time.record'){
    const prior=rowsBy('h_profile','employee').get(v.employee).filter(p=>p.effective<=v.date&&hrEvents.some(h=>h.entity===p.employee+':'+p.revision&&h.seq<e.seq&&['hr.hire','hr.profile'].includes(h.action))).sort((x,y)=>y.revision-x.revision)[0];
    ok(prior&&prior.kind!=='End','Employee not active in historical time event');historicalActive=true;
   }
   const auth=e.action.startsWith('order.cost.')?{...a,capabilities:['order-cost:read','order-cost:write']}:e.action.startsWith('time.')?workspaceTimeAuthority(a):projectAuthority(a,true);
   const r=op(nested(db),{...auth,login:row.actor},v,row.created,['project.assign','order.cost.assign'].includes(e.action)?true:historicalActive);

   const {replayed,...produced}=r;ok(!replayed&&same(produced,mapped(row)),'Invalid project archive event parity');
  }
  for(const t of [...PROJECT_TABLES,...TIME_TABLES,...PROJECT_REVISION_TABLES,'x_task_dependency','x_project_milestone',...ORDER_COST_TABLES])yield* parity(t,'Invalid project archive parity '+t);
  ok(!db.rows("SELECT 1 FROM x_time t JOIN h_profile p ON p.tenant=t.tenant AND p.employee=t.employee AND p.kind='End' AND p.effective<=t.date WHERE t.tenant=? AND NOT EXISTS(SELECT 1 FROM x_time_void z WHERE z.tenant=t.tenant AND z.original=t.id) LIMIT 1",a.tenant).length,'Invalid active time after employment ended');
  const rentalEvents=auditRows.filter(e=>['rental.unit','rental.identity','rental.book','rental.event','rental.invoice','rental.progress'].includes(e.action));
  ok(rentalEvents.length===[...RENTAL_TABLES,'r_progress','r_unit_identity'].reduce((n,t)=>n+data[t].length,0)&&new Set(rentalEvents.map(e=>e.entity)).size===rentalEvents.length,'Invalid rental archive history');
  const availableAt=(asset,seq)=>{
   if(!asset)return;
   const created=eventFor('asset.register',asset),disposal=rowsBy('a_asset_event','asset').get(asset).find(r=>r.kind==='Dispose'),disposed=disposal&&eventFor('asset.dispose',disposal.id);
   ok(created&&created.seq<seq&&(!disposed||disposed.seq>seq),'Invalid historical rental asset availability');
  };
  const projectAt=(id,seq)=>{
   if(!id)return;
   const created=eventFor('project.create',id),status=rowsBy('x_project_status','project').get(id).filter(r=>eventFor('project.status',r.id)?.seq<seq).sort((x,y)=>y.id.localeCompare(x.id))[0];
   ok(created&&created.seq<seq&&(!status||JSON.parse(status.input).status==='Open'),'Invalid historical rental project');
  };
  for(const e of rentalEvents){yield 1;
   const t={'rental.unit':'r_unit','rental.identity':'r_unit_identity','rental.book':'r_contract','rental.event':'r_event','rental.invoice':'r_invoice','rental.progress':'r_progress'}[e.action],row=byId(t).get(e.entity);
   ok(row&&row.actor===e.actor&&validTime(row.created),'Invalid rental archive event');
   const v=JSON.parse(row.input),auth={...rentalAuthority(a),login:row.actor};let r;
   if(t==='r_unit'){availableAt(v.asset,e.seq);r=registerRentalUnit(nested(db),auth,v,row.created,true);}
   if(t==='r_unit_identity'){ok(eventFor('rental.unit',v.unit)?.seq<e.seq,'Equipment identity predates unit registration');if(v.supplier)ok(auditRows.some(x=>x.action==='party.save'&&x.entity==='Supplier:'+v.supplier&&x.seq<e.seq),'Equipment supplier predates registration');if(v.sourceDocument)ok(auditRows.some(x=>['trade.create','invoice.post'].includes(x.action)&&x.entity===v.sourceDocument&&x.seq<e.seq),'Equipment source predates identity');r=saveRentalIdentity(nested(db),auth,v,row.created,true);}
   if(t==='r_contract'){const u=db.rows('SELECT * FROM r_unit WHERE tenant=? AND id=?',a.tenant,v.unit)[0];ok(u,'Invalid historical rental unit');availableAt(u.asset,e.seq);projectAt(v.project,e.seq);r=bookRental(nested(db),auth,v,row.created,true);}
   if(t==='r_event'){const u=db.rows('SELECT u.* FROM r_contract c JOIN r_unit u ON u.tenant=c.tenant AND u.id=c.unit WHERE c.tenant=? AND c.id=?',a.tenant,v.contract)[0];ok(u,'Invalid historical rental contract');if(v.kind==='Dispatch')availableAt(u.asset,e.seq);r=operateRental(nested(db),auth,v,row.created,true);}
   if(t==='r_progress'){
    const evidence=rentalProgressEvidence(db,auth,v,v.date),command=rentalProgressCommand(db,auth,v,v.date),posting=eventFor('invoice.post',row.id);
    ok(posting&&posting.actor===e.actor&&posting.seq===e.seq-(evidence.project?2:1),'Invalid periodic rental invoice chronology');
    const dispatch=rowsBy('r_event','contract').get(v.contract).find(x=>x.kind==='Dispatch');ok(dispatch&&eventFor('rental.event',dispatch.id)?.seq<posting.seq,'Rental progress predates dispatch');
    if(evidence.project){projectAt(evidence.project,e.seq);const allocation=byKey('x_project_alloc','request').get(command.requestId),entry=allocation&&eventFor('project.assign',allocation.id);ok(entry&&entry.seq===e.seq-1&&entry.actor===e.actor&&allocation.project===evidence.project&&allocation.amount===evidence.netMinor&&allocation.leg.startsWith('P:'+row.id+':')&&JSON.parse(allocation.result).root==='Income','Invalid periodic rental project attribution');}
    r=linkRentalProgress(nested(db),auth,v,row.id,row.created,v.date);
   }
   if(t==='r_invoice'){
    const evidence=rentalBillEvidence(db,auth,v.contract),posting=eventFor('invoice.post',row.id);
    ok(posting&&posting.actor===e.actor&&posting.seq===e.seq-(evidence.project?2:1),'Invalid rental invoice chronology');
    const ret=rowsBy('r_event','contract').get(v.contract).find(x=>x.kind==='Return');ok(ret&&eventFor('rental.event',ret.id)?.seq<posting.seq,'Rental invoice predates return event');
    if(evidence.project){
     projectAt(evidence.project,e.seq);
     const allocation=byKey('x_project_alloc','request').get('rental:'+v.contract),entry=allocation&&eventFor('project.assign',allocation.id);
     ok(entry&&entry.seq===e.seq-1&&entry.actor===e.actor&&allocation.project===evidence.project&&allocation.amount===evidence.netMinor&&allocation.leg.startsWith('P:'+row.id+':')&&JSON.parse(allocation.result).root==='Income','Invalid rental project attribution');
    }
    r=linkRentalInvoice(nested(db),auth,v,row.id,row.created);
   }
   const {replayed,...produced}=r;ok(!replayed&&same(produced,mapped(row)),'Invalid rental archive event parity');
  }
  for(const t of [...RENTAL_TABLES,'r_progress','r_unit_identity'])yield* parity(t,'Invalid rental archive parity '+t);
  const rentalLinks=[...data.r_invoice,...data.r_progress],originals=groupedRows(rentalLinks.length?data.p_doc:[],d=>['Sales Return','Sales Credit Note','Sales Debit Note'].includes(d.kind)?JSON.parse(d.result).original:undefined);
  for(const link of rentalLinks){
   const e=JSON.parse(link.result);if(!e.project)continue;
   for(const ret of originals.get(link.id).filter(d=>d.kind==='Sales Return')){
    const posting=eventFor('return.post',ret.id),allocation=byKey('x_project_alloc','request').get('rental-credit:'+ret.id),entry=allocation&&eventFor('project.assign',allocation.id);
    ok(posting&&(eventFor('rental.invoice',link.id)??eventFor('rental.progress',link.id)).seq<posting.seq&&entry&&entry.seq===posting.seq+1&&entry.actor===posting.actor&&allocation.project===e.project&&allocation.amount===-JSON.parse(ret.result).calculation.netMinor&&allocation.leg.startsWith('P:'+ret.id+':')&&JSON.parse(allocation.result).root==='Income','Invalid rental credit project attribution');
   }
   for(const note of originals.get(link.id).filter(d=>d.kind!=='Sales Return')){
    const posting=eventFor('price-note.post',note.id),allocation=byKey('x_project_alloc','request').get('rental-price:'+note.id),entry=allocation&&eventFor('project.assign',allocation.id);
    ok(posting&&(eventFor('rental.invoice',link.id)??eventFor('rental.progress',link.id)).seq<posting.seq&&entry&&entry.seq===posting.seq+1&&entry.actor===posting.actor&&allocation.project===e.project&&allocation.amount===Math.abs(JSON.parse(note.result).calculation.netMinor)&&allocation.leg.startsWith('P:'+note.id+':')&&JSON.parse(allocation.result).root==='Income','Invalid rental price adjustment project attribution');
   }
  }
  if(archive.schemaVersion>=25){
   const linked=new Set([...data.r_invoice,...data.r_progress].map(r=>r.id));for(const req of data.w_request)if(req.request.startsWith('rental:'))ok(linked.has(req.doc),'Orphan rental invoice');
  }
  for(const u of data.r_unit.filter(u=>u.asset)){
   const disposal=rowsBy('a_asset_event','asset').get(u.asset).find(x=>x.kind==='Dispose');
   if(disposal){const seq=eventFor('asset.dispose',disposal.id).seq;
    for(const c of rowsBy('r_contract','unit').get(u.id)){
     const terminal=rowsBy('r_event','contract').get(c.id).find(x=>['Return','Cancel'].includes(x.kind));
     ok(terminal&&eventFor('rental.event',terminal.id).seq<seq&&(terminal.kind==='Cancel'||JSON.parse(terminal.input).date<=JSON.parse(disposal.input).date),'Asset disposed during rental');
    }
   }
  }
  const mEvents=auditRows.filter(e=>['manufacturing.bom','manufacturing.order','manufacturing.complete','manufacturing.cancel'].includes(e.action));
  ok(mEvents.length===MANUFACTURING_TABLES.reduce((n,t)=>n+data[t].length,0)&&new Set(mEvents.map(e=>e.entity)).size===mEvents.length,'Invalid manufacturing archive history');
  for(const e of mEvents){yield 1;
   const t={'manufacturing.bom':'m_bom','manufacturing.order':'m_order','manufacturing.complete':'m_completion','manufacturing.cancel':'m_cancel'}[e.action],row=byId(t).get(e.entity);
   ok(row&&row.actor===e.actor&&validTime(row.created),'Invalid manufacturing archive event');
   const v=JSON.parse(row.input),auth={...manufacturingAuthority(a),login:row.actor};let r;
   if(t==='m_bom')r=createManufacturingBOM(nested(db),auth,v,row.created);
   if(t==='m_order')r=createManufacturingOrder(nested(db),auth,v,row.created);
   if(t==='m_cancel')r=cancelManufacturingOrder(nested(db),auth,v,row.created);
   if(t==='m_completion'){
    const issue=sourceEvents.get(row.issue_doc),receipt=sourceEvents.get(row.receipt_doc);
    ok(issue?.action==='stock.post'&&receipt?.action==='stock.post'&&issue.seq===e.seq-2&&receipt.seq===e.seq-1&&issue.actor===e.actor&&receipt.actor===e.actor,'Invalid manufacture source chronology');
    const order=eventFor('manufacturing.order',row.work_order);ok(order&&order.seq<issue.seq,'Manufacturing posting precedes work order');
    let index=0;
    r=completeManufacturingOrder(nested(db),auth,v,command=>{
     const id=[row.issue_doc,row.receipt_doc][index++],req=requests.get(id),doc=sourceDocs.get(id);
     ok(req&&req.payload===canonical(command)&&doc?.kind==='Stock Entry','Invalid manufacture source command');
     return JSON.parse(doc.result);
    },row.created);
    ok(index===2,'Missing manufacturing sources');
   }
   const {replayed,...produced}=r;ok(!replayed&&same(produced,mapped(row)),'Invalid manufacturing archive event parity');
  }
  for(const t of MANUFACTURING_TABLES)yield* parity(t,'Invalid manufacturing archive parity '+t);
  if(archive.schemaVersion>=26){const sources=new Set(data.m_completion.flatMap(r=>[r.issue_doc,r.receipt_doc]));for(const req of data.w_request)if(req.request.startsWith('MFG-'))ok(sources.has(req.doc),'Orphan manufacturing source');}
  const groupEvents=auditRows.filter(e=>['account.group','account.assign'].includes(e.action));
  ok(groupEvents.length===data.g_group_event.length+data.g_group_assignment.length&&new Set(groupEvents.map(e=>e.entity)).size===groupEvents.length,'Invalid account hierarchy archive history');
  for(const e of groupEvents){yield 1;
   const group=e.action==='account.group',row=byId(group?'g_group_event':'g_group_assignment').get(e.entity);ok(row&&row.actor===e.actor&&validTime(row.created),'Invalid account hierarchy archive event');
   const auth={...a,login:row.actor,capabilities:['chart:admin']},v=JSON.parse(row.input);if(!group&&!coreCodes.has(v.account))ok(customEvents.some(x=>x.entity===v.account&&x.seq<e.seq),'Invalid hierarchy account chronology');const r=(group?reviseAccountGroup:assignAccountGroup)(nested(db),auth,v,row.created),{replayed,...produced}=r;ok(!replayed&&same(produced,mapped(row)),'Invalid account hierarchy archive parity');
  }
  for(const t of ['g_group_event','g_group_assignment'])yield* parity(t,'Invalid account hierarchy table parity');
  const balanceEvents=auditRows.filter(e=>e.action==='bank.balance');
  ok(balanceEvents.length===data.b_balance_event.length&&new Set(balanceEvents.map(e=>e.entity)).size===balanceEvents.length,'Invalid bank balance archive history');
  for(const e of balanceEvents){yield 1;const row=byId('b_balance_event').get(e.entity);ok(row&&row.actor===e.actor&&validTime(row.created),'Invalid bank balance archive event');const v=JSON.parse(row.input);if(!coreCodes.has(v.account))ok(customEvents.some(x=>x.entity===v.account&&x.seq<e.seq),'Invalid bank balance account chronology');const r=saveBankBalance(nested(db),{...a,login:row.actor,capabilities:['bank:write']},v,row.created),{replayed,...produced}=r;ok(!replayed&&same(produced,mapped(row)),'Invalid bank balance archive parity');}
  yield* parity('b_balance_event','Invalid bank balance table parity');
  const reportEvents=auditRows.filter(e=>e.action==='account.reporting');
  ok(reportEvents.length===data.g_report_event.length&&new Set(reportEvents.map(e=>e.entity)).size===reportEvents.length,'Invalid reporting archive history');
  for(const e of reportEvents){yield 1;const row=byId('g_report_event').get(e.entity);ok(row&&row.actor===e.actor&&validTime(row.created),'Invalid reporting archive event');const v=JSON.parse(row.input);
   if(v.kind==='Mapping'&&!coreCodes.has(v.account))ok(customEvents.some(x=>x.entity===v.account&&x.seq<e.seq),'Invalid reporting account chronology');
   if(v.kind==='Cash')ok((v.source==='P'?events:journalEvents).some(x=>x.entity===v.id&&x.seq<e.seq),'Invalid reporting cash chronology');
   const r=saveReportingEvent(nested(db),{...a,login:row.actor,capabilities:['chart:admin']},v,row.created),{replayed,...produced}=r;ok(!replayed&&same(produced,mapped(row)),'Invalid reporting archive parity');
  }
  yield* parity('g_report_event','Invalid reporting table parity');
  // The presentation basis acknowledged at close must be the revision that
  // existed then, not a later classification/revision on the restored tenant.
  for(const close of fiscal.closures){const check=close.report?.checks.find(x=>x.id==='POLICY'),claimed=check?.metrics?.basis;if(!claimed)continue;
   const seq=eventFor('fiscal.period',close.event.id)?.seq,prior=reportEvents.filter(x=>x.seq<seq).map(e=>byId('g_report_event').get(e.entity)).filter(r=>r.kind==='Policy'&&r.period_from===close.period.open_from&&r.period_to===close.period.open_to).at(-1);ok(prior,'Invalid archived closing presentation chronology');const policy=JSON.parse(prior.input);ok(policy.basis===claimed&&prior.revision===check.metrics.revision&&policy.compareFrom===check.metrics.comparativeFrom&&policy.compareTo===check.metrics.comparativeTo,'Invalid archived closing presentation policy');
  }

  const posEvents=auditRows.filter(e=>['pos.terminal','pos.price','pos.open','pos.sale','pos.refund','pos.close','pos.table','pos.cart','pos.cart.revise','pos.cart.cancel','pos.cart.checkout','pos.kitchen','pos.drawer','pos.settlement'].includes(e.action));
  ok(posEvents.length===[...POS_TABLES.filter(t=>t!=='ps_payment'),...CART_TABLES.filter(t=>t!=='ps_kitchen'),...DRAWER_TABLES,'ps_settlement'].reduce((n,t)=>n+data[t].length,0)+data.ps_kitchen.filter(r=>r.kind==='Dispatch').length&&new Set(posEvents.map(e=>e.entity)).size===posEvents.length,'Invalid POS archive history');
  for(const e of posEvents){yield 1;
   const t={'pos.terminal':'ps_terminal','pos.price':'ps_price','pos.open':'ps_shift','pos.sale':'ps_sale','pos.refund':'ps_refund','pos.close':'ps_close','pos.table':'ps_table','pos.cart':'ps_cart','pos.cart.revise':'ps_cart_rev','pos.cart.cancel':'ps_cart_final','pos.cart.checkout':'ps_cart_final','pos.kitchen':'ps_kitchen','pos.drawer':'ps_drawer','pos.settlement':'ps_settlement'}[e.action],row=byId(t).get(e.entity);
   ok(row&&row.actor===e.actor&&validTime(row.created),'Invalid POS archive event');
   const v=JSON.parse(row.input),auth={...posAuthority(a),login:row.actor};let r;
   if(t==='ps_terminal')r=createPOSTerminal(nested(db),auth,v,row.created);
   if(t==='ps_price')r=setPOSPrice(nested(db),auth,v,row.created);
   if(t==='ps_shift')r=openPOSShift(nested(db),auth,v,row.created);
   if(t==='ps_close')r=closePOSShift(nested(db),auth,v,row.created);
   if(t==='ps_drawer'){
    const source=eventFor('journal.post',row.journal),shift=eventFor('pos.open',row.shift);
    ok(source&&source.seq===e.seq-1&&source.actor===e.actor&&shift&&shift.seq<source.seq,'Invalid POS drawer source chronology');
    r=postPOSDrawer(nested(db),auth,v,command=>{const j=readJournal(db,a,row.journal);ok(j&&j.payload===canonical(command),'Invalid POS drawer source command');return j;},row.created);
   }
   if(t==='ps_settlement'){
    const action=v.direction==='Collect'?'payment.allocate':'credit.refund',source=sourceEvents.get(row.document),shift=eventFor('pos.open',row.shift);
    ok(source?.action===action&&source.seq===e.seq-1&&source.actor===row.actor&&shift&&shift.seq<source.seq,'Invalid POS settlement chronology');
    const callback=command=>{const req=requests.get(row.document),doc=sourceDocs.get(row.document);ok(req&&req.payload===canonical(command)&&doc,'Invalid POS settlement source command');return JSON.parse(doc.result);};
    r=postPOSSettlement(nested(db),auth,v,callback,callback,row.created);
   }
   if(t==='ps_table')r=createPOSTable(nested(db),auth,v,row.created);
   if(t==='ps_cart')r=createPOSCart(nested(db),auth,v,row.created);
   if(t==='ps_cart_rev')r=revisePOSCart(nested(db),auth,v,row.created);
   if(t==='ps_kitchen')r=dispatchPOSKitchen(nested(db),auth,v,row.created);
   if(t==='ps_cart_final'){
    if(e.action==='pos.cart.cancel'){ok(row.kind==='Cancel','Invalid POS cart cancel archive');r=cancelPOSCart(nested(db),auth,v,row.created);}
    else{
     ok(row.kind==='Checkout','Invalid POS cart checkout archive');
     const sale=db.rows('SELECT * FROM ps_sale WHERE tenant=? AND id=?',a.tenant,row.sale)[0],source=eventFor('pos.sale',row.sale);
     ok(sale&&source&&source.seq===e.seq-1&&source.actor===e.actor,'Invalid POS cart checkout chronology');
     r=checkoutPOSCart(nested(db),auth,v,command=>{ok(sale.input===canonical(command)&&sale.request===command.requestId,'Invalid POS cart checkout source');return {...sale,replayed:false};},row.created);
    }
   }
   if(t==='ps_sale'||t==='ps_refund'){
    const refund=t==='ps_refund',saved=JSON.parse(row.result);ok(saved&&Array.isArray(saved.payments)&&saved.payments.length>0&&saved.payments.length<=8,'Invalid POS archive tenders');const ids=[refund?row.credit:row.invoice,...saved.payments.filter(p=>p.id!==null).map(p=>p.id)],sourceKinds=[refund?'return.post':'invoice.post',...saved.payments.filter(p=>p.id!==null).map(p=>p.kind==='Credit'?'credit.allocate':refund?'credit.refund':'payment.allocate')];
    ok(ids.length>=1&&ids.length<=9&&new Set(ids).size===ids.length,'Invalid POS linked source count');
    for(let index=0;index<ids.length;index++){const src=sourceEvents.get(ids[index]);ok(src?.action===sourceKinds[index]&&src.seq===e.seq-ids.length+index&&src.actor===e.actor,'Invalid POS source chronology');}
    const shift=eventFor('pos.open',row.shift);ok(shift&&shift.seq<e.seq-ids.length,'POS source precedes shift');
    let index=0;
    const callback=command=>{const id=ids[index++],req=requests.get(id),doc=sourceDocs.get(id);ok(req&&req.payload===canonical(command)&&doc,'Invalid POS source command');return JSON.parse(doc.result);};
    r=refund?postPOSRefund(nested(db),auth,v,callback,callback,row.created,callback):postPOSSale(nested(db),auth,v,callback,callback,row.created);
    ok(index===ids.length,'Invalid POS source replay count');
   }
   const {replayed,...produced}=r;ok(!replayed&&same(produced,mapped(row)),'Invalid POS archive event parity');
  }
  for(const t of [...POS_TABLES,...CART_TABLES,...DRAWER_TABLES,'ps_settlement'])yield* parity(t,'Invalid POS archive parity '+t);
  if(archive.schemaVersion>=27){
   const sources=new Set([...data.ps_sale.map(r=>r.invoice),...data.ps_refund.map(r=>r.credit),...data.ps_payment.map(r=>r.id),...data.ps_settlement.map(r=>r.document),...data.ps_refund.flatMap(r=>JSON.parse(r.result).payments.filter(p=>p.kind==='Credit'&&p.id).map(p=>p.id))]);
   for(const req of data.w_request)if(/^pos-(sale|pay|credit|refund|credit-allocate|settlement):/.test(req.request))ok(sources.has(req.doc),'Orphan POS source');
  }
  if(archive.schemaVersion>=28){const sales=new Set(data.ps_cart_final.filter(r=>r.kind==='Checkout').map(r=>r.sale));for(const r of data.ps_sale)if(r.request.startsWith('pos-cart:'))ok(sales.has(r.id),'Orphan POS draft checkout');}
  if(archive.schemaVersion>=29){const sources=new Set(data.ps_drawer.map(r=>r.journal));for(const j of data.g_journal)if(j.request.startsWith('pos-drawer:'))ok(sources.has(j.id),'Orphan POS drawer journal');ok(!data.g_journal.some(j=>j.kind==='Reversal'&&sources.has(j.original)),'Unauthorized POS drawer journal reversal');}
  const collabEvents=auditRows.filter(e=>['settings.save','message.send','message.mark','note.create','note.revise','notice.mark','notice.emit','alert.observe'].includes(e.action));
  const derivedNoticeStates=data.z_notice_state.filter(r=>r.request.startsWith('msg-notice:')).length;
  ok(collabEvents.length===data.z_setting.length+data.z_message.length+data.z_message_state.length+data.z_note.length+data.z_note_rev.length+data.z_notice_state.length-derivedNoticeStates+data.z_alert.length+data.z_notice.filter(r=>r.source_type==='POSClose').length&&new Set(collabEvents.map(e=>e.entity)).size===collabEvents.length,'Invalid collaboration archive history');
  for(const e of collabEvents){yield 1;
   const t={'settings.save':'z_setting','message.send':'z_message','message.mark':'z_message_state','note.create':'z_note','note.revise':'z_note_rev','notice.mark':'z_notice_state','notice.emit':'z_notice','alert.observe':'z_alert'}[e.action],row=byId(t).get(e.entity),historicalActor=row?.actor??row?.sender??row?.author;
   ok(row&&historicalActor===e.actor&&validTime(row.created),'Invalid collaboration archive event');
   const v=JSON.parse(row.input),aHistorical={...a,entitlement:undefined,roleProfile:undefined,login:historicalActor};let r;
   if(t==='z_setting')r=saveSettings(nested(db),settingsAuthority(aHistorical),v,row.created);
   if(t==='z_message')r=sendInternalMessage(nested(db),collaborationAuthority(aHistorical),v,{login:v.recipient,tenant:a.tenant,active:true},row.created);
   if(t==='z_message_state')r=markInternalMessage(nested(db),collaborationAuthority(aHistorical),v,row.created);
   if(t==='z_note'){
    if(v.referenceType==='Document')ok(sourceEvents.get(v.referenceId)?.seq<e.seq,'Note reference did not yet exist');
    r=createNote(nested(db),collaborationAuthority(aHistorical),v,id=>allowedNoteDocument(db,aHistorical,id),row.created);
   }
   if(t==='z_note_rev')r=reviseNote(nested(db),collaborationAuthority(aHistorical),v,id=>allowedNoteDocument(db,aHistorical,id),row.created);
   if(t==='z_notice_state')r=markNotification(nested(db),noticeAuthority(aHistorical),v,row.created);
   if(t==='z_alert'){
    ok(row.created<=e.created,'Alert observation after audit event');
    const sources={
     stock:(item,warehouse)=>stockAt(item,warehouse,e.seq),
     cart:id=>{const c=byId('ps_cart').get(id),origin=c&&eventFor('pos.cart',c.id);if(!origin||origin.seq>=e.seq)return null;const f=byKey('ps_cart_final','cart').get(id),end=f&&eventFor(f.kind==='Checkout'?'pos.cart.checkout':'pos.cart.cancel',f.id);return {created:c.created,final:end&&end.seq<e.seq?f.id:null};}
    };
    r=recordAlertEvent(nested(db),{...noticeAuthority(aHistorical),capabilities:['notice:emit']},v.target,settingsState(db,settingsAuthority(aHistorical)).company.value.alerts,sources,row.created);
    ok(r,'Invalid business alert transition');r={...r,replayed:false};
   }
   if(t==='z_notice'){
    const close=byId('ps_close').get(v.sourceId),source=close&&eventFor('pos.close',close.id);
    ok(v.sourceType==='POSClose'&&v.recipient===historicalActor&&source&&source.seq<e.seq&&JSON.parse(close.result).differenceMinor!==0&&settingsState(db,settingsAuthority(aHistorical)).company.value.alerts.drawerVariance&&same(v,drawerVarianceNotice(close.id,historicalActor)),'Invalid business notification source');
    r=emitNotification(nested(db),{...noticeAuthority(aHistorical),capabilities:['notice:emit']},v,row.created);
   }
   const {replayed,...produced}=r;ok(!replayed&&same(produced,mapped(row)),'Invalid collaboration archive parity');
  }
  for(const t of COLLAB_TABLES)yield* parity(t,'Invalid collaboration archive parity '+t);
  const branchEvents=auditRows.filter(e=>['branch.create','branch.revise','branch.warehouse'].includes(e.action));
  ok(branchEvents.length===BRANCH_TABLES.reduce((n,t)=>n+data[t].length,0)&&new Set(branchEvents.map(e=>e.action+':'+e.entity)).size===branchEvents.length,'Invalid branch archive history');
  for(const e of branchEvents){yield 1;
   const table={'branch.create':'w_branch','branch.revise':'w_branch_rev','branch.warehouse':'w_branch_warehouse'}[e.action],row=byKey(table,table==='w_branch'?'code':'id').get(e.entity);
   ok(row&&row.actor===e.actor&&validTime(row.created)&&row.created<=e.created,'Invalid branch archive event');
   const v=JSON.parse(row.input),auth={...a,login:row.actor,capabilities:['branch:manage','branch:read'],maxBranches:HARD_BRANCH_LIMIT};let r;
   if(table==='w_branch')r=registerBranch(nested(db),auth,v,row.created);
   if(table==='w_branch_rev')r=reviseBranch(nested(db),auth,v,row.created);
   if(table==='w_branch_warehouse'){
    const first=eventFor('warehouse.save',v.warehouse),master=data.w_warehouse.find(x=>x.code===v.warehouse);
    ok(first&&first.seq===e.seq-1&&first.actor===e.actor&&master,'Invalid branch warehouse creation history');
    ok(!warehouseUsedBefore(v.warehouse,e.seq),'Branch warehouse has prior stock history');
    ok(!data.w_trade.some(x=>eventFor('trade.create',x.id)?.seq<e.seq&&JSON.parse(initialQuotes.get(x.id)?.request_json??x.request_json).lines.some(l=>l.warehouse===v.warehouse))&&!data.w_quote_revision.some(r=>r.audit_seq<e.seq&&JSON.parse(JSON.parse(r.after_json).request_json).lines.some(l=>l.warehouse===v.warehouse)),'Branch warehouse has prior commercial history');
    ok(!data.ps_terminal.some(x=>eventFor('pos.terminal',x.id)?.seq<e.seq&&JSON.parse(x.input).warehouse===v.warehouse),'Branch warehouse has prior terminal history');
    ok(master.name===v.name||auditRows.some(x=>x.action==='warehouse.save'&&x.entity===v.warehouse&&x.seq>e.seq),'Invalid branch warehouse name history');
    r=createBranchWarehouse(nested(db),auth,v,cmd=>cmd,row.created,true);
   }
   const {replayed,...produced}=r;ok(!replayed&&same(produced,mapped(row)),'Invalid branch archive parity');
  }
  for(const t of BRANCH_TABLES)yield* parity(t,'Invalid branch archive parity '+t);
  const serviceEvents=auditRows.filter(e=>e.action==='branch.trade'||e.action==='branch.document');
  ok(serviceEvents.length===data.w_service_branch.length&&new Set(serviceEvents.map(e=>e.action+':'+e.entity)).size===serviceEvents.length,'Invalid service branch history');
  for(const e of serviceEvents){yield 1;
   const type=e.action==='branch.trade'?'Trade':'Document',r=index('serviceBranches',()=>keyedRows(data.w_service_branch,x=>x.source_type+'\0'+x.source_id+':'+x.branch)).get(type+'\0'+e.entity);
   ok(r&&r.actor===e.actor&&validTime(r.created)&&r.created<=e.created,'Invalid service branch audit witness');
   const auth={...a,login:r.actor},branch=r.branch;
   if(branch!=='MAIN'){
    const start=branchEvents.find(x=>x.action==='branch.create'&&x.entity===branch);
    const latest=branchEvents.filter(x=>x.action==='branch.revise'&&x.seq<e.seq&&byId('w_branch_rev').get(x.entity)?.branch===branch).at(-1);
    ok(start&&start.seq<e.seq&&(!latest||JSON.parse(byId('w_branch_rev').get(latest.entity).input).active),'Inactive service branch at posting');
   }
   if(type==='Trade'){
    const t=byId('w_trade').get(r.source_id),source=auditRows[e.seq-2];
    ok(t&&t.request_id===r.request&&source?.action==='trade.create'&&source.entity===t.id&&source.actor===e.actor&&JSON.parse(initialQuotes.get(t.id)?.lines_json??t.lines_json).some(l=>data.w_item.some(i=>i.code===l.item&&i.stock===0)),'Invalid service commercial source');
    if(r.origin==='Quotation'){const original=serviceBranch(db,a,'Trade',t.original);ok(original&&original.branch===r.branch,'Invalid inherited quotation branch');}
    else ok(r.origin==='Explicit'&&!t.original,'Invalid explicit commercial branch');
   }else{
    const d=sourceDocs.get(r.source_id),req=requests.get(r.source_id),meta=byId('w_meta').get(r.source_id),source=sourceEvents.get(r.source_id),previous=auditRows[e.seq-2];
    ok(d&&req&&req.request===r.request&&source&&source.seq<e.seq&&source.actor===e.actor&&(['Customer Advance','Supplier Advance'].includes(d.kind)||['Sales Invoice','Purchase Invoice'].includes(d.kind)&&JSON.parse(meta.lines_json).some(l=>data.w_item.some(i=>i.code===l.item&&i.stock===0))),'Invalid service document source');
    if(r.origin==='Order'){
     const link=byKey('w_trade_link','invoice_id').get(r.source_id),original=link&&serviceBranch(db,a,'Trade',link.order_id);
     ok(original&&original.branch===r.branch&&previous?.action==='trade.invoice'&&previous.entity===link.order_id&&previous.actor===e.actor,'Invalid inherited order branch');
    }else ok(r.origin==='Explicit'&&source.seq===e.seq-1&&!byKey('w_trade_link','invoice_id').has(r.source_id),'Invalid explicit document branch');
   }
   const produced=insertServiceBranch(db,auth,type,r.source_id,r.request,branch,r.origin,r.created);ok(same(produced,mapped(r)),'Invalid service branch archive parity');
  }
  yield* parity('w_service_branch','Invalid service branch archive parity');
  const attachmentEvents=auditRows.filter(e=>e.action==='expense.attachment');ok(attachmentEvents.length===data.e_attachment.length&&new Set(attachmentEvents.map(e=>e.entity)).size===attachmentEvents.length,'Invalid attachment audit history');
  for(const e of attachmentEvents){yield 1;const r=byId('e_attachment').get(e.entity),source=r&&auditRows.find(x=>x.entity===r.source_id&&x.action===(r.source_kind==='direct'?'expense.post':'claim.submit'));ok(r&&source&&source.seq<e.seq&&r.actor===e.actor&&validTime(r.created)&&/^AT-[a-f0-9-]{36}$/.test(r.id)&&/^[a-f0-9]{64}$/.test(r.sha256),'Invalid attachment archive chronology');writeRow('e_attachment',mapped(r));}
  ok(attachmentParity(db,a.tenant,'e_attachment',data.e_attachment,mapped),'Invalid attachment archive parity');
  const evidenceEvents=auditRows.filter(e=>e.action==='commercial.evidence');
  ok(evidenceEvents.length===data.w_commercial_evidence.length&&new Set(evidenceEvents.map(e=>e.entity)).size===evidenceEvents.length,'Invalid commercial evidence history');
  for(const e of evidenceEvents){yield 1;const row=byId('w_commercial_evidence').get(e.entity),source=row&&eventFor('trade.create',row.order_id),invoice=row&&eventFor('trade.invoice',row.order_id);ok(row&&source&&source.seq<e.seq&&(!invoice||invoice.seq>e.seq)&&row.actor===e.actor&&validTime(row.created)&&row.created<=e.created,'Invalid commercial evidence chronology');writeRow('w_commercial_evidence',mapped(row));}
  for(const row of data.w_commercial_evidence_chunk){yield 1;writeRow('w_commercial_evidence_chunk',mapped(row));}
  for(const row of data.w_commercial_evidence_request){yield .05;writeRow('w_commercial_evidence_request',mapped(row));}
  for(const request of data.w_request){yield .05;
   const input=JSON.parse(request.payload),evidenceRefs=[];
   if(Object.hasOwn(input,'evidenceId'))evidenceRefs.push([input.evidenceId,'CustomerPO']);
   if(Object.hasOwn(input,'timesheetEvidenceId'))evidenceRefs.push([input.timesheetEvidenceId,'CustomerTimesheet']);
   for(const line of Array.isArray(input.lines)?input.lines:[])if(Object.hasOwn(line,'measurement')){ok(line.measurement&&typeof line.measurement.evidenceId==='string','Invalid customer timesheet archive reference');evidenceRefs.push([line.measurement.evidenceId,'CustomerTimesheet']);}
   for(const [id,purpose] of evidenceRefs){const row=byId('w_commercial_evidence').get(id),ev=row&&eventFor('commercial.evidence',row.id),bill=eventFor('progress.post',request.doc)??eventFor('fulfillment.bill',request.doc);ok(row&&row.purpose===purpose&&ev&&bill&&ev.seq<bill.seq&&row.order_id===input.order,'Invalid linked commercial evidence archive');}
  }

  const serviceOrderEvents=auditRows.filter(e=>['trade.service-handover','trade.service-return','trade.service-close','trade.service-nocharge'].includes(e.action));
  ok(serviceOrderEvents.length===data.w_service_order_event.length,'Invalid service order lifecycle archive');
  const serviceRows=new Map(data.w_service_order_event.map(r=>[r.audit_seq,r]));ok(serviceRows.size===serviceOrderEvents.length,'Duplicate service order audit event');
  for(const e of serviceOrderEvents){yield 1;const event=e.action.slice('trade.service-'.length),row=serviceRows.get(e.seq),order=tradeRow(db,a,e.entity),birth=eventFor('trade.create',e.entity);ok(row&&row.order_id===e.entity&&row.event.toLowerCase()===event&&order&&birth&&birth.seq<e.seq&&row.actor===e.actor&&validTime(row.created)&&row.created<=e.created,'Invalid service order audit history');
    const v=JSON.parse(row.input);ok(canonical(v)===row.input&&v.requestId===row.request&&v.order===row.order_id&&v.serviceEvent===row.event,'Invalid service order evidence');
    const progressRows=rowsBy('w_service_progress','order_id').get(order.id),progressBirths=progressRows.filter(p=>JSON.parse(p.result).lines.some(l=>l.measurement)).map(p=>eventFor('progress.post',p.invoice));
    if(row.event==='Handover')ok(progressBirths.every(p=>p&&p.seq>e.seq)&&progressRows.flatMap(p=>JSON.parse(p.result).lines).every(l=>!l.measurement||l.measurement.from>=v.date),'Measured work predates the handover');
    if(row.event==='Close')ok(progressBirths.every(p=>p&&p.seq<e.seq),'Measured invoice issued after order closure');
    validateServiceOrderEvent(db,a,order,v,{asOf:new Date(Date.parse(e.created)+10800000).toISOString().slice(0,10),verifyEvidence:id=>{const proof=byId('w_commercial_evidence').get(id),ev=proof&&eventFor('commercial.evidence',id);ok(proof?.purpose==='CustomerTimesheet'&&proof.order_id===order.id&&ev&&ev.seq<e.seq,'Invalid zero-hour evidence archive');}});
    if(row.event==='Close'){const d=tradeState(db,a,order.id)[0];ok(d&&(d.linkedInvoice||orderBillingComplete(order,d.fulfillment,d.progress,true)),'Other sales order lines are not fully billed');}
    writeRow('w_service_order_event',mapped(row));
  }
  // An archive cannot invent a measured fiscal posting without actual
  // chronological handover and return bounds.
  for(const p of data.w_service_progress){yield .05;const measured=JSON.parse(p.result).lines.filter(l=>l.measurement);if(!measured.length)continue;const lifecycle=serviceOrderLifecycle(db,a,p.order_id);ok(lifecycle.handover&&measured.every(l=>l.measurement.from>=lifecycle.handover.date&&(!lifecycle.returned||l.measurement.to<=lifecycle.returned.date)),'Measured invoice lacks valid service lifecycle');}
  yield* parity('w_service_order_event','Service order lifecycle archive parity');
  const poEvents=auditRows.filter(e=>e.action===CUSTOMER_PO_ACTION),poRows=new Map(data.w_customer_po.map(r=>[r.audit_seq,r]));
  ok(poEvents.length===data.w_customer_po.length&&poRows.size===poEvents.length,'Invalid customer purchase order archive');
  for(const e of poEvents){yield 1;const row=poRows.get(e.seq),order=tradeRow(db,a,e.entity),birth=eventFor('trade.create',e.entity);ok(row&&row.order_id===e.entity&&order&&birth&&birth.seq<e.seq&&row.actor===e.actor&&validTime(row.created)&&row.created<=e.created,'Invalid customer purchase order history');
   const v=JSON.parse(row.input),p=validateCustomerPO(order,v);ok(canonical(v)===row.input&&v.requestId===row.request&&p.number===row.number&&p.date===row.date&&p.evidenceId===row.evidence_id,'Invalid customer purchase order record');
   if(p.evidenceId){const proof=byId('w_commercial_evidence').get(p.evidenceId),ev=proof&&eventFor('commercial.evidence',p.evidenceId);ok(proof?.purpose==='CustomerPO'&&proof.order_id===order.id&&ev&&ev.seq<e.seq,'Invalid customer purchase order evidence');}
   writeRow('w_customer_po',mapped(row));
  }
  yield* parity('w_customer_po','Customer purchase order archive parity');
   const draftActions=new Set(Object.values(INVOICE_DRAFT_ACTIONS)),draftEvents=auditRows.filter(e=>draftActions.has(e.action)),draftRows=new Map(data.w_invoice_draft.map(r=>[r.audit_seq,r])),draftChain=new Map(),draftRequests=new Set();
   ok(draftEvents.length===data.w_invoice_draft.length&&draftRows.size===draftEvents.length,'Invalid invoice draft archive');
   for(const e of draftEvents){yield 1;const row=draftRows.get(e.seq),order=row&&tradeRow(db,a,row.order_id),birth=row&&eventFor('trade.create',row.order_id);ok(row&&row.id===e.entity&&e.action===INVOICE_DRAFT_ACTIONS[row.event]&&['Sales Order','Purchase Order'].includes(order?.kind)&&birth&&birth.seq<e.seq&&row.actor===e.actor&&validTime(row.created)&&row.created<=e.created&&!draftRequests.has(row.request),'Invalid invoice draft archive');
    verifyInvoiceDraft(row,draftChain.get(row.id)??null);if(row.event==='Post'){const post=['invoice.post','progress.post','fulfillment.bill'].map(x=>eventFor(x,row.invoice)).find(Boolean);ok(post&&post.seq<e.seq,'Invalid invoice draft archive');}
    draftRequests.add(row.request);draftChain.set(row.id,row);writeRow('w_invoice_draft',mapped(row));
   }
   yield* parity('w_invoice_draft','Invoice draft archive parity');
  if(archive.schemaVersion>=88)verifyEquipmentOccupancyHistory(db,a,auditRows);
  if(archive.schemaVersion>=88)for(const t of data.w_trade){if(t.kind!=='Sales Order'||!orderEquipmentIds(t).length)continue;yield 1;
   const h=eventFor('trade.service-handover',t.id),close=eventFor('trade.service-close',t.id),linked=[...rowsBy('w_trade_link','order_id').get(t.id).map(x=>x.invoice_id),...rowsBy('w_service_progress','order_id').get(t.id).map(x=>x.invoice)];
   // v87 could already have accepted and invoiced a selected equipment line
   // before formal identity registration/custody was introduced. Preserve
   // those sealed financial records rather than fabricating a handover.
   const identityBirths=orderEquipmentIds(t).map(unit=>eventFor('rental.identity','RI-'+unit)?.seq).filter(Number.isSafeInteger);
   for(const id of linked){const e=eventFor('invoice.post',id)??eventFor('progress.post',id);ok(e,'Missing equipment invoice audit');if(!h&&identityBirths.every(birth=>e.seq<birth))continue;
    if(h&&e.seq<h.seq&&identityBirths.every(birth=>e.seq<birth))continue;
    ok(h&&e.seq>h.seq&&(!close||e.seq<close.seq)&&db.rows('SELECT date FROM p_doc WHERE tenant=? AND id=?',a.tenant,id)[0]?.date>=JSON.parse(data.w_service_order_event.find(x=>x.order_id===t.id&&x.event==='Handover').input).date,'Equipment invoice predates documented handover');
   }
  }
  ok(attachmentParity(db,a.tenant,'w_commercial_evidence',data.w_commercial_evidence,mapped),'Invalid commercial evidence archive parity');
  for(const table of ['w_commercial_evidence_chunk','w_commercial_evidence_request']){ok(db.rows('SELECT COUNT(*) n FROM '+table+' WHERE tenant=?',a.tenant)[0].n===data[table].length,'Invalid commercial evidence archive parity');for(const row of data[table]){yield .05;const actual=table.endsWith('_chunk')?db.rows('SELECT * FROM '+table+' WHERE tenant=? AND id=? AND part=?',a.tenant,row.id,row.part)[0]:db.rows('SELECT * FROM '+table+' WHERE tenant=? AND request=?',a.tenant,row.request)[0];ok(actual&&Object.keys(row).every(k=>actual[k]===mapped(row)[k]),'Invalid commercial evidence archive parity');}}

  for(const r of auditRows){writeRow('w_audit',mapped(r));yield .05;}
  const batchEvents=auditRows.filter(e=>e.action==='claim.batch');
  ok(batchEvents.length===data.h_claim_batch.length&&new Set(batchEvents.map(e=>e.entity)).size===batchEvents.length,'Invalid claim batch archive history');
  for(const e of batchEvents){yield 1;const row=byId('h_claim_batch').get(e.entity);ok(row&&row.actor===e.actor&&validTime(row.created)&&row.created<=e.created,'Invalid claim batch archive event');const cmd=JSON.parse(row.input);ok(Array.isArray(cmd.claims)&&cmd.claims.every(id=>auditRows.some(x=>x.seq<e.seq&&x.action==='claim.decision'&&x.entity===id&&x.actor===row.actor)),'Invalid claim batch archive chronology');restoreClaimBatch(nested(db),a,mapped(row));}
  yield* parity('h_claim_batch','Invalid claim batch archive parity');
  const orgEvents=auditRows.filter(e=>e.action==='hr.organization');
  ok(orgEvents.length===data.h_org_event.length&&new Set(orgEvents.map(e=>e.entity)).size===orgEvents.length,'Invalid organization archive history');
  for(const e of orgEvents){yield 1;const row=byId('h_org_event').get(e.entity);ok(row&&row.actor===e.actor&&validTime(row.created)&&row.created<=e.created&&db.rows('SELECT 1 FROM h_employee WHERE tenant=? AND id=? AND created<=?',a.tenant,row.employee,row.created).length&&(!row.manager||db.rows('SELECT 1 FROM h_employee WHERE tenant=? AND id=? AND created<=?',a.tenant,row.manager,row.created).length),'Invalid organization archive event');const {replayed,...produced}=saveHROrganization(nested(db),{...a,login:row.actor,capabilities:['hr:admin']},JSON.parse(row.input),row.created);ok(!replayed&&same(produced,mapped(row)),'Invalid organization archive parity');}
  yield* parity('h_org_event','Invalid organization archive parity');
  const termEvents=auditRows.filter(e=>e.action==='payment.terms');
  ok(termEvents.length===data.p_terms_event.length&&new Set(termEvents.map(e=>e.entity)).size===termEvents.length,'Invalid payment terms archive history');
  for(const e of termEvents){yield 1;const row=byId('p_terms_event').get(e.entity);ok(row&&row.actor===e.actor&&validTime(row.created)&&row.created<=e.created&&auditRows.some(w=>w.seq<e.seq&&w.entity===row.document&&['invoice.post','price-note.post','progress.post','fulfillment.bill'].includes(w.action)&&w.created<=row.created),'Invalid payment terms archive event');const {replayed,...produced}=savePaymentTerms(nested(db),{...a,login:row.actor,capabilities:['terms:write']},JSON.parse(row.input),row.created);ok(!replayed&&same(produced,mapped(row)),'Invalid payment terms archive parity');}
  yield* parity('p_terms_event','Invalid payment terms archive parity');
  const budgetEvents=auditRows.filter(e=>e.action==='account.budget');
  ok(budgetEvents.length===data.g_budget_event.length&&new Set(budgetEvents.map(e=>e.entity)).size===budgetEvents.length,'Invalid financial budget archive history');
  for(const e of budgetEvents){yield 1;const row=byId('g_budget_event').get(e.entity);ok(row&&row.actor===e.actor&&validTime(row.created)&&row.created<=e.created,'Invalid financial budget archive event');const {replayed,...produced}=saveFinancialBudget(nested(db),{...a,login:row.actor,capabilities:['budget:write']},JSON.parse(row.input),row.created);ok(!replayed&&same(produced,mapped(row)),'Invalid financial budget archive parity');}
  yield* parity('g_budget_event','Invalid financial budget archive parity');
  const catalogEvents=auditRows.filter(e=>e.action==='pos.catalog');
  ok(catalogEvents.length===data.ps_catalog_event.length&&new Set(catalogEvents.map(e=>e.entity)).size===catalogEvents.length,'Invalid POS catalog archive history');
  for(const e of catalogEvents){yield 1;
   const row=byId('ps_catalog_event').get(e.entity),firstItem=row&&eventFor('item.save',row.item);
   ok(row&&row.actor===e.actor&&firstItem&&firstItem.seq<e.seq&&validTime(row.created)&&row.created<=e.created,'Invalid POS catalog archive event');
   const {replayed,...produced}=savePOSCatalog(nested(db),{...a,login:row.actor,capabilities:['pos:operate','pos:admin']},JSON.parse(row.input),row.created);
   ok(!replayed&&same(produced,mapped(row)),'Invalid POS catalog archive parity');
  }
  yield* parity('ps_catalog_event','Invalid POS catalog archive parity');
  restoreBalanceConfirmations(db,a,whole('w_confirmation'),whole('w_confirmation_response'),auditRows,whole('w_party'),src,confirmationStatement(db,{...a,entitlement:null,roleProfile:null}));
  audit(db,a,'backup.restore',src);
  verifyFiscalClosures(db,a,fiscal,auditRows);endCapacityImport(db,a);return {restored:events.length,items:data.w_item.length,parties:data.w_party.length};
}

// Self-service is a deliberately narrow capability independent of access to
// the financial expense register; identity comes from the authenticated directory.
function personalExpenseIdentity(db,a,write=false){
 actor(a);ok(typeof a.expenseEmployee==='string'&&!scopedBranch(a)&&(!a.entitlement?.managed||a.entitlement.modules.includes('expenses'))&&(!write||!a.entitlement?.managed||a.entitlement.canWrite!==false),'Permission denied');
 const e=employeeAt(db,{...a,capabilities:['hr:read']},a.expenseEmployee,new Date(Date.now()+10800000).toISOString().slice(0,10));ok(e&&(!write||e.status==='Active'),'Permission denied');return e;
}
export function verifyExpenseMember(db,a,v){actor(a);ok(a.role==='owner'&&hasModule(a,'expenses')&&allKeys(v,['employee']),'Permission denied');const e=employeeAt(db,{...a,capabilities:['hr:read']},v.employee,new Date(Date.now()+10800000).toISOString().slice(0,10));ok(e?.status==='Active','Unknown or inactive employee cost center');return {employee:e.id};}
function ownExpense(db,a,idValue){const e=db.rows('SELECT * FROM h_claim WHERE tenant=? AND employee=? AND id=?',a.tenant,a.expenseEmployee,idValue)[0];ok(e,'Unknown claim');return e;}
export function personalExpenseList(db,a,v){
 const employee=personalExpenseIdentity(db,a);ok(allKeys(v,['page'])&&Number.isSafeInteger(v.page)&&v.page>=1&&v.page<=100000,'Invalid expense query');
 const count=db.rows('SELECT COUNT(*) n FROM h_claim WHERE tenant=? AND employee=?',a.tenant,employee.id)[0].n,pages=Math.max(1,Math.ceil(count/50)),page=Math.min(v.page,pages),rows=db.rows("SELECT c.id,json_extract(c.input,'$.date') date,json_extract(c.input,'$.reference') reference,json_extract(c.input,'$.payee') payee,json_extract(c.result,'$.amountMinor') amountMinor,d.kind decision,v.id voidedBy,COALESCE((SELECT SUM(p.amount) FROM h_claim_payment p WHERE p.tenant=c.tenant AND p.claim=c.id AND NOT EXISTS(SELECT 1 FROM h_claim_payment_reversal z WHERE z.tenant=p.tenant AND z.original=p.id)),0) paidMinor FROM h_claim c LEFT JOIN h_claim_decision d ON d.tenant=c.tenant AND d.claim=c.id LEFT JOIN h_claim_void v ON v.tenant=c.tenant AND v.claim=c.id WHERE c.tenant=? AND c.employee=? ORDER BY c.id DESC LIMIT 50 OFFSET ?",a.tenant,employee.id,(page-1)*50);
 const write=employee.status==='Active'&&(!a.entitlement?.managed||a.entitlement.canWrite!==false);const accounts=write?db.rows("SELECT code,name FROM g_account WHERE tenant=? AND active=1 AND root='Expense' AND control='ordinary' AND code<>'5101' ORDER BY code",a.tenant):[];
 return {employee:{name:employee.name,number:employee.number},languageIdentity:a.tenant+'|'+a.login,rows,count,pages,page,write,accounts};
}
export function personalExpenseDetail(db,a,v){
 personalExpenseIdentity(db,a);ok(allKeys(v,['id']),'Invalid claim query');const e=ownExpense(db,a,v.id),decision=db.rows('SELECT kind,input FROM h_claim_decision WHERE tenant=? AND claim=?',a.tenant,e.id)[0],voided=db.rows('SELECT id,input FROM h_claim_void WHERE tenant=? AND claim=?',a.tenant,e.id)[0],details=JSON.parse(e.input);
 const payments=db.rows("SELECT p.id,p.amount,json_extract(p.input,'$.date') date,(SELECT z.id FROM h_claim_payment_reversal z WHERE z.tenant=p.tenant AND z.original=p.id) reversedBy FROM h_claim_payment p WHERE p.tenant=? AND p.claim=? ORDER BY p.id",a.tenant,e.id);
 return {id:e.id,details,amountMinor:JSON.parse(e.result).amountMinor,decision:decision?{kind:decision.kind,date:JSON.parse(decision.input).date,reason:JSON.parse(decision.input).reason}:null,voided:!!voided,payments,attachments:expenseAttachmentList(db,a,'claim',e.id).map(({id,name,mime,bytes})=>({id,name,mime,bytes})),canCorrect:(decision?.kind==='Reject'||!!voided)&&!db.rows("SELECT 1 FROM h_claim WHERE tenant=? AND json_extract(input,'$.corrects')=?",a.tenant,e.id).length};
}
export function personalExpenseSubmit(db,a,v){
 const e=personalExpenseIdentity(db,a,true);ok(v&&!Object.hasOwn(v,'employee'),'Permission denied');const input={...v,employee:e.id};
 return db.transaction(()=>{const prior=db.rows('SELECT employee,actor FROM h_claim WHERE tenant=? AND request=?',a.tenant,input.requestId)[0];ok(!prior||prior.employee===e.id&&prior.actor===a.login,'Permission denied');if(input.corrects)ownExpense(db,a,input.corrects);const r=submitEmployeeClaim(nested(db),{...a,capabilities:['claim:post','hr:read']},input);if(!r.replayed)audit(db,a,'claim.submit',r.id);return {id:r.id,replayed:r.replayed};});
}
export async function personalExpenseAttach(db,a,v){
 personalExpenseIdentity(db,a,true);const prepared=await prepareExpenseAttachment(v);ok(prepared.kind==='claim','Permission denied');
 return db.transaction(()=>{ownExpense(db,a,prepared.source);ok(!db.rows('SELECT 1 FROM h_claim_decision WHERE tenant=? AND claim=?',a.tenant,prepared.source).length,'Claim already decided');const r=storeExpenseAttachment(db,a,prepared);if(!r.replayed)audit(db,a,'expense.attachment',r.row.id);return {id:r.row.id,replayed:r.replayed};});
}
export async function personalExpenseFile(db,a,idValue){personalExpenseIdentity(db,a);const file=expenseAttachmentRead(db,a,idValue);ok(file.source_kind==='claim','Permission denied');ownExpense(db,a,file.source_id);return {mime:file.mime,name:file.name,bytes:await attachmentBytes(file)};}
