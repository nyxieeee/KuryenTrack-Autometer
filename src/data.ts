export const households = [
  { id: '3A', label: 'Unit 3A', power: 548.21, voltage: 230.1, current: 2.38, energy: 184.62, factor: .97, frequency: 60.02, temperature: 39.8 },
  { id: '3B', label: 'Unit 3B', power: 430.72, voltage: 230.6, current: 1.87, energy: 162.9, factor: .96, frequency: 60.01, temperature: 38.5 },
  { id: '3C', label: 'Unit 3C', power: 219.93, voltage: 230.4, current: 1.17, energy: 296.17, factor: .95, frequency: 60.03, temperature: 42.6 },
] as const;
export type Home = typeof households[number];
export type Scenario = 'normal' | 'high' | 'voltage' | 'offline';
export type Role = 'owner' | 'admin';
export const reference = Date.parse('2026-11-28T11:19:00Z');
export const num = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 2 }).format;
export const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format;
export const shortDate = new Intl.DateTimeFormat('en-PH', { day: 'numeric', month: 'short', timeZone: 'Asia/Manila' }).format;
export const time = new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' }).format;
export const sampleTime = new Intl.DateTimeFormat('en-PH', {
  hour: 'numeric', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Manila',
}).format;
export const total = (values: number[]) => values.reduce((a,b) => a+b,0);
const wave = (index:number) => (Math.sin(index * 12.9898) + 1) / 2;
export const history = Array.from({length:90}, (_,index) => {
  const date = reference - (89-index)*86400000;
  const kwh = households.map((_,i) => Math.round((4.7 + i*1.7 + wave(index*3+i)*4)*100)/100);
  return { date, kwh };
});
export const metrics = [
  ['voltage','Voltage','V',300], ['current','Current','A',12], ['power','Active power','W',2500],
  ['energy','Lifetime energy','kWh',0], ['factor','Power factor','',1], ['frequency','Frequency','Hz',75],
  ['temperature','Panel temperature','°C',80],
] as const;
export const dialMetrics = metrics.filter(([key])=>key!=='energy');
export const sampleInterval = 5000;
export function reading(home: Home, scenario: Scenario, tick: number) {
  const phase=households.indexOf(home)*1.7;
  const drift=(speed:number)=>Math.sin(tick*speed+phase)-Math.sin(phase);
  const load = scenario==='high'?2.5:1;
  const variation=1+drift(.37)*.045;
  return {
    ...home,
    power:home.power*variation*load,
    current:home.current*variation*load,
    voltage:(scenario==='voltage'?246.2:home.voltage)+drift(.23)*.55,
    frequency:home.frequency+drift(.19)*.035,
    factor:Math.min(1, home.factor+drift(.16)*.012),
    temperature:home.temperature+drift(.22)*1.05+(scenario==='high'?1.8:0),
    energy:home.energy+Math.max(0,tick)*home.power*sampleInterval/3_600_000_000,
  };
}
export function sampleTicks(tick:number,count:number,minutes:number) {
  return Array.from({length:count},(_,i)=>tick-Math.round((count-1-i)*minutes*60000/(count-1)/sampleInterval));
}
export function powerSeries(homes:readonly Home[], scenario:Scenario, tick:number, count:number, minutes=60) {
  return sampleTicks(tick,count,minutes).map(sample=>total(homes.map(home=>reading(home,scenario,sample).power)));
}

export function csv(name:string, rows: readonly (readonly (string|number)[])[]) {
  const body = rows.map(row=>row.map(cell=>{
    const text=typeof cell==='string' && /^[\s]*[=+\-@]/.test(cell) ? "'"+cell : String(cell);
    return '"'+text.replaceAll('"','""')+'"';
  }).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob(['\ufeff'+body],{type:'text/csv;charset=utf-8'}));
  const anchor=document.createElement('a');
  anchor.href=url; anchor.download=name; anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function load<T>(key:string,fallback:T):T {
  try { const value=localStorage.getItem('kt-r21:'+key); return value===null?fallback:JSON.parse(value) as T; } catch { return fallback; }
}
export function save(key:string,value:unknown) {
  try { localStorage.setItem('kt-r21:'+key,JSON.stringify(value)); } catch {}
}
