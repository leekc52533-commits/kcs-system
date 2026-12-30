import {handlePointsRoute} from './employeePointsRoutes.mjs'
import {startPointsScheduler} from './employeePointsService.mjs'
import {sandboxMode,sessionCookieName} from './sandboxConfig.mjs'
import {sandboxStatus,requestSandboxReset,setSandboxLocation,assertSandboxWriteCapacity} from './sandboxService.mjs'
import {listCrewTickets,lookupCrewTicket,claimCrewTicket} from './crewTicketService.mjs'
import {availableHistoryCategories,listHistoryCategory} from './workHistoryService.mjs'
import {vehicleRecordAttachment} from './vehicleRecordAttachments.mjs'
import {attachmentDisposition} from './attachmentDisposition.mjs'
import {cargoDaysOutstanding,cargoControlContext,requestCargoTicketReview,reviewCargoTicket,submitCargoDay,reviewCargoDay,decideCargoInventory,cargoRecordForReview} from './cargoControl.mjs'
import {getWorkCloseCollection,confirmWorkCloseCollection} from './workCloseCollection.mjs'
import {isFullAdministrator} from './fullAdministratorAccess.mjs'
import {assertOwnerEmploymentChange} from './protectedOwnerEmployment.mjs'
import {ensureDocumentCorrectionSchema,getPurchaseCorrection,correctPurchaseBill} from './documentCorrectionService.mjs'
import {ensureAdminExpenseCorrectionSchema,getAdminExpenseCorrection,correctAdminExpense,canEditExpensePhotos,readExpensePhotos,correctExpensePhotos,expensePhotoHistoryFile} from './adminExpenseCorrection.mjs'
import {completePriorCreditBill} from './purchaseBillingService.mjs'
import {driverClosures,submitPriorTrip,outstandingClosures} from './previousTripClose.mjs'
import {writeMemo} from './workMemos.mjs'
import {canBackfillPurchase,purchaseBackfillOptions,createBackfillPurchase} from './purchaseBackfillService.mjs'
import {billExportFilename} from '../shared/billExportFilename.js'
import {listRoutes,createRoute} from './routeCatalog.mjs'
import {trackApiRequest} from './requestTiming.mjs'
import {currentOccGroups,changeCurrentOccPrice,moveCurrentOccCustomers,previewOccPriceGrouping,groupOccSpecialPrices,renameOccPriceGroup} from './occCurrentPrices.mjs'
import {changeTomorrowPlan} from './driverPlanService.mjs'
import {ownerApproveDate} from './ownerDateApprovalService.mjs'
import {canDirectApproveDate} from './ownerDateApprovalAccess.mjs'
import {requestGpsRelease,listGpsReleases,reviewGpsRelease,withGpsReleaseState} from './gpsExceptionService.mjs'
import {ownLeave,requestLeave,pendingLeave,reviewLeave} from './leaveService.mjs'
import {isEmployeeBillVoidRoute} from './billVoidRouteAccess.mjs'
import {reviewDateWithSystemChange,dateSystemReview} from './dateSystemReviewService.mjs'
import {dateEvidenceForViewer,dateEvidence} from './dateRequestEvidenceService.mjs'
import {getWorkClose,requestWorkClose,listWorkClose,listWorkCloseHistory,workCloseTargets,reviewWorkClose} from './workCloseService.mjs'
import {attendanceSetup,saveAttendanceSetup,attendanceStatus,clockIn,attendanceDaily,requestAttendance,attendanceRequests,reviewAttendance} from './attendanceService.mjs'
import {collectionAccess,setCollectionAccess,collectionDispatchOptions,dispatchOpenCollection} from './flexibleCollectionService.mjs'
import {startIncomeScheduler,incomeNotifications,readIncomeNotification} from './incomeNotifications.mjs'
import {earningsReport,earningsSettings,saveEarningsSettings,recordEarningsPayment} from './earningsService.mjs'
import {cargoContext,startCargoBatch,lookupCargoBatch,joinCargoBatch,acknowledgeCargo} from './cargoBatchService.mjs'
import {dashboardRecentActivity} from './dashboardRecentActivity.mjs'
import {collectionHistory} from './collectionHistoryService.mjs'
import {createArea,renameArea} from './createArea.mjs'
import {dailyReport,reportAccess} from './dailyReport.mjs'
import {dashboardDataTasks} from './dashboardDataTasks.mjs'
import {changeBranchArea,customerWorkspace,saveCustomerWorkspace,canUseCustomerWorkspace,confirmCustomerSchedule,checkCustomerLocation,reviewCustomerLocation} from './customerWorkspaceService.mjs'
import {unloadingCorrectionCenter,unloadingCorrectionDetail,requestUnloadingCorrection,decideUnloadingCorrection} from './unloadingCorrectionService.mjs'
import {canCorrectExpense as canCorrectUnloading} from './expenseCorrectionService.mjs'
import {listTripExceptions,cancelExceptionStop,completeExceptionTrip} from './tripExceptions.mjs'
import {canCorrectExpense,expenseCorrectionHistory,requestExpenseCorrection,expenseCorrectionCenter,decideExpenseCorrection} from './expenseCorrectionService.mjs'
import {myBills,myBillProof} from './myBillsService.mjs'
import {listUnloadingArchive,unloadingArchiveWorkbook} from './unloadingArchiveService.mjs'
import {canReadCompanyDocuments} from './documentReadAccess.mjs'
import {assertPreviewManager,previewEmployees,previewAccount,previewReadUrl} from './employeePreviewService.mjs'
import {driverGuideStatus,acknowledgeDriverGuide} from './driverGuideService.mjs'
import {noticePhoto,translateNotice,noticeRecipients,publishNotice,employeeNotices,acknowledgeNotice,noticeManagement,noticeReadStatus} from './noticeBoardService.mjs'
import {listArrangementRequests,reviewArrangementRequest,arrangementProof} from './driverArrangementService.mjs'
import {searchPickupCustomers,pickupCustomerDetails,collectExistingCustomer,listExistingPickups,listCustomerTransfers,reviewCustomerTransfer} from './existingCustomerPickupService.mjs'
import {intakeTrips,createIntake,listIntakes,cancelIntake,reviewIntake,intakeMatchOptions} from './temporaryCustomerIntakeService.mjs'
import {isNoGoodsPhotoPath,noGoodsProofForViewer} from './noGoodsProofAccess.mjs'
import {cashDailyWorkbook} from './cashDailyWorkbook.mjs'
import {dailyEmployeeSpending} from './cashFloatOverview.mjs'
import {readMenu,saveMenu,readPersonalMenu,savePersonalMenu} from './menuLayoutService.mjs'
import {assertSalesAccess,salesMasters,listSales,salesRecord,saveSales,salesPhoto,exportSales,listSalePrices,saveSalePrice,deleteSalePrice} from './salesService.mjs'
import {recognizeSales} from './salesOcr.mjs'
import {submitNoGoodsNotice,restoreNoGoodsNotice,noGoodsNoticePhoto} from './noGoodsNoticeService.mjs'
import {canManageDispatch} from '../shared/dispatchAccess.js'
import {listBillVoids,requestBillVoid,decideBillVoid} from './purchaseBillVoidService.mjs'
import {getReplacementBilling,reissuePurchaseBill,uploadReplacementProof} from './purchaseBillingService.mjs'
import {recognizeExpenseReceipt} from './expenseReceiptOcr.mjs'
import {expenseVehicles} from './expenseDetails.mjs'
import {createEmployeeWithAccount} from './employeeAccountService.mjs'
import {reorderDriverStop,requestDriverDate,listDriverDateRequests,decideDriverDate,driverDateReviewOptions,plannedCustomerReview,changePlannedCustomer} from './driverRouteAdjustmentService.mjs'
import {kuchingDate as scheduleToday,addCalendarDays as scheduleAddDays} from '../shared/kuchingTime.js'
import {addTemporaryRouteCollection,recordCustomerReportedNoGoods,reconcileScheduleWindow} from './dispatchService.mjs'
import {ensureRollingWeek} from './dispatchService.mjs'
import {adjustRouteCustomer} from './dispatchService.mjs'
import {routeUnloadingRecords} from './routeUnloadingService.mjs'
import http from 'node:http'
import crypto from 'node:crypto'
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import { db, databasePath, getSystemStatus, uploadsDir } from './database.mjs'
import { getJodooIntegrationStatus, recordJodooWebhook, verifyJodooWebhookToken } from './jodoo.mjs'
import { commitImport, previewImport } from './importService.mjs'
import { customerBranchDetail, customerBranches, dashboardSummary, dataQualitySummary, importBatches, importErrors, schedules } from './queryService.mjs'
import { supportCustomerOptions, addSupportVehicle, combineDayRoutes, handoverRoute, approveDay, approveRoute, assignAreaStops, assignRouteVehicle, assignStopsToRoute, assignVehicleDay, createScheduleException, createStop, createTrip, dailyApprovalCheck, deleteStop, driverToday, driverTomorrow, generateDay, generateWeek, getDispatchDay, getDispatchWeek, getStartLocationOptions, moveRouteStop, promisedCheck, publishDay, reopenRoute, renameRoute, reorderRouteStop, reopenDay, routeApprovalCheck, saveDraftAdjustments, transferVehicleDay, updateStop, updateTrip } from './dispatchService.mjs'
import {actingCollectorOptions,claimActingCollectorVehicle} from './actingCollectorService.mjs'
import {setDefaultVehicle,setZoneDefaultVehicles} from './defaultVehicleService.mjs'
import {getRouteTemplate,saveRouteTemplate} from './routeTemplateService.mjs'
import {analyzeArea,analyzeZoneAreas,confirmAreaRefinement,getAreaRefinement,updateAreaRefinement} from './areaRefinementService.mjs'
import { addTemporaryLocation, adoptTemporaryLocation, convertToExisting, createSpecialRequest, linkNewAccount, listSpecialRequests, listTemporaryLocations, reviewTemporaryLocation, scheduleSpecialRequest, searchCustomerBranches, updateSpecialRequest } from './specialRequestService.mjs'
import { assertEmployeePayloadId, assignAreaZone, createLocation, createTemporaryVehicle, createVehicle, createZoneGroup, endEmployeeEmployment, getAreaConfirmationDetail, getNextEmployeeCode, getZoneGroupMetricDetails, listResources, listZoneGroups, mergeZoneGroups, rehireEmployee, setAreasConfirmation, setZoneActive, splitZoneGroup, supervisorMoveAreasToZone, updateEmployee, updateLocation, updateVehicle, updateZoneGroup } from './resourceService.mjs'
import { addFuelRecord, addMaintenanceRecord, addTyreRecord, addUsageRecord, addVehicleDocument, getVehicleDetail, listVehicleDocuments, replaceVehicleDocument, updateVehicleCompliance, vehicleDocumentFile } from './vehicleService.mjs'
import { bulkAcceptHighConfidence, decideRecommendation, ensureRecommendations, listRecommendations, listZoneBoundaries, recalculateRecommendations, resetSelectedRecommendations, saveZoneBoundary } from './gpsRecommendationService.mjs'
import { adoptBranchGps, areaCloseout, captureBranchGps, createBranch, createCustomer, getBranch, getBuyerDetail, getCustomer, gpsCollectionDashboard, linkBranchToCustomer, listBranches, listBuyerBranches, listBuyers, listCustomers, listGpsCollector, listMasterAudit, listOperationalLocations, listUnlinkedBranches, saveBuyer, saveBuyerBranch, saveOperationalLocation, updateBranchWithLifecycle, updateCustomer, withdrawBranchOfficialGps } from './customerMasterService.mjs'
import {searchGooglePlaces,reverseGeocodeGoogle} from './googleGeocodingService.mjs'
import { commitMasterImport, listTransferLogs, masterExport, masterTemplate, previewMasterImport } from './masterTransferService.mjs'
import { accountCan, bootstrapAccount, canViewVehicleDocuments, changePassword, createAccount, getSession, listAccounts, listAuthAudit, login, logout, setupStatus, updateAccount, updateOwnPreferences } from './authService.mjs'
import { commitGpsMigration, getGpsMigrationBatch, gpsMigrationTemplate, listGpsMigrationBatches, previewGpsMigration, resolveGpsMigrationRow } from './gpsMigrationService.mjs'
import { addEmployeeDocument, employeeDetail, employeeDocumentFile, revealEmployeeField, sensitiveAccessLogs, sensitiveEmployeeExport } from './employeeSensitiveService.mjs'
import { bulkUpdatePriceLevel, customerMaterialPricingHasDelta, createMaterial, createPriceLevel, getMaterial, listMaterials, previewLegacyBranchPricing, setPriceLevelStatus } from './materialPriceService.mjs'
import {listBranchProducts,materialIssueReport} from './materialProductService.mjs'
import {createOccPriceGroup,listOccPriceGroups,setOccPriceGroupStatus,updateOccPriceGroup} from './occPriceGroupService.mjs'
import {changeProductGroupPrice,createCategory,createProduct,createProductPriceGroup,deleteEntity,entityPreview,getCategory,getPriceGroup,getProduct,listCategories,mergeEntities,moveProductCategory,moveProductCustomers,moveProductsCategory,previewMoveProducts,setEntityVisibility,updateCategory} from './materialCatalogService.mjs'
import {kuchingDate} from '../shared/kuchingTime.js'
import {publicError,errorStatusFor} from './errorCodes.mjs'
import {assertLocationFields} from '../shared/locationText.js'
import {configureScheduleRecurrence,getScheduleRecurrence} from './scheduleRecurrenceService.mjs'
import {getCollectionScheduleManagement,listCollectionScheduleManagement,saveCollectionScheduleManagement} from './collectionScheduleManagementService.mjs'
import {arriveAtStop,completeDriverStop,completeDriverTrip,deferDriverStop,isArrivalTestMode,recordNoGoods,startDriverTrip} from './driverExecutionService.mjs'
import {decideDeferRequest,listPendingDeferRequests} from './deferApprovalService.mjs'
import {createPurchaseBill,getPurchaseBilling,purchasePaymentProofFile,uploadPurchasePaymentProof} from './purchaseBillingService.mjs'
import {listPurchaseBillArchive,purchaseBillsWorkbook} from './purchaseBillArchiveService.mjs'
import {confirmUnloadingWeight,listUnloadingWeights,mobileWeightContext,recognizeUnloadingWeight,unloadingWeightPhoto} from './unloadingWeightService.mjs'
import {addAdminExpense,addCashFloatExpense,addCashFloatTopUp,cashFloatProofFile,cashFloatWorkbook,configureCashFloat,expenseReceiptFile,expenseRecordsWorkbook,listCashFloatAccounts,listCashFloatAlerts,listCashFloatEmployees,listCashFloatTransactions,listExpenseRecords,mobileCashFloat,setCashFloatEmployees} from './cashFloatService.mjs'
import {assertVehicleRegistrationEdit} from './vehicleRegistrationPermissions.mjs'
import {changeBranchLifecycle,listBranchLifecycleReview,listReplacementBranches} from './branchLifecycleService.mjs'
import {applyAddressBatch,getAddressAnalysis,listAddressAnalysis,previewAddress,previewAddressBatch,useSuggestedAddress} from './addressAnalysisService.mjs'
import {applyOptimization,applyWeekOptimization,autoApplyWeekOptimization,decideRule,listOptimizationFeedback,listRouteAvailability,listRules,optimizationDiagnostics,previewOptimization,previewWeekOptimization,rollbackOptimization,saveRouteAvailability,saveRule} from './routeOptimizationService.mjs'

const port = Number(process.env.KCS_API_PORT || 8787)
const host = process.env.KCS_API_HOST || '0.0.0.0'
ensureDocumentCorrectionSchema(db)
ensureAdminExpenseCorrectionSchema(db)

function sendJson(response, status, value) {
  if(status>=400&&value?.error&&!value.errorCode)value={...value,...publicError(value.error)}
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' })
  response.end(JSON.stringify(value))
}

const meta=request=>({ipAddress:request.socket.remoteAddress||null,userAgent:request.headers['user-agent']||null})
const cookies=request=>Object.fromEntries(String(request.headers.cookie||'').split(';').map(item=>item.trim().split('=').map(decodeURIComponent)).filter(item=>item.length===2))
const sessionCookie=(token,maxAge)=>`${sessionCookieName}=${encodeURIComponent(token||'')}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${process.env.KCS_HTTPS==='1'?'; Secure':''}`
const networkUrls=()=>Object.values(os.networkInterfaces()).flat().filter(item=>item&&item.family==='IPv4'&&!item.internal).map(item=>`http://${item.address}:5175`)
function permissionFor(pathname,method){if(isEmployeeBillVoidRoute(pathname,method))return'mobile';if(isNoGoodsPhotoPath(pathname))return'mobile';if(pathname.startsWith('/api/mobile/'))return'mobile';if(/^\/api\/gps-collector\/branch\/[^/]+\/withdraw$/.test(pathname)||pathname==='/api/gps-collector'||/^\/api\/gps-collector\/\d+\/(adopt|review|photo)$/.test(pathname)||/^\/api\/temporary-locations\/\d+\/adopt$/.test(pathname))return'gps_review';if(pathname.startsWith('/api/gps-collection')||/^\/api\/gps-collector\/branch\/[^/]+$/.test(pathname))return'gps_capture';if(pathname.startsWith('/api/auth/accounts')||pathname==='/api/auth/audit')return'accounts';if(/^\/api\/gps-migration\/(?:batches\/\d+\/commit|rows\/\d+\/resolve)$/.test(pathname))return'gps_migration_approve';if(pathname.startsWith('/api/gps-migration'))return'gps_migration';return'desktop'}

const canManageEmployees=session=>accountCan(session,'employee_manage')
const canManageSchedules=canManageDispatch
const canManageBuyers=session=>['owner_admin','operations_admin','supervisor','office'].includes(session.role)
const canManageOperationalLocations=session=>['owner_admin','operations_admin','supervisor','office'].includes(session.role)
const canManageBranches=session=>['owner_admin','operations_admin','supervisor','office'].includes(session.role)
const canViewIdentity=session=>accountCan(session,'sensitive_data')||accountCan(session,'employee_identity_sensitive')
const canViewPayroll=session=>accountCan(session,'sensitive_data')||accountCan(session,'employee_payroll_sensitive')
const canViewPurchaseBills=canReadCompanyDocuments
const canManageCashFloat=session=>['owner','owner_admin','operations_admin','supervisor','office'].includes(String(session.role).toLowerCase())
const canApproveDriverDefer=canManageDispatch

async function readJson(request, maxBytes = 15_000_000) {
  const chunks = []
  let total = 0
  for await (const chunk of request) {
    total += chunk.length
    if (total > maxBytes) throw Object.assign(new Error('Request body is too large. Compress the photo and try again.'),{statusCode:413,code:'PAYLOAD_TOO_LARGE'})
    chunks.push(chunk)
  }
  const rawBody = Buffer.concat(chunks).toString('utf8'),payload=JSON.parse(rawBody || '{}')
  if(request.kcsSession){const actor=request.kcsSession.employeeName;payload.changedBy=actor;for(const key of ['createdBy','approvedBy','publishedBy','reopenedBy','scheduledBy','generatedBy','adoptedBy','capturedBy','updatedBy','uploadedBy','confirmedBy'])if(Object.hasOwn(payload,key))payload[key]=actor}
  return { rawBody, payload }
}

const server = http.createServer(async (request, response) => {
  const requestId=crypto.randomUUID()
  response.setHeader('X-Request-ID',requestId)
  trackApiRequest(request,response,requestId)
  try {
    const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`)
    if(sandboxMode){
      response.setHeader('X-KCS-Environment','sandbox')
      if(request.headers.origin&&request.headers.origin!==process.env.KCS_SANDBOX_ORIGIN)return sendJson(response,403,{error:'Test origin mismatch'})
      if(url.pathname==='/api/auth/bootstrap')return sendJson(response,403,{error:'Test accounts are provisioned by the test launcher'})
      if(url.pathname.startsWith('/api/integrations/'))return sendJson(response,403,{error:'External integrations are disabled in the test system'})
    }
    if(request.method==='GET'&&url.pathname==='/api/environment')return sendJson(response,200,{mode:sandboxMode?'sandbox':'production',...(sandboxMode?{origin:process.env.KCS_SANDBOX_ORIGIN}:{} )})
    if (request.method === 'OPTIONS') {
      response.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Jodoo-Token' })
      return response.end()
    }
    if (request.method === 'GET' && url.pathname === '/api/health') return sendJson(response, 200, { status: 'ok', service: 'kcs-api' })
    if (request.method === 'GET' && url.pathname === '/api/auth/setup-status') return sendJson(response,200,setupStatus())
    if (request.method === 'POST' && url.pathname === '/api/auth/bootstrap') return sendJson(response,201,bootstrapAccount((await readJson(request)).payload,meta(request)))
    if (request.method === 'POST' && url.pathname === '/api/auth/login') {const result=login((await readJson(request)).payload,meta(request));response.setHeader('Set-Cookie',sessionCookie(result.token,12*3600));return sendJson(response,200,{account:result.account,expiresAt:result.expiresAt})}
    if (request.method === 'POST' && url.pathname === '/api/integrations/jodoo/webhook') {const token=request.headers['x-jodoo-token']||url.searchParams.get('token');if(!verifyJodooWebhookToken(token))return sendJson(response,401,{error:'Invalid Jodoo webhook token'});const{rawBody,payload}=await readJson(request);return sendJson(response,202,{accepted:true,...recordJodooWebhook(rawBody,payload)})}
    let session=getSession(cookies(request)[sessionCookieName])
    if (request.method === 'GET' && url.pathname === '/api/auth/session') return sendJson(response,200,{account:session||null})
    if(!session)return sendJson(response,401,{error:'请先登录 KCS'})
    if(url.pathname==='/api/acting-collector/simulation-access'){if(request.method!=='GET')return sendJson(response,403,{code:'PREVIEW_READ_ONLY'});assertPreviewManager(session);return sendJson(response,200,{allowed:true,date:kuchingDate()})}
    if(url.pathname==='/api/acting-collector/preview-employees'){
      if(request.method!=='GET')return sendJson(response,403,{code:'PREVIEW_READ_ONLY'})
      return sendJson(response,200,{items:previewEmployees(session)})
    }
    const employeePreview=/^\/api\/acting-collector\/preview\/(\d+)(\/read)?$/.exec(url.pathname)
    if(employeePreview){
      if(request.method!=='GET')return sendJson(response,403,{code:'PREVIEW_READ_ONLY'})
      const target=previewAccount(employeePreview[1],session)
      response.setHeader('Cache-Control','private, no-store')
      if(!employeePreview[2])return sendJson(response,200,{account:target,readOnly:true,asOf:new Date().toISOString()})
      const readUrl=previewReadUrl(request.method,url.searchParams.get('path'))
      url.pathname=readUrl.pathname;url.search=readUrl.search
      session=target
    }
    request.kcsSession=session
    if (request.method === 'POST' && url.pathname === '/api/auth/logout') {logout(session);response.setHeader('Set-Cookie',sessionCookie('',0));return sendJson(response,200,{ok:true})}
    if (request.method === 'POST' && url.pathname === '/api/auth/change-password') return sendJson(response,200,changePassword(session,(await readJson(request)).payload))
    if (request.method === 'PATCH' && url.pathname === '/api/auth/preferences') return sendJson(response,200,{account:updateOwnPreferences(session,(await readJson(request)).payload)})
    if(session.mustChangePassword)return sendJson(response,403,{error:'首次登录必须先修改密码',code:'PASSWORD_CHANGE_REQUIRED'})
    if(url.pathname.startsWith('/api/sandbox/')){
      if(!sandboxMode)return sendJson(response,404,{error:'Not found'})
      if(request.method==='GET'&&url.pathname==='/api/sandbox/status')return sendJson(response,200,sandboxStatus(db,session))
      if(request.method==='POST'&&url.pathname==='/api/sandbox/location')return sendJson(response,200,setSandboxLocation(db,session,(await readJson(request)).payload))
      if(request.method==='POST'&&url.pathname==='/api/sandbox/reset'){
        const result=requestSandboxReset(db,session,(await readJson(request)).payload)
        sendJson(response,202,result)
        setTimeout(()=>{server.close();process.exit(75)},800).unref()
        return
      }
      return sendJson(response,404,{error:'Not found'})
    }
    if(sandboxMode&&['POST','PATCH','PUT'].includes(request.method))assertSandboxWriteCapacity()
    if(url.pathname==='/api/personal-menu'&&request.method==='GET')return sendJson(response,200,readPersonalMenu(db,session))
    if(url.pathname==='/api/personal-menu'&&request.method==='PUT')return sendJson(response,200,savePersonalMenu(db,session,(await readJson(request)).payload))
    if(url.pathname==='/api/company-menu'&&request.method==='GET')return sendJson(response,200,readMenu(db,session))
    if(url.pathname==='/api/company-menu'&&request.method==='PUT')return sendJson(response,200,saveMenu(db,session,(await readJson(request)).payload))
    const permission=permissionFor(url.pathname,request.method)
    if(!accountCan(session,permission))return sendJson(response,403,{error:'此账号没有权限执行该操作'})
    if(request.method==='GET'&&url.pathname==='/api/work-history')return sendJson(response,200,{categories:availableHistoryCategories(db,session,{gpsReview:accountCan(session,'gps_review')})})
    if(request.method==='GET'&&/^\/api\/work-history\/[^/]+$/.test(url.pathname))return sendJson(response,200,listHistoryCategory(db,session,url.pathname.split('/')[3],{gpsReview:accountCan(session,'gps_review')}))
    if (request.method === 'GET' && url.pathname === '/api/auth/accounts') return sendJson(response,200,{items:listAccounts(session)})
    if (request.method === 'POST' && url.pathname === '/api/auth/accounts') return sendJson(response,201,createAccount((await readJson(request)).payload,session,meta(request)))
    if (request.method === 'PATCH' && /^\/api\/auth\/accounts\/\d+$/.test(url.pathname)) {const payload=(await readJson(request)).payload;if(Array.isArray(payload.permissions)&&session.role!=='owner_admin')return sendJson(response,403,{error:'只有Owner Admin可以授权敏感资料权限'});return sendJson(response,200,updateAccount(Number(url.pathname.split('/').at(-1)),payload,session,meta(request)))}
    if (request.method === 'GET' && url.pathname === '/api/auth/audit') return sendJson(response,200,{items:listAuthAudit(Object.fromEntries(url.searchParams))})
    if (request.method === 'GET' && url.pathname === '/api/system/network') return sendJson(response,200,{host,apiPort:port,lanUrls:networkUrls(),httpsRequiredForGps:true})
    if(request.method==='POST'&&/^\/api\/mobile\/trips\/\d+\/previous-close$/.test(url.pathname))return sendJson(response,200,submitPriorTrip(Number(url.pathname.split('/')[4]),(await readJson(request)).payload,session,db))
    if(request.method==='GET'&&['/api/mobile/today','/api/driver/today'].includes(url.pathname)){
      if(cargoDaysOutstanding(db,session.employeeId,kuchingDate()).length)return sendJson(response,200,{routeAvailable:false,trips:[],reason:'CARGO_DAY_REQUIRED'})
      const previousTrips=driverClosures(session,db)
      if(previousTrips.length)return sendJson(response,200,{routeAvailable:false,trips:[],reason:'PRIOR_TRIP_CLOSE_REQUIRED',previousTrips})
    }
    if (request.method === 'GET' && url.pathname === '/api/mobile/today') return sendJson(response,200,{...withGpsReleaseState(driverToday({employeeId:session.employeeId,role:session.role})),arrivalTestMode:isArrivalTestMode()})
    if (request.method === 'GET' && url.pathname === '/api/mobile/tomorrow') return sendJson(response,200,driverTomorrow({employeeId:session.employeeId,role:session.role}))
    if(url.pathname==='/api/mobile/my-bills'||/^\/api\/mobile\/my-bills\/\d+\/proof$/.test(url.pathname)){
      if(request.method!=='GET')return sendJson(response,405,{error:'Read only'})
      if(url.pathname==='/api/mobile/my-bills')return sendJson(response,200,myBills(Object.fromEntries(url.searchParams),session))
      const proof=myBillProof(Number(url.pathname.split('/')[4]),session)
      if(!proof)return sendJson(response,404,{error:'Proof not found'})
      const file=path.resolve(uploadsDir,proof.storageKey)
      if(!file.startsWith(path.resolve(uploadsDir)+path.sep)||!fs.existsSync(file))return sendJson(response,404,{error:'Proof not found'})
      response.writeHead(200,{'Content-Type':proof.contentType,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});return fs.createReadStream(file).pipe(response)
    }
    if(await handlePointsRoute({db,session,url,request,response,readJson,sendJson}))return
    if(url.pathname==='/api/mobile/income-notifications'&&request.method==='GET'){response.setHeader('Cache-Control','private, no-store');return sendJson(response,200,incomeNotifications(db,session))}
    if(url.pathname==='/api/mobile/income-notifications/read'&&request.method==='POST')return sendJson(response,200,readIncomeNotification(db,session,(await readJson(request)).payload.id))
    if(url.pathname==='/api/mobile/earnings'&&request.method==='GET'){response.setHeader('Cache-Control','private, no-store');return sendJson(response,200,earningsReport(db,session,url.searchParams.get('date'),{personal:true}))}
    if(url.pathname==='/api/earnings'&&request.method==='GET'){response.setHeader('Cache-Control','private, no-store');return sendJson(response,200,earningsReport(db,session,url.searchParams.get('date')))}
    if(url.pathname==='/api/earnings/settings'&&request.method==='GET')return sendJson(response,200,earningsSettings(db,session))
    if(url.pathname==='/api/earnings/settings'&&request.method==='POST')return sendJson(response,200,saveEarningsSettings(db,session,(await readJson(request)).payload))
    if(url.pathname==='/api/earnings/paid'&&request.method==='POST')return sendJson(response,200,recordEarningsPayment(db,session,(await readJson(request)).payload))
    if(url.pathname.startsWith('/api/attendance')||url.pathname==='/api/mobile/attendance')response.setHeader('Cache-Control','private, no-store')
    if(url.pathname==='/api/mobile/leave'&&request.method==='GET')return sendJson(response,200,ownLeave(db,session))
    if(url.pathname==='/api/mobile/leave'&&request.method==='POST')return sendJson(response,200,requestLeave(db,session,(await readJson(request)).payload))
    if(url.pathname==='/api/leave/requests'&&request.method==='GET')return sendJson(response,200,pendingLeave(db,session,url.searchParams.get('scope')==='all'))
    if(/^\/api\/leave\/requests\/\d+$/.test(url.pathname)&&request.method==='POST')return sendJson(response,200,reviewLeave(db,session,url.pathname.split('/').at(-1),(await readJson(request)).payload))
    if(url.pathname==='/api/mobile/attendance'&&request.method==='GET')return sendJson(response,200,attendanceStatus(db,session))
    if(url.pathname==='/api/mobile/attendance'&&request.method==='POST')return sendJson(response,200,clockIn(db,session,(await readJson(request)).payload))
    if(url.pathname==='/api/mobile/attendance/request'&&request.method==='POST')return sendJson(response,200,requestAttendance(db,session,(await readJson(request)).payload))
    if(url.pathname==='/api/attendance/requests'&&request.method==='GET')return sendJson(response,200,attendanceRequests(db,session))
    if(/^\/api\/attendance\/requests\/\d+$/.test(url.pathname)&&request.method==='POST')return sendJson(response,200,reviewAttendance(db,session,url.pathname.split('/').at(-1),(await readJson(request)).payload))
    if(url.pathname==='/api/attendance'&&request.method==='GET')return sendJson(response,200,attendanceDaily(db,session,url.searchParams.get('date')||undefined))
    if(/^\/api\/attendance\/employees\/\d+$/.test(url.pathname)){
      const id=Number(url.pathname.split('/').at(-1))
      if(request.method==='GET')return sendJson(response,200,attendanceSetup(db,session,id))
      if(request.method==='PATCH')return sendJson(response,200,saveAttendanceSetup(db,session,id,(await readJson(request)).payload))
    }
    if(request.method==='GET'&&url.pathname==='/api/mobile/cargo-control')return sendJson(response,200,cargoControlContext(db,session))
    if(request.method==='POST'&&url.pathname==='/api/mobile/cargo-control/tickets')return sendJson(response,201,requestCargoTicketReview(db,session,(await readJson(request)).payload))
    if(request.method==='POST'&&url.pathname==='/api/mobile/cargo-control/days')return sendJson(response,201,submitCargoDay(db,session,(await readJson(request)).payload))
    if(request.method==='GET'&&url.pathname==='/api/cargo-control')return sendJson(response,200,cargoControlContext(db,session,{management:true}))
    if(request.method==='GET'&&/^\/api\/cargo-control\/records\/\d+$/.test(url.pathname))return sendJson(response,200,cargoRecordForReview(db,session,Number(url.pathname.split('/').at(-1))))
    if(request.method==='POST'&&url.pathname==='/api/cargo-control/tickets')return sendJson(response,201,requestCargoTicketReview(db,session,(await readJson(request)).payload))
    if(request.method==='POST'&&/^\/api\/cargo-control\/(tickets|days|inventory)\/\d+$/.test(url.pathname)){
      const p=(await readJson(request)).payload,id=Number(url.pathname.split('/').at(-1)),kind=url.pathname.split('/')[3]
      return sendJson(response,200,kind==='tickets'?reviewCargoTicket(db,session,id,p):kind==='days'?reviewCargoDay(db,session,id,p):decideCargoInventory(db,session,id,p))
    }
    if(request.method==='GET'&&url.pathname==='/api/mobile/crew-tickets')return sendJson(response,200,listCrewTickets(db,session))
    if(request.method==='GET'&&url.pathname==='/api/mobile/crew-tickets/lookup')return sendJson(response,200,lookupCrewTicket(db,session,url.searchParams.get('ticketNumber')))
    if(request.method==='POST'&&url.pathname==='/api/mobile/crew-tickets/claim')return sendJson(response,200,claimCrewTicket(db,session,(await readJson(request)).payload))
    if(url.pathname==='/api/mobile/cargo-batches'&&request.method==='GET')return sendJson(response,200,cargoContext(db,session))
    if(url.pathname==='/api/mobile/cargo-batches/lookup'&&request.method==='GET')return sendJson(response,200,lookupCargoBatch(db,session,url.searchParams.get('code')))
    if(url.pathname==='/api/mobile/cargo-batches/start'&&request.method==='POST')return sendJson(response,200,startCargoBatch(db,session,(await readJson(request)).payload.tripId))
    if(url.pathname==='/api/mobile/cargo-batches/join'&&request.method==='POST')return sendJson(response,200,joinCargoBatch(db,session,(await readJson(request)).payload.code))
    if(url.pathname==='/api/mobile/cargo-batches/read'&&request.method==='POST')return sendJson(response,200,acknowledgeCargo(db,session,(await readJson(request)).payload.id))
    if (request.method === 'GET' && url.pathname === '/api/mobile/unloading-weights/context') return sendJson(response,200,mobileWeightContext({employeeId:session.employeeId,role:session.role}))
    if (request.method === 'POST' && url.pathname === '/api/mobile/unloading-weights/recognize') return sendJson(response,201,await recognizeUnloadingWeight((await readJson(request)).payload,{employeeId:session.employeeId,role:session.role},db,{uploadsRoot:uploadsDir}))
    if (request.method === 'POST' && /^\/api\/mobile\/unloading-weights\/\d+\/confirm$/.test(url.pathname)) return sendJson(response,200,confirmUnloadingWeight(Number(url.pathname.split('/')[4]),(await readJson(request)).payload,{employeeId:session.employeeId,role:session.role}))
    if (request.method === 'GET' && url.pathname === '/api/mobile/cash-float') return sendJson(response,200,mobileCashFloat(session.employeeId))
    if(request.method==='POST'&&url.pathname==='/api/expenses/recognize'){if(!canManageCashFloat(session)&&!mobileCashFloat(session.employeeId).configured)return sendJson(response,403,{error:'Expense access is restricted.'});return sendJson(response,200,await recognizeExpenseReceipt((await readJson(request)).payload.proof,expenseVehicles(db)))}
    if(url.pathname==='/api/sales'||url.pathname.startsWith('/api/sales/')){
      assertSalesAccess(session)
      if(request.method==='GET'&&url.pathname==='/api/sales/prices'){const masters=salesMasters(db);return sendJson(response,200,{items:listSalePrices(db),buyers:masters.buyers,productNames:masters.productNames})}
      if(request.method==='POST'&&url.pathname==='/api/sales/prices')return sendJson(response,200,saveSalePrice((await readJson(request)).payload,session,db))
      if(request.method==='DELETE'&&/^\/api\/sales\/prices\/\d+$/.test(url.pathname))return sendJson(response,200,deleteSalePrice(url.pathname.split('/')[4],session,db))
      if(request.method==='GET'&&url.pathname==='/api/sales')return sendJson(response,200,listSales(Object.fromEntries(url.searchParams),session))
      if(request.method==='POST'&&url.pathname==='/api/sales')return sendJson(response,200,saveSales((await readJson(request)).payload,session,db,{uploadsRoot:uploadsDir}))
      if(request.method==='POST'&&url.pathname==='/api/sales/recognize')return sendJson(response,200,await recognizeSales((await readJson(request)).payload.proof,salesMasters()))
      if(request.method==='GET'&&url.pathname==='/api/sales/export.xlsx'){const file=await exportSales(Object.fromEntries(url.searchParams),session,db,{uploadsRoot:uploadsDir});response.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':`attachment; filename="${billExportFilename('sales',Object.fromEntries(url.searchParams))}.xlsx"`});return response.end(file)}
      if(request.method==='GET'&&/^\/api\/sales\/\d+$/.test(url.pathname))return sendJson(response,200,salesRecord(Number(url.pathname.split('/')[3]),session))
      if(request.method==='GET'&&/^\/api\/sales\/\d+\/photo$/.test(url.pathname)){const proof=salesPhoto(Number(url.pathname.split('/')[3]),session),file=path.resolve(uploadsDir,proof.storage_key);if(!file.startsWith(path.resolve(uploadsDir)+path.sep)||!fs.existsSync(file))return sendJson(response,404,{error:'Proof not found'});response.writeHead(200,{'Content-Type':proof.content_type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});return fs.createReadStream(file).pipe(response)}
    }
    if (request.method === 'POST' && url.pathname === '/api/mobile/cash-float/expenses') return sendJson(response,201,addCashFloatExpense(session.employeeId,(await readJson(request)).payload,{employeeId:session.employeeId,employeeName:session.employeeName,allowPast:false},db,{uploadsRoot:uploadsDir}))
    if(request.method==='POST'&&/^\/api\/mobile\/trips\/\d+\/tomorrow-plan\/(order|check)$/.test(url.pathname)){const parts=url.pathname.split('/');return sendJson(response,200,changeTomorrowPlan(Number(parts[4]),parts[6],(await readJson(request)).payload,{employeeId:session.employeeId,role:session.role}))}
    if (request.method === 'POST' && /^\/api\/mobile\/stops\/\d+\/(trial-reorder|request-date)$/.test(url.pathname)) {const parts=url.pathname.split('/'),payload=(await readJson(request)).payload,context={employeeId:session.employeeId,role:session.role};return sendJson(response,200,parts[5]==='trial-reorder'?reorderDriverStop(Number(parts[4]),payload,context):requestDriverDate(Number(parts[4]),payload,context))}
    if (['GET','POST'].includes(request.method) && /^\/api\/dispatch\/stops\/\d+\/review-change$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const id=Number(url.pathname.split('/')[4]),context={role:session.role,employeeId:session.employeeId,employeeName:session.employeeName};return sendJson(response,200,request.method==='GET'?plannedCustomerReview(id,context):changePlannedCustomer(id,(await readJson(request)).payload,context))}
    if (request.method === 'GET' && url.pathname === '/api/dispatch/date-requests/options') {if(!canApproveDriverDefer(session))return sendJson(response,403,{error:'Supervisor permission required'});return sendJson(response,200,driverDateReviewOptions(url.searchParams.get('date')))}
    if(request.method==='GET'&&/^\/api\/dispatch\/date-requests\/\d+\/repeat-proof$/.test(url.pathname)){
      if(!canApproveDriverDefer(session))return sendJson(response,403,{error:'Supervisor permission required'})
      const proof=db.prepare('SELECT proof,content_type FROM driver_date_repeat_reviews WHERE request_id=?').get(Number(url.pathname.split('/')[4]))
      if(!proof?.proof)return sendJson(response,404,{error:'Proof not found'})
      response.writeHead(200,{'Content-Type':proof.content_type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});return response.end(Buffer.from(proof.proof))
    }
    if(request.method==='GET'&&/^\/api\/dispatch\/date-requests\/\d+\/(proof|evidence)$/.test(url.pathname)){
      const id=Number(url.pathname.split('/')[4]),proof=dateEvidenceForViewer(db,id,session)
      if(url.pathname.endsWith('/evidence'))return sendJson(response,200,{evidence:dateEvidence(db,id)?{...dateEvidence(db,id),systemReview:dateSystemReview(db,id)}:null})
      if(!proof.storage_key)return sendJson(response,404,{error:'Proof not found'})
      const file=path.resolve(uploadsDir,proof.storage_key)
      if(!file.startsWith(path.resolve(uploadsDir)+path.sep)||!fs.existsSync(file))return sendJson(response,404,{error:'Proof not found'})
      response.writeHead(200,{'Content-Type':proof.content_type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});return fs.createReadStream(file).pipe(response)
    }
    if (request.method === 'POST' && /^\/api\/dispatch\/date-requests\/\d+\/owner-approve$/.test(url.pathname)) {return sendJson(response,200,ownerApproveDate(Number(url.pathname.split('/')[4]),session))}
    if (request.method === 'GET' && url.pathname === '/api/dispatch/date-requests/pending') {if(!canApproveDriverDefer(session))return sendJson(response,403,{error:'Supervisor permission required'});return sendJson(response,200,{items:listDriverDateRequests().map(item=>({...item,systemReview:dateSystemReview(db,item.id),canDirectApprove:canDirectApproveDate(db,session)}))})}
    if (request.method === 'POST' && /^\/api\/dispatch\/date-requests\/\d+\/(approve|reject)$/.test(url.pathname)) {if(!canApproveDriverDefer(session))return sendJson(response,403,{error:'Supervisor permission required'});const parts=url.pathname.split('/');return sendJson(response,200,reviewDateWithSystemChange(Number(parts[4]),parts[5]==='approve'?'approved':'rejected',(await readJson(request)).payload,session))}
    if (request.method === 'POST' && /^\/api\/mobile\/trips\/\d+\/start$/.test(url.pathname)) return sendJson(response,200,startDriverTrip(Number(url.pathname.split('/')[4]),{employeeId:session.employeeId,role:session.role}))
    if (request.method === 'POST' && /^\/api\/mobile\/stops\/\d+\/arrive$/.test(url.pathname)) return sendJson(response,200,arriveAtStop(Number(url.pathname.split('/')[4]),(await readJson(request)).payload,{employeeId:session.employeeId,role:session.role,remoteArrivalTestMode:isArrivalTestMode()}))
    if (request.method === 'POST' && /^\/api\/mobile\/stops\/\d+\/defer$/.test(url.pathname)) return sendJson(response,200,deferDriverStop(Number(url.pathname.split('/')[4]),(await readJson(request)).payload,{employeeId:session.employeeId,role:session.role}))
    if(/^\/api\/mobile\/stops\/\d+\/previous-credit$/.test(url.pathname)){
      const id=Number(url.pathname.split('/')[4]),ctx={employeeId:session.employeeId,role:session.role,priorClose:true}
      if(request.method==='GET')return sendJson(response,200,getPurchaseBilling(id,ctx))
      if(request.method==='POST')return sendJson(response,200,completePriorCreditBill(id,(await readJson(request)).payload,ctx))
    }
    if (request.method === 'GET' && /^\/api\/mobile\/stops\/\d+\/billing$/.test(url.pathname)) return sendJson(response,200,getPurchaseBilling(Number(url.pathname.split('/')[4]),{employeeId:session.employeeId,role:session.role}))
    if (request.method === 'POST' && /^\/api\/mobile\/stops\/\d+\/bills$/.test(url.pathname)) return sendJson(response,201,createPurchaseBill(Number(url.pathname.split('/')[4]),(await readJson(request)).payload,{employeeId:session.employeeId,role:session.role}))
    if (request.method === 'POST' && /^\/api\/mobile\/stops\/\d+\/payment-proof$/.test(url.pathname)) return sendJson(response,201,uploadPurchasePaymentProof(Number(url.pathname.split('/')[4]),(await readJson(request)).payload,{employeeId:session.employeeId,role:session.role},db,{uploadsRoot:uploadsDir}))
    if (request.method === 'POST' && /^\/api\/mobile\/stops\/\d+\/complete$/.test(url.pathname)) return sendJson(response,200,completeDriverStop(Number(url.pathname.split('/')[4]),{employeeId:session.employeeId,role:session.role}))
    if (request.method === 'POST' && /^\/api\/mobile\/stops\/\d+\/no-goods-notice$/.test(url.pathname)) return sendJson(response,200,submitNoGoodsNotice(Number(url.pathname.split('/')[4]),(await readJson(request)).payload,{employeeId:session.employeeId,role:session.role},db,{uploadsRoot:uploadsDir}))
    if (request.method === 'POST' && /^\/api\/no-goods-notices\/\d+\/restore$/.test(url.pathname)) return sendJson(response,200,restoreNoGoodsNotice(Number(url.pathname.split('/')[3]),(await readJson(request)).payload,{employeeId:session.employeeId,employeeName:session.employeeName,role:session.role}))
    if (request.method === 'GET' && /^\/api\/no-goods-notices\/\d+\/photo$/.test(url.pathname)) {const proof=noGoodsNoticePhoto(Number(url.pathname.split('/')[3]),{employeeId:session.employeeId,role:session.role}),file=path.resolve(uploadsDir,proof.storage_key);if(!file.startsWith(path.resolve(uploadsDir)+path.sep)||!fs.existsSync(file))return sendJson(response,404,{error:'Proof not found'});response.writeHead(200,{'Content-Type':proof.content_type,'Cache-Control':'private, no-store'});return fs.createReadStream(file).pipe(response)}
    if (request.method === 'POST' && /^\/api\/mobile\/stops\/\d+\/no-goods$/.test(url.pathname)) return sendJson(response,200,recordNoGoods(Number(url.pathname.split('/')[4]),(await readJson(request)).payload,{employeeId:session.employeeId,role:session.role},db,{uploadsRoot:uploadsDir}))
    if (request.method === 'POST' && /^\/api\/mobile\/trips\/\d+\/complete$/.test(url.pathname)) return sendJson(response,200,completeDriverTrip(Number(url.pathname.split('/')[4]),{employeeId:session.employeeId,role:session.role}))
    if(/^\/api\/mobile\/trips\/\d+\/work-close$/.test(url.pathname)){
      const id=Number(url.pathname.split('/')[4])
      if(request.method==='GET')return sendJson(response,200,getWorkClose(id,session))
      if(request.method==='POST')return sendJson(response,200,requestWorkClose(id,(await readJson(request)).payload,session))
    }
    if(/^\/api\/dispatch\/work-close\/\d+\/stops\/\d+\/collection$/.test(url.pathname)){
      const parts=url.pathname.split('/'),requestId=Number(parts[4]),stopId=Number(parts[6])
      if(request.method==='GET')return sendJson(response,200,getWorkCloseCollection(requestId,stopId,session))
      if(request.method==='POST')return sendJson(response,200,confirmWorkCloseCollection(requestId,stopId,(await readJson(request)).payload,session))
    }
    if(request.method==='GET'&&url.pathname==='/api/dispatch/work-close')return sendJson(response,200,{items:listWorkClose(session),history:listWorkCloseHistory(session,db,{all:url.searchParams.get('scope')==='all'}),targets:workCloseTargets(session),unreported:outstandingClosures(db,kuchingDate())})
    if(request.method==='POST'&&/^\/api\/dispatch\/work-close\/\d+$/.test(url.pathname))return sendJson(response,200,reviewWorkClose(Number(url.pathname.split('/')[4]),(await readJson(request)).payload,session))
    if(request.method==='GET'&&url.pathname==='/api/dispatch/trip-exceptions')return sendJson(response,200,listTripExceptions(url.searchParams.get('date'),session))
    if(request.method==='POST'&&/^\/api\/dispatch\/trip-exceptions\/(stops|trips)\/\d+\/(cancel|complete)$/.test(url.pathname)){
      const parts=url.pathname.split('/'),payload=(await readJson(request)).payload
      if(parts[4]==='stops'&&parts[6]==='cancel')return sendJson(response,200,cancelExceptionStop(Number(parts[5]),payload,session))
      if(parts[4]==='trips'&&parts[6]==='complete')return sendJson(response,200,completeExceptionTrip(Number(parts[5]),payload,session))
      return sendJson(response,404,{error:'Not found'})
    }
    if (request.method === 'GET' && url.pathname === '/api/dispatch/defer-requests/pending') {if(!canApproveDriverDefer(session))return sendJson(response,403,{error:'Only a supervisor can view return-later requests.'});return sendJson(response,200,{items:listPendingDeferRequests()})}
    if (request.method === 'POST' && /^\/api\/dispatch\/defer-requests\/\d+\/(approve|reject)$/.test(url.pathname)) {if(!canApproveDriverDefer(session))return sendJson(response,403,{error:'Only a supervisor can decide a return-later request.'});const parts=url.pathname.split('/'),payload=(await readJson(request)).payload;return sendJson(response,200,decideDeferRequest(Number(parts[4]),parts[5]==='approve'?'approved':'rejected',{employeeId:session.employeeId,employeeName:session.employeeName,role:session.role,reason:payload.reason}))}
    if (request.method === 'GET' && /^\/api\/driver-no-goods\/\d+\/photo$/.test(url.pathname)) {const proof=noGoodsProofForViewer(db,Number(url.pathname.split('/')[3]),session);if(!proof)return sendJson(response,404,{error:'No Goods proof not found'});const file=path.resolve(uploadsDir,proof.storage_key),root=path.resolve(uploadsDir)+path.sep;if(!file.startsWith(root)||!fs.existsSync(file))return sendJson(response,404,{error:'No Goods proof not found'});response.writeHead(200,{'Content-Type':proof.content_type,'Cache-Control':'private, no-store'});return fs.createReadStream(file).pipe(response)}
    if (request.method === 'GET' && /^\/api\/purchase-payment-proofs\/\d+\/photo$/.test(url.pathname)) {const proof=purchasePaymentProofFile(Number(url.pathname.split('/')[3]));if(!proof)return sendJson(response,404,{error:'Payment proof not found'});const privileged=canViewPurchaseBills(session),own=Number(proof.driver_employee_id)===Number(session.employeeId);if(!privileged&&!own)return sendJson(response,403,{error:'You do not have permission to view this proof.'});const file=path.resolve(uploadsDir,proof.storage_key),root=path.resolve(uploadsDir)+path.sep;if(!file.startsWith(root)||!fs.existsSync(file))return sendJson(response,404,{error:'Payment proof not found'});response.writeHead(200,{'Content-Type':proof.content_type,'Cache-Control':'private, no-store'});return fs.createReadStream(file).pipe(response)}
    if (request.method === 'GET' && url.pathname === '/api/bill-voids') return sendJson(response,200,listBillVoids(Object.fromEntries(url.searchParams),session))
    if (request.method === 'POST' && /^\/api\/bill-voids\/\d+\/request$/.test(url.pathname)) return sendJson(response,201,requestBillVoid(Number(url.pathname.split('/')[3]),(await readJson(request)).payload,session))
    if (request.method === 'POST' && /^\/api\/bill-voids\/\d+\/(approve|reject)$/.test(url.pathname)) return sendJson(response,200,decideBillVoid(Number(url.pathname.split('/')[3]),url.pathname.endsWith('/approve')?'approved':'rejected',(await readJson(request)).payload,session))
    if (request.method === 'GET' && /^\/api\/bill-voids\/\d+\/replacement$/.test(url.pathname)) return sendJson(response,200,getReplacementBilling(Number(url.pathname.split('/')[3]),session))
    if (request.method === 'POST' && /^\/api\/bill-voids\/\d+\/replacement$/.test(url.pathname)) return sendJson(response,201,reissuePurchaseBill(Number(url.pathname.split('/')[3]),(await readJson(request)).payload,session))
    if (request.method === 'POST' && /^\/api\/bill-voids\/\d+\/replacement-proof$/.test(url.pathname)) return sendJson(response,201,uploadReplacementProof(Number(url.pathname.split('/')[3]),(await readJson(request)).payload,session,db,{uploadsRoot:uploadsDir}))
    if(request.method==='GET'&&url.pathname==='/api/purchase-bills/backfill-options')return sendJson(response,200,purchaseBackfillOptions(url.searchParams.get('date')||'',session,db))
    if(request.method==='POST'&&url.pathname==='/api/purchase-bills/backfill')return sendJson(response,201,createBackfillPurchase((await readJson(request)).payload,session,db))
    if (/^\/api\/purchase-bills\/\d+\/admin-correction$/.test(url.pathname)) {const id=Number(url.pathname.split('/')[3]);if(request.method==='GET')return sendJson(response,200,getPurchaseCorrection(id,session,db));if(request.method==='POST')return sendJson(response,200,correctPurchaseBill(id,(await readJson(request)).payload,session,db));return sendJson(response,405,{error:'Method not allowed'})}
    if (request.method === 'GET' && url.pathname === '/api/purchase-bills') {if(!canViewPurchaseBills(session))return sendJson(response,403,{error:'Purchase Bill archive access is restricted to office staff.'});return sendJson(response,200,{...listPurchaseBillArchive(Object.fromEntries(url.searchParams)),canBackfill:canBackfillPurchase(session),canAdminCorrect:isFullAdministrator(db,session)})}
    if (request.method === 'GET' && url.pathname === '/api/purchase-bills/export.xlsx') {if(!canViewPurchaseBills(session))return sendJson(response,403,{error:'Purchase Bill archive access is restricted to office staff.'});const file=await purchaseBillsWorkbook(Object.fromEntries(url.searchParams),db,{uploadsRoot:uploadsDir});response.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Length':file.buffer.length,'Content-Disposition':`attachment; filename="${billExportFilename('purchases',Object.fromEntries(url.searchParams))}.xlsx"`,'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'});return response.end(file.buffer)}
    if (request.method === 'GET' && /^\/api\/purchase-bills\/proofs\/\d+$/.test(url.pathname)) {if(!canViewPurchaseBills(session))return sendJson(response,403,{error:'Purchase Bill archive access is restricted to office staff.'});const proof=purchasePaymentProofFile(Number(url.pathname.split('/').at(-1)));if(!proof)return sendJson(response,404,{error:'Payment proof not found'});const file=path.resolve(uploadsDir,proof.storage_key),root=path.resolve(uploadsDir)+path.sep;if(!file.startsWith(root)||!fs.existsSync(file))return sendJson(response,404,{error:'Payment proof not found'});response.writeHead(200,{'Content-Type':proof.content_type,'Content-Disposition':'inline','X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'});return fs.createReadStream(file).pipe(response)}
    if (/^\/api\/expenses\/(?:employee|admin)-\d+\/admin-correction$/.test(url.pathname)) {const key=url.pathname.split('/')[3];if(request.method==='GET')return sendJson(response,200,getAdminExpenseCorrection(db,session,key));if(request.method==='POST')return sendJson(response,200,correctAdminExpense(db,session,key,(await readJson(request)).payload));return sendJson(response,405,{error:'Method not allowed'})}
    if (/^\/api\/expenses\/(?:employee|admin)-\d+\/photos$/.test(url.pathname)) {
      const key=url.pathname.split('/')[3]
      if(request.method==='GET')return sendJson(response,200,readExpensePhotos(db,session,key))
      if(request.method==='POST')return sendJson(response,200,correctExpensePhotos(db,session,key,(await readJson(request)).payload,{uploadsRoot:uploadsDir}))
      return sendJson(response,405,{error:'Method not allowed'})
    }
    const photoHistory=/^\/api\/expenses\/((?:employee|admin)-\d+)\/photos\/history\/([1-9]\d*)\/(before|after)\/(proof|paymentProof)$/.exec(url.pathname)
    if(request.method==='GET'&&photoHistory){
      const proof=expensePhotoHistoryFile(db,session,...photoHistory.slice(1))
      if(!proof)return sendJson(response,404,{error:'Expense receipt not found'})
      const file=path.resolve(uploadsDir,proof.storageKey),root=path.resolve(uploadsDir)+path.sep
      if(!file.startsWith(root)||!fs.existsSync(file))return sendJson(response,404,{error:'Expense receipt not found'})
      response.writeHead(200,{'Content-Type':proof.contentType,'Content-Disposition':'inline','X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'})
      return fs.createReadStream(file).pipe(response)
    }
    if (request.method === 'GET' && url.pathname === '/api/expenses') {if(!canManageCashFloat(session))return sendJson(response,403,{error:'Expense Records access is restricted to office staff.'});return sendJson(response,200,{...listExpenseRecords(Object.fromEntries(url.searchParams)),canCorrect:canCorrectExpense(db,session),canAdminCorrect:isFullAdministrator(db,session),canEditPhotos:canEditExpensePhotos(db,session)})}
    if(request.method==='GET'&&url.pathname==='/api/expense-corrections')return sendJson(response,200,expenseCorrectionCenter(db,session,url.searchParams.get('q')||''))
    if(request.method==='POST'&&/^\/api\/expense-corrections\/\d+\/(approve|reject)$/.test(url.pathname)){const p=url.pathname.split('/');return sendJson(response,200,decideExpenseCorrection(db,session,Number(p[3]),p[4],(await readJson(request)).payload))}
    if (/^\/api\/expenses\/(?:employee|admin)-\d+\/corrections$/.test(url.pathname)){const key=url.pathname.split('/')[3];if(request.method==='GET')return sendJson(response,200,expenseCorrectionHistory(db,session,key));if(request.method==='POST')return sendJson(response,200,requestExpenseCorrection(db,session,key,(await readJson(request)).payload));return sendJson(response,405,{error:'Method not allowed'})}
    if (request.method === 'POST' && url.pathname === '/api/expenses') {if(!canManageCashFloat(session))return sendJson(response,403,{error:'Expense Records management is restricted to office staff.'});const payload=(await readJson(request)).payload,context={employeeId:session.employeeId,employeeName:session.employeeName};return sendJson(response,201,payload.expenseType==='admin'?addAdminExpense(payload,context,db,{uploadsRoot:uploadsDir}):addCashFloatExpense(Number(payload.employeeId),payload,context,db,{uploadsRoot:uploadsDir}))}
    if (request.method === 'GET' && url.pathname === '/api/expenses/export.xlsx') {if(!canManageCashFloat(session))return sendJson(response,403,{error:'Expense Records access is restricted to office staff.'});const buffer=await expenseRecordsWorkbook(Object.fromEntries(url.searchParams),db,{uploadsRoot:uploadsDir,requestId});response.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Length':buffer.length,'Content-Disposition':`attachment; filename="${billExportFilename('expenses',Object.fromEntries(url.searchParams))}.xlsx"`,'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'});return response.end(buffer)}
    if (request.method === 'GET' && /^\/api\/expenses\/(?:employee|admin)-\d+\/(?:receipt|payment-proof)$/.test(url.pathname)) {if(!canManageCashFloat(session))return sendJson(response,403,{error:'Expense Records access is restricted to office staff.'});const proof=expenseReceiptFile(url.pathname.split('/')[3],db,url.pathname.split('/')[4]);if(!proof)return sendJson(response,404,{error:'Expense receipt not found'});const file=path.resolve(uploadsDir,proof.storageKey),root=path.resolve(uploadsDir)+path.sep;if(!file.startsWith(root)||!fs.existsSync(file))return sendJson(response,404,{error:'Expense receipt not found'});response.writeHead(200,{'Content-Type':proof.contentType,'Content-Disposition':'inline','X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'});return fs.createReadStream(file).pipe(response)}
    if(request.method==='GET'&&url.pathname==='/api/cash-floats/daily/export.xlsx'){if(!canManageCashFloat(session))return sendJson(response,403,{error:'Cash Float access is restricted to office staff.'});const buffer=await cashDailyWorkbook(db,Object.fromEntries(url.searchParams));response.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Length':buffer.length,'Content-Disposition':'attachment; filename="KCS_Daily_Cash_Spending.xlsx"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});return response.end(buffer)}
    if(request.method==='GET'&&url.pathname==='/api/cash-floats/daily'){if(!canManageCashFloat(session))return sendJson(response,403,{error:'Cash Float access is restricted to office staff.'});return sendJson(response,200,dailyEmployeeSpending(db,url.searchParams.get('month')))}
    if (request.method === 'GET' && url.pathname === '/api/cash-floats') {if(!canManageCashFloat(session))return sendJson(response,403,{error:'Cash Float access is restricted to office staff.'});return sendJson(response,200,listCashFloatAccounts(Object.fromEntries(url.searchParams)))}
    if (request.method === 'GET' && url.pathname === '/api/cash-floats/employees') {if(!canManageCashFloat(session))return sendJson(response,403,{error:'Cash Float access is restricted to office staff.'});return sendJson(response,200,listCashFloatEmployees())}
    if (request.method === 'PUT' && url.pathname === '/api/cash-floats/employees') {if(!canManageCashFloat(session))return sendJson(response,403,{error:'Cash Float management is restricted to office staff.'});return sendJson(response,200,setCashFloatEmployees((await readJson(request)).payload.employeeIds,{employeeId:session.employeeId,employeeName:session.employeeName}))}
    if (request.method === 'GET' && url.pathname === '/api/cash-floats/transactions') {if(!canManageCashFloat(session))return sendJson(response,403,{error:'Cash Float access is restricted to office staff.'});return sendJson(response,200,listCashFloatTransactions(Object.fromEntries(url.searchParams)))}
    if (request.method === 'GET' && url.pathname === '/api/cash-floats/alerts') {if(!canManageCashFloat(session))return sendJson(response,403,{error:'Cash Float access is restricted to office staff.'});return sendJson(response,200,listCashFloatAlerts())}
    if (request.method === 'GET' && url.pathname === '/api/cash-floats/export.xlsx') {if(!canManageCashFloat(session))return sendJson(response,403,{error:'Cash Float access is restricted to office staff.'});const buffer=await cashFloatWorkbook(Object.fromEntries(url.searchParams));response.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Length':buffer.length,'Content-Disposition':'attachment; filename="KCS_Cash_Float.xlsx"','X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'});return response.end(buffer)}
    if (request.method === 'GET' && /^\/api\/cash-floats\/proofs\/\d+$/.test(url.pathname)) {if(!canManageCashFloat(session))return sendJson(response,403,{error:'Cash Float access is restricted to office staff.'});const proof=cashFloatProofFile(Number(url.pathname.split('/').at(-1)));if(!proof)return sendJson(response,404,{error:'Cash Float proof not found'});const file=path.resolve(uploadsDir,proof.storageKey),root=path.resolve(uploadsDir)+path.sep;if(!file.startsWith(root)||!fs.existsSync(file))return sendJson(response,404,{error:'Cash Float proof not found'});response.writeHead(200,{'Content-Type':proof.contentType,'Content-Disposition':'inline','X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'});return fs.createReadStream(file).pipe(response)}
    if (request.method === 'PATCH' && /^\/api\/cash-floats\/\d+$/.test(url.pathname)) {if(!canManageCashFloat(session))return sendJson(response,403,{error:'Cash Float management is restricted to office staff.'});return sendJson(response,200,configureCashFloat(Number(url.pathname.split('/')[3]),(await readJson(request)).payload,{employeeId:session.employeeId,employeeName:session.employeeName}))}
    if (request.method === 'POST' && /^\/api\/cash-floats\/\d+\/top-ups$/.test(url.pathname)) {if(!canManageCashFloat(session))return sendJson(response,403,{error:'Cash Float management is restricted to office staff.'});return sendJson(response,201,addCashFloatTopUp(Number(url.pathname.split('/')[3]),(await readJson(request)).payload,{employeeId:session.employeeId,employeeName:session.employeeName},db,{uploadsRoot:uploadsDir}))}
    if (request.method === 'POST' && /^\/api\/cash-floats\/\d+\/expenses$/.test(url.pathname)) {if(!canManageCashFloat(session))return sendJson(response,403,{error:'Cash Float management is restricted to office staff.'});return sendJson(response,201,addCashFloatExpense(Number(url.pathname.split('/')[3]),(await readJson(request)).payload,{employeeId:session.employeeId,employeeName:session.employeeName},db,{uploadsRoot:uploadsDir}))}
    if (request.method === 'GET' && /^\/api\/dispatch\/day\/\d{4}-\d{2}-\d{2}\/route\/[1-9]\d*\/unloading$/.test(url.pathname)) {if(!canViewPurchaseBills(session))return sendJson(response,403,{error:'Weight record access is restricted to office staff.'});return sendJson(response,200,routeUnloadingRecords(url.pathname.split('/')[4],Number(url.pathname.split('/')[6])))}
    if(request.method==='GET'&&url.pathname==='/api/unloading-corrections')return sendJson(response,200,unloadingCorrectionCenter(db,session,url.searchParams.get('q')))
    if(/^\/api\/unloading-corrections\/records\/\d+$/.test(url.pathname)){const id=Number(url.pathname.split('/')[4]);if(request.method==='GET')return sendJson(response,200,unloadingCorrectionDetail(db,session,id));if(request.method==='POST')return sendJson(response,201,requestUnloadingCorrection(db,session,id,(await readJson(request)).payload))}
    if(request.method==='POST'&&/^\/api\/unloading-corrections\/\d+\/(approve|reject)$/.test(url.pathname)){const p=url.pathname.split('/');return sendJson(response,200,decideUnloadingCorrection(db,session,Number(p[3]),p[4],(await readJson(request)).payload))}
    if(request.method==='GET'&&['/api/unloading-archive','/api/unloading-archive/export.xlsx'].includes(url.pathname)){
      if(!canViewPurchaseBills(session))return sendJson(response,403,{error:'Unloading archive access is restricted to office staff.'})
      const query=Object.fromEntries(url.searchParams)
      if(url.pathname.endsWith('.xlsx')){const buffer=await unloadingArchiveWorkbook(query);response.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename="KCS_Unloading_Records.xlsx"','Cache-Control':'private, no-store'});return response.end(buffer)}
      return sendJson(response,200,{...listUnloadingArchive(query),canCorrect:canCorrectUnloading(db,session),canManageCargo:['supervisor','operations_admin','owner_admin'].includes(session.role)})
    }
    if (request.method === 'GET' && url.pathname === '/api/unloading-weights') {if(!canViewPurchaseBills(session))return sendJson(response,403,{error:'Weight record access is restricted to office staff.'});return sendJson(response,200,listUnloadingWeights(Object.fromEntries(url.searchParams)))}
    if (request.method === 'GET' && /^\/api\/unloading-weights\/\d+\/photo$/.test(url.pathname)) {if(!canViewPurchaseBills(session))return sendJson(response,403,{error:'Weight record access is restricted to office staff.'});const proof=unloadingWeightPhoto(Number(url.pathname.split('/')[3]));if(!proof)return sendJson(response,404,{error:'Weight ticket not found'});const file=path.resolve(uploadsDir,proof.storageKey),root=path.resolve(uploadsDir)+path.sep;if(!file.startsWith(root)||!fs.existsSync(file))return sendJson(response,404,{error:'Weight ticket not found'});response.writeHead(200,{'Content-Type':proof.contentType,'Content-Disposition':'inline','X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'});return fs.createReadStream(file).pipe(response)}
    if (url.pathname==='/api/mobile/customer-intakes' && ['GET','POST'].includes(request.method)) {const ctx={employeeId:session.employeeId,role:session.role};return sendJson(response,request.method==='POST'?201:200,request.method==='POST'?createIntake((await readJson(request)).payload,ctx):{items:[...listIntakes(ctx),...listExistingPickups(ctx)],trips:intakeTrips(ctx),transfers:listCustomerTransfers(ctx)})}
    if (request.method==='POST' && /^\/api\/mobile\/customer-intakes\/\d+\/cancel$/.test(url.pathname)) return sendJson(response,200,cancelIntake(Number(url.pathname.split('/')[4]),{employeeId:session.employeeId,role:session.role}))
    if (request.method==='GET' && url.pathname==='/api/customer-intakes') return sendJson(response,200,{items:listIntakes(session,db,{review:true,history:url.searchParams.get('history')==='true',exportAll:url.searchParams.get('export')==='true'})})
    if (request.method==='GET' && url.pathname==='/api/customer-intakes/matches') return sendJson(response,200,{items:intakeMatchOptions(url.searchParams.get('search'),session)})
    if (request.method==='POST' && /^\/api\/customer-intakes\/\d+\/review$/.test(url.pathname)) return sendJson(response,200,reviewIntake(Number(url.pathname.split('/')[3]),(await readJson(request)).payload,session))
    if (request.method==='GET' && url.pathname==='/api/mobile/customer-pickup-search') return sendJson(response,200,{items:searchPickupCustomers(url.searchParams.get('search'),session)})
    if (request.method==='GET' && url.pathname==='/api/mobile/customer-pickup-details') return sendJson(response,200,pickupCustomerDetails(url.searchParams.get('branchId'),session))
    if (request.method==='POST' && url.pathname==='/api/mobile/customer-pickups') return sendJson(response,200,collectExistingCustomer((await readJson(request)).payload,session))
    if(request.method==='GET'&&/^\/api\/notices\/\d+\/photos\/\d+$/.test(url.pathname)){const parts=url.pathname.split('/'),photo=noticePhoto(parts[3],parts[5],session);response.writeHead(200,{'Content-Type':'image/jpeg','Content-Length':photo.length,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});return response.end(photo)}
    if(request.method==='GET'&&url.pathname==='/api/notices/recipients')return sendJson(response,200,{items:noticeRecipients(session)})
    if(request.method==='GET'&&url.pathname==='/api/notices')return sendJson(response,200,{items:noticeManagement(session)})
    if(request.method==='POST'&&url.pathname==='/api/notices/translate')return sendJson(response,200,await translateNotice((await readJson(request)).payload,session))
    if(request.method==='POST'&&url.pathname==='/api/notices')return sendJson(response,201,publishNotice((await readJson(request)).payload,session))
    if(request.method==='GET'&&/^\/api\/notices\/\d+\/receipts$/.test(url.pathname))return sendJson(response,200,{items:noticeReadStatus(Number(url.pathname.split('/')[3]),session)})
    if(request.method==='GET'&&url.pathname==='/api/mobile/guide')return sendJson(response,200,driverGuideStatus(session))
    if(request.method==='POST'&&url.pathname==='/api/mobile/guide/read')return sendJson(response,200,acknowledgeDriverGuide((await readJson(request)).payload,session))
    if(request.method==='GET'&&url.pathname==='/api/mobile/notices')return sendJson(response,200,{items:employeeNotices(session)})
    if(request.method==='POST'&&/^\/api\/mobile\/notices\/\d+\/read$/.test(url.pathname))return sendJson(response,200,acknowledgeNotice(Number(url.pathname.split('/')[4]),session))
    if(request.method==='POST'&&/^\/api\/mobile\/stops\/\d+\/gps-release$/.test(url.pathname))return sendJson(response,200,requestGpsRelease(Number(url.pathname.split('/')[4]),(await readJson(request)).payload,session))
    if(request.method==='GET'&&url.pathname==='/api/gps-releases')return sendJson(response,200,{items:listGpsReleases(session)})
    if(request.method==='POST'&&/^\/api\/gps-releases\/\d+\/review$/.test(url.pathname))return sendJson(response,200,reviewGpsRelease(Number(url.pathname.split('/')[3]),(await readJson(request)).payload,session))
    if(request.method==='GET'&&url.pathname==='/api/driver-arrangements')return sendJson(response,200,{items:listArrangementRequests(session)})
    if(request.method==='POST'&&/^\/api\/driver-arrangements\/\d+\/review$/.test(url.pathname))return sendJson(response,200,reviewArrangementRequest(Number(url.pathname.split('/')[3]),(await readJson(request)).payload,session))
    if(request.method==='GET'&&/^\/api\/driver-arrangements\/\d+\/photo$/.test(url.pathname)){const proof=arrangementProof(Number(url.pathname.split('/')[3]),session),file=path.resolve(uploadsDir,proof.storage_key);if(!file.startsWith(path.resolve(uploadsDir)+path.sep)||!fs.existsSync(file))return sendJson(response,404,{error:'Proof not found'});response.writeHead(200,{'Content-Type':proof.content_type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});return fs.createReadStream(file).pipe(response)}
    if (request.method==='GET' && url.pathname==='/api/customer-transfers') return sendJson(response,200,{items:listCustomerTransfers(session,db,{review:true})})
    if (request.method==='POST' && /^\/api\/customer-transfers\/\d+\/review$/.test(url.pathname)) return sendJson(response,200,reviewCustomerTransfer(Number(url.pathname.split('/')[3]),(await readJson(request)).payload,session))
    if (request.method === 'GET' && url.pathname === '/api/mobile/branch-search') {const search=String(url.searchParams.get('search')||'').trim(),q=`%${search}%`;const items=db.prepare(`SELECT b.jodoo_branch_id branchId,b.branch_name branchName,c.name customerName,b.address,CASE WHEN b.latitude BETWEEN -90 AND 90 AND b.longitude BETWEEN -180 AND 180 AND NOT(b.latitude=0 AND b.longitude=0) THEN 1 ELSE 0 END hasOfficialGps,(SELECT verification_status FROM temporary_locations t WHERE t.branch_id=b.id ORDER BY t.id DESC LIMIT 1) temporaryGpsStatus FROM branches b LEFT JOIN customers c ON c.id=b.customer_id WHERE ?<>'' AND (b.jodoo_branch_id LIKE ? OR b.branch_name LIKE ? OR c.name LIKE ?) ORDER BY c.name,b.branch_name LIMIT 30`).all(search,q,q,q);return sendJson(response,200,{items})}
    if (request.method === 'GET' && url.pathname === '/api/mobile/submissions') return sendJson(response,200,{items:listTemporaryLocations({employeeId:session.employeeId})})
    if (request.method === 'POST' && url.pathname === '/api/mobile/temporary-customers') {const payload=(await readJson(request)).payload;if(payload.existingBranchId){const b=pickupCustomerDetails(payload.existingBranchId,session);Object.assign(payload,{existingBranchId:b.id,temporaryCustomerName:b.name,phone:b.phone,contactPerson:b.contactPerson,whatsapp:b.whatsapp,address:b.address,temporaryLatitude:b.latitude,temporaryLongitude:b.longitude,locationLink:b.latitude!=null&&b.longitude!=null?`https://www.google.com/maps?q=${b.latitude},${b.longitude}`:null,locationSource:'Existing Customer',accuracyM:null,deviceCapturedAt:null})}return sendJson(response,201,createSpecialRequest({...payload,employeeId:session.employeeId,requestType:'potential_new',createdBy:session.employeeName,requestedCollectionDate:payload.requestedCollectionDate||kuchingDate(),status:'awaiting_supervisor'}))}
    if (request.method === 'GET' && url.pathname === '/api/gps-migration/template') return sendJson(response,200,gpsMigrationTemplate())
    if (request.method === 'GET' && url.pathname === '/api/gps-migration/batches') return sendJson(response,200,{items:listGpsMigrationBatches()})
    if (request.method === 'GET' && /^\/api\/gps-migration\/batches\/\d+$/.test(url.pathname)) return sendJson(response,200,getGpsMigrationBatch(Number(url.pathname.split('/').at(-1))))
    if (request.method === 'POST' && url.pathname === '/api/gps-migration/preview') return sendJson(response,200,previewGpsMigration((await readJson(request)).payload,session.username))
    if (request.method === 'POST' && /^\/api\/gps-migration\/batches\/\d+\/commit$/.test(url.pathname)) return sendJson(response,200,commitGpsMigration(Number(url.pathname.split('/')[4]),session.username))
    if (request.method === 'POST' && /^\/api\/gps-migration\/rows\/\d+\/resolve$/.test(url.pathname)) return sendJson(response,200,resolveGpsMigrationRow(Number(url.pathname.split('/')[4]),(await readJson(request)).payload,session.username))
    if (request.method === 'GET' && url.pathname === '/api/system/status') return sendJson(response, 200, { ...getSystemStatus(), integrations: { jodoo: getJodooIntegrationStatus() } })
    if (request.method === 'GET' && url.pathname === '/api/integrations/jodoo/status') return sendJson(response, 200, getJodooIntegrationStatus())
    if (request.method === 'GET' && url.pathname === '/api/dashboard/summary') return sendJson(response, 200, dashboardSummary())
    if (request.method === 'GET' && url.pathname === '/api/materials') return sendJson(response,200,{items:listMaterials({includeInactive:url.searchParams.get('includeInactive')==='true'})})
    if (request.method === 'GET' && url.pathname === '/api/material-categories') return sendJson(response,200,listCategories())
    if (request.method === 'POST' && url.pathname === '/api/material-categories') {if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'Material management permission is required.'});return sendJson(response,201,createCategory({...((await readJson(request)).payload),changedBy:session.employeeName}))}
    if (request.method === 'POST' && /^\/api\/material-categories\/\d+\/products$/.test(url.pathname)) {if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'Material management permission is required.'});const categoryId=Number(url.pathname.split('/')[3]),payload=(await readJson(request)).payload;return sendJson(response,201,createProduct(categoryId,{...payload,changedBy:session.employeeName}))}
    if (request.method === 'GET' && /^\/api\/material-categories\/\d+$/.test(url.pathname)) return sendJson(response,200,getCategory(Number(url.pathname.split('/').at(-1))))
    if (request.method === 'PATCH' && /^\/api\/material-categories\/\d+$/.test(url.pathname)) {if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'Material management permission is required.'});return sendJson(response,200,updateCategory(Number(url.pathname.split('/').at(-1)),{...((await readJson(request)).payload),changedBy:session.employeeName}))}
    if (request.method === 'POST' && url.pathname === '/api/material-categories/move-products/preview') {if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'Material management permission is required.'});const payload=(await readJson(request)).payload;return sendJson(response,200,previewMoveProducts(payload.sourceCategoryId,payload.targetCategoryId,payload.productIds))}
    if (request.method === 'POST' && url.pathname === '/api/material-categories/move-products') {if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'Material management permission is required.'});const payload=(await readJson(request)).payload;return sendJson(response,200,moveProductsCategory(payload.sourceCategoryId,payload.targetCategoryId,payload.productIds,{...payload,changedBy:session.employeeName}))}
    if (request.method === 'GET' && /^\/api\/material-products\/\d+$/.test(url.pathname)) return sendJson(response,200,getProduct(Number(url.pathname.split('/').at(-1))))
    if (request.method === 'POST' && /^\/api\/material-products\/\d+\/price-groups$/.test(url.pathname)) {if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'Price management permission is required.'});const productId=Number(url.pathname.split('/')[3]),payload=(await readJson(request)).payload;return sendJson(response,201,createProductPriceGroup(productId,{...payload,changedBy:session.employeeName}))}
    if (request.method === 'PATCH' && /^\/api\/material-products\/\d+\/category$/.test(url.pathname)) {if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'Material management permission is required.'});const payload=(await readJson(request)).payload;return sendJson(response,200,moveProductCategory(Number(url.pathname.split('/')[3]),Number(payload.categoryId),{...payload,changedBy:session.employeeName}))}
    if (request.method === 'GET' && /^\/api\/product-price-groups\/\d+$/.test(url.pathname)) return sendJson(response,200,getPriceGroup(Number(url.pathname.split('/').at(-1))))
    if (request.method === 'POST' && url.pathname === '/api/product-price-groups/move-customers') {if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'Price management permission is required.'});const payload=(await readJson(request)).payload;return sendJson(response,200,moveProductCustomers(payload.sourceGroupId,payload.targetGroupId,payload.assignments,{...payload,changedBy:session.employeeName}))}
    if (request.method === 'POST' && (url.pathname === '/api/product-price-groups/move-branches' || /^\/api\/product-price-groups\/\d+\/assign-branches$/.test(url.pathname))) return sendJson(response,410,{error:'Branch price assignments are legacy read-only data. Manage pricing on the Customer.'})
    if (request.method === 'PATCH' && /^\/api\/product-price-groups\/\d+\/price$/.test(url.pathname)) {if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'Price management permission is required.'});const payload=(await readJson(request)).payload;return sendJson(response,200,changeProductGroupPrice(Number(url.pathname.split('/')[3]),{...payload,changedBy:session.employeeName}))}
    if (request.method === 'POST' && /^\/api\/material-management\/(category|product|priceGroup)\/\d+\/(archive|hide)$/.test(url.pathname)) {if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'Material management permission is required.'});const parts=url.pathname.split('/'),payload=(await readJson(request)).payload;return sendJson(response,200,setEntityVisibility(parts[3],Number(parts[4]),parts[5],{...payload,changedBy:session.employeeName}))}
    if (request.method === 'GET' && /^\/api\/material-management\/(category|product|priceGroup)\/\d+\/preview$/.test(url.pathname)) {const parts=url.pathname.split('/');return sendJson(response,200,entityPreview(parts[3],Number(parts[4])))}
    if (request.method === 'DELETE' && /^\/api\/material-management\/(category|product|priceGroup)\/\d+$/.test(url.pathname)) {if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'Material management permission is required.'});const parts=url.pathname.split('/'),payload=(await readJson(request)).payload;return sendJson(response,200,deleteEntity(parts[3],Number(parts[4]),{...payload,changedBy:session.employeeName}))}
    if (request.method === 'POST' && url.pathname === '/api/material-management/merge') {if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'Material management permission is required.'});const payload=(await readJson(request)).payload;return sendJson(response,200,mergeEntities(payload.entityType,Number(payload.sourceId),Number(payload.targetId),{...payload,changedBy:session.employeeName}))}
    if (request.method === 'GET' && url.pathname === '/api/material-issues') return sendJson(response,200,materialIssueReport(db))
    if (request.method === 'GET' && /^\/api\/branch-products\/[^/]+$/.test(url.pathname)) return sendJson(response,200,{items:listBranchProducts(decodeURIComponent(url.pathname.split('/').at(-1)),db)})
    if (request.method === 'GET' && /^\/api\/materials\/\d+$/.test(url.pathname)) {const item=getMaterial(Number(url.pathname.split('/').at(-1)));return item?sendJson(response,200,item):sendJson(response,404,{error:'Material not found'})}
    if (request.method === 'POST' && url.pathname === '/api/materials') {if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'没有 Material 管理权限'});return sendJson(response,201,createMaterial((await readJson(request)).payload))}
    if (request.method === 'POST' && /^\/api\/materials\/\d+\/price-levels$/.test(url.pathname)) {if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'没有 Price Level 管理权限'});return sendJson(response,201,createPriceLevel(Number(url.pathname.split('/')[3]),{...(await readJson(request)).payload,changedBy:session.employeeName||session.username}))}
    if (request.method === 'PATCH' && /^\/api\/price-levels\/\d+\/status$/.test(url.pathname)) {if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'没有 Price Level 管理权限'});const payload=(await readJson(request)).payload;return sendJson(response,200,setPriceLevelStatus(Number(url.pathname.split('/')[3]),payload.status,{...payload,changedBy:session.employeeName||session.username}))}
    if (request.method === 'POST' && /^\/api\/price-levels\/\d+\/bulk-update$/.test(url.pathname)) {if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'没有批量调价权限'});return sendJson(response,200,bulkUpdatePriceLevel(Number(url.pathname.split('/')[3]),{...(await readJson(request)).payload,changedBy:session.employeeName||session.username}))}
    if(request.method==='PATCH'&&/^\/api\/occ-current-groups\/\d+\/name$/.test(url.pathname)){
      if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'没有价格管理权限'})
      return sendJson(response,200,renameOccPriceGroup(db,Number(url.pathname.split('/')[3]),{...((await readJson(request)).payload),changedBy:session.employeeName||session.username}))
    }
    if(url.pathname==='/api/occ-current-groups/group-special'){
      if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'没有价格管理权限'})
      if(request.method==='GET')return sendJson(response,200,previewOccPriceGrouping(db))
      if(request.method==='POST')return sendJson(response,200,groupOccSpecialPrices(db,{...((await readJson(request)).payload),changedBy:session.employeeName||session.username}))
    }
    if(request.method==='GET'&&url.pathname==='/api/occ-current-groups')return sendJson(response,200,currentOccGroups(db))
    if(request.method==='POST'&&url.pathname==='/api/occ-current-groups/move'){
      if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'没有价格管理权限'})
      return sendJson(response,200,moveCurrentOccCustomers(db,{...((await readJson(request)).payload),changedBy:session.employeeName||session.username}))
    }
    if(request.method==='PATCH'&&/^\/api\/occ-current-groups\/\d+\/price$/.test(url.pathname)){
      if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'没有价格管理权限'})
      return sendJson(response,200,changeCurrentOccPrice(db,Number(url.pathname.split('/')[3]),{...((await readJson(request)).payload),changedBy:session.employeeName||session.username}))
    }
    if (request.method === 'GET' && url.pathname === '/api/occ-price-groups') return sendJson(response,200,listOccPriceGroups())
    if (request.method === 'POST' && url.pathname === '/api/occ-price-groups') {if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'没有OCC价格组管理权限'});return sendJson(response,201,createOccPriceGroup({...((await readJson(request)).payload),changedBy:session.employeeName}))}
    if (request.method === 'PATCH' && /^\/api\/occ-price-groups\/\d+\/status$/.test(url.pathname)) {if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'没有OCC价格组管理权限'});const payload=(await readJson(request)).payload;return sendJson(response,200,setOccPriceGroupStatus(Number(url.pathname.split('/')[3]),payload.status,payload))}
    if (request.method === 'PATCH' && /^\/api\/occ-price-groups\/\d+\/price$/.test(url.pathname)) {if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'没有OCC价格组管理权限'});const payload=(await readJson(request)).payload;return sendJson(response,200,updateOccPriceGroup(Number(url.pathname.split('/')[3]),{...payload,changedBy:session.employeeName}))}
    if (request.method === 'POST' && (/^\/api\/occ-price-groups\/\d+\/assign$/.test(url.pathname) || url.pathname === '/api/occ-price-groups/bulk-transfer')) return sendJson(response,410,{error:'Branch OCC assignments are legacy read-only data. Manage OCC pricing on the Customer.'})
    if (request.method === 'GET' && url.pathname === '/api/master/area-closeout') return sendJson(response,200,areaCloseout())
    if (request.method === 'GET' && url.pathname === '/api/address-analysis') {if(!accountCan(session,'gps_review'))return sendJson(response,403,{error:'GPS review permission is required'});return sendJson(response,200,listAddressAnalysis(Object.fromEntries(url.searchParams)))}
    if (request.method === 'POST' && url.pathname === '/api/address-analysis/batch-preview') {if(!accountCan(session,'gps_review'))return sendJson(response,403,{error:'GPS review permission is required'});return sendJson(response,200,await previewAddressBatch())}
    if (request.method === 'POST' && url.pathname === '/api/address-analysis/batch-apply') {if(!accountCan(session,'gps_review'))return sendJson(response,403,{error:'GPS review permission is required'});const payload=(await readJson(request)).payload;return sendJson(response,200,applyAddressBatch({...payload,changedBy:session.employeeName||session.username}))}
    if (request.method === 'GET' && /^\/api\/address-analysis\/[^/]+$/.test(url.pathname)) {if(!accountCan(session,'gps_review'))return sendJson(response,403,{error:'GPS review permission is required'});return sendJson(response,200,getAddressAnalysis(decodeURIComponent(url.pathname.split('/')[3])))}
    if (request.method === 'POST' && /^\/api\/address-analysis\/[^/]+\/reverse-geocode-preview$/.test(url.pathname)) {if(!accountCan(session,'gps_review'))return sendJson(response,403,{error:'GPS review permission is required'});return sendJson(response,200,await previewAddress(decodeURIComponent(url.pathname.split('/')[3]))) }
    if (request.method === 'POST' && /^\/api\/address-analysis\/[^/]+\/use-suggested-address$/.test(url.pathname)) {if(!accountCan(session,'gps_review'))return sendJson(response,403,{error:'GPS review permission is required'});const payload=(await readJson(request)).payload;return sendJson(response,200,useSuggestedAddress(decodeURIComponent(url.pathname.split('/')[3]),{...payload,changedBy:session.employeeName||session.username})) }
    if (request.method === 'GET' && url.pathname === '/api/master/audit') return sendJson(response,200,{items:listMasterAudit(Object.fromEntries(url.searchParams))})
    if(request.method==='POST'&&url.pathname==='/api/customer-workspace/change-area')return sendJson(response,200,changeBranchArea((await readJson(request)).payload,session))
    if(request.method==='POST'&&url.pathname==='/api/customer-workspace/check-location')return sendJson(response,200,await checkCustomerLocation((await readJson(request)).payload,session))
    if(request.method==='POST'&&url.pathname==='/api/customer-workspace/review-location')return sendJson(response,200,reviewCustomerLocation((await readJson(request)).payload,session))
    if(request.method==='POST'&&url.pathname==='/api/customer-workspace/confirm-schedule')return sendJson(response,200,confirmCustomerSchedule((await readJson(request)).payload,session))
    if (url.pathname === '/api/customer-workspace') {if(!canUseCustomerWorkspace(session))return sendJson(response,403,{error:'Customer management permission required.'});if(request.method==='GET')return sendJson(response,200,customerWorkspace(Object.fromEntries(url.searchParams),session));if(request.method==='POST')return sendJson(response,200,saveCustomerWorkspace((await readJson(request)).payload,session))}
    if (request.method === 'GET' && url.pathname === '/api/customers') return sendJson(response,200,listCustomers(Object.fromEntries(url.searchParams)))
    if (request.method === 'POST' && url.pathname === '/api/customers') {const payload=(await readJson(request)).payload,pricingWrite=Array.isArray(payload.materialPricing)&&payload.materialPricing.length||Array.isArray(payload.removedMaterialIds)&&payload.removedMaterialIds.length;if(pricingWrite&&!accountCan(session,'price_manage'))return sendJson(response,403,{error:'Customer pricing management permission is required.'});if(pricingWrite&&!String(payload.reason||'').trim())return sendJson(response,400,{error:'A reason is required for Customer pricing changes.'});delete payload.changedBy;return sendJson(response,201,createCustomer({...payload,changedBy:session.employeeName||session.username||`Account ${session.id}`}))}
    if (request.method === 'POST' && /^\/api\/customers\/[^/]+\/branches$/.test(url.pathname)) {if(!canManageBranches(session))return sendJson(response,403,{error:'Branch management permission is required'});const customerId=decodeURIComponent(url.pathname.split('/')[3]),payload=(await readJson(request)).payload;if(Object.hasOwn(payload,'materials')||Object.hasOwn(payload,'occPriceGroupId')||Object.hasOwn(payload,'occPrice'))return sendJson(response,400,{error:'Branch pricing is inherited from Customer and cannot be edited.'});if(payload.customerId&&String(payload.customerId)!==customerId)return sendJson(response,400,{error:'Parent Customer is fixed by the Customer detail page'});return sendJson(response,201,createBranch({...payload,customerId,changedBy:session.employeeName}))}
    if (request.method === 'GET' && /^\/api\/customers\/[^/]+$/.test(url.pathname)) {const item=getCustomer(decodeURIComponent(url.pathname.split('/').at(-1)));return item?sendJson(response,200,item):sendJson(response,404,{error:'Customer not found'})}
    if (request.method === 'GET' && /^\/api\/customers\/[^/]+\/legacy-pricing-preview$/.test(url.pathname)) {if(!accountCan(session,'price_manage'))return sendJson(response,403,{error:'Customer pricing management permission is required.'});return sendJson(response,200,previewLegacyBranchPricing(decodeURIComponent(url.pathname.split('/')[3])))}
    if (request.method === 'PATCH' && /^\/api\/customers\/[^/]+$/.test(url.pathname)) {const payload=(await readJson(request)).payload,pricingWrite=customerMaterialPricingHasDelta(decodeURIComponent(url.pathname.split('/').at(-1)),payload.materialPricing,payload.removedMaterialIds,db);if(!pricingWrite){delete payload.materialPricing;delete payload.removedMaterialIds;delete payload.pricingConfirmed}if(pricingWrite&&!accountCan(session,'price_manage'))return sendJson(response,403,{error:'Customer pricing management permission is required.'});if(pricingWrite&&!String(payload.reason||'').trim())return sendJson(response,400,{error:'A reason is required for Customer pricing changes.'});delete payload.changedBy;return sendJson(response,200,updateCustomer(decodeURIComponent(url.pathname.split('/').at(-1)),{...payload,changedBy:session.employeeName||session.username||`Account ${session.id}`}))}
    if (request.method === 'GET' && url.pathname === '/api/master/branches') return sendJson(response,200,listBranches(Object.fromEntries(url.searchParams)))
    if (request.method === 'GET' && url.pathname === '/api/unlinked-branches') return sendJson(response,200,listUnlinkedBranches(Object.fromEntries(url.searchParams)))
    if (request.method === 'POST' && /^\/api\/unlinked-branches\/[^/]+\/link$/.test(url.pathname)) {if(!canManageBranches(session))return sendJson(response,403,{error:'Branch management permission is required'});const payload=(await readJson(request)).payload;return sendJson(response,200,linkBranchToCustomer(decodeURIComponent(url.pathname.split('/')[3]),{...payload,changedBy:session.employeeName}))}
    if (request.method === 'GET' && url.pathname === '/api/branch-lifecycle-review') return sendJson(response,200,listBranchLifecycleReview(Object.fromEntries(url.searchParams)))
    if (request.method === 'GET' && url.pathname === '/api/branch-lifecycle-replacements') return sendJson(response,200,{items:listReplacementBranches(Object.fromEntries(url.searchParams))})
    if (request.method === 'PATCH' && /^\/api\/master\/branches\/[^/]+\/lifecycle$/.test(url.pathname)) {if(!canManageBranches(session))return sendJson(response,403,{error:'Branch management permission is required'});const payload=(await readJson(request)).payload,branchId=decodeURIComponent(url.pathname.split('/')[4]);return sendJson(response,200,changeBranchLifecycle(branchId,payload,{changedBy:session.employeeName||session.username||`Account ${session.id}`,accountId:session.id}))}
    if (request.method === 'POST' && url.pathname === '/api/master/branches') {if(!canManageBranches(session))return sendJson(response,403,{error:'Branch management permission is required'});const payload=(await readJson(request)).payload;if(Object.hasOwn(payload,'materials')||Object.hasOwn(payload,'occPriceGroupId')||Object.hasOwn(payload,'occPrice'))return sendJson(response,400,{error:'Branch pricing is inherited from Customer and cannot be edited.'});return sendJson(response,201,createBranch({...payload,changedBy:session.employeeName}))}
    if (request.method === 'GET' && /^\/api\/master\/branches\/[^/]+$/.test(url.pathname)) {const item=getBranch(decodeURIComponent(url.pathname.split('/').at(-1)));return item?sendJson(response,200,item):sendJson(response,404,{error:'Branch not found'})}
    if (request.method === 'PATCH' && /^\/api\/master\/branches\/[^/]+$/.test(url.pathname)) {if(!canManageBranches(session))return sendJson(response,403,{error:'Branch management permission is required'});const payload=(await readJson(request)).payload;if(Object.hasOwn(payload,'materials')||Object.hasOwn(payload,'occPriceGroupId')||Object.hasOwn(payload,'occPrice'))return sendJson(response,400,{error:'Branch pricing is inherited from Customer and cannot be edited.'});const branchId=decodeURIComponent(url.pathname.split('/').at(-1)),actor={changedBy:session.employeeName||session.username||`Account ${session.id}`,accountId:session.id},branch=updateBranchWithLifecycle(branchId,payload,actor);return sendJson(response,200,branch)}
    if (request.method === 'GET' && url.pathname === '/api/gps-collection/branches') return sendJson(response,200,gpsCollectionDashboard(Object.fromEntries(url.searchParams)))
    if (request.method === 'GET' && url.pathname === '/api/gps-collection/reverse-geocode') return sendJson(response,200,await reverseGeocodeGoogle(url.searchParams.get('latitude'),url.searchParams.get('longitude')))
    if (request.method === 'GET' && url.pathname === '/api/gps-collection/geocode') return sendJson(response,200,await searchGooglePlaces(url.searchParams.get('address')))
    if (request.method === 'GET' && url.pathname === '/api/gps-collector') return sendJson(response,200,{items:listGpsCollector(Object.fromEntries(url.searchParams))})
    if (request.method === 'GET' && /^\/api\/gps-collector\/\d+\/photo$/.test(url.pathname)) {const item=db.prepare('SELECT photo_storage_key,photo_content_type FROM temporary_locations WHERE id=?').get(Number(url.pathname.split('/')[3]));if(!item?.photo_storage_key)return sendJson(response,404,{error:'GPS photo not found'});const file=path.resolve(uploadsDir,item.photo_storage_key),root=path.resolve(uploadsDir)+path.sep;if(!file.startsWith(root)||!fs.existsSync(file))return sendJson(response,404,{error:'GPS photo not found'});response.writeHead(200,{'Content-Type':item.photo_content_type||'application/octet-stream','Cache-Control':'private, max-age=60'});return fs.createReadStream(file).pipe(response)}
    if (request.method === 'POST' && /^\/api\/gps-collector\/branch\/[^/]+$/.test(url.pathname)) {const payload=(await readJson(request)).payload;if(['driver','crew'].includes(session.role)&&!payload.photo?.dataUrl)throw new Error('司机或跟车员采集 GPS 必须上传现场照片');return sendJson(response,201,captureBranchGps(decodeURIComponent(url.pathname.split('/').at(-1)),{...payload,employeeId:session.employeeId,capturedBy:session.employeeName,changedBy:session.employeeName},db,session))}
    if (request.method === 'POST' && /^\/api\/gps-collector\/branch\/[^/]+\/withdraw$/.test(url.pathname)) {const payload=(await readJson(request)).payload;return sendJson(response,200,withdrawBranchOfficialGps(decodeURIComponent(url.pathname.split('/')[4]),{...payload,changedBy:session.employeeName}))}
    if (request.method === 'POST' && /^\/api\/gps-collector\/\d+\/adopt$/.test(url.pathname)) {const payload=(await readJson(request)).payload;return sendJson(response,200,adoptBranchGps(Number(url.pathname.split('/')[3]),{...payload,adoptedBy:session.employeeName,adoptedByAccountId:session.id,changedBy:session.employeeName}))}
    if (request.method === 'POST' && /^\/api\/gps-collector\/\d+\/review$/.test(url.pathname)) {const payload=(await readJson(request)).payload;return sendJson(response,200,reviewTemporaryLocation(Number(url.pathname.split('/')[3]),{...payload,reviewedBy:session.employeeName,reviewedByAccountId:session.id}))}
    if (url.pathname.startsWith('/api/buyers')||url.pathname.startsWith('/api/buyer-branches'))if(!canManageBuyers(session))return sendJson(response,403,{error:'Buyer Master permission is required'})
    if (request.method === 'GET' && url.pathname === '/api/buyers') return sendJson(response,200,{items:listBuyers(Object.fromEntries(url.searchParams))})
    if (request.method === 'GET' && /^\/api\/buyers\/\d+$/.test(url.pathname)) return sendJson(response,200,getBuyerDetail(Number(url.pathname.split('/').at(-1))))
    if (request.method === 'POST' && url.pathname === '/api/buyers') {const payload=(await readJson(request)).payload;assertLocationFields(payload,['locationName','address']);return sendJson(response,201,saveBuyer(payload))}
    if (request.method === 'PATCH' && /^\/api\/buyers\/\d+$/.test(url.pathname)) {const payload=(await readJson(request)).payload;if(Object.hasOwn(payload,'buyerId')||Object.hasOwn(payload,'id'))return sendJson(response,400,{error:'Buyer ID is system generated and cannot be changed'});assertLocationFields(payload,['locationName','address']);return sendJson(response,200,saveBuyer(payload,Number(url.pathname.split('/').at(-1))))}
    if (request.method === 'GET' && /^\/api\/buyers\/\d+\/branches$/.test(url.pathname)) return sendJson(response,200,{items:listBuyerBranches({buyerId:Number(url.pathname.split('/')[3]),...Object.fromEntries(url.searchParams)})})
    if (request.method === 'POST' && /^\/api\/buyers\/\d+\/branches$/.test(url.pathname)) {const payload=(await readJson(request)).payload;assertLocationFields(payload,['branchName','address']);return sendJson(response,201,saveBuyerBranch({...payload,parentBuyerId:Number(url.pathname.split('/')[3])}))}
    if (request.method === 'PATCH' && /^\/api\/buyer-branches\/\d+$/.test(url.pathname)) {const payload=(await readJson(request)).payload;for(const key of ['id','buyerBranchId','locationId','buyerId','parentBuyerId'])if(Object.hasOwn(payload,key))return sendJson(response,400,{error:'Buyer Branch ID and parent Buyer cannot be changed'});assertLocationFields(payload,['branchName','address']);return sendJson(response,200,saveBuyerBranch(payload,Number(url.pathname.split('/').at(-1))))}
    if (request.method === 'GET' && url.pathname === '/api/operational-locations') return sendJson(response,200,{items:listOperationalLocations(Object.fromEntries(url.searchParams))})
    if (request.method === 'POST' && url.pathname === '/api/operational-locations') {if(!canManageOperationalLocations(session))return sendJson(response,403,{error:'Operational Location management permission is required'});const payload=(await readJson(request)).payload;assertLocationFields(payload,['name','address']);return sendJson(response,201,saveOperationalLocation({...payload,changedBy:session.employeeName}))}
    if (request.method === 'PATCH' && /^\/api\/operational-locations\/\d+$/.test(url.pathname)) {if(!canManageOperationalLocations(session))return sendJson(response,403,{error:'Operational Location management permission is required'});const payload=(await readJson(request)).payload;assertLocationFields(payload,['name','address']);return sendJson(response,200,saveOperationalLocation({...payload,changedBy:session.employeeName},Number(url.pathname.split('/').at(-1))))}
    if (request.method === 'GET' && /^\/api\/master-transfer\/[^/]+\/template$/.test(url.pathname)) {const module=url.pathname.split('/')[3];if(module==='employee'&&!canManageEmployees(session))return sendJson(response,403,{error:'没有 Employee 导入权限'});return sendJson(response,200,masterTemplate(module))}
    if (request.method === 'GET' && /^\/api\/master-transfer\/[^/]+\/export$/.test(url.pathname)) return sendJson(response,200,masterExport(url.pathname.split('/')[3],{...Object.fromEntries(url.searchParams),changedBy:session.employeeName}))
    if (request.method === 'GET' && url.pathname === '/api/master-transfer/logs') return sendJson(response,200,{items:listTransferLogs()})
    if (request.method === 'POST' && url.pathname === '/api/master-transfer/preview') {const payload=(await readJson(request)).payload;if(payload.module==='employee'&&!canManageEmployees(session))return sendJson(response,403,{error:'没有 Employee 导入权限'});return sendJson(response,200,previewMasterImport(payload))}
    if (request.method === 'POST' && url.pathname === '/api/master-transfer/commit') {const payload=(await readJson(request)).payload;const batch=db.prepare('SELECT source FROM import_batches WHERE id=?').get(payload.batchId);if(batch?.source==='kcs_master_employee'&&!canManageEmployees(session))return sendJson(response,403,{error:'没有 Employee 导入权限'});return sendJson(response,200,commitMasterImport(payload.batchId,{...payload,changedBy:session.employeeName},db,session))}
    if (request.method === 'GET' && url.pathname === '/api/customer-branches') return sendJson(response, 200, customerBranches(Object.fromEntries(url.searchParams)))
    if (request.method === 'GET' && url.pathname.startsWith('/api/customer-branches/')) {
      const item = customerBranchDetail(decodeURIComponent(url.pathname.slice('/api/customer-branches/'.length)))
      return item ? sendJson(response, 200, item) : sendJson(response, 404, { error: 'Branch not found' })
    }
    if (request.method === 'GET' && url.pathname === '/api/schedules') return sendJson(response, 200, schedules(Object.fromEntries(url.searchParams)))
    if (request.method === 'GET' && url.pathname === '/api/collection-history') return sendJson(response,200,collectionHistory(Object.fromEntries(url.searchParams),session))
    if (request.method === 'GET' && url.pathname === '/api/collection-schedule-management') return sendJson(response,200,{items:listCollectionScheduleManagement(Object.fromEntries(url.searchParams))})
    if (request.method === 'GET' && /^\/api\/branches\/[^/]+\/collection-schedule$/.test(url.pathname)) {const item=getCollectionScheduleManagement(decodeURIComponent(url.pathname.split('/')[3]));return item?sendJson(response,200,item):sendJson(response,404,{error:'Active Branch not found.'})}
    if (request.method === 'PATCH' && /^\/api\/branches\/[^/]+\/collection-schedule$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const payload=(await readJson(request)).payload;return sendJson(response,200,saveCollectionScheduleManagement(decodeURIComponent(url.pathname.split('/')[3]),{...payload,sundayAuthorized:canManageDispatch(session),changedBy:session.employeeName},undefined,{supervisorConfirmed:true}))}
    if (request.method === 'GET' && url.pathname === '/api/daily-report/access') return sendJson(response,200,reportAccess(db,session))
    if (request.method === 'GET' && url.pathname === '/api/daily-report') return sendJson(response,200,dailyReport(db,session,url.searchParams.get('date')))
    if (request.method === 'GET' && url.pathname === '/api/dashboard/recent-activity') {return sendJson(response,200,dashboardRecentActivity(session))}
    if (request.method === 'GET' && url.pathname === '/api/dashboard/data-tasks') {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,200,dashboardDataTasks())}
    if (request.method === 'GET' && url.pathname === '/api/data-quality/summary') return sendJson(response, 200, dataQualitySummary())
    if (request.method === 'GET' && url.pathname === '/api/dispatch/week') return sendJson(response, 200, getDispatchWeek(Object.fromEntries(url.searchParams)))
    if (request.method === 'GET' && url.pathname === '/api/dispatch/start-location-options') {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const driverId=Number(url.searchParams.get('driverId'))||null,includeEmployeeHome=canManageEmployees(session);return sendJson(response,200,getStartLocationOptions({driverId,includeEmployeeHome}))}
    if (request.method === 'GET' && /^\/api\/schedules\/\d+\/recurrence$/.test(url.pathname)) return sendJson(response,200,getScheduleRecurrence(Number(url.pathname.split('/')[3])))
    if (request.method === 'PATCH' && /^\/api\/schedules\/\d+\/recurrence$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,200,configureScheduleRecurrence(Number(url.pathname.split('/')[3]),{...((await readJson(request)).payload),changedBy:session.employeeName}))}
    if (request.method === 'POST' && /^\/api\/dispatch\/stops\/\d+\/(extra-collection|customer-no-goods)$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const parts=url.pathname.split('/'),payload=(await readJson(request)).payload,context={role:session.role,actor:session.employeeName};return sendJson(response,200,parts[5]==='extra-collection'?addTemporaryRouteCollection(Number(parts[4]),payload,context):recordCustomerReportedNoGoods(Number(parts[4]),payload,context))}
    if (request.method === 'POST' && /^\/api\/dispatch\/day\/\d{4}-\d{2}-\d{2}\/confirm-missing$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const date=url.pathname.split('/')[4],payload=(await readJson(request)).payload;if(date<scheduleToday()||date>scheduleAddDays(scheduleToday(),6))return sendJson(response,400,{error:'Only the current seven days may be confirmed.'});return sendJson(response,200,{review:reconcileScheduleWindow({startDate:date,confirmedDate:date,expectedRevision:payload.expectedRevision,changedBy:session.employeeName})})}
    if (request.method === 'POST' && url.pathname === '/api/dispatch/ensure-rolling-week') {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,200,ensureRollingWeek({generatedBy:session.employeeName}))}
    if (request.method === 'POST' && url.pathname === '/api/dispatch/generate-week') {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,200,generateWeek({...((await readJson(request)).payload),generatedBy:session.employeeName}))}
    if (request.method === 'POST' && url.pathname === '/api/dispatch/generate-day') {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,200,generateDay({...((await readJson(request)).payload),generatedBy:session.employeeName}))}
    if (request.method === 'POST' && url.pathname === '/api/dispatch/draft-adjustments') {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,200,saveDraftAdjustments({...((await readJson(request)).payload),changedBy:session.employeeName}))}
    if (request.method === 'GET' && url.pathname === '/api/dispatch/optimization/availability') {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,200,listRouteAvailability(url.searchParams.get('date')))}
    if (request.method === 'PUT' && /^\/api\/dispatch\/optimization\/availability\/(vehicle|employee)\/\d+$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const parts=url.pathname.split('/'),payload=(await readJson(request)).payload;return sendJson(response,200,saveRouteAvailability(parts[5],Number(parts[6]),{...payload,actor:session.employeeName}))}
    if (request.method === 'GET' && url.pathname === '/api/dispatch/optimization/diagnostics') {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,200,optimizationDiagnostics())}
    if (request.method === 'GET' && url.pathname === '/api/dispatch/optimization/rules') {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,200,{items:listRules(Object.fromEntries(url.searchParams))})}
    if (request.method === 'GET' && /^\/api\/dispatch\/optimization\/\d+\/feedback$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,200,{items:listOptimizationFeedback(Number(url.pathname.split('/')[4]))})}
    if (request.method === 'POST' && url.pathname === '/api/dispatch/optimization/rules') {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const payload=(await readJson(request)).payload;return sendJson(response,201,saveRule({...payload,actor:session.employeeName}))}
    if (request.method === 'PATCH' && /^\/api\/dispatch\/optimization\/rules\/\d+$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const payload=(await readJson(request)).payload;return sendJson(response,200,decideRule(Number(url.pathname.split('/').at(-1)),{...payload,actor:session.employeeName}))}
    if (request.method === 'POST' && url.pathname === '/api/dispatch/optimization/validate') {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,200,await previewOptimization({...((await readJson(request)).payload),validateOnly:true,actor:session.employeeName}))}
    if (request.method === 'POST' && url.pathname === '/api/dispatch/optimization/preview') {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,200,await previewOptimization({...((await readJson(request)).payload),actor:session.employeeName}))}
    if (request.method === 'POST' && url.pathname === '/api/dispatch/optimization/week/preview') {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,200,await previewWeekOptimization({...((await readJson(request)).payload),actor:session.employeeName}))}
    if (request.method === 'POST' && url.pathname === '/api/dispatch/optimization/week/apply') {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,200,applyWeekOptimization({...((await readJson(request)).payload),actor:session.employeeName}))}
    if (request.method === 'POST' && url.pathname === '/api/dispatch/optimization/week/auto-apply') {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,200,await autoApplyWeekOptimization({...((await readJson(request)).payload),actor:session.employeeName}))}
    if (request.method === 'POST' && /^\/api\/dispatch\/optimization\/\d+\/apply$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const payload=(await readJson(request)).payload;return sendJson(response,200,applyOptimization(Number(url.pathname.split('/')[4]),{...payload,actor:session.employeeName}))}
    if (request.method === 'POST' && /^\/api\/dispatch\/optimization\/\d+\/rollback$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const payload=(await readJson(request)).payload;return sendJson(response,200,rollbackOptimization(Number(url.pathname.split('/')[4]),{...payload,actor:session.employeeName}))}
    if (request.method === 'GET' && /^\/api\/dispatch\/day\/[^/]+\/approval-check$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,200,dailyApprovalCheck(decodeURIComponent(url.pathname.split('/')[4])))}
    if (request.method === 'GET' && /^\/api\/dispatch\/day\/[^/]+\/route\/[1-9]\d*\/approval-check$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const parts=url.pathname.split('/');return sendJson(response,200,routeApprovalCheck(decodeURIComponent(parts[4]),Number(parts[6])))}
    if (request.method === 'POST' && /^\/api\/dispatch\/day\/[^/]+\/route\/[1-9]\d*\/approve$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const parts=url.pathname.split('/'),payload=(await readJson(request)).payload;return sendJson(response,200,approveRoute(decodeURIComponent(parts[4]),Number(parts[6]),{...payload,approvedBy:session.employeeName}))}
    if (request.method === 'POST' && /^\/api\/dispatch\/day\/[^/]+\/route\/[1-9]\d*\/reopen$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const parts=url.pathname.split('/'),payload=(await readJson(request)).payload;return sendJson(response,200,reopenRoute(decodeURIComponent(parts[4]),Number(parts[6]),{...payload,reopenedBy:session.employeeName}))}
    if (request.method === 'GET' && /^\/api\/dispatch\/day\/\d{4}-\d{2}-\d{2}$/.test(url.pathname)) {
      const item=getDispatchDay(decodeURIComponent(url.pathname.slice('/api/dispatch/day/'.length)))
      return item?sendJson(response,200,item):sendJson(response,404,{error:'Dispatch day not found'})
    }
    if (request.method === 'POST' && /^\/api\/dispatch\/day\/[^/]+\/(approve|publish|reopen)$/.test(url.pathname)) {
      const parts=url.pathname.split('/'),date=decodeURIComponent(parts[4]),action=parts[5],payload=(await readJson(request)).payload
      if(['approve','reopen'].includes(action)&&!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'})
      return sendJson(response,200,action==='approve'?approveDay(date,payload):action==='publish'?publishDay(date,payload):reopenDay(date,payload))
    }
    if (request.method === 'GET' && url.pathname.startsWith('/api/dispatch/promised-check/')) return sendJson(response,200,promisedCheck(decodeURIComponent(url.pathname.slice('/api/dispatch/promised-check/'.length))))
    if (request.method === 'GET' && url.pathname === '/api/driver/today') return sendJson(response,200,driverToday({employeeId:session.employeeId,role:session.role}))
    if (request.method === 'GET' && url.pathname === '/api/acting-collector/today') {if(!canManageSchedules(session))return sendJson(response,403,{error:'Supervisor permission is required.'});return sendJson(response,200,actingCollectorOptions({employeeId:session.employeeId,employeeName:session.employeeName,role:session.role}))}
    if (request.method === 'POST' && /^\/api\/acting-collector\/vehicle\/\d+$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Supervisor permission is required.'});return sendJson(response,200,claimActingCollectorVehicle(Number(url.pathname.split('/').at(-1)),{employeeId:session.employeeId,employeeName:session.employeeName,role:session.role}))}
    if (request.method === 'POST' && url.pathname === '/api/dispatch/stops') {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,201,createStop((await readJson(request)).payload))}
    if (request.method === 'POST' && url.pathname === '/api/dispatch/trips') {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,201,createTrip((await readJson(request)).payload))}
    if (request.method === 'PATCH' && /^\/api\/dispatch\/stops\/\d+$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,200,updateStop(Number(url.pathname.split('/').at(-1)),(await readJson(request)).payload))}
    if (request.method === 'POST' && /^\/api\/dispatch\/stops\/\d+\/adjust-route$/.test(url.pathname)) return sendJson(response,200,adjustRouteCustomer(Number(url.pathname.split('/')[4]),(await readJson(request)).payload,{role:session.role,employeeName:session.employeeName}))
    if (request.method === 'POST' && /^\/api\/dispatch\/stops\/\d+\/move-vehicle$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const payload=(await readJson(request)).payload;return sendJson(response,200,moveRouteStop(Number(url.pathname.split('/')[4]),{...payload,changedBy:session.employeeName}))}
    if (request.method === 'DELETE' && /^\/api\/dispatch\/stops\/\d+$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,200,deleteStop(Number(url.pathname.split('/').at(-1)),(await readJson(request)).payload))}
    if (request.method === 'PATCH' && /^\/api\/dispatch\/trips\/\d+$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const payload=(await readJson(request)).payload;return sendJson(response,200,updateTrip(Number(url.pathname.split('/').at(-1)),{...payload,changedBy:session.employeeName,canViewEmployeeHome:canManageEmployees(session)}))}
    if (request.method === 'PATCH' && /^\/api\/dispatch\/day\/[^/]+\/vehicle\/\d+$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const parts=url.pathname.split('/'),payload=(await readJson(request)).payload;return sendJson(response,200,assignVehicleDay(decodeURIComponent(parts[4]),Number(parts[6]),{...payload,changedBy:session.employeeName,canViewEmployeeHome:canManageEmployees(session)}))}
    if (request.method === 'PATCH' && /^\/api\/dispatch\/day\/[^/]+\/route\/[1-9]\d*\/vehicle$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const parts=url.pathname.split('/'),payload=(await readJson(request)).payload;return sendJson(response,200,assignRouteVehicle(decodeURIComponent(parts[4]),Number(parts[6]),{...payload,changedBy:session.employeeName}))}
    if (request.method === 'GET' && url.pathname === '/api/dispatch/routes') {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,200,{routes:listRoutes(db)})}
    if (request.method === 'POST' && url.pathname === '/api/dispatch/routes') {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const {payload}=await readJson(request);return sendJson(response,201,createRoute(db,{...payload,changedBy:session.employeeName}))}
    if (request.method === 'PATCH' && /^\/api\/dispatch\/routes\/[1-9]\d*$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const payload=(await readJson(request)).payload;return sendJson(response,200,renameRoute(Number(url.pathname.split('/')[4]),{...payload,changedBy:session.employeeName}))}
    if (request.method === 'POST' && /^\/api\/dispatch\/day\/[^/]+\/route\/[1-9]\d*\/reorder$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const parts=url.pathname.split('/'),payload=(await readJson(request)).payload;return sendJson(response,200,reorderRouteStop(decodeURIComponent(parts[4]),Number(parts[6]),{...payload,changedBy:session.employeeName}))}
    if (request.method === 'POST' && /^\/api\/dispatch\/day\/[^/]+\/vehicle\/\d+\/transfer$/.test(url.pathname)) {const parts=url.pathname.split('/');return sendJson(response,200,transferVehicleDay(decodeURIComponent(parts[4]),Number(parts[6]),(await readJson(request)).payload))}
    if (request.method === 'POST' && /^\/api\/dispatch\/day\/[^/]+\/assign-area$/.test(url.pathname)) {const parts=url.pathname.split('/');return sendJson(response,200,assignAreaStops(decodeURIComponent(parts[4]),(await readJson(request)).payload))}
    if(request.method==='POST' && /^\/api\/dispatch\/day\/[^/]+\/combine-routes$/.test(url.pathname)){if(!canManageSchedules(session))return sendJson(response,403,{error:'MULTI_PERMISSION'});return sendJson(response,200,combineDayRoutes(decodeURIComponent(url.pathname.split('/')[4]),(await readJson(request)).payload,session))}
    if (request.method === 'POST' && /^\/api\/dispatch\/day\/[^/]+\/assign-route$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const parts=url.pathname.split('/');return sendJson(response,200,assignStopsToRoute(decodeURIComponent(parts[4]),{...(await readJson(request)).payload,changedBy:session.employeeName}))}
    if(request.method==='GET' && /^\/api\/dispatch\/day\/[^/]+\/support-customers$/.test(url.pathname))return sendJson(response,200,supportCustomerOptions(url.pathname.split('/')[4],session))
    if(request.method==='POST' && /^\/api\/dispatch\/day\/[^/]+\/support$/.test(url.pathname))return sendJson(response,200,addSupportVehicle(url.pathname.split('/')[4],null,(await readJson(request)).payload,session))
    if(request.method==='POST' && /^\/api\/dispatch\/day\/[^/]+\/route\/[1-9]\d*\/support$/.test(url.pathname)){const parts=url.pathname.split('/');return sendJson(response,200,addSupportVehicle(parts[4],Number(parts[6]),(await readJson(request)).payload,session))}
    if(request.method==='POST' && /^\/api\/dispatch\/day\/[^/]+\/route\/[1-9]\d*\/handover$/.test(url.pathname)){const parts=url.pathname.split('/');return sendJson(response,200,handoverRoute(parts[4],Number(parts[6]),(await readJson(request)).payload,{role:session.role,employeeName:session.employeeName}))}
    if (request.method === 'PATCH' && /^\/api\/default-vehicle\/(zone|area)\/\d+$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const parts=url.pathname.split('/'),payload=(await readJson(request)).payload;return sendJson(response,200,setDefaultVehicle(parts[3],Number(parts[4]),{...payload,changedBy:session.employeeName}))}
    if (request.method === 'PUT' && /^\/api\/zone-groups\/\d+\/default-vehicles$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const zoneId=Number(url.pathname.split('/')[3]),payload=(await readJson(request)).payload;return sendJson(response,200,setZoneDefaultVehicles(zoneId,{...payload,changedBy:session.employeeName}))}
    if (request.method === 'GET' && /^\/api\/zone-groups\/\d+\/route-template$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,200,getRouteTemplate(Number(url.pathname.split('/')[3])))}
    if (request.method === 'PUT' && /^\/api\/zone-groups\/\d+\/route-template$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});const zoneId=Number(url.pathname.split('/')[3]),payload=(await readJson(request)).payload;return sendJson(response,200,saveRouteTemplate(zoneId,{...payload,changedBy:session.employeeName}))}
    if (request.method === 'GET' && url.pathname === '/api/resources') return sendJson(response,200,listResources())
    if(request.method==='PATCH'&&/^\/api\/collection-access\/\d+$/.test(url.pathname))return sendJson(response,410,{errorCode:'MENU_STALE'})
    if(request.method==='GET'&&url.pathname==='/api/route-collection-access')return sendJson(response,200,collectionAccess(db,session))
    if(request.method==='PATCH'&&/^\/api\/route-collection-access\/\d+$/.test(url.pathname))return sendJson(response,200,setCollectionAccess(db,session,Number(url.pathname.split('/').at(-1)),(await readJson(request)).payload))
    if(request.method==='GET'&&/^\/api\/route-collection-access\/\d+\/dispatch$/.test(url.pathname))return sendJson(response,200,collectionDispatchOptions(db,session,Number(url.pathname.split('/')[3])))
    if(request.method==='POST'&&url.pathname==='/api/route-collection-access/dispatch')return sendJson(response,200,dispatchOpenCollection(db,session,(await readJson(request)).payload))
    if (request.method === 'GET' && url.pathname === '/api/zone-groups') return sendJson(response,200,listZoneGroups())
    if (request.method === 'GET' && /^\/api\/zone-groups\/\d+\/metric-details$/.test(url.pathname)) return sendJson(response,200,getZoneGroupMetricDetails(Number(url.pathname.split('/')[3]),Object.fromEntries(url.searchParams)))
    if (request.method === 'GET' && url.pathname === '/api/zone-boundaries') return sendJson(response,200,listZoneBoundaries({includeHistory:url.searchParams.get('history')==='true'}))
    if (request.method === 'POST' && /^\/api\/zone-groups\/\d+\/boundaries$/.test(url.pathname)) return sendJson(response,201,saveZoneBoundary(Number(url.pathname.split('/')[3]),(await readJson(request)).payload))
    if (request.method === 'GET' && url.pathname === '/api/gps-zone-recommendations') return sendJson(response,200,listRecommendations(Object.fromEntries(url.searchParams)))
    if (request.method === 'POST' && url.pathname === '/api/gps-zone-recommendations/recalculate') {if(!accountCan(session,'gps_review'))return sendJson(response,403,{error:'没有GPS审批权限'});return sendJson(response,200,recalculateRecommendations({...((await readJson(request)).payload),changedBy:session.employeeName}))}
    if (request.method === 'POST' && url.pathname === '/api/gps-zone-recommendations/reset-selected') {if(!accountCan(session,'gps_review'))return sendJson(response,403,{error:'没有GPS审批权限'});return sendJson(response,200,resetSelectedRecommendations({...((await readJson(request)).payload),changedBy:session.employeeName}))}
    if (request.method === 'POST' && url.pathname === '/api/gps-zone-recommendations/bulk-confirm-high') {if(!accountCan(session,'gps_review'))return sendJson(response,403,{error:'没有GPS审批权限'});return sendJson(response,200,bulkAcceptHighConfidence({...((await readJson(request)).payload),confirmedBy:session.employeeName}))}
    if (request.method === 'POST' && /^\/api\/gps-zone-recommendations\/\d+\/decision$/.test(url.pathname)) {if(!accountCan(session,'gps_review'))return sendJson(response,403,{error:'没有GPS审批权限'});return sendJson(response,200,decideRecommendation(Number(url.pathname.split('/')[3]),{...((await readJson(request)).payload),confirmedBy:session.employeeName}))}
    if (request.method === 'POST' && url.pathname === '/api/zone-groups') return sendJson(response,201,createZoneGroup((await readJson(request)).payload))
    if (request.method === 'POST' && url.pathname === '/api/zone-groups/merge') return sendJson(response,200,mergeZoneGroups((await readJson(request)).payload))
    if (request.method === 'POST' && url.pathname === '/api/zone-groups/split') return sendJson(response,201,splitZoneGroup((await readJson(request)).payload))
    if (request.method === 'POST' && /^\/api\/zone-groups\/\d+\/(deactivate|reactivate)$/.test(url.pathname)) {const parts=url.pathname.split('/'),payload=(await readJson(request)).payload;return sendJson(response,200,setZoneActive(Number(parts[3]),parts[4]==='reactivate',payload))}
    if (request.method === 'PATCH' && /^\/api\/zone-groups\/\d+$/.test(url.pathname)) return sendJson(response,200,updateZoneGroup(Number(url.pathname.split('/').at(-1)),(await readJson(request)).payload))
    if (request.method === 'GET' && /^\/api\/areas\/\d+\/zone-confirmation$/.test(url.pathname)) return sendJson(response,200,getAreaConfirmationDetail(Number(url.pathname.split('/')[3])))
    if (request.method === 'POST' && /^\/api\/areas\/\d+\/refinement\/analyze$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Area management permission is required'});const payload=(await readJson(request)).payload;return sendJson(response,201,await analyzeArea(Number(url.pathname.split('/')[3]),{...payload,createdBy:session.employeeName}))}
    if (request.method === 'POST' && /^\/api\/zone-groups\/\d+\/area-refinement\/analyze$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Area management permission is required'});const payload=(await readJson(request)).payload;return sendJson(response,201,await analyzeZoneAreas(Number(url.pathname.split('/')[3]),{...payload,createdBy:session.employeeName}))}
    if (request.method === 'GET' && /^\/api\/area-refinements\/\d+$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Area management permission is required'});return sendJson(response,200,getAreaRefinement(Number(url.pathname.split('/')[3])))}
    if (request.method === 'PATCH' && /^\/api\/area-refinements\/\d+$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Area management permission is required'});const payload=(await readJson(request)).payload;return sendJson(response,200,updateAreaRefinement(Number(url.pathname.split('/')[3]),{...payload,changedBy:session.employeeName}))}
    if (request.method === 'POST' && /^\/api\/area-refinements\/\d+\/confirm$/.test(url.pathname)) {if(!canManageSchedules(session))return sendJson(response,403,{error:'Area management permission is required'});const payload=(await readJson(request)).payload;return sendJson(response,200,confirmAreaRefinement(Number(url.pathname.split('/')[3]),{...payload,changedBy:session.employeeName}))}
    if(request.method==='PATCH'&&/^\/api\/areas\/\d+\/name$/.test(url.pathname))return sendJson(response,200,renameArea(db,session,Number(url.pathname.split('/')[3]),(await readJson(request)).payload))
    if (request.method === 'POST' && url.pathname === '/api/areas') return sendJson(response,201,createArea(db,session,(await readJson(request)).payload))
    if (request.method === 'POST' && url.pathname === '/api/areas/bulk-zone-group') {
      if(!canManageSchedules(session))return sendJson(response,403,{error:'You do not have permission to move Areas'})
      const payload=(await readJson(request)).payload
      return sendJson(response,200,{items:supervisorMoveAreasToZone(payload.areaIds,Number(payload.zoneGroupId),{...payload,actorRole:'supervisor',changedBy:session.employeeName})})
    }
    if (request.method === 'POST' && url.pathname === '/api/areas/bulk-confirmation') {
      if(!canManageSchedules(session))return sendJson(response,403,{error:'You do not have permission to confirm Areas'})
      const payload=(await readJson(request)).payload
      return sendJson(response,200,{items:setAreasConfirmation(payload.areaIds,payload.confirmed!==false,{...payload,changedBy:session.employeeName})})
    }
    if (request.method === 'PATCH' && /^\/api\/areas\/\d+\/zone-group$/.test(url.pathname)) {const parts=url.pathname.split('/'),payload=(await readJson(request)).payload;return sendJson(response,200,assignAreaZone(Number(parts[3]),Number(payload.zoneGroupId),payload))}
    if (request.method === 'POST' && url.pathname === '/api/vehicles') {if(!accountCan(session,'vehicle_manage'))return sendJson(response,403,{error:'Vehicle management permission is required'});const payload=(await readJson(request)).payload;if(payload.dispatchDate&&!canManageSchedules(session))return sendJson(response,403,{error:'Schedule management permission is required.'});return sendJson(response,201,createVehicle({...payload,isTemporary:false,temporaryDate:null,status:'active',changedBy:session.employeeName}))}
    if (request.method === 'POST' && url.pathname === '/api/vehicles/temporary') {if(!accountCan(session,'vehicle_manage')||!canManageSchedules(session))return sendJson(response,403,{error:'Vehicle and schedule management permissions are required'});return sendJson(response,201,createTemporaryVehicle({...((await readJson(request)).payload),changedBy:session.employeeName}))}
    if (request.method === 'GET' && /^\/api\/vehicles\/\d+\/documents$/.test(url.pathname)) {if(!canViewVehicleDocuments(session))return sendJson(response,403,{error:'Vehicle document access is restricted to office administrators'});return sendJson(response,200,{items:listVehicleDocuments(Number(url.pathname.split('/')[3]))})}
    const recordAttachment=/^\/api\/vehicles\/([1-9]\d*)\/records\/(fuel|tyres|maintenance)\/([1-9]\d*)\/(receipt|photo|invoice|before|after)$/.exec(url.pathname)
    if(request.method==='GET'&&recordAttachment){
      if(!canViewVehicleDocuments(session))return sendJson(response,403,{code:'PERMISSION_DENIED'})
      const [,vehicleId,kind,recordId,slot]=recordAttachment,file=vehicleRecordAttachment(vehicleId,kind,recordId,slot)
      response.writeHead(200,{'Content-Type':file.contentType,'Content-Length':file.buffer.length,'Content-Disposition':attachmentDisposition(file.originalName),'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'})
      return response.end(file.buffer)
    }
    if (request.method === 'GET' && /^\/api\/vehicle-documents\/\d+\/(preview|download)$/.test(url.pathname)) {if(!canViewVehicleDocuments(session))return sendJson(response,403,{error:'Vehicle document access is restricted to office administrators'});const parts=url.pathname.split('/'),file=vehicleDocumentFile(Number(parts[3])),download=parts[4]==='download';response.writeHead(200,{'Content-Type':file.contentType,'Content-Length':file.buffer.length,'Content-Disposition':attachmentDisposition(file.originalName,download),'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'});return response.end(file.buffer)}
    if (request.method === 'POST' && /^\/api\/vehicles\/\d+\/documents$/.test(url.pathname)) {if(!accountCan(session,'vehicle_manage'))return sendJson(response,403,{error:'Vehicle management permission is required'});return sendJson(response,201,addVehicleDocument(Number(url.pathname.split('/')[3]),(await readJson(request)).payload,session))}
    if (request.method === 'POST' && /^\/api\/vehicle-documents\/\d+\/replace$/.test(url.pathname)) {if(!accountCan(session,'vehicle_manage'))return sendJson(response,403,{error:'Vehicle management permission is required'});return sendJson(response,201,replaceVehicleDocument(Number(url.pathname.split('/')[3]),(await readJson(request)).payload,session))}
    if (request.method === 'GET' && /^\/api\/vehicles\/\d+$/.test(url.pathname)) return sendJson(response,200,getVehicleDetail(Number(url.pathname.split('/').at(-1)),db,{includeDocuments:canViewVehicleDocuments(session)}))
    if (request.method === 'PATCH' && /^\/api\/vehicles\/\d+$/.test(url.pathname)) {const payload=(await readJson(request)).payload;assertVehicleRegistrationEdit(session,payload);if(!accountCan(session,'vehicle_manage'))return sendJson(response,403,{error:'Vehicle management permission is required'});return sendJson(response,200,updateVehicle(Number(url.pathname.split('/').at(-1)),{...payload,changedBy:session.employeeName}))}
    if (request.method === 'POST' && /^\/api\/vehicles\/\d+\/(compliance|maintenance|fuel|tyres|usage)$/.test(url.pathname)) {if(!accountCan(session,'vehicle_manage'))return sendJson(response,403,{error:'Vehicle management permission is required'});const parts=url.pathname.split('/'),id=Number(parts[3]),type=parts[4],payload=(await readJson(request)).payload;const handlers={compliance:updateVehicleCompliance,maintenance:addMaintenanceRecord,fuel:addFuelRecord,tyres:addTyreRecord,usage:addUsageRecord};return sendJson(response,type==='compliance'?200:201,handlers[type](id,{...payload,changedBy:session.employeeName}))}
    if (request.method === 'GET' && url.pathname === '/api/employees/next-code') return sendJson(response,200,getNextEmployeeCode())
    if (request.method === 'GET' && url.pathname === '/api/employees-sensitive-export') {if(!canViewPayroll(session))return sendJson(response,403,{error:'没有薪资敏感资料导出权限'});return sendJson(response,200,sensitiveEmployeeExport(url.searchParams.get('reason'),session,meta(request)))}
    if (request.method === 'GET' && /^\/api\/employees\/\d+$/.test(url.pathname)) {if(!canManageEmployees(session))return sendJson(response,403,{error:'No permission to view private employee location'});const id=Number(url.pathname.split('/').at(-1)),item=employeeDetail(id,{canViewSensitive:canViewIdentity(session)||canViewPayroll(session),canViewHome:true});return item?sendJson(response,200,item):sendJson(response,404,{error:'Employee not found'})}
    if (request.method === 'POST' && url.pathname === '/api/employees') {if(!canManageEmployees(session))return sendJson(response,403,{error:'没有建立员工权限'});const payload=(await readJson(request)).payload;if(payload.nationalIdNumber&&!canViewIdentity(session))return sendJson(response,403,{error:'没有身份证资料建立权限'});if(['bankAccountNumber','epfNumber','socsoNumber'].some(key=>payload[key])&&!canViewPayroll(session))return sendJson(response,403,{error:'没有薪资资料建立权限'});return sendJson(response,201,createEmployeeWithAccount({...payload,changedBy:session.employeeName},session,meta(request)))}
    if (request.method === 'PATCH' && /^\/api\/employees\/\d+$/.test(url.pathname)) {
      if(!canManageEmployees(session))return sendJson(response,403,{error:'没有修改员工权限'})
      const id=Number(url.pathname.split('/').at(-1)),payload=(await readJson(request)).payload
      assertEmployeePayloadId(id,payload)
      assertOwnerEmploymentChange(db,session,id,payload)
      if(Object.hasOwn(payload,'nationalIdNumber')&&!canViewIdentity(session))return sendJson(response,403,{error:'没有身份证资料修改权限'})
      if(['bankName','bankAccountNumber','bankAccountHolderName','epfNumber','socsoNumber'].some(key=>Object.hasOwn(payload,key))&&!canViewPayroll(session))return sendJson(response,403,{error:'没有薪资资料修改权限'})
      return sendJson(response,200,updateEmployee(id,{...payload,changedBy:session.employeeName}))
    }
    if (request.method === 'POST' && /^\/api\/employees\/\d+\/terminate$/.test(url.pathname)) {
      if(!canManageEmployees(session))return sendJson(response,403,{error:'没有办理离职权限'})
      const id=Number(url.pathname.split('/')[3]),payload=(await readJson(request)).payload
      assertEmployeePayloadId(id,payload)
      assertOwnerEmploymentChange(db,session,id,payload)
      return sendJson(response,200,endEmployeeEmployment(id,{...payload,changedBy:session.employeeName}))
    }
    if (request.method === 'POST' && /^\/api\/employees\/\d+\/rehire$/.test(url.pathname)) {
      if(!canManageEmployees(session))return sendJson(response,403,{error:'没有重新入职权限'})
      const id=Number(url.pathname.split('/')[3]),payload=(await readJson(request)).payload
      assertEmployeePayloadId(id,payload)
      return sendJson(response,200,rehireEmployee(id,{...payload,changedBy:session.employeeName}))
    }
    if (request.method === 'POST' && /^\/api\/employees\/\d+\/sensitive$/.test(url.pathname)) {const id=Number(url.pathname.split('/')[3]),payload=(await readJson(request)).payload,identity=payload.field==='nationalIdNumber',allowed=identity?canViewIdentity(session):canViewPayroll(session);if(!allowed)return sendJson(response,403,{error:'没有查看该敏感资料的权限'});return sendJson(response,200,revealEmployeeField(id,payload.field,payload.reason,session,meta(request)))}
    if (request.method === 'GET' && /^\/api\/employees\/\d+\/sensitive-audit$/.test(url.pathname)) {if(session.role!=='owner_admin')return sendJson(response,403,{error:'只有Owner Admin可以查看敏感资料审计'});return sendJson(response,200,{items:sensitiveAccessLogs(Number(url.pathname.split('/')[3]))})}
    if (request.method === 'POST' && /^\/api\/employees\/\d+\/documents$/.test(url.pathname)) {if(!canViewIdentity(session))return sendJson(response,403,{error:'没有身份证件管理权限'});return sendJson(response,201,addEmployeeDocument(Number(url.pathname.split('/')[3]),(await readJson(request)).payload,session,meta(request)))}
    if (request.method === 'GET' && /^\/api\/employee-documents\/\d+$/.test(url.pathname)) {if(!canViewIdentity(session))return sendJson(response,403,{error:'没有身份证件查看权限'});const file=employeeDocumentFile(Number(url.pathname.split('/')[3]),session,url.searchParams.get('reason'),meta(request));response.writeHead(200,{'Content-Type':file.contentType,'Content-Disposition':attachmentDisposition(file.fileName,true),'Cache-Control':'no-store, private'});return fs.createReadStream(file.absolute).pipe(response)}
    if (request.method === 'POST' && url.pathname === '/api/locations') return sendJson(response,201,createLocation((await readJson(request)).payload))
    if (request.method === 'PATCH' && /^\/api\/locations\/\d+$/.test(url.pathname)) return sendJson(response,200,updateLocation(Number(url.pathname.split('/').at(-1)),(await readJson(request)).payload))
    if (request.method === 'POST' && url.pathname === '/api/schedule-exceptions') return sendJson(response,201,createScheduleException((await readJson(request)).payload))
    if (request.method === 'GET' && url.pathname === '/api/special-requests/customer-search') return sendJson(response,200,{items:searchCustomerBranches(Object.fromEntries(url.searchParams))})
    if (request.method === 'GET' && url.pathname === '/api/special-requests') return sendJson(response,200,{items:listSpecialRequests(Object.fromEntries(url.searchParams))})
    if(/^\/api\/work-memos(?:\/[1-9]\d*)?$/.test(url.pathname)){
      if(!['owner_admin','operations_admin','supervisor','office'].includes(session?.role))return sendJson(response,403,{code:'FORBIDDEN'})
      const id=Number(url.pathname.split('/')[3])||null
      if(request.method==='GET'&&!id)return sendJson(response,200,{items:db.prepare('SELECT * FROM work_memos ORDER BY completed_at DESC,due_date IS NULL,due_date,id DESC').all()})
      if((request.method==='POST'&&!id)||(request.method==='PATCH'&&id)){
        const body=(await readJson(request)).payload
        if(body?.complete&&!['owner_admin','operations_admin','supervisor'].includes(session.role))return sendJson(response,403,{code:'FORBIDDEN'})
        return sendJson(response,id?200:201,writeMemo(db,id,body,session.employeeName||session.username||String(session.id)))
      }
    }
    if(request.method==='POST' && url.pathname==='/api/special-requests/appointments'){
      if(!['owner_admin','operations_admin','supervisor','office'].includes(session?.role))return sendJson(response,403,{code:'FORBIDDEN'})
      return sendJson(response,201,createSpecialRequest((await readJson(request)).payload,db,{appointmentOnly:true}))
    }
    if (request.method === 'POST' && url.pathname === '/api/special-requests') return sendJson(response,201,createSpecialRequest((await readJson(request)).payload))
    if (request.method === 'PATCH' && /^\/api\/special-requests\/\d+$/.test(url.pathname)) return sendJson(response,200,updateSpecialRequest(Number(url.pathname.split('/').at(-1)),(await readJson(request)).payload))
    if (request.method === 'POST' && /^\/api\/special-requests\/\d+\/(schedule|convert-to-existing|link-new-account)$/.test(url.pathname)) {
      const parts=url.pathname.split('/'),id=Number(parts[3]),action=parts[4],payload=(await readJson(request)).payload
      return sendJson(response,200,action==='schedule'?scheduleSpecialRequest(id,payload):action==='convert-to-existing'?convertToExisting(id,payload):linkNewAccount(id,payload))
    }
    if (request.method === 'POST' && url.pathname === '/api/temporary-locations') return sendJson(response,201,addTemporaryLocation((await readJson(request)).payload))
    if (request.method === 'GET' && url.pathname === '/api/temporary-locations') return sendJson(response,200,{items:listTemporaryLocations(Object.fromEntries(url.searchParams))})
    if (request.method === 'POST' && /^\/api\/temporary-locations\/\d+\/adopt$/.test(url.pathname)) {if(!accountCan(session,'gps_review'))return sendJson(response,403,{error:'没有GPS审批权限'});const payload=(await readJson(request)).payload;return sendJson(response,200,adoptTemporaryLocation(Number(url.pathname.split('/')[3]),{...payload,adoptedBy:session.employeeName,adoptedByAccountId:session.id}))}
    if (request.method === 'GET' && url.pathname === '/api/import-batches') return sendJson(response, 200, { items: importBatches() })
    if (request.method === 'GET' && /^\/api\/import-batches\/\d+\/errors$/.test(url.pathname)) return sendJson(response, 200, { items: importErrors(Number(url.pathname.split('/')[3])) })
    if (request.method === 'POST' && url.pathname === '/api/import/preview') return sendJson(response, 200, previewImport((await readJson(request)).payload))
    if (request.method === 'POST' && url.pathname === '/api/import/commit') return sendJson(response, 200, commitImport((await readJson(request)).payload.batchId))
    return sendJson(response, 404, { error: 'Not found' })
  } catch (error) {
    const status=errorStatusFor(error),body={...publicError(error),...(error.publicDetails||{}),requestId}
    console.error(JSON.stringify({event:'api_error',requestId,method:request.method,path:String(request.url||'').split('?')[0],status,errorCode:body.errorCode,message:String(error?.message||error),diagnostic:request.kcsDiagnostic||null}))
    return sendJson(response,status,body)
  }
})

ensureRecommendations()
const stopIncomeScheduler=startIncomeScheduler(db)
const stopPointsScheduler=startPointsScheduler(db)
server.listen(port, host, () => {
  console.log(`[KCS API] ready on http://${host}:${port}`)
  for(const url of sandboxMode?[]:networkUrls())console.log(`[KCS Mobile] ${url}`)
  console.log(`[KCS API] database: ${databasePath}`)
  console.log(`[KCS API] uploads: ${uploadsDir}`)
})

function shutdown() { stopPointsScheduler();stopIncomeScheduler();server.close(() => process.exit(0)) }
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
