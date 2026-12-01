import { AccountActions } from './AccountActions';
import { Feedback, Select, ProblemPage, useToast } from './Interface';
import { loadProfilePhoto, ProfileAvatar, ProfilePhotoSettings, saveProfilePhoto } from './ProfilePhoto';
import { loadLimits } from './energyLimits';
import type { EnergyLimit, EnergyLimits } from './energyLimits';
import { billingMonth, moneyRate, useMeralcoRates } from './meralco';
import { MeterManagement } from './MeterManagement';
import { claimMeter, loadRegistry } from './meterRegistry';
import type { HouseholdId, MeterRecord } from './meterRegistry';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Link, NavLink, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AppleLogo, GoogleLogo, EnvelopeSimple, Eye, EyeSlash, LockSimple, Pulse, Bell, ChartBar, Cpu, CurrencyCircleDollar, Gauge as GaugeIcon, House, List, Plugs, ShieldCheck, Sliders, Table, Users, X } from '@phosphor-icons/react';
import { csv, dialMetrics, history, households, load, metrics, num, peso, powerSeries, reading, reference, sampleInterval, sampleTicks, sampleTime, save, shortDate, time, total } from './data';
import type { Home, Role, Scenario } from './data';
import { Chart, DataTable, Gauge, Panel, Register } from './Visuals';

const routes = [
  ['/app/overview','Overview',House], ['/app/live','Live monitoring',Pulse], ['/app/analytics','Energy analytics',ChartBar],
  ['/app/billing','Billing & costs',CurrencyCircleDollar], ['/app/limits','Energy limits',GaugeIcon],
  ['/admin/households','Households',Users], ['/app/devices','Devices',Cpu],
  ['/app/alerts','Alerts & events',Bell], ['/app/connectivity','Connectivity',Plugs],
  ['/app/logs','Data logs',Table], ['/app/safety','Diagnostics',ShieldCheck],
  ['/admin/audit','Audit log',Table], ['/app/settings','Settings',Sliders],
] as const;
type Preferences = { mode:'digital'|'instrument'; rate:number; rateSource:'meralco'|'manual'; limits:EnergyLimits; reduced:boolean; name:string };
const defaults:Preferences={mode:'digital',rate:8.15,rateSource:'meralco',limits:loadLimits(null),reduced:false,name:'KuryenTrack account'};
function loadPreferences():Preferences {
  const saved=load<(Partial<Preferences>&{limit?:unknown;warning?:unknown})|null>('preferences',null);
  if (!saved || typeof saved!=='object') return defaults;
  const valid=(value:unknown,min:number,max:number):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max;
  return {mode:saved.mode==='instrument'?'instrument':'digital',rate:valid(saved.rate,.01,1000)?saved.rate:defaults.rate,
    rateSource:saved.rateSource==='manual'||(saved.rateSource===undefined&&valid(saved.rate,.01,1000)&&saved.rate!==defaults.rate)?'manual':'meralco',
    limits:loadLimits(saved.limits,saved.limit,saved.warning),
    reduced:saved.reduced===true,name:typeof saved.name==='string'&&saved.name.trim()?saved.name.slice(0,80):defaults.name};
}

const workspaceNames:Record<Role,string>={owner:'My household',admin:'Pilot site'};

const scenarios=[['normal','Normal readings'],['high','High consumption'],['voltage','Overvoltage'],['offline','Disconnected']] as const;
const baseAlerts=[
  {id:'load',unit:'3C',title:'High consumption',severity:'Warning',value:'13.73 kWh',threshold:'12 kWh',status:'active',minutes:7},
  {id:'voltage',unit:'3A',title:'Overvoltage',severity:'Warning',value:'245.8 V',threshold:'245 V',status:'resolved',minutes:21},
];
type Alert = typeof baseAlerts[number];

function Status({children,warning=false}:{children:ReactNode;warning?:boolean}) { return <span className={'status '+(warning?'warning':'')}>{children}</span>; }

export function App() {
  const {pathname}=useLocation();
  const navigate=useNavigate();
  const [role,setRole]=useState<Role|null>(()=>{
    const value=load<unknown>('role',null);return value==='owner'||value==='admin'?value:null;
  });
  const [prefs,setPrefs]=useState(loadPreferences);
  const [photo,setPhoto]=useState(loadProfilePhoto);
  const meralco=useMeralcoRates();
  const [scope,setScope]=useState('all');
  const [scenario,setConnectionScenario]=useState<Scenario>('normal');
  const [sampleScenario,setSampleScenario]=useState<Exclude<Scenario,'offline'>>('normal');
  function setScenario(next:Scenario){
    setConnectionScenario(next);
    if(next!=='offline')setSampleScenario(next);
  }
  const [frozen,setFrozen]=useState(false);
  const [tick,setTick]=useState(0);
  const [menu,setMenu]=useState(false);
  const [mobile,setMobile]=useState(()=>typeof window!=='undefined' && window.matchMedia('(max-width: 900px)').matches);
  useEffect(()=>{
    const query=window.matchMedia('(max-width: 900px)');
    const update=()=>{setMobile(query.matches);if(!query.matches)setMenu(false);};
    query.addEventListener('change',update);
    return ()=>query.removeEventListener('change',update);
  },[]);
  const [pointerInput,setPointerInput]=useState(false);
  function closeMenu(restore=false){
    setMenu(false);
    if(restore)requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>('.menu-button')?.focus());
  }
  useEffect(()=>{
    if(!menu)return;
    const bodyOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    document.querySelector<HTMLElement>('.sidebar-close')?.focus();
    return ()=>{document.body.style.overflow=bodyOverflow;};
  },[menu]);
  const [acks,setAcks]=useState<string[]>(()=>{const value=load<unknown>('acks',[]);return Array.isArray(value)?value.filter(item=>typeof item==='string'):[];});
  const [meters,setMeters]=useState(loadRegistry);
  const [notice,setNotice]=useState('');
  const [claimed,setClaimed]=useState(()=>load<unknown>('claimed',false)===true);
  const activeRole=role==='owner'?'owner':'admin';
  const allowed=activeRole==='admin'?households:households.slice(0,1);
  const deviceCount=allowed.length+meters.filter(meter=>allowed.some(home=>home.id===meter.household)).length;
  const selected=allowed.filter(home=>scope==='all'||scope===home.id);
  const homes=selected.length?selected:allowed;
  const stamped=reference+tick*sampleInterval;
  useEffect(()=>{
    if(frozen||scenario==='offline')return;
    const timer=window.setInterval(()=>setTick(n=>n+1),sampleInterval);
    return ()=>window.clearInterval(timer);
  },[frozen,scenario]);
  useEffect(()=>{
    setMenu(false);
    if(pathname.startsWith('/admin/')&&activeRole!=='admin')return;
    const title=routes.find(([url])=>url===pathname)?.[1];
    if(title)document.title=title+' · KuryenTrack';
  },[pathname,activeRole]);
  function saveMeters(records:MeterRecord[]){setMeters(records);save('meter-registry',records);}
  function signOut(){
    setRole(null);save('role',null);navigate('/login',{replace:true});
  }
  function deleteAccount(){
    const reset={...defaults,limits:prefs.limits};
    try {
      localStorage.setItem('kt-r21:preferences',JSON.stringify(reset));
      localStorage.removeItem('kt-r21:acks');
      if(!saveProfilePhoto(null))return false;
      localStorage.setItem('kt-r21:role','null');
    } catch {
      return false;
    }
    setPrefs(reset);setPhoto(null);setAcks([]);setNotice('');signOut();
    return true;
  }
  function update(next:Preferences){setPrefs(next);save('preferences',next);}
  function enter(next:Role){setRole(next);save('role',next);setScope(next==='owner'?'3A':'all');navigate('/app/overview');}
  const alerts:Alert[]=[...baseAlerts];
  if(scenario!=='normal') alerts.unshift({id:scenario+'-scenario',unit:homes[0].id,title:scenarios.find(([id])=>id===scenario)![1],severity:scenario==='offline'?'Info':'Warning',
    value:scenario==='offline'?'Link lost':scenario==='voltage'?'246.2 V':num(reading(homes[0],scenario,tick).power)+' W',
    threshold:scenario==='offline'?'Expected heartbeat':scenario==='voltage'?'245 V':'500 W',status:'active',minutes:0});
  for(const home of homes){
    const used=monthEnergy(home);
    const {target,warning}=prefs.limits[home.id];
    if(used/target*100>=warning)alerts.push({id:'limit-'+home.id,unit:home.id,title:'Monthly limit warning',
      severity:'Warning',value:num(used)+' kWh',threshold:num(target*warning/100)+' kWh ('+warning+'% of '+num(target)+' kWh)',status:'active',minutes:0});
  }
  const visibleAlerts=alerts.filter(alert=>homes.some(home=>home.id===alert.unit));
  function acknowledge(id:string){const next=[...new Set([...acks,id])];setAcks(next);save('acks',next);}

  if (['/login','/register','/forgot-password','/reset-password','/onboarding'].includes(pathname)) return <Account key={pathname} path={pathname} onEnter={enter} reduced={prefs.reduced} onClaim={(serial,code)=>{
    if(serial==='AM-3A'){
      if(code==='EXPIRED') return 'This sample claim code has expired.';
      if(claimed||code==='CLAIMED') return 'This sample meter is already claimed.';
      if(code!=='PILOT-3A') return 'Serial and claim code do not match.';
      setClaimed(true);save('claimed',true);
    }else{
      const result=claimMeter(meters,serial,code,'3A',Date.now());
      if('error' in result) return result.error ?? 'Unable to claim meter.';
      saveMeters(result.records);
    }
    setNotice(serial+' claimed for Unit 3A.');
    setRole('owner');save('role','owner');setScope('3A');navigate('/app/devices');
  }}/>;
  if(pathname==='/')return <Navigate to={role?"/app/overview":"/login"} replace/>;
  const detailId=/^\/admin\/households\/([^/]+)$/.exec(pathname)?.[1];
  const detail=households.find(home=>home.id===detailId);
  const page=routes.find(([url])=>url===pathname);
  if(!page&&!detail&&pathname!=='/admin/devices')return <ProblemPage kind="404"/>;
  if(!role)return <Navigate to="/login" replace/>;
  if(pathname.startsWith('/admin/')&&activeRole!=='admin')return <ProblemPage kind="403"/>;
  const instrument=prefs.mode==='instrument';
  const referenceRate=prefs.rateSource==='meralco'?meralco.feed?.rates['2026-11']:undefined;
  const effectivePrefs={...prefs,rate:referenceRate?.phpPerKwh??prefs.rate};
  const props={homes,prefs:effectivePrefs,scenario,sampleScenario,tick,instrument};
  const unread=visibleAlerts.filter(alert=>alert.status==='active'&&!acks.includes(alert.id)).length;

  return <div className={'shell '+(instrument?'instrument ':'')+(prefs.reduced?'reduced ':'')+(pointerInput?'pointer-input':'')}
    onPointerDownCapture={()=>setPointerInput(true)} onKeyDownCapture={()=>setPointerInput(false)}>
    <a className="skip" href="#content">Skip to content</a>
    <div className={'drawer-backdrop '+(menu?'visible':'')} onClick={()=>closeMenu(true)} aria-hidden="true"/>
    <aside id="app-navigation" inert={mobile&&!menu} className={'sidebar '+(menu?'expanded':'')} onKeyDown={event=>{if(event.key==='Escape')closeMenu(true);}}>
      <div className="sidebar-head">
        <Link className="brand" to="/app/overview" onClick={()=>closeMenu(menu)}><img src="/kuryentrack.svg" alt="" width="40" height="40"/><span><strong>KuryenTrack</strong><small>AutoMeter</small></span></Link>
        <button type="button" className="sidebar-close icon-button" onClick={()=>closeMenu(true)} aria-label="Close navigation"><X size={22}/></button>
      </div>
      <nav aria-label="Main navigation">{routes.filter(([url])=>activeRole==='admin'||!url.startsWith('/admin')).map(([url,label,Icon])=>
        <NavLink key={url} to={url} onClick={()=>closeMenu(menu)}><Icon size={18}/>{label}</NavLink>)}</nav>
      <div className="sidebar-profile">
        <ProfileAvatar name={prefs.name} photo={photo}/>
        <div><strong>{prefs.name}</strong><small>{deviceCount} {deviceCount===1?'device':'devices'}</small></div>
      </div>
    </aside>
    <div className="workspace" inert={menu}>
      <header className="topbar">
        <button className="menu-button icon-button" onClick={()=>setMenu(!menu)} aria-label={menu?'Close navigation':'Open navigation'} aria-expanded={menu} aria-controls="app-navigation">{menu?<X size={23}/>:<List size={23}/>}</button>
        <div className="site"><strong>Mt. Apo Building</strong><small>Pasig City · Philippines</small></div>
        <div className="top-actions">
          <Link className="icon-button notifications" aria-label={unread+' unread alerts'} to="/app/alerts"><Bell size={21}/>{unread>0&&<b>{unread}</b>}</Link>
          <details className="account" key={pathname}><summary aria-label={prefs.name+' account menu'} title={prefs.name}><ProfileAvatar name={prefs.name} photo={photo}/></summary><div><strong>{prefs.name}</strong><small>{workspaceNames[activeRole]}</small><Link to="/app/settings">Account settings</Link><button onClick={signOut}>Sign out</button></div></details>
        </div>
      </header>
      <main id="content" tabIndex={-1}>
        <div className="page-head"><div><h1>{detail?.label??page?.[1]??'Devices'}</h1>{pathname!=='/app/settings'&&<p>{shortDate(stamped)} 2026 · {sampleTime(stamped)} PHT · {scenario==='offline'?'Last known sample':frozen?'Paused sample':'Simulated live · 5-second updates'}</p>}</div>
          <div className="toolbar">
            {activeRole==='admin'&&!detail&&pathname!=='/app/settings'&&<Select label="Household" value={scope} onValueChange={value=>setScope(value)}><option value="all">All households</option>{allowed.map(home=><option value={home.id} key={home.id}>{home.label}</option>)}</Select>}
            {['/app/overview','/app/live'].includes(pathname)&&<button type="button" disabled={scenario==='offline'} onClick={()=>setFrozen(!frozen)}>{frozen?'Resume readings':'Pause readings'}</button>}
            {['/app/overview','/app/live'].includes(pathname)&&<Select label="Display" value={prefs.mode} onValueChange={value=>update({...prefs,mode:value==='instrument'?'instrument':'digital'})}><option value="digital">Digital</option><option value="instrument">Instrument</option></Select>}
          </div>
        </div>
        <div className="route-content motion-reveal" key={pathname}>
        {notice&&pathname==='/app/devices'&&<Feedback tone="success" onDismiss={()=>setNotice('')}>{notice}</Feedback>}
        {pathname==='/app/overview'&&<Overview {...props} alerts={visibleAlerts}/>}
        {pathname==='/app/live'&&<Live {...props}/>}
        {pathname==='/app/analytics'&&<Analytics {...props}/>}
        {pathname==='/app/billing'&&<Billing {...props} savedRate={prefs.rate} meralco={meralco}/>}
        {pathname==='/app/limits'&&<Limits homes={homes} limits={prefs.limits} update={(id,limit)=>{
          const previous=prefs.limits[id];
          if(previous.target===limit.target&&previous.warning===limit.warning)return;
          update({...prefs,limits:{...prefs.limits,[id]:limit}});
          const nextAcks=acks.filter(key=>key!=='limit-'+id);
          setAcks(nextAcks);save('acks',nextAcks);
        }}/>}
        {pathname==='/app/alerts'&&<Alerts alerts={visibleAlerts} acks={acks} acknowledge={acknowledge}/>}
        {pathname==='/admin/households'&&<Households {...props} meters={meters}/>}
        {detail&&<div className="stack"><Live {...props} homes={[detail]}/><Panel title="Ownership and events"><Register rows={[[ 'Members','1 owner' ],['Assigned meters',['AM-'+detail.id,...meters.filter(meter=>meter.household===detail.id).map(meter=>meter.serial)].join(', ')]]}/><Alerts alerts={alerts.filter(a=>a.unit===detail.id)} acks={acks} acknowledge={acknowledge}/></Panel></div>}
        {['/app/devices','/admin/devices'].includes(pathname)&&<div className="stack">
          <Devices homes={homes} scenario={scenario} admin={activeRole==='admin'}/>
          <MeterManagement admin={activeRole==='admin'}
            records={activeRole==='admin'?meters:meters.filter(meter=>meter.household==='3A')} save={saveMeters}/>
        </div>}
        {pathname==='/app/connectivity'&&<Connectivity scenario={scenario} setScenario={setScenario} stamped={stamped}/>}
        {pathname==='/app/logs'&&<Logs {...props}/>}
        {pathname==='/app/safety'&&<Safety {...props}/>}
        {pathname==='/admin/audit'&&<Audit/>}
        {pathname==='/app/settings'&&<Settings prefs={prefs} signOut={signOut} deleteAccount={deleteAccount} photo={photo} onPhoto={value=>{setPhoto(value);return saveProfilePhoto(value);}} update={update} role={activeRole} setRole={enter} frozen={frozen} setFrozen={setFrozen} scenario={scenario} setScenario={setScenario} reset={()=>{setTick(0);setScenario('normal');setFrozen(true);setAcks([]);save('acks',[]);}}/>}
        </div>
      </main>
    </div>
  </div>;
}

type View = {homes:readonly Home[];prefs:Preferences;scenario:Scenario;sampleScenario:Scenario;tick:number;instrument:boolean};
const indices=(homes:readonly Home[])=>homes.map(home=>households.indexOf(home));
const energy=(homes:readonly Home[],rows=history.slice(-28))=>total(rows.flatMap(day=>indices(homes).map(i=>day.kwh[i])));
const monthEnergy=(home:Home)=>energy([home]);
function Metrics({homes,scenario,sampleScenario,tick,instrument}:View){
  const first=reading(homes[0],sampleScenario,tick);
  const multiple=homes.length>1;
  const watts=total(homes.map(home=>reading(home,sampleScenario,tick).power));
  const get=(key:typeof metrics[number][0] | 'temperature')=>key==='power'?watts:multiple?null:first[key];
  function range(key: Exclude<typeof metrics[number][0] | 'temperature', 'energy' | 'power'>) {
    const values=homes.map(home=>reading(home,sampleScenario,tick)[key]);
    const min=Math.min(...values),max=Math.max(...values);
    return [min,max] as const;
  }
  const formatRange=(values:readonly [number,number])=>num(values[0])===num(values[1])?num(values[0]):values.map(num).join('–');
  return <div key={instrument?'instrument':'digital'} className={instrument?'instrument-bank motion-reveal':'metric-grid motion-reveal'}>
    {instrument?<><div className="gauge-grid">{dialMetrics.map(([key,label,unit,max])=><Gauge key={key} label={key==='power'&&multiple?'Total active power':label} value={get(key)} unit={unit} max={key==='power'&&multiple?5000:max}
      range={multiple&&key!=='power'&&key!=='energy'?range(key):undefined}/>)}</div>
      <div className="mechanical"><span>{multiple?'Cycle energy':'Lifetime energy'}</span><strong key={num(multiple?energy(homes):first.energy)} className="reading-change">{num(multiple?energy(homes):first.energy)} kWh</strong><Status warning={scenario==='offline'}>{scenario==='offline'?'Stale · Offline':'Simulated'}</Status></div></>:
      metrics.map(([key,label,unit])=>{
        const display=key==='energy'&&multiple?num(energy(homes)):multiple&&key!=='power'&&key!=='energy'?formatRange(range(key)):num(get(key)!);
        return <Link className="metric" key={key} to={'/app/live?metric='+key}>
        <span className="metric-label"><Pulse size={16}/>{multiple&&key==='power'?'Total active power':multiple&&key==='energy'?'Cycle energy':label}</span>
        <span className="metric-reading"><strong key={display} className="reading-change">{display}</strong>{unit&&<span className="metric-unit">{unit}</span>}</span>
        <small className="metric-caption">{multiple&&key!=='power'&&key!=='energy'?'Across households':multiple?'Combined total':'Meter reading'}</small>
      </Link>;})}
  </div>;
}
function Power({homes,sampleScenario,tick,instrument,window=60}:{homes:readonly Home[];sampleScenario:Scenario;tick:number;instrument:boolean;window?:number}){
  const count=window===15?13:25;
  const timestamps=sampleTicks(tick,count,window).map(sample=>time(reference+sample*sampleInterval));
  return <Chart values={powerSeries(homes,sampleScenario,tick,count,window).map(value=>[value])} labels={timestamps} unit="W" instrument={instrument}/>;
}
function Daily({homes,days=7,instrument=false}:{homes:readonly Home[];days?:number;instrument?:boolean}){
  const rows=history.slice(-days);
  return <><Chart values={rows.map(day=>indices(homes).map(i=>day.kwh[i]))} labels={rows.map(day=>shortDate(day.date))} unit="kWh" bars instrument={instrument}/>
    <div className="legend">{homes.map((home,i)=><span key={home.id}><i className={'series-'+i}/>{home.label}</span>)}</div></>;
}
function Overview(props:View&{alerts:Alert[]}){
  const {homes,prefs,alerts,scenario,sampleScenario,tick}=props;
  const today=energy(homes,history.slice(-1));
  const power=powerSeries(homes,sampleScenario,tick,25);
  const used=energy(homes);
  return <div className="stack">
    <Metrics {...props}/>
    <div className="overview-grid">
      <Panel className="wide" title="Active power trend" action={<Status warning={scenario==='offline'}>{scenario==='offline'?'Stale':'Sample'}</Status>}><Power {...props}/></Panel>
      <Panel title="Households"><Register rows={homes.map(home=>[home.label,<span>{num(reading(home,sampleScenario,tick).power)} W · {scenario==='offline'?'Offline':'Online'}</span>])}/></Panel>
      <Panel className="wide" title="Daily energy consumption"><Daily homes={homes} instrument={props.instrument}/></Panel>
      <Panel title="Today’s summary"><Register rows={[[ 'Energy',num(today)+' kWh' ],['Sample peak',num(Math.max(...power))+' W'],['Sample average',num(total(power)/power.length)+' W'],['Estimated cost',peso(today*prefs.rate)]]}/></Panel>
      <Panel title="Projected monthly bill" action={<Link to="/app/billing">Breakdown</Link>}><strong className="large">{peso(used/28*30*prefs.rate)}</strong><p className="muted">Based on 28 simulated days · {moneyRate(prefs.rate)} / kWh</p></Panel>
      <Panel title={homes.length>1?'Combined monthly limits':'Monthly kWh limit'} action={<Link to="/app/limits">Manage</Link>}>
        <LimitBar used={used} target={total(homes.map(home=>prefs.limits[home.id].target))}
          warning={homes.length===1?prefs.limits[homes[0].id].warning:undefined}/>
      </Panel>
      <Panel title="Recent alerts" action={<Link to="/app/alerts">View all</Link>}><Register rows={alerts.slice(0,3).map(alert=>[alert.title+' · '+alert.unit,<Status warning={alert.status==='active'}>{alert.status}</Status>])}/>{!alerts.length&&<p className="muted">No alerts in this scope.</p>}</Panel>
    </div>
  </div>;
}
function Live(props:View){
  const [window,setWindow]=useState(60);
  const [meter,setMeter]=useState('all');
  const {search}=useLocation();
  const [metric,setMetric]=useState(()=>{const key=new URLSearchParams(search).get('metric');return metrics.some(([id])=>id===key)?key!:'power';});
  const homes=props.homes.filter(home=>meter==='all'||home.id===meter);
  const selected=homes.length?homes:props.homes;
  const key=metrics.find(([id])=>id===metric)??metrics[2];
  const sample=selected.map(home=>reading(home,props.sampleScenario,props.tick));
  const samples=sampleTicks(props.tick,window===15?13:25,window);
  return <div className="stack">
    <div className="toolbar"><Select label="Meter" value={homes.length?meter:'all'} onValueChange={value=>setMeter(value)}><option value="all">All in scope</option>{props.homes.map(home=><option key={home.id} value={home.id}>AM-{home.id}</option>)}</Select>
      <Select label="Time window" value={window} onValueChange={value=>setWindow(Number(value))}><option value={15}>15 minutes</option><option value={60}>1 hour</option><option value={1440}>24 hours</option></Select>
      <Select label="Metric" value={metric} onValueChange={value=>setMetric(value)}>{metrics.map(([id,label])=><option key={id} value={id}>{label}</option>)}</Select></div>
    <Metrics {...props} homes={selected}/>
    <Panel title="Electrical readings" action={<Status warning={props.scenario==='offline'}>{props.scenario==='offline'?'Stale':'Wi-Fi · Simulated'}</Status>}>
      <DataTable headers={['Meter',...metrics.map(([,label,unit])=>unit?label+' ('+unit+')':label)]} rows={sample.map(home=>['AM-'+home.id,...metrics.map(([id])=><span key={num(home[id])} className="reading-change">{num(home[id])}</span>)])}/>
    </Panel>
    <Panel title={metric==='power'?'Active power trace':key[1]+' by meter'}>{metric==='power'?<Power {...props} homes={selected} window={window}/>:<><Chart values={samples.map(tick=>selected.map(home=>reading(home,props.sampleScenario,tick)[key[0]]))}
        labels={samples.map(tick=>time(reference+tick*sampleInterval))} unit={key[2]||'PF'} instrument={props.instrument}/>
        <div className="legend">{selected.map((home,i)=><span key={home.id}><i className={'series-'+i}/>{home.label}</span>)}</div></>}</Panel>
  </div>;
}
function Analytics(props:View){
  const [days,setDays]=useState(7);
  const {homes,prefs}=props;
  const rows=history.slice(-days);
  const usage=energy(homes,rows);
  const previous=energy(homes,history.slice(-days*2,-days));
  const data=rows.map(day=>[shortDate(day.date),...indices(homes).map(i=>num(day.kwh[i])),num(total(indices(homes).map(i=>day.kwh[i])))] as const);
  return <div className="stack">
    <div className="toolbar"><Select label="Period" value={days} onValueChange={value=>setDays(Number(value))}><option value={1}>Today</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></Select></div>
    <div className="summary-grid">{[['Period energy',num(usage)+' kWh'],['Daily average',num(usage/days)+' kWh'],['Estimated cost',peso(usage*prefs.rate)],['Previous period',previous?num((usage/previous-1)*100)+'% change':'Unavailable']].map(([label,value])=><Panel key={label} title={label}><strong className="large">{value}</strong></Panel>)}</div>
    <Panel title="Daily consumption"><Daily homes={homes} days={days} instrument={props.instrument}/></Panel>
    <Panel title="Consumption history" action={<button onClick={()=>csv('kuryentrack-usage.csv',[['Date',...homes.map(home=>home.label+' (kWh)'),'Total (kWh)'],
      ...rows.map(day=>[new Date(day.date).toISOString().slice(0,10),...indices(homes).map(i=>day.kwh[i]),total(indices(homes).map(i=>day.kwh[i]))])])}>Export CSV</button>}>
      <DataTable headers={['Date',...homes.map(home=>home.label+' (kWh)'),'Total (kWh)']} rows={[...data].reverse()}/>
    </Panel>
  </div>;
}
function Billing({homes,prefs,savedRate,meralco}:View&{savedRate:number;meralco:ReturnType<typeof useMeralcoRates>}){
  const [period,setPeriod]=useState('current');
  const rows=period==='current'?history.slice(-28):history.slice(-59,-28);
  const used=energy(homes,rows);
  const month=period==='current'?'2026-11':'2026-10';
  const published=prefs.rateSource==='meralco'?meralco.feed?.rates[month]:undefined;
  const appliedRate=published?.phpPerKwh??savedRate;
  const latest=meralco.feed?.latest;
  const latestRate=latest?meralco.feed?.rates[latest]:undefined;
  return <div className="stack">
    <div className="toolbar"><Select label="Billing period" value={period} onValueChange={value=>setPeriod(value)}><option value="current">November 2026</option><option value="previous">October 2026</option></Select></div>
    <Panel title="Meralco residential reference rate" action={<button type="button" onClick={meralco.refresh} disabled={meralco.status==='loading'}>Refresh rate</button>}>
      {latestRate&&latest&&<div className="stack">
        <strong className="large">{moneyRate(latestRate.phpPerKwh)} / kWh</strong>
        <p className="muted">{billingMonth(latest)} billing · <a href={latestRate.source} target="_blank" rel="noreferrer">Meralco publication</a></p>
        <p className="muted">Source checked {new Intl.DateTimeFormat('en-PH',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Manila'}).format(new Date(meralco.feed!.checkedAt))} PHT. The published rate is for a typical household. Your effective rate can vary.</p>
      </div>}
      {meralco.status==='loading'&&<p className="muted" role="status">Checking the rate feed…</p>}
      {meralco.status==='error'&&<Feedback tone="error">{latestRate?'Could not refresh. Showing the last loaded rate.':'The Meralco rate feed is unavailable.'}</Feedback>}
      <p className="muted"><Link to="/app/settings">Change rate source</Link></p>
    </Panel>
    <div className="split"><Panel title="Estimated cost to date">
      <strong className="large">{peso(used*appliedRate)}</strong>
      <p className="muted">{num(used)} sample kWh at {moneyRate(appliedRate)} / kWh</p>
      <p className="muted">{published?<a href={published.source} target="_blank" rel="noreferrer">Meralco · {billingMonth(month)}</a>:
        prefs.rateSource==='manual'?'Manual rate from Settings':'Saved rate used while this month’s Meralco rate is unavailable.'}</p>
    </Panel>
    {period==='current'&&<Panel title="Projected month-end cost"><strong className="large">{peso(used/28*30*appliedRate)}</strong><p className="muted">Average across 28 sample days × 30 days × rate.</p></Panel>}</div>
    <Panel title="Daily breakdown"><DataTable headers={['Date','Energy (kWh)','Estimated cost']} rows={[...rows].reverse().map(day=>{
      const kwh=energy(homes,[day]);return [shortDate(day.date),num(kwh),peso(kwh*appliedRate)];
    })}/></Panel>
  </div>;
}

function LimitBar({used,target,warning}:{used:number;target:number;warning?:number}){
  return <div className="limit"><div className="limit-track"><progress max={target} value={used} aria-label="Monthly energy used"/>{warning!==undefined&&<i style={{left:warning+'%'}} aria-hidden="true"/>}</div>
    <p><strong>{num(used)} / {num(target)} kWh</strong><span>{num(used/target*100)}%</span></p>
    <small>{num(Math.abs(target-used))} kWh {used>target?'over limit':'remaining'}</small></div>;
}
function Limits({homes,limits,update}:{
  homes:readonly Home[]; limits:EnergyLimits; update:(id:HouseholdId,value:EnergyLimit)=>void;
}){
  const toast=useToast();
  const [editing,setEditing]=useState<HouseholdId|null>(null);
  return <div className="stack">
    <p className="muted">Each household sets its monthly kWh target and warning threshold. Warnings are advisory.</p>
    <div className="summary-grid">{homes.map(home=>{
      const {target,warning}=limits[home.id];
      const open=editing===home.id;
      return <Panel title={home.label} key={home.id} action={<button type="button" aria-expanded={open}
        onClick={()=>{setEditing(open?null:home.id);}}>{open?'Cancel':'Edit limit'}</button>}>
        <LimitBar used={monthEnergy(home)} target={target} warning={warning}/>
        <p className="muted">Warn at {num(target*warning/100)} kWh ({warning}%)</p>
        {open&&<form className="stack motion-reveal limit-form" onSubmit={event=>{
          event.preventDefault();
          const values=new FormData(event.currentTarget);
          update(home.id,{target:Number(values.get('limit')),warning:Number(values.get('warning'))});
          toast(home.label+' limit saved.','success');setEditing(null);
        }}>
          <label>Monthly target (kWh)<input name="limit" type="number" min="1" max="100000" step=".01" required defaultValue={target}/></label>
          <label>Warn at (%)<input name="warning" type="number" min="1" max="100" step="1" required defaultValue={warning}/></label>
          <button className="primary">Save limit</button>
        </form>}
      </Panel>;
    })}</div>
  </div>;
}
function Alerts({alerts,acks,acknowledge}:{alerts:Alert[];acks:string[];acknowledge:(id:string)=>void}){
  const [status,setStatus]=useState('all');
  const [severity,setSeverity]=useState('all');
  const visible=alerts.filter(a=>(status==='all'||status===a.status||(status==='unread'&&a.status==='active'&&!acks.includes(a.id)))&&(severity==='all'||severity===a.severity));
  return <Panel title="Event history">
    <div className="toolbar"><Select label="Status" value={status} onValueChange={value=>setStatus(value)}><option value="all">All</option><option value="active">Active</option><option value="unread">Unread</option><option value="resolved">Resolved</option></Select>
      <Select label="Severity" value={severity} onValueChange={value=>setSeverity(value)}><option value="all">All</option><option>Warning</option><option>Info</option></Select></div>
    <DataTable headers={['Event','Household','Time (PHT)','Severity','Measured / threshold','State']} rows={visible.map(a=>[a.title,'Unit '+a.unit,time(reference-a.minutes*60000),<Status warning={a.severity==='Warning'}>{a.severity}</Status>,a.value+' / '+a.threshold,
      a.status==='active'&&!acks.includes(a.id)?<button onClick={()=>acknowledge(a.id)}>Acknowledge</button>:a.status==='resolved'?'Resolved':'Acknowledged · Active'])}/>
  </Panel>;
}
function Households({homes,prefs,scenario,sampleScenario,tick,meters}:View&{meters:MeterRecord[]}){
  return <div className="stack"><div className="summary-grid">{homes.map(home=><Panel title={home.label} key={home.id} action={<Status warning={scenario==='offline'}>{scenario==='offline'?'Offline':'Online'}</Status>}>
    <Register rows={[[ 'Active power',num(reading(home,sampleScenario,tick).power)+' W' ],['Month to date',num(monthEnergy(home))+' kWh'],['Estimated cost',peso(monthEnergy(home)*prefs.rate)],['Members / meters','1 / '+(1+meters.filter(meter=>meter.household===home.id).length)]]}/>
    <Link to={'/admin/households/'+home.id}>Household details</Link>
  </Panel>)}</div>
  <Panel title="Household comparison"><Daily homes={homes}/></Panel><Link to="/admin/devices">Manage assigned meters</Link></div>;
}
function Devices({homes,scenario,admin}:{homes:readonly Home[];scenario:Scenario;admin:boolean}){
  const [selected,setSelected]=useState<string>(homes[0].id);
  const home=homes.find(item=>item.id===selected)??homes[0];
  return <div className="stack"><Panel title="Assigned devices"><DataTable headers={['Serial','Household','Model','Firmware','Connection']} rows={homes.map(item=>[<button onClick={()=>setSelected(item.id)}>AM-{item.id}</button>,item.label,'PZEM-004T V3','1.0.3 · Sample',scenario==='offline'?'Offline':'Wi-Fi'])}/></Panel>
    <Panel title={'Device AM-'+home.id} action={!admin?<Link to="/app/connectivity">Connection details</Link>:<Link to="/onboarding">Claim meter</Link>}>
      <Register rows={[[ 'Controller','ESP32' ],['Last sample',time(reference)+' PHT'],['Assigned household',home.label],['Physical protection','Uninstrumented']]}/>
    </Panel></div>;
}
function Connectivity({scenario,setScenario,stamped}:{scenario:Scenario;setScenario:(value:Scenario)=>void;stamped:number}){
  return <div className="split"><Panel title="Connection status" action={<Status warning={scenario==='offline'}>{scenario==='offline'?'Offline':'Online'}</Status>}>
    <Register rows={[[ 'Wi-Fi',scenario==='offline'?'Disconnected':'Connected' ],['MQTT',scenario==='offline'?'Waiting to reconnect':'Connected'],['GSM fallback','Unsupported in sample'],['Buffered samples',scenario==='offline'?'48':'0'],['Last sample',sampleTime(stamped)+' PHT']]}/>
    <button onClick={()=>setScenario(scenario==='offline'?'normal':'offline')}>{scenario==='offline'?'Simulate reconnect':'Simulate disconnect'}</button>
  </Panel><Panel title="Sync activity"><p>{scenario==='offline'?'Readings retained in the sample buffer. Showing last known values.':'Sample link healthy. No readings waiting to sync.'}</p></Panel></div>;
}
function Logs({homes,scenario,sampleScenario,tick}:View){
  const [date,setDate]=useState('');
  const [device,setDevice]=useState('all');
  const [page,setPage]=useState(0);
  const dateKey=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Manila'}).format;
  const samples=Array.from({length:36},(_,i)=>{
    const date=reference+tick*sampleInterval-i*3600000;
    return homes.map(home=>({date,home:reading(home,sampleScenario,tick-i*3600000/sampleInterval)}));
  }).flat();
  const dates=[...new Map(samples.map(row=>[dateKey(row.date),shortDate(row.date)])).entries()];
  const records=samples.filter(row=>(device==='all'||!homes.some(home=>home.id===device)||row.home.id===device)&&(!date||dateKey(row.date)===date));
  const last=Math.max(0,Math.ceil(records.length/12)-1);
  const actual=Math.min(page,last);
  const headers=['Date','Time (PHT)','Device','Power (W)','Voltage (V)','Current (A)','Quality'];
  const rows=records.map(({date,home})=>[shortDate(date),time(date),'AM-'+home.id,num(home.power),num(home.voltage),num(home.current),scenario==='offline'?'Last known':'Sample']);
  return <Panel title="Meter readings" action={<button disabled={!rows.length} onClick={()=>csv('kuryentrack-meter-log.csv',[['Timestamp (UTC)','Device','Power (W)','Voltage (V)','Current (A)','Quality'],...records.map(({date,home})=>[new Date(date).toISOString(),'AM-'+home.id,home.power,home.voltage,home.current,scenario==='offline'?'Last known':'Sample'])])}>Export CSV</button>}>
    <div className="toolbar"><Select label="Date" value={date||'all'} onValueChange={value=>{setDate(value==='all'?'':value);setPage(0);}}>
      <option value="all">All recorded dates</option>{dates.map(([key,label])=><option value={key} key={key}>{label}</option>)}
    </Select>
      <Select label="Device" value={homes.some(home=>home.id===device)?device:'all'} onValueChange={value=>{setDevice(value);setPage(0);}}>
        <option value="all">All in scope</option>{homes.map(home=><option key={home.id} value={home.id}>AM-{home.id}</option>)}
      </Select>
    </div>
    <DataTable headers={headers} rows={rows.slice(actual*12,actual*12+12)}/>
    <div className="pagination"><button disabled={!actual} onClick={()=>setPage(actual-1)}>Previous</button><span>Page {actual+1} of {last+1}</span><button disabled={actual>=last} onClick={()=>setPage(actual+1)}>Next</button></div>
  </Panel>;
}
function Safety({homes,scenario,sampleScenario,tick}:View){
  return <div className="split"><Panel title="Panel telemetry"><DataTable headers={['Household','Voltage','Panel temperature','Quality']} rows={homes.map(home=>{
    const value=reading(home,sampleScenario,tick);return [home.label,num(value.voltage)+' V',<span key={num(value.temperature)} className="reading-change">{num(value.temperature)} °C</span>,scenario==='offline'?'Last known':'Sample'];
  })}/></Panel><Panel title="Physical protection"><Register rows={[[ 'Breaker state','Unknown' ],['Surge protection','Unknown'],['Emergency stop','Local hardware only']]}/><p className="muted">These states require instrumented hardware.</p></Panel></div>;
}
function Audit(){
  const [filter,setFilter]=useState('');
  const entries=[['Pilot site manager','Assigned meter','AM-3C','26 Nov · 1:30 PM'],['Pilot site manager','Created household','Unit 3B','23 Nov · 9:15 AM'],['Household owner','Updated energy limit','Unit 3A','20 Nov · 10:45 AM']];
  return <Panel title="Site activity">
    <label>Filter by actor, action or target<input type="search" value={filter} onChange={e=>setFilter(e.target.value)}/></label>
    <DataTable headers={['Actor','Action','Target','Time (PHT)']} rows={entries.filter(row=>row.join(' ').toLowerCase().includes(filter.toLowerCase()))}/>
  </Panel>;
}
function Settings({prefs,photo,onPhoto,update,role,setRole,frozen,setFrozen,scenario,setScenario,reset,signOut,deleteAccount}:{
  signOut:()=>void;deleteAccount:()=>boolean;
  prefs:Preferences;photo:string|null;onPhoto:(value:string|null)=>boolean;update:(next:Preferences)=>void;role:Role;setRole:(next:Role)=>void;
  frozen:boolean;setFrozen:(next:boolean)=>void;scenario:Scenario;setScenario:(next:Scenario)=>void;reset:()=>void;
}){
  const toast=useToast();
  return <div className="split settings-layout">
    <div className="stack">
      <Panel title="Appearance">
        <Select label="Display mode" value={prefs.mode} onValueChange={value=>update({...prefs,mode:value==='instrument'?'instrument':'digital'})}><option value="digital">Digital</option><option value="instrument">Instrument</option></Select>
        <label className="check"><input type="checkbox" checked={prefs.reduced} onChange={e=>update({...prefs,reduced:e.target.checked})}/>Reduce motion</label>
      </Panel>
      <Panel title="Simulation controls">
        <div className="toolbar">
          <Select label="Preview workspace" value={role} onValueChange={value=>setRole(value==='owner'?'owner':'admin')}>
            <option value="admin">{workspaceNames.admin} · All three units</option>
            <option value="owner">{workspaceNames.owner} · Unit 3A</option>
          </Select>
          <Select label="Scenario" value={scenario} onValueChange={value=>setScenario(value as Scenario)}>{scenarios.map(([id,label])=><option key={id} value={id}>{label}</option>)}</Select>
          <button onClick={()=>setFrozen(!frozen)}>{frozen?'Resume samples':'Freeze samples'}</button>
          <button onClick={()=>{reset();toast('Simulation reset.','success');}}>Reset simulation</button>
        </div>
      </Panel>
      <Panel title="About"><Register rows={[[ 'Application','AutoMeter / KuryenTrack' ],['Specification','Revision 2.1'],['Timezone','Asia/Manila']]}/></Panel>
    </div>
    <div className="stack">
      <Panel title="Owner preferences">
        <ProfilePhotoSettings name={prefs.name} photo={photo} onPhoto={onPhoto}/>
        <form className="stack" onSubmit={event=>{event.preventDefault();const fields=new FormData(event.currentTarget);const name=String(fields.get('name')).trim();
          if(!name){toast('Enter a display name.','error');return;}update({...prefs,name,rate:Number(fields.get('rate')),rateSource:fields.get('rateSource')==='manual'?'manual':'meralco'});toast('Preferences saved.','success');}}>
          <label>Display name<input name="name" required maxLength={80} defaultValue={prefs.name}/></label>
          <Select label="Electricity rate source" name="rateSource" defaultValue={prefs.rateSource}><option value="meralco">Published Meralco reference</option><option value="manual">Manual · From my bill</option></Select>
          <label>Manual or fallback rate (₱/kWh)<input name="rate" type="number" min=".0001" max="1000" step=".0001" defaultValue={prefs.rate} required/></label>
          <div className="toolbar"><button className="primary">Save preferences</button></div>
        </form>
      </Panel>
      <AccountActions signOut={signOut} deleteAccount={deleteAccount}/>
    </div>
  </div>;
}

function Account({path,onEnter,reduced,onClaim}:{path:string;onEnter:(role:Role)=>void;reduced:boolean;onClaim:(serial:string,code:string)=>string|void}){
  const [message,setMessage]=useState('');
  const [show,setShow]=useState(false);
  const [role,setRole]=useState<Role>('owner');
  const [provider,setProvider]=useState<'Google'|'Apple'|'Microsoft'>('Google');
  const providerDialog=useRef<HTMLDialogElement>(null);
  const titles:Record<string,string>={'/login':'Sign in','/register':'Create an account','/forgot-password':'Recover your account','/reset-password':'Reset password','/onboarding':'Claim an AutoMeter'};
  const claim=path==='/onboarding';
  const password=path!=='/forgot-password'&&!claim;
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const fields=new FormData(e.currentTarget);
    if(claim){
      const serial=String(fields.get('serial')).trim().toUpperCase(),code=String(fields.get('code')).trim().toUpperCase();
      const error=onClaim(serial,code);
      if(error)setMessage(error);
    }else if(path==='/login'){onEnter(role);}
    else setMessage(path==='/register'?'Sample account created. Continue to claim a meter.':path==='/forgot-password'?'Recovery requested in this simulation. Continue to the sample reset form.':'Sample password reset. You can sign in now.');
  }
  const featured=households[0];
  const preview=powerSeries([featured],'normal',0,25).map(value=>[value]);
  const previewTimes=sampleTicks(0,25,60).map(sample=>time(reference+sample*sampleInterval));
  return <div className={'auth-shell '+(reduced?'reduced':'')}>
    <aside className="auth-instrument" aria-label="KuryenTrack meter preview">
      <Link className="brand auth-brand" to="/">
        <img src="/kuryentrack.svg" alt="" width="44" height="44"/>
        <span><strong>KuryenTrack</strong><small>AutoMeter</small></span>
      </Link>
      <div className="auth-instrument-content">
        <h2>Household<br/>energy monitoring</h2>
        <section className="auth-console" aria-label="Sample household meter">
          <header className="auth-console-label"><span>AM-{featured.id}</span><span><i aria-hidden="true"/>Sample meter</span></header>
          <div className="auth-console-screen">
            <div className="auth-power"><span>Active power</span><strong>{num(featured.power)} <small>W</small></strong></div>
            <Chart values={preview} labels={previewTimes} unit="W"/>
          </div>
          <dl className="auth-console-stats">
            <div><dt>Voltage</dt><dd>{num(featured.voltage)} <small>V</small></dd></div>
            <div><dt>Current</dt><dd>{num(featured.current)} <small>A</small></dd></div>
            <div><dt>Panel temperature</dt><dd>{num(featured.temperature)} <small>°C</small></dd></div>
          </dl>
        </section>
      </div>
      <p className="auth-instrument-footer">Philippine time <span>UTC+8</span></p>
    </aside>
    <main className="auth-main">
      <div className="auth-form motion-reveal">
        <header className="auth-heading">
          <h1>{titles[path]}</h1>
          {path==='/login'&&<p className="muted">Use any valid email and a sample password to open a preview workspace.</p>}
        </header>
        <form className="stack" onSubmit={submit}>
          {claim?<><label>Meter serial<input name="serial" placeholder="AM-3A" required/></label><label>Claim code<input name="code" placeholder="PILOT-3A" required/></label><p className="muted">Use the serial and code from Devices, or try AM-3A with PILOT-3A.</p></>:
            <>
              <label>Email
                <span className="auth-field">
                  <EnvelopeSimple size={18} aria-hidden="true"/>
                  <input name="email" type="email" autoComplete="username" placeholder="you@example.com" required/>
                </span>
              </label>
              {password&&<div className="auth-password">
                <div className="auth-password-head">
                  <label htmlFor="account-password">Password</label>
                  {path==='/login'&&<Link to="/forgot-password">Forgot password?</Link>}
                </div>
                <div className="auth-field">
                  <LockSimple size={18} aria-hidden="true"/>
                  <input id="account-password" name="password" type={show?'text':'password'}
                    autoComplete={path==='/login'?'current-password':'new-password'} minLength={path==='/login'?undefined:8} required/>
                  <button className="icon-button" type="button" aria-label={show?'Hide password':'Show password'}
                    onClick={()=>setShow(value=>!value)}>{show?<EyeSlash size={19}/>:<Eye size={19}/>}</button>
                </div>
              </div>}
            </>}
          {path==='/login'&&<Select label="Preview workspace" value={role} onValueChange={value=>setRole(value==='admin'?'admin':'owner')}>
            <option value="owner">{workspaceNames.owner} · Unit 3A</option>
            <option value="admin">{workspaceNames.admin} · All three units</option>
          </Select>}
          <button className="primary auth-submit">{claim?'Claim sample meter':path==='/forgot-password'?'Request recovery':titles[path]}</button>
          {message&&<Feedback tone={claim?'error':'success'}>{message}</Feedback>}
        </form>
        {path==='/login'&&<>
          <div className="auth-divider"><span>Or sign in with</span></div>
          <div className="auth-providers" aria-label="Sign-in providers">
            {(['Google','Apple','Microsoft'] as const).map(name=>(
              <button key={name} type="button" onClick={()=>{
                setProvider(name);
                providerDialog.current?.showModal();
              }}>
                {name==='Google'?<GoogleLogo size={19} weight="bold" aria-hidden="true"/>:
                  name==='Apple'?<AppleLogo size={19} weight="fill" aria-hidden="true"/>:
                  <span className="microsoft-mark" aria-hidden="true"><i/><i/><i/><i/></span>}
                <span>Sign in with {name}</span>
              </button>
            ))}
          </div>
          <dialog ref={providerDialog} className="meter-dialog motion-modal" aria-labelledby="provider-title" aria-describedby="provider-description">
            <h2 id="provider-title">Sign in with {provider}</h2>
            <div className="stack">
              <p id="provider-description">{provider} sign-in is simulated here. Continue to open the selected preview workspace without connecting a {provider} account.</p>
              <div className="toolbar">
                <button type="button" autoFocus onClick={()=>providerDialog.current?.close()}>Cancel</button>
                <button className="primary" type="button" onClick={()=>{providerDialog.current?.close();onEnter(role);}}>Continue in preview</button>
              </div>
            </div>
          </dialog>
        </>}
        <div className="auth-links">
          {path==='/login'?<p>New to KuryenTrack? <Link to="/register">Register</Link></p>:<Link to="/login">Back to sign in</Link>}
          {message&&path==='/register'&&<Link to="/onboarding">Claim a meter</Link>}
          {message&&path==='/forgot-password'&&<Link to="/reset-password">Reset sample password</Link>}
        </div>
        <button className="auth-preview-link" type="button" onClick={()=>onEnter('admin')}>Open pilot site preview</button>
      </div>
    </main>
  </div>;
}
