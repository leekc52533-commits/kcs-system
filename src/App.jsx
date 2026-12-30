import EmployeePoints from './EmployeePoints.jsx'
import SandboxToolbar from './SandboxToolbar.jsx'
import BackgroundExports from './BackgroundExports.jsx'
import MobileSimulation from './MobileSimulation.jsx'
import {LeaveApprovals,LeaveRecords,UpcomingLeaveCard} from './LeaveRequests.jsx'
import {AttendanceApprovals,AttendanceDaily} from './Attendance.jsx'
import {formatDateDisplay} from './dateDisplay.js'
import CenteredNotice from './CenteredNotice.jsx'
import {WorkCloseApprovals} from './WorkClose.jsx'
import EmployeeEarnings from './EmployeeEarnings.jsx'
import DailyReport from './DailyReport.jsx'
import WorkHistoryPage from './WorkHistoryPage.jsx'
import {historyCategoryLabel} from '../shared/historyCategories.js'
import PickupAppointments from './PickupAppointments.jsx'
import DashboardDataTasks from './DashboardDataTasks.jsx'
import CompanySettingsPage from './CompanySettingsPage.jsx'
import UnloadingArchivePage from './UnloadingArchivePage.jsx'
import EmployeePreview from './EmployeePreview.jsx'
import {NoticeManagement} from './NoticeBoard.jsx'
import DriverArrangementApprovals from './DriverArrangementApprovals.jsx'
import CustomerTransferReviews from './CustomerTransferReviews.jsx'
import {TemporaryCustomerReviews} from './TemporaryCustomerIntakes.jsx'
import OverviewModules from './OverviewModules.jsx'
import CompanyMenu,{personalMenuWords} from './CompanyMenu.jsx'
import SalesPage from './SalesPage.jsx'
import SalePricesPage from './SalePricesPage.jsx'
import BillVoidPage from './BillVoidPage.jsx'
import DriverDateApprovals from './DriverDateApprovals.jsx'
import { Component, useEffect, useState } from 'react'
import './App.css'
import './interactive.css'
import './readability.css'
import './CompactNavigation.css'
import './DesktopPageLayout.css'
import ImportPage from './ImportPage.jsx'
import SpecialRequestsPage from './SpecialRequestsPage.jsx'
import ResourcePage from './ResourcePage.jsx'
import MasterDataPage from './MasterDataPage.jsx'
import {ChangePasswordPage,LoginPage,MobileApp} from './AuthPages.jsx'
import {kuchingDateLabel} from '../shared/kuchingTime.js'
import {I18nProvider,useI18n} from './i18n.jsx'
import BackButton from './BackButton.jsx'
import {confirmNavigation,hasUnsavedNavigation} from './navigation.js'
import AccountProfileMenu from './AccountProfileMenu.jsx'
import {apiErrorMessage,apiRequest} from './apiClient.js'
import {translate} from './translations.js'
import {CustomerBranchHub,DispatchScheduleHub,LocationGpsZoneHub,StaffAccountHub} from './WorkspaceHub.jsx'
import PurchaseBillsPage from './PurchaseBillsPage.jsx'
import CashFloatPage,{CashFloatAlertWatcher} from './CashFloatPage.jsx'
import ExpenseRecordsPage from './ExpenseRecordsPage.jsx'
import ActingCollectorPage from './ActingCollectorPage.jsx'
import DashboardApprovals from './DashboardApprovals.jsx'

const navigation=[['employee-points','▤','points.title'],['earnings','▤','earnings.title'],['dashboard','⌂','nav.dashboard'],['work-history','◷','nav.workHistory'],['notices','▱','notice.title'],['operations','↗','nav.dispatchSchedule'],['acting-collector','▣','nav.actingCollector'],['unloading-records','▤','unloading.title'],['purchase-bills','▤','nav.purchaseBills'],['bill-voids','⊘','void.title'],['expense-records','▧','nav.expenseRecords'],['sales','▤','sales.title'],['cash-float','RM','nav.cashFloat'],['customers','◎','nav.customers'],['buyers','◉','nav.buyers'],['company-settings','⚙','nav.companySettings'],['location-zone','⌖','nav.locationGpsZone'],['vehicles','◇','nav.vehicles'],['materials','▦','nav.materials'],['sale-prices','▦','salePrices.title'],['staff','♙','nav.staffAccounts'],['attendance','◷','attendance.title'],['leave-records','▤','leave.records']]
const modules=[['operations','↗','','','','green'],['special','＋','','','','rose'],['customers','◎','','','','blue'],['vehicles','◇','','','','cyan'],['materials','▦','','','','orange'],['staff','♙','','','','green']]
const pageTitleKeys={special:'nav.special'}
const legacyPages={dispatch:['operations','weekly'],schedule:['operations','schedules'],data:['location-zone','data-quality'],'gps-zone':['location-zone','recommendations'],resources:['vehicles','vehicles'],accounts:['staff','accounts'],'gps-migration':['location-zone','legacy-gps']}
const resolvePage=(raw,tab='')=>{const mapped=legacyPages[raw],page=mapped?.[0]||raw,pageTab=tab||mapped?.[1]||'';return (raw==='data'||(page==='location-zone'&&pageTab==='data-quality'))?{page:'dashboard',tab:''}:page==='customers'&&pageTab==='locations'?{page:'company-settings',tab:''}:page==='location-zone'&&pageTab==='area-zone'?{page:'operations',tab:'area-zone'}:page==='location-zone'?{page:'operations',tab:['address-analysis','recommendations','legacy-gps'].includes(pageTab)?pageTab:'area-zone'}:page==='customers'&&pageTab==='settings'?{page:'operations',tab:'area-zone'}:page==='operations'&&pageTab==='schedules'?{page:'customers',tab:'schedules'}:{page,tab:pageTab}}
class AppErrorBoundary extends Component {
  state={error:null}
  static getDerivedStateFromError(error){return{error}}
  componentDidCatch(error,info){console.error('KCS UI error',error,info)}
  render(){const language=localStorage.getItem('kcs_language')||'en';if(this.state.error)return <main className="auth-page"><section className="auth-card"><div className="auth-logo">!</div><h1>{translate(language,'app.pageError')}</h1><p>{translate(language,'app.pageErrorHelp')}</p><CenteredNotice>{translate(language,'app.unknownPageError')}</CenteredNotice><button onClick={()=>window.location.reload()}>{translate(language,'app.reload')}</button></section></main>;return this.props.children}
}

function AppContent(){
  const[account,setAccount]=useState(undefined),[changing,setChanging]=useState(false),[startupError,setStartupError]=useState(''),[mobileMode,setMobileMode]=useState(false)
  const[guestLanguage,setGuestLanguage]=useState(()=>localStorage.getItem('kcs_language')||'en')
  const applyAccount=next=>{setAccount(next);if(next?.preferredLanguage){localStorage.setItem('kcs_language',next.preferredLanguage);setGuestLanguage(next.preferredLanguage)}}
  const refresh=async()=>{try{const response=await fetch('/api/auth/session'),data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(apiErrorMessage(data));setStartupError('');applyAccount(data.account||null)}catch(error){setStartupError(error.message);setAccount(null)}}
  useEffect(()=>{void refresh()},[])
  const setActingMode=value=>{setMobileMode(value);if(value)sessionStorage.setItem('kcs_acting_collector_mode','1');else sessionStorage.removeItem('kcs_acting_collector_mode')}
  const logout=()=>fetch('/api/auth/logout',{method:'POST'}).finally(()=>{setChanging(false);setActingMode(false);setAccount(null)})
  const selectedLanguage=guestLanguage
  const setLanguage=async value=>{const previous=guestLanguage;localStorage.setItem('kcs_language',value);setGuestLanguage(value);if(account){try{setAccount((await apiRequest('/api/auth/preferences',{method:'PATCH',body:JSON.stringify({preferredLanguage:value})})).account)}catch{localStorage.setItem('kcs_language',previous);setGuestLanguage(previous)}}}
  let content
  if(account===undefined)content=<LoadingScreen/>
  else if(!account)content=<LoginPage onLogin={applyAccount} startupError={startupError?`Login service: ${startupError}`:''}/>
  else if(account.mustChangePassword||changing)content=<ChangePasswordPage account={account} forced={account.mustChangePassword} onDone={updated=>{setChanging(false);setAccount(updated)}} onCancel={()=>setChanging(false)} onLogout={logout}/>
  else if(['driver','crew'].includes(account.role)||(mobileMode&&['supervisor','operations_admin','owner_admin'].includes(account.role)))content=<MobileApp account={{...account,onExitMobile:mobileMode?()=>setActingMode(false):null}} actingDriver={mobileMode} onLogout={logout} onChangePassword={()=>setChanging(true)}/>
  else content=<DesktopApp account={account} onEnterMobile={()=>setActingMode(true)} onLogout={logout} onChangePassword={()=>setChanging(true)}/>
  return <I18nProvider language={selectedLanguage} setLanguage={setLanguage}><SandboxToolbar account={account}/><BackgroundExports key={account?.id||"guest"}>{content}</BackgroundExports></I18nProvider>
}

function LoadingScreen(){const{t}=useI18n();return <main className="auth-page"><div className="auth-card">{t('app.loading')}</div></main>}

export default function App(){const id=new URLSearchParams(window.location.search).get('employeePreview');return <AppErrorBoundary>{new URLSearchParams(window.location.search).get('mobileSimulation')==='1'?<MobileSimulation/>:id&&/^\d+$/.test(id)?<EmployeePreview employeeId={Number(id)}/>:<AppContent/>}</AppErrorBoundary>}

function DesktopApp({account,onLogout,onChangePassword,onEnterMobile}){
  const{t,language}=useI18n()
  useEffect(()=>{
    const main=document.querySelector('.shell>main'),bar=main?.querySelector('.topbar')
    if(!main||!bar||typeof ResizeObserver==='undefined')return
    const update=()=>main.style.setProperty('--desktop-header-height',`${bar.getBoundingClientRect().height}px`)
    const observer=new ResizeObserver(update);observer.observe(bar);update()
    return()=>observer.disconnect()
  },[])
  const[vehicleDetailBack,setVehicleDetailBack]=useState(null)
  const[staffDetailBack,setStaffDetailBack]=useState(null)
  const[collectorDetailBack,setCollectorDetailBack]=useState(null)
  const managementEntry=['supervisor','operations_admin','owner_admin','office'].includes(account.role)
  const initial=()=>{if(managementEntry)return{page:'dashboard',tab:''};const query=new URLSearchParams(window.location.search);return resolvePage(query.get('page')||'dashboard',query.get('tab')||'')}
  const start=initial(),initialZoneId=()=>managementEntry?'':new URLSearchParams(window.location.search).get('zone')||'',[page,setPage]=useState(start.page),[pageTab,setPageTab]=useState(start.tab),[routeZoneId,setRouteZoneId]=useState(initialZoneId),[menuOpen,setMenuOpen]=useState(false)
  useEffect(()=>{if(managementEntry)window.history.replaceState({kcsPage:'dashboard'},'',window.location.pathname+'?page=dashboard')},[])
  const[systemStatus,setSystemStatus]=useState({connected:false,label:t('system.connecting')})
  useEffect(()=>{let active=true;fetch('/api/system/status').then(r=>{if(!r.ok)throw new Error();return r.json()}).then(s=>active&&setSystemStatus({connected:s.database==='connected',label:t('system.database',{version:s.schemaVersion,jodoo:t(s.integrations?.jodoo?.configured?'system.configured':'system.awaiting')})})).catch(()=>active&&setSystemStatus({connected:false,label:t('system.offline')}));return()=>{active=false}},[t])
  useEffect(()=>{
    if(!window.history.state?.kcsPage)window.history.replaceState({kcsPage:page},'',`?page=${page}${pageTab?`&tab=${pageTab}`:''}`)
    const onPop=event=>{if(hasUnsavedNavigation()&&!confirmNavigation(t('common.unsaved'))){window.history.pushState({kcsPage:page},'',`?page=${page}${pageTab?`&tab=${pageTab}`:''}${routeZoneId?`&zone=${routeZoneId}`:''}`);return}const query=new URLSearchParams(window.location.search),raw=query.get('page')||event.state?.kcsPage||'dashboard',resolved=resolvePage(raw,query.get('tab')||'');setPage(resolved.page);setPageTab(resolved.tab);setRouteZoneId(query.get('zone')||'')}
    window.addEventListener('popstate',onPop)
    return()=>window.removeEventListener('popstate',onPop)
  },[page,pageTab,routeZoneId,t])
  const go=(id,tab='')=>{const resolved=resolvePage(id,tab),next=resolved.page,nextTab=resolved.tab;if(next===page&&nextTab===pageTab){setMenuOpen(false);return}if(!confirmNavigation(t('common.unsaved')))return;window.history.pushState({kcsPage:next},'',`?page=${next}${nextTab?`&tab=${nextTab}`:''}`);setPage(next);setPageTab(nextTab);setRouteZoneId('');setMenuOpen(false)}
  const changeTab=tab=>{window.history.replaceState({kcsPage:page},'',`?page=${page}&tab=${tab}`);setPageTab(tab);setRouteZoneId('')}
  const openRouteTemplate=zoneId=>{const value=String(zoneId);window.history.pushState({kcsPage:'operations',routeTemplateFrom:true},'',`?page=operations&tab=route-template&zone=${encodeURIComponent(value)}`);setPage('operations');setPageTab('route-template');setRouteZoneId(value)}
  const closeRouteTemplate=()=>{if(window.history.state?.routeTemplateFrom)window.history.back();else changeTab('area-zone')}
  const title=(page==='work-history'&&pageTab?historyCategoryLabel(pageTab,language):'')||t(navigation.find(x=>x[0]===page)?.[2]||pageTitleKeys[page]||'nav.dashboard'),currentUser={name:account.employeeName,preferenceId:account.id||account.username,role:account.role==='owner_admin'?'admin':account.role==='operations_admin'?'supervisor':account.role,systemRole:account.role,permissions:account.permissions||[]},canAccessBuyer=['owner_admin','operations_admin','supervisor','office'].includes(account.role),canActAsCollector=['owner_admin','operations_admin','supervisor'].includes(account.role),visibleNavigation=navigation.filter(item=>item[0]!=='location-zone'&&(item[0]!=='leave-records'||['owner_admin','operations_admin','supervisor'].includes(account.role))&&(item[0]!=='attendance'||['owner_admin','operations_admin'].includes(account.role)||account.permissions?.includes('employee_manage'))&&(!['employee-points','earnings','work-history'].includes(item[0])||canAccessBuyer)&&(!['buyers','sales','sale-prices','unloading-records','company-settings'].includes(item[0])||canAccessBuyer)&&(item[0]!=='acting-collector'||canActAsCollector))
  const canViewAttendance=['owner_admin','operations_admin'].includes(account.role)||account.permissions?.includes('employee_manage')
  const dateLabel=kuchingDateLabel(new Date(),language==='zh'?'zh-MY':language==='ms'?'ms-MY':'en-MY')
  const backFallback=()=>{if(page==='work-history'&&pageTab)return go('work-history');if(page!=='customers')return go('dashboard');const url=new URL(window.location.href);url.searchParams.set('page','customers');url.searchParams.set('tab','customers');url.searchParams.delete('customer');url.searchParams.delete('branch');window.history.replaceState({kcsPage:'customers'},'',url);setPage('customers');setPageTab('customers');window.dispatchEvent(new PopStateEvent('popstate',{state:{kcsPage:'customers'}}))}
  return <div className="shell"><aside className={menuOpen?'sidebar open':'sidebar'}><div className="brand"><b>K</b><div><strong>KCS Dispatch</strong><span>LEE SAI KER ENTERPRISE</span></div></div><CompanyMenu key={account.id} items={visibleNavigation} page={page} go={go}/><footer><div><i className={systemStatus.connected?'':'offline'}/><span><strong>{t(systemStatus.connected?'system.running':'system.waiting')}</strong><small>{systemStatus.label}</small></span></div><p>LEE SAI KER ENTERPRISE</p></footer></aside>{menuOpen&&<button className="shade" aria-label="Close menu" onClick={()=>setMenuOpen(false)}/>}<main><header className={`topbar${page==='sales'?' sales-topbar':page==='purchase-bills'?' purchase-topbar':page==='expense-records'?' expense-topbar':page==='unloading-records'?' unloading-topbar':page==='bill-voids'?' void-topbar':page==='customers'?' customer-topbar':page==='earnings'?' earnings-topbar':page==='notices'?' notice-topbar':['employee-points','attendance','leave-records','vehicles','cash-float','staff','operations','materials','special','work-history'].includes(page)?' attendance-topbar':page==='acting-collector'?' collector-topbar':''}`}><button className="menu" aria-label="Menu" onClick={()=>setMenuOpen(true)}>☰</button><div><small>KCS DISPATCH SYSTEM</small><div className={page==='sales'?'sales-heading-row':page==='purchase-bills'?'purchase-heading-row':page==='expense-records'?'expense-heading-row':page==='unloading-records'?'unloading-heading-row':page==='bill-voids'?'void-heading-row':page==='customers'?'customer-heading-row':page==='earnings'?'earnings-heading-row':page==='notices'?'notice-heading-row':['employee-points','attendance','leave-records','vehicles','cash-float','staff','operations','materials','special','work-history'].includes(page)?'attendance-heading-row':page==='acting-collector'?'collector-heading-row':undefined}>{page==='materials'&&<span id="materials-header-back"/>}{['employee-points','sales','purchase-bills','expense-records','unloading-records','bill-voids','customers','earnings','notices','acting-collector','attendance','leave-records','vehicles','cash-float','staff','operations','special','work-history'].includes(page)&&<BackButton fallback={backFallback} onClick={page==='acting-collector'&&collectorDetailBack?collectorDetailBack:page==='staff'&&staffDetailBack?staffDetailBack:page==='vehicles'&&vehicleDetailBack?vehicleDetailBack:undefined} iconOnly/>}<strong className={['employee-points','unloading-records','expense-records','bill-voids','purchase-bills','sales','customers','earnings','notices','acting-collector','attendance','leave-records','vehicles','cash-float','staff','operations','materials','special','work-history'].includes(page)?'record-page-title':undefined}>{title}</strong></div></div>{page==='sales'?<div id="sales-header-export"/>:page==='purchase-bills'?<div id="purchase-header-export"/>:page==='expense-records'?<div id="expense-header-export"/>:page==='unloading-records'?<div id="unloading-header-export"/>:page==='bill-voids'?<div id="void-header-actions"/>:page==='customers'?<div id="customer-header-actions"/>:['employee-points','earnings','notices','acting-collector','attendance','leave-records','vehicles','cash-float','staff','operations','materials','work-history'].includes(page)?null:<span>{formatDateDisplay(dateLabel)}</span>}<div id="page-data-exports"/><AccountProfileMenu account={account} onChangePassword={onChangePassword} onAccountManagement={()=>go('staff','accounts')} onLogout={onLogout}/></header>{page!=='employee-points'&&page!=='work-history'&&page!=='leave-records'&&page!=='attendance'&&page!=='acting-collector'&&page!=='notices'&&page!=='earnings'&&page!=='customers'&&page!=='cash-float'&&page!=='dashboard'&&page!=='materials'&&page!=='sale-prices'&&page!=='vehicles'&&page!=='operations'&&page!=='staff'&&page!=='expense-records'&&page!=='sales'&&page!=='unloading-records'&&page!=='purchase-bills'&&page!=='bill-voids'&&page!=='special'&&pageTab!=='route-template'&&<BackButton fallback={backFallback} iconOnly onClick={page==='notices'?()=>go('dashboard'):undefined}/>} {page==='employee-points'&&canAccessBuyer?<EmployeePoints account={account}/>:page==='earnings'&&canAccessBuyer?<EmployeeEarnings canRecordPayment={account.role==='owner_admin'} onBack={backFallback} view={pageTab} onViewChange={tab=>go('earnings',tab)}/>:page==='work-history'&&canAccessBuyer?<WorkHistoryPage account={account} category={pageTab} onCategory={category=>go('work-history',category)} onManageAppointment={id=>go('special','history-request-'+id)}/>:page==='dashboard'?<Dashboard go={go} account={account} items={visibleNavigation}/>:page==='leave-records'&&['owner_admin','operations_admin','supervisor'].includes(account.role)?<LeaveRecords/>:page==='attendance'&&canViewAttendance?<AttendanceDaily/>:page==='notices'?<div className="page"><NoticeManagement/></div>:page==='acting-collector'?<ActingCollectorPage onEnterMobile={onEnterMobile} onDetailBackChange={setCollectorDetailBack}/>:page==='special'?<SpecialRequestsPage focusId={/^(history-)?request-\d+$/.test(pageTab)?Number(pageTab.split('-').at(-1)):null} appointment={pageTab==='appointment'} onDashboard={()=>pageTab.startsWith('history-request-')?go('work-history','appointment'):go('dashboard')} onOpenPlanner={()=>go('operations','weekly')} currentUser={currentUser}/>:page==='operations'?<DispatchScheduleHub initialTab={pageTab||'weekly'} routeZoneId={routeZoneId} onTabChange={changeTab} onBack={backFallback} onOpenRoute={openRouteTemplate} onCloseRoute={closeRouteTemplate} onOpenSpecial={()=>go('special')} currentUser={currentUser}/>:page==='unloading-records'&&canAccessBuyer?<UnloadingArchivePage onBack={backFallback}/>:page==='purchase-bills'?<PurchaseBillsPage onBack={backFallback}/>:page==='bill-voids'?<BillVoidPage onBack={backFallback}/>:page==='sales'&&canAccessBuyer?<SalesPage onBack={backFallback}/>:page==='sale-prices'&&canAccessBuyer?<SalePricesPage onBack={backFallback}/>:page==='expense-records'?<ExpenseRecordsPage onBack={backFallback}/>:page==='cash-float'?<CashFloatPage onBack={backFallback}/>:page==='customers'?<CustomerBranchHub onBack={backFallback} initialTab={pageTab||'customers'} onTabChange={changeTab} currentUser={currentUser}/>:page==='company-settings'&&canAccessBuyer?<CompanySettingsPage/>:page==='buyers'&&canAccessBuyer?<MasterDataPage currentUser={currentUser} initialTab="buyers" allowedTabs={['buyers']}/>:page==='location-zone'?<LocationGpsZoneHub initialTab={pageTab||'locations'} onTabChange={changeTab} currentUser={currentUser}/>:page==='vehicles'?<ResourcePage fixedTab initialTab="vehicles" currentUser={currentUser} onDetailBackChange={setVehicleDetailBack}/>:page==='materials'?<MasterDataPage currentUser={currentUser} initialTab="materials" allowedTabs={['materials']}/>:page==='staff'?<StaffAccountHub onDetailBackChange={setStaffDetailBack} onBack={backFallback} initialTab={pageTab||'employees'} onTabChange={changeTab} currentUser={currentUser} account={account}/>:page==='sync'?<ImportPage onBack={()=>go('dashboard')}/>:<Placeholder page={page} go={go}/>}</main><CashFloatAlertWatcher go={go}/></div>
}

function Dashboard({go,account,items}){
  const{t,language}=useI18n(),[preferences,setPreferences]=useState(null)
  useEffect(()=>{let active=true;const load=()=>apiRequest('/api/personal-menu').then(r=>{if(active)setPreferences(r)}).catch(()=>{});load();window.addEventListener('kcs-personal-menu-saved',load);return()=>{active=false;window.removeEventListener('kcs-personal-menu-saved',load)}},[account.id])
  return <div className="page"><DailyReport account={account}/>{['owner_admin','operations_admin','supervisor','office'].includes(account.role)&&<PickupAppointments onHistory={()=>go('work-history')} canComplete={['owner_admin','operations_admin','supervisor'].includes(account.role)} onRegister={()=>go('special','appointment')} onManage={id=>go('special','request-'+id)}/>}<UpcomingLeaveCard account={account} onOpen={()=>go('leave-records')}/><section className="data dashboard-needs-action"><AttendanceApprovals account={account}/><LeaveApprovals account={account}/><DashboardDataTasks onOpenCustomers={()=>go('customers','customers')}/><DashboardApprovals enabled onOpenBillVoids={()=>go('bill-voids')}/><TemporaryCustomerReviews/><CustomerTransferReviews/><WorkCloseApprovals/><DriverArrangementApprovals/><DriverDateApprovals onPlanner={date=>{sessionStorage.setItem('kcs-review-planner-date',date);go('operations','weekly')}}/></section><section className="dashboard-features"><div className="heading"><h2>{t('dashboard.features')}</h2><button onClick={()=>window.dispatchEvent(new Event('kcs-edit-personal-menu'))}>{personalMenuWords[language].edit}</button></div><OverviewModules preferences={preferences} items={items} go={go}/></section></div>
}
function Heading({title,action}){const{t}=useI18n();return <div className="heading"><div><h2>{title}</h2></div>{action&&<button onClick={action}>{t('dashboard.viewAll')}</button>}</div>}
function Placeholder({page,go}){const{t}=useI18n(),m=modules.find(x=>x[0]===page);return <div className="page placeholder"><button onClick={()=>go('dashboard')}>← {t('common.back')}</button><section><i className={m[5]}>{m[1]}</i><h1>{t(navigation.find(item=>item[0]===page)?.[2]||'nav.dashboard')}</h1></section></div>}
